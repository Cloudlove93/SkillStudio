import type { Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdaptivePdfParser } from '../services/adaptive-pdf-parser.js';
import { createAdaptiveMaterialsRouter } from './adaptive-materials.js';

const openServers = new Set<Server>();

afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(
    [...openServers].map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeAllConnections();
        }),
    ),
  );
  openServers.clear();
});

async function start(
  parsePdf: Parameters<typeof createAdaptiveMaterialsRouter>[0],
) {
  const app = express();
  app.use('/api', createAdaptiveMaterialsRouter(parsePdf));
  const server = app.listen(0, '127.0.0.1');
  openServers.add(server);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Expected TCP address');
  return `http://127.0.0.1:${address.port}/api/adaptive-materials/pdf`;
}

const pdfBytes = '%PDF-1.7\nexample';
const gatewayHeaders = {
  'content-type': 'application/pdf',
  'x-user-id': 'teacher',
};

describe('adaptive PDF upload', () => {
  it('extracts a PDF for a gateway-authenticated user regardless of the new-session flag', async () => {
    vi.stubEnv('ADAPTIVE_CREATION_ENABLED', 'false');
    const extract = vi.fn(async () => [
      { content: '评分 2 分', location: '第 1 页 · 第 1 段' },
    ]);
    const url = await start(extract);
    const response = await fetch(url, {
      method: 'POST',
      headers: gatewayHeaders,
      body: pdfBytes,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({
      evidence: [{ content: '评分 2 分', location: '第 1 页 · 第 1 段' }],
    });
    expect(extract).toHaveBeenCalledWith(
      Buffer.from(pdfBytes),
      expect.any(AbortSignal),
    );
  });

  it('rejects unauthenticated uploads before invoking the parser', async () => {
    const extract = vi.fn();
    const url = await start(extract);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/pdf' },
      body: pdfBytes,
    });

    expect(response.status).toBe(401);
    expect(extract).not.toHaveBeenCalled();
  });

  it.each([
    ['text/plain', pdfBytes, 415, 'ADAPTIVE_PDF_TYPE'],
    [
      'application/pdf',
      'plain text with a PDF suffix',
      422,
      'ADAPTIVE_PDF_INVALID',
    ],
    [
      'application/pdf',
      () => Buffer.alloc(25 * 1024 * 1024 + 1),
      413,
      'ADAPTIVE_PDF_SIZE',
    ],
  ])(
    'rejects unsupported %s input before invoking the parser',
    async (contentType, body, status, code) => {
      const extract = vi.fn();
      const url = await start(extract);
      const response = await fetch(url, {
        method: 'POST',
        headers: { ...gatewayHeaders, 'content-type': contentType },
        body: typeof body === 'function' ? body() : body,
      });

      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({ code });
      expect(extract).not.toHaveBeenCalled();
    },
  );

  it('returns a recoverable error when the PDF interpreter is unconfigured', async () => {
    const url = await start(createAdaptivePdfParser({}));
    const response = await fetch(url, {
      method: 'POST',
      headers: gatewayHeaders,
      body: pdfBytes,
    });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      code: 'ADAPTIVE_PDF_UNAVAILABLE',
    });
  });

  it('cancels extraction when the uploading client disconnects', async () => {
    const controller = new AbortController();
    const extracted = Promise.withResolvers<AbortSignal>();
    const url = await start(async (_bytes, signal) => {
      extracted.resolve(signal);
      await new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve(), { once: true }),
      );
      return [];
    });
    const request = fetch(url, {
      method: 'POST',
      headers: gatewayHeaders,
      body: pdfBytes,
      signal: controller.signal,
    });
    const signal = await extracted.promise;
    const disconnected = new Promise<void>((resolve) =>
      signal.addEventListener('abort', () => resolve(), { once: true }),
    );
    controller.abort();

    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
    await disconnected;
    expect(signal.aborted).toBe(true);
  });
});

const fixtureDir = process.env.ADAPTIVE_PDF_TEST_FIXTURES;

it.runIf(Boolean(fixtureDir))(
  'rejects configured PDF page and evidence limits without returning a partial draft',
  async () => {
    if (!fixtureDir) throw new Error('The PDF fixture directory is required');

    const pageLimit = await start(
      createAdaptivePdfParser({
        ...process.env,
        ADAPTIVE_PDF_MAX_PAGES: '9',
      }),
    );
    const native = new Uint8Array(
      await readFile(join(fixtureDir, 'rubric-native.pdf')),
    );
    const pageResponse = await fetch(pageLimit, {
      method: 'POST',
      headers: gatewayHeaders,
      body: native,
    });
    expect(pageResponse.status).toBe(413);
    expect(await pageResponse.json()).toMatchObject({
      code: 'ADAPTIVE_PDF_PAGES',
    });

    const outputLimit = await start(
      createAdaptivePdfParser({
        ...process.env,
        ADAPTIVE_PDF_MAX_OUTPUT_BYTES: '32',
      }),
    );
    const scanned = new Uint8Array(
      await readFile(join(fixtureDir, 'rubric-scan.pdf')),
    );
    const outputResponse = await fetch(outputLimit, {
      method: 'POST',
      headers: gatewayHeaders,
      body: scanned,
    });
    expect(outputResponse.status).toBe(413);
    expect(await outputResponse.json()).toMatchObject({
      code: 'ADAPTIVE_PDF_OUTPUT',
    });
  },
  90_000,
);

it.runIf(Boolean(fixtureDir))(
  'reads the native and scanned fixtures through the actual isolated parser',
  async () => {
    if (!fixtureDir) throw new Error('The PDF fixture directory is required');
    const url = await start(createAdaptivePdfParser());
    async function extract(body: BodyInit) {
      const response = await fetch(url, {
        method: 'POST',
        headers: gatewayHeaders,
        body,
      });
      return { status: response.status, body: await response.json() };
    }

    const invalid = await extract('%PDF-1.7\ninvalid PDF');
    expect(invalid).toMatchObject({
      status: 422,
      body: { code: 'ADAPTIVE_PDF_INVALID' },
    });

    const native = await extract(
      new Uint8Array(await readFile(join(fixtureDir, 'rubric-native.pdf'))),
    );
    expect(native.status, JSON.stringify(native.body)).toBe(200);
    expect(native.body.evidence).toEqual(
      expect.arrayContaining([
        {
          location: '第 10 页 · 表 2 · 第 2 行',
          content: expect.stringMatching(/列 3：-0\.5\s*分/),
        },
        {
          location: expect.stringMatching(/^第 10 页/),
          content: expect.stringContaining('金丝雀证据标记'),
        },
      ]),
    );

    const scanned = await extract(
      new Uint8Array(await readFile(join(fixtureDir, 'rubric-scan.pdf'))),
    );
    expect(scanned.status, JSON.stringify(scanned.body)).toBe(200);
    expect(scanned.body.evidence).toEqual(
      expect.arrayContaining([
        {
          location: expect.stringMatching(/^第 1 页/),
          content: expect.stringMatching(/0\.75\s*分/),
        },
      ]),
    );
  },
  150_000,
);

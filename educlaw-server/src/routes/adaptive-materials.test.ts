import type { Server } from 'node:http';
import express from 'express';
import AdmZip from 'adm-zip';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  stageZip?: Parameters<typeof createAdaptiveMaterialsRouter>[0],
) {
  const app = express();
  app.use('/api', createAdaptiveMaterialsRouter(stageZip));
  const server = app.listen(0, '127.0.0.1');
  openServers.add(server);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Expected TCP address');
  return `http://127.0.0.1:${address.port}/api/adaptive-materials`;
}

describe('adaptive ZIP draft upload', () => {
  const sessionId = 'aaaaaaaa-0000-0000-0000-000000000001';
  const headers = {
    'content-type': 'application/zip',
    'x-user-id': 'teacher',
  };
  const main = (name: string) =>
    `---\nname: ${name}\ndescription: 用于课堂反馈。\n---\n# 课堂反馈\n`;

  function zip(files: Record<string, string>) {
    const archive = new AdmZip();
    for (const [name, content] of Object.entries(files))
      archive.addFile(name, Buffer.from(content));
    return new Uint8Array(archive.toBuffer());
  }

  async function startZip(stageZip = vi.fn(async () => ({}) as never)) {
    const base = await start(stageZip);
    return `${base}/zip/${sessionId}/3?name=课堂.zip`;
  }

  it('stages each Skill in the authenticated draft with its supporting files', async () => {
    const stageZip = vi.fn(async () => ({}) as never);
    const response = await fetch(await startZip(stageZip), {
      method: 'POST',
      headers,
      body: zip({
        'skills/feedback/SKILL.md': main('feedback'),
        'skills/feedback/references/criteria.md': '原始标准。',
        'skills/review/SKILL.md': main('review'),
        'agent.md': '包配置不属于改编底稿。',
      }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(stageZip).toHaveBeenCalledWith('teacher', sessionId, 3, '课堂.zip', [
      expect.objectContaining({
        dirName: 'feedback',
        skillMd: main('feedback'),
        bundle: expect.objectContaining({
          files: [
            expect.objectContaining({
              path: 'references/criteria.md',
              content: '原始标准。',
            }),
          ],
        }),
      }),
      expect.objectContaining({ dirName: 'review', skillMd: main('review') }),
    ]);
  });

  it('uses an exported snapshot and copies only the Skill data needed for adaptation', async () => {
    const stageZip = vi.fn(async () => ({}) as never);
    const response = await fetch(await startZip(stageZip), {
      method: 'POST',
      headers,
      body: zip({
        'snapshot.json': JSON.stringify({
          agentMd: 'not a Skill',
          skills: [
            {
              id: 'original-repository-skill',
              dirName: 'feedback',
              name: '形成性反馈',
              description: '用于课堂反馈。',
              skillMd: main('feedback'),
              bundle: {
                formatVersion: 1,
                files: [
                  {
                    path: 'references/criteria.md',
                    purpose: '原始标准',
                    content: '评分条件',
                  },
                ],
              },
              matchingScope: [['teacher-specific rules']],
            },
          ],
        }),
        'skills/other/SKILL.md': main('other'),
      }),
    });

    expect(response.status).toBe(200);
    expect(stageZip.mock.calls).toHaveLength(1);
    expect(stageZip).toHaveBeenCalledWith('teacher', sessionId, 3, '课堂.zip', [
      {
        id: expect.not.stringMatching(/^original-repository-skill$/),
        dirName: 'feedback',
        name: '形成性反馈',
        description: '用于课堂反馈。',
        skillMd: main('feedback'),
        bundle: {
          formatVersion: 1,
          files: [
            {
              path: 'references/criteria.md',
              purpose: '原始标准',
              content: '评分条件',
            },
          ],
        },
      },
    ]);
  });

  it('reads a root-level Skill ZIP without treating its attached snapshot.json as package metadata', async () => {
    const stageZip = vi.fn(async () => ({}) as never);
    const response = await fetch(await startZip(stageZip), {
      method: 'POST',
      headers,
      body: zip({
        'SKILL.md': main('feedback'),
        'references/snapshot.json': '{"score":2}',
      }),
    });

    expect(response.status).toBe(200);
    expect(stageZip).toHaveBeenCalledWith('teacher', sessionId, 3, '课堂.zip', [
      {
        dirName: 'feedback',
        id: expect.any(String),
        name: '课堂反馈',
        description: '用于课堂反馈。',
        skillMd: main('feedback'),
        bundle: {
          formatVersion: 1,
          files: [
            {
              path: 'references/snapshot.json',
              purpose: 'references/snapshot.json',
              content: '{"score":2}',
            },
          ],
        },
      },
    ]);
  });

  it('retains the bundle layout of a standalone Skill export with empty supporting directories', async () => {
    const stageZip = vi.fn(async () => ({}) as never);
    const response = await fetch(await startZip(stageZip), {
      method: 'POST',
      headers,
      body: zip({
        'feedback/SKILL.md': main('feedback'),
        'feedback/references/': '',
        'feedback/assets/': '',
        'feedback/scripts/': '',
      }),
    });

    expect(response.status).toBe(200);
    expect(stageZip).toHaveBeenCalledWith('teacher', sessionId, 3, '课堂.zip', [
      expect.objectContaining({
        dirName: 'feedback',
        bundle: { formatVersion: 1, files: [] },
      }),
    ]);
  });

  it('rejects a bundle with unsupported attached files before staging any candidates', async () => {
    const stageZip = vi.fn(async () => ({}) as never);
    const response = await fetch(await startZip(stageZip), {
      method: 'POST',
      headers,
      body: zip({
        'feedback/SKILL.md': main('feedback'),
        'feedback/assets/unsupported.bin': 'unsupported content',
      }),
    });

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      code: 'ADAPTIVE_ZIP_INVALID',
    });
    expect(stageZip).not.toHaveBeenCalled();
  });

  it('rejects unauthenticated draft uploads before staging anything', async () => {
    const stageZip = vi.fn(async () => ({}) as never);
    const response = await fetch(await startZip(stageZip), {
      method: 'POST',
      headers: { 'content-type': 'application/zip' },
      body: zip({ 'SKILL.md': main('feedback') }),
    });

    expect(response.status).toBe(401);
    expect(stageZip).not.toHaveBeenCalled();
  });
});

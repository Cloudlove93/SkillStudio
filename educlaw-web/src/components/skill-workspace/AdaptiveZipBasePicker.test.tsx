// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { AdaptiveCreationSession } from '@educlaw/shared';
import { afterEach, expect, it, vi } from 'vitest';
import * as zip from './AdaptiveZipBasePicker';
import * as upload from './adaptive-zip-base';

afterEach(() => vi.unstubAllGlobals());

it('passes the chosen ZIP to the lazy draft creation path', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const node = document.createElement('div');
  const root = createRoot(node);
  const file = new File(['bytes'], '反馈.zip');
  const onUpload = vi.fn(async () => {});
  try {
    await act(async () => {
      root.render(
        <zip.AdaptiveZipBasePicker
          session={null}
          onUpload={onUpload}
          disabled={false}
          onSelect={vi.fn()}
        />,
      );
    });
    const input = node.querySelector('input[type=file]') as HTMLInputElement;
    expect(input.disabled).toBe(false);
    Object.defineProperty(input, 'files', { value: [file] });
    await act(async () =>
      input.dispatchEvent(new Event('change', { bubbles: true })),
    );
    expect(onUpload).toHaveBeenCalledExactlyOnceWith(file);
  } finally {
    await act(async () => root.unmount());
  }
});

it('requires an explicit Skill choice when a ZIP contains multiple candidates', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const node = document.createElement('div');
  const root = createRoot(node);
  const session: AdaptiveCreationSession = {
    id: 'draft-id',
    revision: 2,
    goal: '',
    evidence: [],
    candidates: [],
    generating: false,
    preview: null,
    saved: null,
    zipBaseUpload: {
      id: 'upload-id',
      fileName: '反馈.zip',
      skills: [
        {
          id: 'a',
          dirName: 'review',
          name: '讲评',
          description: '',
          skillMd: '',
        },
        {
          id: 'b',
          dirName: 'peer',
          name: '同伴反馈',
          description: '',
          skillMd: '',
        },
      ],
    },
  };
  const onSelect = vi.fn();
  try {
    expect(zip.AdaptiveZipBasePicker).toBeTypeOf('function');
    await act(async () => {
      root.render(
        <zip.AdaptiveZipBasePicker
          session={session}
          onUpload={vi.fn()}
          disabled={false}
          onSelect={onSelect}
        />,
      );
    });
    const picker = node.querySelector('select')!;
    const confirm = node.querySelector('button')!;
    expect(picker.value).toBe('');
    expect(confirm.disabled).toBe(true);
    await act(async () => {
      picker.value = 'b';
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(onSelect).not.toHaveBeenCalled();
    await act(async () => confirm.click());
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('upload-id', 'b');
  } finally {
    await act(async () => root.unmount());
  }
});

it('posts the file bytes to the authenticated revision-bound draft endpoint', async () => {
  const file = new File(['bytes'], '课堂 & 反馈.zip');
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({ revision: 5 }),
  );
  vi.stubGlobal('fetch', fetch);

  expect(upload.uploadAdaptiveZipBase).toBeTypeOf('function');
  await expect(
    upload.uploadAdaptiveZipBase('access', 'draft-id', 4, file),
  ).resolves.toEqual({ revision: 5 });
  const [url, init] = fetch.mock.calls[0]!;
  const path = new URL(String(url), 'https://example.test');
  expect(path.pathname).toBe('/api/adaptive-materials/zip/draft-id/4');
  expect(path.searchParams.get('name')).toBe(file.name);
  expect(init?.method).toBe('POST');
  expect(init?.body).toBe(file);
  expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer access');
  expect(new Headers(init?.headers).get('Content-Type')).toBe(
    'application/zip',
  );
});

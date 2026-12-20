// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseAdaptiveWordHtml,
  readAdaptiveMaterial,
} from './adaptive-materials';

describe('Word evidence from Mammoth', () => {
  it('keeps table row positions and separates comments from their source paragraph', () => {
    const evidence = parseAdaptiveWordHtml(
      '课堂反馈.docx',
      [
        '<h1>评价规程</h1>',
        '<p>正式规则：解释正确给 2 分。<sup><a href="#comment-0" id="comment-ref-0">[1]</a></sup></p>',
        '<table><tr><td colspan="3">过程性评价</td></tr><tr><td>解释</td><td>结论正确</td><td>2 分</td></tr></table>',
        '<dl><dt id="comment-0">Comment [1]</dt><dd><p>旧建议 3 分。 <a href="#comment-ref-0">↑</a></p></dd></dl>',
      ].join(''),
    );
    expect(evidence).toEqual([
      { name: '课堂反馈.docx', location: '第 1 段', content: '评价规程' },
      {
        name: '课堂反馈.docx',
        location: '第 2 段',
        content: '正式规则：解释正确给 2 分。',
      },
      {
        name: '课堂反馈.docx',
        location: '表 1 · 第 1 行',
        content: '列 1–3：过程性评价',
      },
      {
        name: '课堂反馈.docx',
        location: '表 1 · 第 2 行',
        content: '列 1：解释\n列 2：结论正确\n列 3：2 分',
      },
      {
        name: '课堂反馈.docx',
        location: '批注 [1] · 第 2 段',
        content: '旧建议 3 分。',
      },
    ]);
  });

  it('accounts for a vertically merged cell when locating later rows', () => {
    const evidence = parseAdaptiveWordHtml(
      '课堂反馈.docx',
      '<table><tr><td rowspan="2">习惯</td><td>准确</td></tr><tr><td>清晰</td></tr></table>',
    );
    expect(evidence.at(-1)).toMatchObject({
      location: '表 1 · 第 2 行',
      content: '列 2：清晰',
    });
  });
});

describe('PDF evidence upload', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the original PDF with the user token and preserves its returned page and table locations', async () => {
    const file = new File(['%PDF-1.7'], '课堂反馈.PDF');
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({
        evidence: [
          { location: '第 10 页 · 表 2 · 第 2 行', content: '列 3：-0.5 分' },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetch);

    await expect(readAdaptiveMaterial(file, 'user-token')).resolves.toEqual({
      name: '课堂反馈.PDF',
      evidence: [
        {
          name: '课堂反馈.PDF',
          location: '第 10 页 · 表 2 · 第 2 行',
          content: '列 3：-0.5 分',
        },
      ],
    });
    expect(fetch).toHaveBeenCalledWith(
      '/api/adaptive-materials/pdf',
      expect.objectContaining({
        method: 'POST',
        body: file,
        headers: expect.any(Headers),
      }),
    );
    const [, init] = fetch.mock.calls[0];
    expect(new Headers(init?.headers).get('Authorization')).toBe(
      'Bearer user-token',
    );
    expect(new Headers(init?.headers).get('Content-Type')).toBe(
      'application/pdf',
    );
  });

  it('shows the parser failure so the user can replace or retry the material', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json(
        { error: '这份 PDF 需要密码，请提供解锁后的文件。' },
        { status: 422 },
      ),
    );

    await expect(
      readAdaptiveMaterial(new File(['%PDF-1.7'], 'locked.pdf'), 'user-token'),
    ).rejects.toThrow('这份 PDF 需要密码，请提供解锁后的文件。');
  });
});

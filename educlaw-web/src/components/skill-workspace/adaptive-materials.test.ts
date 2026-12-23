// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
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

describe('unsupported file formats', () => {
  it('rejects PDF files after PDF recognition removal', async () => {
    await expect(
      readAdaptiveMaterial(new File(['%PDF-1.7'], '课堂反馈.pdf')),
    ).rejects.toThrow('这个文件格式尚未接入。');
  });
});

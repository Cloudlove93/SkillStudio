import { describe, expect, it } from 'vitest';
import { createAdaptiveEvidenceReader } from './adaptive-evidence-reader.js';

describe('creation evidence reader', () => {
  const first = {
    id: 'first',
    name: '评分表.pdf',
    uploadId: 'new',
    kind: 'material' as const,
    location: '第 1 页',
    content: '课程介绍',
  };
  const last = {
    ...first,
    id: 'last',
    location: '第 10 页 · 表 1 · 第 2 行',
    content: '扣分例外：合理单位换算计 0.75 分。',
  };
  const other = {
    ...last,
    id: 'older',
    uploadId: 'old',
    content: '旧版例外给 1 分。',
  };

  it('finds tail evidence with exact source IDs and distinguishes same-name uploads', () => {
    const reader = createAdaptiveEvidenceReader([first, last, other], 10);
    expect(reader.materials).toEqual([
      expect.objectContaining({ id: 'first', passages: 2 }),
      expect.objectContaining({ id: 'older', passages: 1 }),
    ]);
    expect(reader.list({ materialId: 'first', query: '0.75' }).items).toEqual([
      { id: 'last', location: last.location },
    ]);
    expect(reader.list({ materialId: 'first', start: 1 }).items[0].id).toBe(
      'last',
    );
    expect(reader.read('outside', 0)).toBeNull();
    expect(reader.wasRead('last', '0.75')).toBe(false);
    expect(reader.read('last', 0)?.content).toContain('扣分例外');
    expect(reader.read('last', 10)?.content).toContain('0.75');
    expect(reader.wasRead('last', '0.75')).toBe(true);
    expect(reader.wasRead('older', '1 分')).toBe(false);
  });

  it('continues a long passage without truncation or splitting non-BMP characters', () => {
    const content = '第一段😀包含例外条款。';
    const reader = createAdaptiveEvidenceReader([{ ...first, content }], 4);
    let offset: number | null = 0;
    let joined = '';
    while (offset !== null) {
      const result = reader.read('first', offset)!;
      joined += result.content;
      offset = result.next;
    }
    expect(joined).toBe(content);
    expect(reader.wasRead('first', '😀包含')).toBe(true);
  });
});

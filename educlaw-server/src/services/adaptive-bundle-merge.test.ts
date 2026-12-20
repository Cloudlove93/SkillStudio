import { describe, expect, it } from 'vitest';
import type { PackageSkill } from '@educlaw/shared';
import { mergeAdaptiveBundle } from './adaptive-bundle-merge.js';

function skill(main: string, reference: string): PackageSkill {
  return {
    id: 'practice',
    dirName: 'practice',
    name: '练习',
    description: '反馈',
    skillMd: main,
    bundle: {
      formatVersion: 1,
      files: [
        { path: 'references/rubric.md', content: reference, purpose: '评分' },
      ],
    },
  };
}

describe('adaptive bundle merge', () => {
  const original = skill(
    '第一条\n第二条\n第三条\n',
    '甲项\r\n乙项\r\n丙项\r\n',
  );

  it('keeps teacher edits while applying non-overlapping changes across files', () => {
    const teacher = skill(
      '教师例外\n第二条\n第三条\n',
      '甲项\r\n乙项\r\n教师备注\r\n',
    );
    const generated = skill(
      '第一条\n第二条\n更新第三条\n',
      '更新甲项\n乙项\n丙项\n',
    );
    expect(
      mergeAdaptiveBundle(original, original, teacher, generated),
    ).toMatchObject({
      conflicts: [],
      changes: [
        { path: 'SKILL.md', content: '教师例外\n第二条\n更新第三条' },
        {
          path: 'references/rubric.md',
          content: '更新甲项\r\n乙项\r\n教师备注\r\n',
        },
      ],
    });
  });

  it('reports overlapping changes as separate review choices without conflict markers', () => {
    const teacher = skill(original.skillMd, '教师例外\r\n乙项\r\n丙项\r\n');
    const generated = skill(
      '新流程\n第二条\n第三条\n',
      '清单要求\n乙项\n丙项\n',
    );
    const { changes, conflicts } = mergeAdaptiveBundle(
      original,
      original,
      teacher,
      generated,
    );
    expect(changes.map(({ path }) => path)).toEqual(['SKILL.md']);
    expect(conflicts).toEqual([
      {
        path: 'references/rubric.md',
        base: original.bundle!.files[0].content,
        teacher: teacher.bundle!.files[0].content,
        proposed: generated.bundle!.files[0].content,
        purpose: '评分',
      },
    ]);
  });
});

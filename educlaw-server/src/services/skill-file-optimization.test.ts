import { describe, expect, it } from 'vitest';
import type { PackageSkill, SkillFileChange } from '@educlaw/shared';
import {
  applySkillFileChanges,
  assertSkillFileRebase,
  skillContentHash,
  skillFileDiffs,
  skillSupportingContext,
} from './skill-file-optimization.js';

const skill: PackageSkill = {
  id: 'feedback',
  dirName: 'feedback',
  name: '反馈',
  description: '课堂反馈',
  skillMd:
    '---\nname: feedback\ndescription: 课堂反馈\n---\n# 课堂反馈\n\n## When to use\n课堂活动。\n\n## Instructions\n使用 [反馈表](assets/table.md)。\n\n## Workflow\n观察并反馈。',
  bundle: {
    formatVersion: 1,
    files: [
      {
        path: 'references/source.md',
        purpose: '原始依据',
        content: '# 原始依据\n必须保留的来源与原文。\n',
      },
      { path: 'assets/table.md', purpose: '反馈表', content: '观察｜反馈\n' },
      { path: 'examples/old.md', purpose: '旧示例', content: '旧示例内容。' },
    ],
  },
};
const update: SkillFileChange = {
  path: 'assets/table.md',
  operation: 'update',
  reason: '增加证据栏',
  content: '观察｜证据｜反馈\n',
};

describe('atomic Skill package edits', () => {
  it('blocks rebasing touched files onto concurrent edits while allowing unrelated changes', () => {
    const current = applySkillFileChanges(skill, [update]);
    expect(() => assertSkillFileRebase(skill, current, [update])).toThrow(
      '避免覆盖',
    );
    expect(() =>
      assertSkillFileRebase(
        skill,
        { ...skill, skillMd: skill.skillMd + '\n额外的规则' },
        [update],
      ),
    ).not.toThrow();
  });
  it('updates, creates and deletes files without changing omitted files or the base object', () => {
    const original = structuredClone(skill);
    const next = applySkillFileChanges(skill, [
      update,
      {
        path: 'examples/new.md',
        operation: 'create',
        reason: '补充示例',
        content: '# 新示例\n按证据填写反馈。',
      },
      { path: 'examples/old.md', operation: 'delete', reason: '移除旧示例' },
    ]);
    expect(skill).toEqual(original);
    expect(next.skillMd).toBe(skill.skillMd);
    expect(
      next.bundle?.files.find((file) => file.path === 'references/source.md'),
    ).toEqual(skill.bundle!.files[0]);
    expect(
      skillFileDiffs(skill, next).map((file) => [file.path, file.operation]),
    ).toEqual([
      ['assets/table.md', 'update'],
      ['examples/new.md', 'create'],
      ['examples/old.md', 'delete'],
    ]);
    expect(skillContentHash(next)).not.toBe(skillContentHash(skill));
  });
  it('checks links from unchanged files before deleting a dependency', () => {
    expect(() =>
      applySkillFileChanges(skill, [
        { path: 'assets/table.md', operation: 'delete', reason: '删除模板' },
      ]),
    ).toThrow('不存在的文件');
    expect(skill.bundle?.files).toHaveLength(3);
  });
  it('allows a coordinated main-file edit and dependency deletion, retaining the main framework', () => {
    const next = applySkillFileChanges(skill, [
      {
        path: 'SKILL.md',
        operation: 'update',
        reason: '改为直接输出',
        content: skill.skillMd.replace(
          '[反馈表](assets/table.md)',
          '课堂反馈格式',
        ),
      },
      {
        path: 'assets/table.md',
        operation: 'delete',
        reason: '移除不再使用的模板',
      },
    ]);
    expect(
      next.bundle?.files.some((file) => file.path === 'assets/table.md'),
    ).toBe(false);
  });
  it.each([
    '---\nname: other\n---\n# 新格式',
    skill.skillMd.replace('## Instructions', '## 自定义规则'),
  ])('rejects replacement of the main framework', (content) => {
    expect(() =>
      applySkillFileChanges(skill, [
        {
          path: 'SKILL.md',
          operation: 'update',
          reason: '修改主文件',
          content,
        },
      ]),
    ).toThrow('格式框架');
  });
  it.each([
    [{ ...update, path: '../outside.md' }],
    [{ ...update, path: 'assets/missing.md' }],
    [update, update],
    [
      {
        path: 'references/source.md',
        operation: 'create',
        reason: '重复',
        content: '新内容',
      },
    ],
    [{ path: 'SKILL.md', operation: 'delete', reason: '删除' }],
    [
      {
        path: 'assets/value.json',
        operation: 'create',
        reason: '新增数据',
        content: '{invalid}',
      },
    ],
  ])('rejects invalid operations before returning a new package', (changes) => {
    expect(() => applySkillFileChanges(skill, changes)).toThrow();
  });
  it('requires updated tests for script changes and rejects dangerous operations', () => {
    const script = {
      path: 'scripts/count.py',
      operation: 'create',
      reason: '统计',
      content: 'def count(items):\n    return len(items)\n',
    };
    expect(() => applySkillFileChanges(skill, [script])).toThrow('tests/');
    const test = {
      path: 'tests/count.md',
      operation: 'create',
      reason: '验收',
      content: '待执行：空列表返回 0，三个元素返回 3。',
    };
    expect(
      applySkillFileChanges(skill, [script, test]).bundle?.files.some(
        (file) => file.path === script.path,
      ),
    ).toBe(true);
    expect(() =>
      applySkillFileChanges(skill, [
        {
          ...script,
          content: 'import subprocess\nsubprocess.run(["rm", "-rf", "/"])',
        },
        test,
      ]),
    ).toThrow('不支持');
  });
  it('keeps a legacy package compatible and supplies text resources without script execution claims', () => {
    const legacy = { ...skill, bundle: undefined };
    const next = applySkillFileChanges(legacy, [
      {
        path: 'assets/table.md',
        operation: 'create',
        reason: '补齐模板',
        content: '观察｜反馈',
      },
    ]);
    expect(skillSupportingContext(next)).toContain('观察｜反馈');
    expect(skillSupportingContext(next)).not.toContain('scripts/');
  });
});

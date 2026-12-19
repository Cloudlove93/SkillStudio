// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { getSkillFileDiffs, SkillFileChanges } from './SkillFileChanges';
import type { PackageSkill } from '@educlaw/shared';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe('package file change list', () => {
  it('compares full version snapshots and keeps the list and individual diffs collapsed', async () => {
    const base: PackageSkill = {
      id: 's',
      dirName: 'feedback',
      name: '反馈',
      description: '',
      skillMd: '# 反馈',
      bundle: {
        formatVersion: 1,
        files: [
          { path: 'assets/table.md', purpose: '模板', content: '原字段' },
          { path: 'examples/old.md', purpose: '旧示例', content: '旧内容' },
        ],
      },
    };
    const next = {
      ...base,
      bundle: {
        formatVersion: 1 as const,
        files: [
          { path: 'assets/table.md', purpose: '模板', content: '证据｜建议' },
          { path: 'examples/new.md', purpose: '新示例', content: '新内容' },
        ],
      },
    };
    const files = getSkillFileDiffs(base, next);
    expect(files.map((file) => file.operation)).toEqual([
      'update',
      'create',
      'delete',
    ]);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<SkillFileChanges files={files} />));
      expect(container.querySelector('summary')?.textContent).toContain(
        '文件变更清单',
      );
      expect(container.querySelector('summary')?.textContent).toContain(
        '3 个文件',
      );
      expect(container.querySelector('details')?.open).toBe(false);
      const list = container.querySelector('summary')!;
      await act(async () => list.click());
      expect(container.querySelector('details')?.open).toBe(true);
      const file = container.querySelector(
        '.skill-file-changes-list details',
      )! as HTMLDetailsElement;
      expect(file.open).toBe(false);
      await act(async () => file.querySelector('summary')!.click());
      expect(file.open).toBe(true);
      expect(file.textContent).toContain('原字段');
      expect(file.textContent).toContain('证据｜建议');
      expect(container.textContent).not.toContain('# 反馈');
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
});

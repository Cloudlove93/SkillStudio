// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SkillVersionDetail } from '@educlaw/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSkillPackageEntries } from './skill-package-files';

const api = vi.hoisted(() => ({ createManualSkillVersion: vi.fn() }));
vi.mock('../../api/lite-api', () => ({ liteApi: api }));
import { SkillContentWorkspace } from './SkillContentWorkspace';
import { SkillVersionContentDialog } from './SkillVersionContentDialog';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const version = {
  id: '21',
  skillId: '11',
  packageId: '7',
  versionNumber: 1,
  status: 'active',
  createdAt: '2026-11-28T08:00:00.000Z',
  skill: {
    id: 'feedback',
    dirName: 'feedback',
    name: '课堂反馈',
    description: '用于反馈',
    skillMd:
      '---\nname: feedback\ndescription: 用于课堂反馈\n---\n# 课堂反馈\n\n## When to use\n教师需要课堂反馈时。\n',
    bundle: {
      formatVersion: 1,
      files: [
        {
          path: 'references/lesson/guide.md',
          purpose: '参考依据',
          content: '# 观察依据\n\n这是一份仅在弹窗中展示的参考资料。',
        },
        { path: 'assets/empty.txt', purpose: '空文件', content: '' },
        {
          path: 'scripts/count.py',
          purpose: '计数脚本',
          content: 'print("仅作为文本展示的脚本")\n',
        },
        {
          path: 'examples/task.html',
          purpose: '示例',
          content:
            '<script>window.__skillExecuted = true</script><h1>HTML 示例</h1>',
        },
        {
          path: 'tests/check.json',
          purpose: '验收用例',
          content: '{"expected": "保持来源"}',
        },
      ],
    },
  },
} as SkillVersionDetail;

describe('complete Skill package content', () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    api.createManualSkillVersion.mockResolvedValue({
      skillVersionId: '22',
      skillVersionNumber: 2,
    });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    api.createManualSkillVersion.mockReset();
  });
  const select = async (path: string) =>
    act(async () => {
      const button = document.body.querySelector<HTMLButtonElement>(
        `button[aria-label="查看文件 ${path}"]`,
      );
      expect(button).not.toBeNull();
      button!.click();
    });
  const showDialog = async (value = version, onSaved = vi.fn()) =>
    act(async () =>
      root.render(
        <SkillVersionContentDialog
          token="token"
          packageId="7"
          version={value}
          currentPackageVersionId="10"
          initialEditing
          onClose={vi.fn()}
          onSaved={onSaved}
        />,
      ),
    );

  it('lists every saved file and nested directory, retaining required empty directories for older Skills', () => {
    const entries = getSkillPackageEntries(version.skill);
    expect(entries.map((entry) => entry.path)).toEqual([
      'SKILL.md',
      'references',
      'references/lesson',
      'references/lesson/guide.md',
      'assets',
      'assets/empty.txt',
      'scripts',
      'scripts/count.py',
      'examples',
      'examples/task.html',
      'tests',
      'tests/check.json',
    ]);
    expect(
      entries.find((entry) => entry.path === 'references/lesson/guide.md')
        ?.depth,
    ).toBe(3);
    expect(
      entries.find((entry) => entry.path === 'assets/empty.txt')?.content,
    ).toBe('');
    expect(
      getSkillPackageEntries({ ...version.skill, bundle: undefined }).map(
        (entry) => entry.path,
      ),
    ).toEqual(['SKILL.md', 'references', 'assets', 'scripts']);
  });

  it('shows a fully expanded directory above the main file without displaying supporting-file content on the homepage', async () => {
    const onDebug = vi.fn();
    await act(async () =>
      root.render(
        <SkillContentWorkspace
          token="token"
          packageId="7"
          skill={{
            packageId: '7',
            skillId: '11',
            name: '课堂反馈',
            description: '',
          }}
          version={version}
          currentPackageVersionId="10"
          loading={false}
          embedded
          onDebug={onDebug}
          onReload={vi.fn()}
          onVersionChanged={vi.fn()}
        />,
      ),
    );
    const directory = container.querySelector('[aria-label="Skill 文件目录"]')!;
    expect(directory.querySelectorAll('li')).toHaveLength(12);
    expect(directory.querySelector('details')).toBeNull();
    expect(directory.querySelector('li button')).toBeNull();
    expect(container.textContent).not.toContain(
      '这是一份仅在弹窗中展示的参考资料',
    );
    const toolbar = container.querySelector('.skill-content-document-bar')!;
    expect(
      directory.compareDocumentPosition(toolbar) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(toolbar.querySelectorAll('button')).toHaveLength(2);
    expect(toolbar.textContent).toContain('SKILL.md');
    const debug = [...directory.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('调试 Skill'),
    )!;
    await act(async () => debug.click());
    expect(onDebug).toHaveBeenCalledOnce();
    const source = [...toolbar.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('源码'),
    )!;
    await act(async () => source.click());
    expect(container.querySelector('.skill-content-source')?.textContent).toBe(
      version.skill.skillMd,
    );
  });

  it('shows each selected file in both dialog panels and treats supporting source as read-only', async () => {
    await showDialog();
    expect(document.body.textContent).not.toContain('该版本未保存 references');
    for (const file of version.skill.bundle!.files) {
      await select(file.path);
      const source = document.body.querySelector<HTMLTextAreaElement>(
        `textarea[aria-label="${file.path} 源码"]`,
      )!;
      expect(source.value).toBe(file.content);
      expect(source.readOnly).toBe(true);
      expect(
        document.body.querySelector('.skill-content-filebar')?.textContent,
      ).toContain(`feedback/${file.path}`);
    }
    await select('assets/empty.txt');
    expect(
      document.body.querySelector('.skill-content-rendered')?.textContent,
    ).toContain('此文件为空');
    await select('examples/task.html');
    expect(
      document.body.querySelector('.skill-content-rendered script'),
    ).toBeNull();
    expect(
      document.body.querySelector('.skill-content-rendered')?.textContent,
    ).toBe(version.skill.bundle!.files[3]!.content);
    expect(
      (window as unknown as Record<string, unknown>).__skillExecuted,
    ).toBeUndefined();
    expect(api.createManualSkillVersion).not.toHaveBeenCalled();
  });

  it('retains unsaved SKILL.md changes while browsing files and saves only the original main-file edit contract', async () => {
    const onSaved = vi.fn();
    await showDialog(version, onSaved);
    const next = `${version.skill.skillMd}\n新增教师确认规则。`;
    const originalSource = document.body.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="SKILL.md 源码"]',
    )!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )!.set!.call(originalSource, next);
      originalSource.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await select('scripts/count.py');
    const save = [...document.body.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('保存为新版本'),
    )!;
    expect(save.disabled).toBe(true);
    await select('SKILL.md');
    expect(
      document.body.querySelector<HTMLTextAreaElement>(
        'textarea[aria-label="SKILL.md 源码"]',
      )!.value,
    ).toBe(next);
    expect(save.disabled).toBe(false);
    await act(async () => save.click());
    expect(api.createManualSkillVersion).toHaveBeenCalledWith(
      'token',
      '7',
      expect.objectContaining({
        skillId: '11',
        baseVersionId: '21',
        expectedPackageVersionId: '10',
        skillMd: next,
      }),
    );
    expect(api.createManualSkillVersion.mock.calls[0]![2]).not.toHaveProperty(
      'bundle',
    );
    expect(onSaved).toHaveBeenCalledOnce();
    expect(version.skill.skillMd).not.toBe(next);
  });

  it('resets selection and source to the newly opened fixed version', async () => {
    await showDialog();
    await select('references/lesson/guide.md');
    const historical = {
      ...version,
      id: '20',
      versionNumber: 0,
      skill: { ...version.skill, skillMd: '# 历史版本', bundle: undefined },
    };
    await showDialog(historical);
    expect(
      document.body.querySelector<HTMLTextAreaElement>(
        'textarea[aria-label="SKILL.md 源码"]',
      )?.value,
    ).toBe('# 历史版本');
    expect(
      document.body.querySelector(
        '[aria-label="查看文件 references/lesson/guide.md"]',
      ),
    ).toBeNull();
    expect(
      document.body.querySelectorAll('.skill-content-tree li'),
    ).toHaveLength(4);
  });
});

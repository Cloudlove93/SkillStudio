// @vitest-environment jsdom

import { act } from 'react';
import type { SkillVersionDetail } from '@educlaw/shared';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  createManualSkillVersion: vi.fn(),
  listSkillVersions: vi.fn(),
}));
vi.mock('../../api/lite-api', () => ({ liteApi: api }));

import { SkillContentWorkspace } from './SkillContentWorkspace';
import { SkillDebugWorkspace } from './SkillDebugWorkspace';
import { SkillHomeShell } from './SkillHomeShell';
import { SkillManagementWorkspace } from './SkillManagementWorkspace';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const version = {
  id: 'version-5',
  skillId: '11',
  packageId: '7',
  versionNumber: 5,
  createdInPackageVersionId: 'package-version-5',
  status: 'active',
  source: 'manual',
  note: 'current',
  skill: {
    id: '11',
    dirName: 'lesson-planning',
    name: '课堂教学设计',
    description: '组织可执行的课堂教学活动。',
    skillMd: '# 课堂教学设计\n\n## When to use\n\n用于备课。',
  },
  createdAt: '2026-11-10T08:00:00.000Z',
} as SkillVersionDetail;

describe('Skill home workspace', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    api.createManualSkillVersion.mockResolvedValue({
      skillVersionId: 'version-6',
      skillVersionNumber: 6,
      packageVersionId: 'package-version-6',
    });
    api.listSkillVersions.mockResolvedValue({
      items: [version],
      nextCursor: null,
    });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await act(async () => root.unmount());
    container.remove();
  });

  it('offers the creation-history entry alongside the Skill home navigation', async () => {
    const onNavigate = vi.fn();
    await act(async () => {
      root.render(
        <SkillHomeShell
          skillName="课堂教学设计"
          skillDescription="组织可执行的课堂教学活动。"
          updatedAt="2026-11-10T08:00:00.000Z"
          currentVersionNumber={5}
          activeView="overview"
          onNavigate={onNavigate}
          onBackToRepository={vi.fn()}
        >
          <div>content</div>
        </SkillHomeShell>,
      );
    });

    expect(container.textContent).toContain('当前使用 v5');
    expect(container.textContent).toContain('组织可执行的课堂教学活动。');
    expect(container.querySelector('.skill-home-nav')).toBeNull();
    expect(container.querySelector('[role="tablist"]')).not.toBeNull();
    const history = [...container.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('创作记录'),
    );
    expect(history?.disabled).toBe(false);
    expect(container.textContent).toContain('使用与调试');

    const versions = [...container.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('版本管理'),
    );
    await act(async () => versions?.click());
    expect(onNavigate).toHaveBeenCalledWith('versions');
    await act(async () => history?.click());
    expect(onNavigate).toHaveBeenCalledWith('history');
    expect(container.textContent).toContain('使用与调试');
  });

  it('renders the exact current version and switches between preview and source', async () => {
    await act(async () => {
      root.render(
        <SkillContentWorkspace
          token="token"
          packageId="7"
          skill={{
            packageId: '7',
            skillId: '11',
            name: '课堂教学设计',
            description: '组织可执行的课堂教学活动。',
          }}
          version={version}
          currentPackageVersionId="package-version-5"
          loading={false}
          onDebug={vi.fn()}
          onReload={vi.fn().mockResolvedValue(undefined)}
          onVersionChanged={vi.fn()}
        />,
      );
    });

    expect(container.textContent).toContain('当前使用版本 v5');
    expect(container.textContent).toContain('调试 Skill');
    expect(container.textContent).toContain('When to use');
    const source = [...container.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('源码'),
    );
    await act(async () => source?.click());
    expect(container.querySelector('pre')?.textContent).toBe(
      version.skill.skillMd,
    );
  });

  it('places embedded actions on the directory root and keeps only display modes in the SKILL.md toolbar', async () => {
    const onDebug = vi.fn();
    await act(async () => {
      root.render(
        <SkillContentWorkspace
          token="token"
          packageId="7"
          skill={{
            packageId: '7',
            skillId: '11',
            name: '璇惧爞鏁欏璁捐',
            description: '',
          }}
          version={version}
          currentPackageVersionId="package-version-5"
          loading={false}
          embedded
          onDebug={onDebug}
          onReload={vi.fn().mockResolvedValue(undefined)}
          onVersionChanged={vi.fn()}
        />,
      );
    });

    const toolbar = container.querySelector('.skill-content-document-bar.is-embedded');
    expect(toolbar).not.toBeNull();
    expect(container.querySelector('.skill-content-embedded-actions')).toBeNull();
    expect(toolbar?.textContent).toContain('SKILL.md');
    expect(toolbar?.textContent).toContain('预览');
    expect(toolbar?.textContent).toContain('源码');
    expect(toolbar?.textContent).not.toContain('编辑');
    expect(toolbar?.textContent).not.toContain('调试 Skill');
    const directoryRoot = container.querySelector('.skill-content-package-root');
    expect(directoryRoot?.textContent).toContain('编辑');
    expect(directoryRoot?.textContent).toContain('调试 Skill');

    const debug = [...(directoryRoot?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('调试 Skill'),
    );
    await act(async () => debug?.click());
    expect(onDebug).toHaveBeenCalledTimes(1);
  });

  it('reuses immutable manual version creation when editing SKILL.md', async () => {
    const onReload = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      root.render(
        <SkillContentWorkspace
          token="token"
          packageId="7"
          skill={{
            packageId: '7', skillId: '11', name: '课堂教学设计', description: '',
          }}
          version={version}
          currentPackageVersionId="package-version-5"
          loading={false}
          onDebug={vi.fn()}
          onReload={onReload}
          onVersionChanged={vi.fn()}
        />,
      );
    });
    const edit = [...container.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('编辑 SKILL.md'),
    );
    await act(async () => edit?.click());
    const textarea = document.body.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="SKILL.md 源码"]',
    );
    expect(textarea).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )?.set;
      setter?.call(textarea, `${version.skill.skillMd}\n\nNew instruction`);
      textarea?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const save = [...document.body.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('保存为新版本'),
    );
    await act(async () => save?.click());

    expect(api.createManualSkillVersion).toHaveBeenCalledWith(
      'token',
      '7',
      expect.objectContaining({
        skillId: '11',
        baseVersionId: 'version-5',
        expectedPackageVersionId: 'package-version-5',
      }),
    );
    expect(onReload).toHaveBeenCalled();
  });

  it('reuses the existing rename, export, and delete dialogs from settings', async () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    const skill = {
      key: '7:11',
      packageId: '7',
      skillId: '11',
      name: '课堂教学设计',
      description: '组织可执行的课堂教学活动。',
      updatedAt: '2026-11-10T08:00:00.000Z',
      latestVersionId: 'version-5',
      latestVersionNumber: 5,
      currentVersionId: 'version-5',
      currentVersionNumber: 5,
    };
    await act(async () => {
      root.render(
        <SkillManagementWorkspace
          token="token"
          skill={skill}
          onRename={vi.fn().mockResolvedValue(undefined)}
          onDelete={onDelete}
        />,
      );
    });

    const clickButton = async (label: string) => {
      const target = [...container.querySelectorAll('button')].find(
        (item) => item.textContent?.trim() === label,
      );
      await act(async () => target?.click());
    };

    await clickButton('修改');
    expect(document.body.querySelector('[aria-label="重命名 Skill"]')).not.toBeNull();
    await act(async () => {
      const cancel = [...document.body.querySelectorAll('button')].find(
        (item) => item.textContent === '取消',
      );
      cancel?.click();
    });

    await clickButton('导出');
    await vi.waitFor(() => {
      expect(document.body.querySelector('[aria-label="导出 Skill"]')).not.toBeNull();
    });
    expect(api.listSkillVersions).toHaveBeenCalledWith(
      'token',
      '7',
      '11',
      expect.any(Object),
    );
    await act(async () => {
      const cancel = [...document.body.querySelectorAll('button')].find(
        (item) => item.textContent === '取消',
      );
      cancel?.click();
    });

    await clickButton('删除 Skill');
    expect(document.body.querySelector('[role="alertdialog"]')).not.toBeNull();
    await act(async () => {
      const confirm = [...document.body.querySelectorAll('button')].find(
        (item) => item.textContent === '确认删除',
      );
      confirm?.click();
    });
    await vi.waitFor(() => expect(onDelete).toHaveBeenCalledWith(skill));
  });

  it('groups real debug conversations by version and keeps the current version first', async () => {
    const onOpenConversation = vi.fn();
    const onNewConversation = vi.fn();
    const oldVersion = {
      ...version,
      id: 'version-4',
      versionNumber: 4,
      note: '历史版本',
    } as SkillVersionDetail;
    const conversations = [
      {
        id: 91,
        title: '当前版本第一次调试',
        updatedAt: '2026-11-10T09:00:00.000Z',
        skillArenaConfig: {
          right: { skillVersionId: 'version-5' },
        },
      },
      {
        id: 92,
        title: '当前版本第二次调试',
        updatedAt: '2026-11-10T10:00:00.000Z',
        skillArenaConfig: {
          right: { skillVersionId: 'version-5' },
        },
      },
      {
        id: 81,
        title: '历史版本调试',
        updatedAt: '2026-11-09T10:00:00.000Z',
        skillArenaConfig: {
          right: { skillVersionId: 'version-4' },
        },
      },
    ] as never[];

    await act(async () => {
      root.render(
        <SkillDebugWorkspace
          versions={[oldVersion, version]}
          currentVersionId="version-5"
          conversations={conversations}
          loading={false}
          onOpenConversation={onOpenConversation}
          onNewConversation={onNewConversation}
        />,
      );
    });

    const versionTitles = [...container.querySelectorAll('.skill-debug-version-title strong')];
    expect(versionTitles.map((item) => item.textContent)).toEqual(['v5', 'v4']);
    expect(container.textContent).toContain('当前版本第一次调试');
    expect(container.textContent).toContain('当前版本第二次调试');
    expect(container.textContent).not.toContain('历史版本调试');

    const currentThread = [...container.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('当前版本第二次调试'),
    );
    await act(async () => currentThread?.click());
    expect(onOpenConversation).toHaveBeenCalledWith('92');

    const historyToggle = container.querySelector<HTMLButtonElement>(
      '[aria-controls="skill-debug-version-version-4"]',
    );
    await act(async () => historyToggle?.click());
    expect(container.textContent).toContain('历史版本调试');
    expect(container.textContent).toContain('手动编辑');
    expect(container.textContent).not.toContain('手动编辑 Skill v4');

    const newHistoryConversation = [...container.querySelectorAll('button')].find(
      (item) => item.title === '使用 v4 新建对话',
    );
    await act(async () => newHistoryConversation?.click());
    expect(onNewConversation).toHaveBeenCalledWith('version-4');
  });

  it('keeps legacy conversations visible without guessing their version binding', async () => {
    const onOpenConversation = vi.fn();
    const legacyConversation = {
      id: 70,
      title: '旧版调试记录',
      updatedAt: '2026-11-08T10:00:00.000Z',
      skillArenaConfig: { right: {} },
    } as never;

    await act(async () => {
      root.render(
        <SkillDebugWorkspace
          versions={[version]}
          currentVersionId="version-5"
          conversations={[legacyConversation]}
          loading={false}
          onOpenConversation={onOpenConversation}
          onNewConversation={vi.fn()}
        />,
      );
    });

    expect(container.textContent).toContain('版本信息缺失');
    expect(container.textContent).toContain('不推断为当前版本');
    expect(container.textContent).toContain('旧版调试记录');
    const legacyButton = [...container.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('旧版调试记录'),
    );
    await act(async () => legacyButton?.click());
    expect(onOpenConversation).toHaveBeenCalledWith('70');
  });

  it('shows a version-scoped empty state without inventing a conversation', async () => {
    await act(async () => {
      root.render(
        <SkillDebugWorkspace
          versions={[version]}
          currentVersionId="version-5"
          conversations={[]}
          loading={false}
          onOpenConversation={vi.fn()}
          onNewConversation={vi.fn()}
        />,
      );
    });
    expect(container.textContent).toContain('此版本还没有调试会话');
  });
});

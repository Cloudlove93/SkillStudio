// @vitest-environment jsdom

import { act } from 'react';
import type { GuidedCreationSession } from '@educlaw/shared';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SkillRepositoryWorkspace,
  type RepositorySkill,
} from './SkillRepositoryWorkspace';
import { WorkspaceInspectorProvider } from './WorkspaceInspectorProvider';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const skills: RepositorySkill[] = [
  {
    key: '1:11', packageId: '1', skillId: '11', name: '函数概念教学',
    description: '用定义、辨析和示例组织高等数学函数概念课。',
    updatedAt: '2026-08-26T08:00:00.000Z',
    latestVersionId: 'version-2', latestVersionNumber: 2,
    currentVersionId: 'version-1', currentVersionNumber: 1,
  },
  {
    key: '1:12', packageId: '1', skillId: '12', name: '分段函数分析',
    description: '围绕区间、边界与图像建立分段函数分析框架。',
    updatedAt: '2026-08-25T08:00:00.000Z',
    latestVersionId: null, latestVersionNumber: null,
    currentVersionId: null, currentVersionNumber: null,
  },
];

const draftSession = {
  id: 'draft-1', display_name: '函数课程教学设计', deleted_at: null,
  status: 'collecting', model: null, documents: [],
  draft: { goal: '组织一节函数概念课' }, field_states: {}, flow_version: 1,
  confirmed_stages: [], next_stage: 'positioning', confirmation: null,
  revision_no: 1, package_id: null, skill_id: null, skill_version_id: null,
  error: null, created_at: '2026-08-25T08:00:00.000Z',
  updated_at: '2026-08-26T08:00:00.000Z', completed_at: null,
} as unknown as GuidedCreationSession;

describe('Skill repository cards', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  async function renderRepository(
    onSelectSkill = vi.fn(),
    sessions: GuidedCreationSession[] = [],
  ) {
    await act(async () => {
      root.render(
        <MemoryRouter>
          <WorkspaceInspectorProvider>
            <SkillRepositoryWorkspace
              skills={skills}
              sessions={sessions}
              search=""
              onSearch={vi.fn()}
              onSelectSkill={onSelectSkill}
              onSelectDraft={vi.fn()}
              onDeleteSkills={vi.fn().mockResolvedValue(undefined)}
              onNew={vi.fn()}
            />
          </WorkspaceInspectorProvider>
        </MemoryRouter>,
      );
    });
    return onSelectSkill;
  }

  it('presents the whole card as a homepage link without status or version badges', async () => {
    const onSelectSkill = await renderRepository();
    const card = container.querySelector<HTMLButtonElement>(
      '[aria-label="进入函数概念教学主页"]',
    );
    expect(card?.textContent).toContain('进入主页');
    expect(card?.textContent).toContain('用定义、辨析和示例组织高等数学函数概念课。');
    expect(card?.textContent).not.toContain('最新版本');
    expect(card?.textContent).not.toContain('已创建');
    expect(card?.closest('article')?.getAttribute('data-latest-version')).toBe('2');
    await act(async () => card?.click());
    expect(onSelectSkill).toHaveBeenCalledWith(skills[0]);
  });

  it('removes per-card action menus without removing repository navigation', async () => {
    await renderRepository();
    expect(container.querySelector('.skill-repository-card-menu')).toBeNull();
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(container.querySelector('[aria-label="进入分段函数分析主页"]')).not.toBeNull();
  });

  it('keeps bulk selection on card click instead of opening the homepage', async () => {
    const onSelectSkill = await renderRepository();
    const manage = [...container.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('批量管理'),
    );
    await act(async () => manage?.click());
    const firstCard = container.querySelector<HTMLButtonElement>(
      '[aria-label="选择函数概念教学"]',
    );
    await act(async () => firstCard?.click());
    expect(firstCard?.getAttribute('aria-pressed')).toBe('true');
    expect(onSelectSkill).not.toHaveBeenCalled();
  });

  it('retains unfinished drafts in their existing tab', async () => {
    await renderRepository(vi.fn(), [draftSession]);
    const draftsTab = [...container.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('未完成草稿'),
    );
    await act(async () => draftsTab?.click());
    expect(container.textContent).toContain('函数课程教学设计');
    expect(container.textContent).toContain('继续完善');
  });
});

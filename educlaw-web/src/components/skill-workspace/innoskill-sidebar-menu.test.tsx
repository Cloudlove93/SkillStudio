// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuidedCreationSession } from '@educlaw/shared';
import { InnoSkillSidebar } from './InnoSkillSidebar';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const skill = {
  key: '7:11',
  packageId: '7',
  skillId: '11',
  name: '底部 Skill',
  description: '用于验证菜单锚点',
  updatedAt: '2026-11-09T00:00:00.000Z',
  latestVersionId: '82',
  latestVersionNumber: 2,
  currentVersionId: '82',
  currentVersionNumber: 2,
};

describe('InnoSkill sidebar menu positioning', () => {
  let container: HTMLDivElement;
  let root: Root;
  let scrollHeightDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    scrollHeightDescriptor = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'scrollHeight',
    );
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get() {
        return (this as HTMLElement).classList.contains('skill-context-menu')
          ? 240
          : 0;
      },
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1200,
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    document.body
      .querySelectorAll('[role="menu"]')
      .forEach((menu) => menu.remove());
    if (scrollHeightDescriptor) {
      Object.defineProperty(
        HTMLElement.prototype,
        'scrollHeight',
        scrollHeightDescriptor,
      );
    }
  });

  it('keeps a bottom Skill menu attached to its trigger and flips it above', async () => {
    await act(async () => {
      root.render(
        <InnoSkillSidebar
          sessions={[]}
          selectedSessionId={null}
          activeSection="my-skills"
          collapsed={false}
          userName="教师"
          isAdmin={false}
          skills={[skill]}
          onToggle={vi.fn()}
          onNavigate={vi.fn()}
          onSelectDraft={vi.fn()}
          onSelectGenerated={vi.fn()}
          onRenameDraft={vi.fn().mockResolvedValue(undefined)}
          onDeleteDraft={vi.fn().mockResolvedValue(undefined)}
          onSelectSkill={vi.fn()}
          onSkillAction={vi.fn()}
          onAdmin={vi.fn()}
          onLogout={vi.fn()}
        />,
      );
    });

    const trigger = container.querySelector<HTMLButtonElement>(
      '[aria-label="底部 Skill 更多操作"]',
    )!;
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      top: 700,
      right: 340,
      bottom: 724,
      left: 316,
      width: 24,
      height: 24,
      x: 316,
      y: 700,
      toJSON: () => ({}),
    });

    await act(async () => trigger.click());

    const menu = document.body.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu.parentElement).toBe(document.body);
    expect(menu.style.top).toBe('456px');
    expect(menu.style.visibility).toBe('visible');
    expect(menu.style.maxHeight).toBe('240px');
  });

  it('separates generated history from the recent debug Skill list', async () => {
    const generated = {
      id: 'generated-1',
      display_name: '分层作业 Skill',
      status: 'completed',
      documents: [],
      draft: {},
      field_states: {},
      confirmation: null,
      revision_no: 1,
      package_id: '7',
      skill_id: '11',
    } as unknown as GuidedCreationSession;
    const onSelectGenerated = vi.fn();
    await act(async () => {
      root.render(
        <InnoSkillSidebar
          sessions={[generated]}
          selectedSessionId={null}
          activeSection="home"
          collapsed={false}
          userName="教师"
          isAdmin={false}
          skills={[skill]}
          onToggle={vi.fn()}
          onNavigate={vi.fn()}
          onSelectDraft={vi.fn()}
          onSelectGenerated={onSelectGenerated}
          onRenameDraft={vi.fn().mockResolvedValue(undefined)}
          onDeleteDraft={vi.fn().mockResolvedValue(undefined)}
          onSelectSkill={vi.fn()}
          onSkillAction={vi.fn()}
          onAdmin={vi.fn()}
          onLogout={vi.fn()}
        />,
      );
    });

    expect(container.textContent).toContain('新建 Skill');
    expect(container.textContent).toContain('最近生成 Skill');
    expect(container.textContent).toContain('最近调试 Skill');
    expect(container.textContent).toContain('分层作业 Skill');
    expect(container.textContent).not.toContain('+ 新建 Skill');
    const generatedButton = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.includes('分层作业 Skill'),
    );
    await act(async () => generatedButton?.click());
    expect(onSelectGenerated).toHaveBeenCalledWith(generated);
  });
});

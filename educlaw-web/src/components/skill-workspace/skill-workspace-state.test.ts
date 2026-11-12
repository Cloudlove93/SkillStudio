import { describe, expect, it } from 'vitest';
import {
  createSkillWorkspaceState,
  skillWorkspaceReducer,
  type SkillPinnedUpdate,
} from './skill-workspace-state';

const comparisonUpdate: SkillPinnedUpdate = {
  id: 'comparison-ready',
  title: '版本对比已完成',
  message: 'v3 在课堂可执行性方面领先 v2。',
  actionLabel: '查看对比摘要',
};

describe('Skill workspace navigation state', () => {
  it('starts on the portal home without a pinned update', () => {
    const state = createSkillWorkspaceState();

    expect(state.activeView).toBe('home');
    expect(state.pinnedUpdate).toBeNull();
  });

  it('navigates independently of supporting inspector content', () => {
    const state = skillWorkspaceReducer(createSkillWorkspaceState(), {
      type: 'navigate',
      view: 'optimize',
    });

    expect(state.activeView).toBe('optimize');
    expect(state.pinnedUpdate).toBeNull();
  });

  it('pins new information without owning presentation state', () => {
    const state = skillWorkspaceReducer(createSkillWorkspaceState(), {
      type: 'publish-update',
      update: comparisonUpdate,
    });

    expect(state.pinnedUpdate).toEqual(comparisonUpdate);
  });

  it('dismisses a pinned update', () => {
    const opened = skillWorkspaceReducer(createSkillWorkspaceState(), {
      type: 'publish-update',
      update: comparisonUpdate,
    });
    const dismissed = skillWorkspaceReducer(opened, { type: 'dismiss-update' });

    expect(dismissed.pinnedUpdate).toBeNull();
  });

  it('supports direct Skill run and Arena destinations', () => {
    const optimizing = skillWorkspaceReducer(createSkillWorkspaceState(), {
      type: 'navigate',
      view: 'optimize',
    });
    const running = skillWorkspaceReducer(optimizing, {
      type: 'navigate',
      view: 'run',
    });
    const arena = skillWorkspaceReducer(running, {
      type: 'navigate',
      view: 'arena',
    });

    expect(running.activeView).toBe('run');
    expect(running.pinnedUpdate).toBeNull();
    expect(arena.activeView).toBe('arena');
  });

  it('maps legacy Test navigation to the unified Use workspace', () => {
    expect(createSkillWorkspaceState('test').activeView).toBe('run');
    const state = skillWorkspaceReducer(createSkillWorkspaceState(), {
      type: 'navigate',
      view: 'test',
    });
    expect(state.activeView).toBe('run');
  });

  it('supports the Skill management settings surface', () => {
    const state = skillWorkspaceReducer(createSkillWorkspaceState('overview'), {
      type: 'navigate',
      view: 'settings',
    });
    expect(state.activeView).toBe('settings');
    expect(state.pinnedUpdate).toBeNull();
  });

  it('supports the version-scoped debug sessions surface', () => {
    const state = skillWorkspaceReducer(createSkillWorkspaceState('overview'), {
      type: 'navigate',
      view: 'debug',
    });
    expect(state.activeView).toBe('debug');
    expect(state.pinnedUpdate).toBeNull();
  });
});

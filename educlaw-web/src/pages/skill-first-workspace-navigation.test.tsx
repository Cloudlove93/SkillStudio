// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  adaptiveCreationCapability: vi.fn(async () => ({ enabled: false })),
  listRepositorySkills: vi.fn(),
  listGuidedCreations: vi.fn(),
  getGuidedCreationDetail: vi.fn(),
  listThreadPage: vi.fn(),
  listSkillVersions: vi.fn(),
  recoverArenaRun: vi.fn(),
  getArenaThreadDetail: vi.fn(),
  rollbackSkillVersion: vi.fn(),
  discardSkillVersion: vi.fn(),
  undiscardSkillVersion: vi.fn(),
  createArenaThread: vi.fn(),
  diagnosePackage: vi.fn(),
  renameArenaThread: vi.fn(),
  chatOptimize: vi.fn(),
  applyInteractiveChanges: vi.fn(),
  generatePackageStream: vi.fn(),
}));
vi.mock('../api/lite-api', () => ({ liteApi: api }));
vi.mock('../stores/auth', () => ({
  useAuthStore: (select: (state: object) => unknown) =>
    select({
      token: 'test-token',
      user: { id: 'owner', username: 'owner' },
      logout: () => {},
    }),
}));
import SkillFirstWorkspace from './SkillFirstWorkspace';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const threads = [91, 92].map((id) => ({
  id,
  packageId: 7,
  title: `Conversation ${id}`,
  arenaKind: 'skill_arena',
  createdAt: '2026-10-16T00:00:00Z',
  updatedAt: `2026-10-16T0${id === 92 ? '2' : '1'}:00:00Z`,
  skillArenaConfig: {
    surface: 'run',
    left: { skillId: '11', skillVersionId: '1' },
    right: { skillId: '11', skillVersionId: '1' },
  },
}));
const version = {
  id: '1',
  skillId: '11',
  packageId: '7',
  versionNumber: 1,
  createdInPackageVersionId: '10',
  status: 'active',
  source: 'manual',
  skill: {
    id: 's',
    dirName: 's',
    name: 'Fixture',
    description: '',
    skillMd: 'Fixture',
  },
  createdAt: '2026-10-16T00:00:00Z',
};
const unfinishedGuidedDraft = {
  id: 'guided-draft-1',
  display_name: '课堂教学设计',
  deleted_at: null,
  status: 'ready_for_confirmation',
  model: null,
  documents: [],
  draft: {},
  field_states: {},
  education_draft: {
    educational_goal: {
      content: '创建课堂教学设计 Skill',
      evidence: [{ source: 'user_explicit' }],
    },
  },
  flow_version: 3,
  confirmed_stages: [],
  next_stage: null,
  completed_steps: ['intent_context'],
  current_step: 'teacher_experience',
  confirmation: {
    title: '确认内容',
    sections: [
      {
        key: 'educational_goal',
        title: '教育目标',
        content: '创建课堂教学设计 Skill',
      },
    ],
  },
  revision_no: 3,
  package_id: null,
  skill_id: null,
  skill_version_id: null,
  error: null,
  created_at: '2026-10-16T00:00:00Z',
  updated_at: '2026-10-16T00:00:00Z',
  completed_at: null,
  messages: [],
};
const completedGuidedCreation = {
  ...unfinishedGuidedDraft,
  id: 'generated-1',
  display_name: 'Fixture',
  status: 'completed',
  package_id: '7',
  skill_id: '11',
  skill_version_id: '1',
  completed_at: '2026-10-16T01:00:00Z',
  updated_at: '2026-10-16T01:00:00Z',
};
let root: Root;
let container: HTMLDivElement;
function RouteEvidence() {
  return <output data-route>{useLocation().search}</output>;
}
function button(label: string) {
  return [...container.querySelectorAll('button')].find(
    (item) =>
      item.textContent?.replace(/\s+/g, '') === label.replace(/\s+/g, ''),
  );
}
function navButton(label: string) {
  return [
    ...container.querySelectorAll<HTMLButtonElement>('.isk-nav-button'),
  ].find(
    (item) =>
      item.textContent?.replace(/\s+/g, '') === label.replace(/\s+/g, ''),
  );
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, resolve, reject };
}
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  localStorage.setItem('educlaw:workspace-skills', JSON.stringify(['7:11']));
  api.listRepositorySkills.mockResolvedValue({
    items: [
      {
        id: '11',
        packageId: '7',
        name: 'Fixture',
        description: '',
        updatedAt: '2026-10-16T00:00:00Z',
      },
    ],
    nextCursor: null,
  });
  api.listGuidedCreations.mockResolvedValue({ items: [] });
  api.getGuidedCreationDetail.mockResolvedValue(unfinishedGuidedDraft);
  api.listThreadPage.mockResolvedValue({ items: threads, nextCursor: null });
  api.listSkillVersions.mockResolvedValue({
    items: [version],
    currentVersionId: '1',
    currentPackageVersionId: '99',
    nextCursor: null,
  });
  api.getArenaThreadDetail.mockImplementation(
    async (_token, _packageId, id) => ({
      thread: threads.find((t) => String(t.id) === id),
      messages: [],
      answerOptimizations: [],
    }),
  );
  api.recoverArenaRun.mockImplementation(async (_token, id) => ({
    run: null,
    detail: {
      thread: threads.find((t) => String(t.id) === id),
      messages: [],
      answerOptimizations: [],
    },
  }));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

function draftButton() {
  return container.querySelector<HTMLButtonElement>('.skill-session-item');
}

async function configureUnfinishedDraft() {
  api.listGuidedCreations.mockResolvedValue({
    items: [unfinishedGuidedDraft],
  });
  api.getGuidedCreationDetail.mockResolvedValue(unfinishedGuidedDraft);
  await Promise.all([
    import('../components/skill-workspace/GuidedSkillCreationPanel'),
    import('../components/skill-workspace/SkillInspectorContent'),
  ]);
}

it('keeps material extraction selected and carries its file and text into document generation', async () => {
  const pendingHistoryRefresh = deferred<{ items: never[] }>();
  api.generatePackageStream.mockImplementation(
    async (
      _token: string,
      _instruction: string,
      _model: undefined,
      _documents: unknown[],
      onEvent: (event: {
        event: string;
        data: Record<string, unknown>;
      }) => void,
    ) => {
      onEvent({
        event: 'done',
        data: { id: 'generated-package', name: '课堂观察 Skill' },
      });
      onEvent({ event: 'stream_end', data: { ok: true } });
    },
  );
  await import('../components/skill-workspace/DocumentSkillCreationPanel');
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(() => {
    expect(
      container.querySelector<HTMLButtonElement>(
        'button[aria-label="选择材料提炼"]',
      ),
    ).not.toBeNull();
  });
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('button[aria-label="选择材料提炼"]')!
      .click(),
  );
  await act(async () =>
    document
      .querySelector<HTMLButtonElement>('button[aria-label="关闭操作提示"]')!
      .click(),
  );

  const file = Object.assign(
    new File(['完整的课堂观察和教学改进建议'], '课堂观察.md', {
      type: 'text/markdown',
    }),
    { text: async () => '完整的课堂观察和教学改进建议' },
  );
  const fileInput =
    container.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(fileInput, 'files', {
    configurable: true,
    value: [file],
  });
  await act(async () =>
    fileInput.dispatchEvent(new Event('change', { bubbles: true })),
  );

  await vi.waitFor(() => {
    expect(container.textContent).toContain('课堂观察.md');
    expect(container.textContent).toContain('材料提炼 · 已选方式');
  });
  const homeInput = container.querySelector<HTMLTextAreaElement>(
    'textarea[name="skill-creation-home-message"]',
  )!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )!.set!.call(homeInput, '重点提炼分层提问步骤');
    homeInput.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('button[aria-label="开始材料提炼"]')!
      .click(),
  );

  await vi.waitFor(() => {
    expect(container.textContent).toContain('上传文档，生成教育 Skill');
    expect(container.textContent).toContain('课堂观察.md');
    expect(
      container.querySelector<HTMLTextAreaElement>(
        'textarea[name="document-generation-instruction"]',
      )?.value,
    ).toBe('重点提炼分层提问步骤');
  });

  api.listGuidedCreations.mockImplementationOnce(
    () => pendingHistoryRefresh.promise,
  );
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('.skill-primary-button')!
      .click(),
  );

  await vi.waitFor(() => {
    const params = new URLSearchParams(
      container.querySelector('[data-route]')!.textContent!,
    );
    expect(params.get('view')).toBe('repository');
  });
  expect(api.generatePackageStream).toHaveBeenCalledOnce();
  expect(api.generatePackageStream.mock.calls[0]?.[1]).toBe(
    '重点提炼分层提问步骤',
  );
  expect(api.generatePackageStream.mock.calls[0]?.[3]).toEqual([
    { name: '课堂观察.md', content: '完整的课堂观察和教学改进建议' },
  ]);
});

it.each(['/?view=create', '/?view=run&skill=7%3A11&conversation=91'])(
  'resumes an unfinished guided draft with one click from %s',
  async (initialEntry) => {
    await configureUnfinishedDraft();
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={[initialEntry]}>
          <SkillFirstWorkspace />
          <RouteEvidence />
        </MemoryRouter>,
      ),
    );

    await vi.waitFor(async () => {
      await act(async () => {});
      expect(draftButton()).not.toBeNull();
    });

    await act(async () => draftButton()!.click());

    await vi.waitFor(async () => {
      await act(async () => {});
      expect(api.getGuidedCreationDetail).toHaveBeenCalledWith('test-token', {
        session_id: unfinishedGuidedDraft.id,
      });
      expect(container.textContent).toContain('确认这个 Skill 的工作方式');
      const params = new URLSearchParams(
        container.querySelector('[data-route]')!.textContent!,
      );
      expect(params.get('view')).toBe('create');
    });
  },
);

it('resumes an unfinished guided draft after switching to another Skill conversation', async () => {
  await configureUnfinishedDraft();
  await Promise.all([
    import('../components/skill-workspace/SkillDetailWorkspace'),
    import('../components/skill-workspace/SkillVersionWorkspace'),
    import('../components/skill-workspace/SkillRunWorkspace'),
  ]);
  await act(async () =>
    root.render(
      <MemoryRouter
        initialEntries={['/?view=run&skill=7%3A11&conversation=91']}
      >
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(async () => {
    await act(async () => {});
    expect(button('使用 Conversation 92')).toBeDefined();
    expect(draftButton()).not.toBeNull();
  });

  await act(async () => button('使用 Conversation 92')!.click());
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(
      new URLSearchParams(
        container.querySelector('[data-route]')!.textContent!,
      ).get('conversation'),
    ).toBe('92');
  });

  await act(async () => draftButton()!.click());
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.textContent).toContain('确认这个 Skill 的工作方式');
    expect(
      new URLSearchParams(
        container.querySelector('[data-route]')!.textContent!,
      ).get('view'),
    ).toBe('create');
  });
});

it('resumes an unfinished guided draft after entering a Skill conversation from the home view', async () => {
  await configureUnfinishedDraft();
  await Promise.all([
    import('../components/skill-workspace/SkillDetailWorkspace'),
    import('../components/skill-workspace/SkillVersionWorkspace'),
    import('../components/skill-workspace/SkillRunWorkspace'),
  ]);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=create']}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(async () => {
    await act(async () => {});
    expect(button('Fixture')).toBeDefined();
    expect(draftButton()).not.toBeNull();
  });

  await act(async () => button('Fixture')!.click());
  await vi.waitFor(async () => {
    await act(async () => {});
    const params = new URLSearchParams(
      container.querySelector('[data-route]')!.textContent!,
    );
    expect(params.get('view')).toBe('run');
    expect(params.get('conversation')).toBe('92');
    expect(container.textContent).toContain('Conversation 92');
  });

  await act(async () => draftButton()!.click());
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.textContent).toContain('确认这个 Skill 的工作方式');
    expect(
      new URLSearchParams(
        container.querySelector('[data-route]')!.textContent!,
      ).get('view'),
    ).toBe('create');
  });
});

it('restores the debug session workspace from the URL instead of falling back to overview', async () => {
  await import('../components/skill-workspace/SkillDetailWorkspace');
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=debug&skill=7%3A11']}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.querySelector('.skill-debug-page')).not.toBeNull();
    expect(container.textContent).toContain('Conversation 92');
    expect(
      new URLSearchParams(
        container.querySelector('[data-route]')!.textContent!,
      ).get('view'),
    ).toBe('debug');
  });
});

it('renders a real conversation outside the Skill home shell and returns deterministically to debug history', async () => {
  await Promise.all([
    import('../components/skill-workspace/SkillDetailWorkspace'),
    import('../components/skill-workspace/SkillRunWorkspace'),
  ]);
  await act(async () =>
    root.render(
      <MemoryRouter
        initialEntries={['/?view=run&skill=7%3A11&conversation=92']}
      >
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.querySelector('.skill-debug-run-page')).not.toBeNull();
    expect(container.querySelector('.skill-home-shell')).toBeNull();
    expect(button('返回调试会话')).toBeDefined();
    expect(
      new URLSearchParams(
        container.querySelector('[data-route]')!.textContent!,
      ).get('conversation'),
    ).toBe('92');
  });
  expect(navButton('我的 Skill')?.classList.contains('is-active')).toBe(false);

  await act(async () => button('返回调试会话')!.click());
  await vi.waitFor(async () => {
    await act(async () => {});
    const params = new URLSearchParams(
      container.querySelector('[data-route]')!.textContent!,
    );
    expect(params.get('view')).toBe('debug');
    expect(params.has('conversation')).toBe(false);
    expect(container.querySelector('.skill-home-shell')).not.toBeNull();
    expect(container.textContent).toContain('Conversation 92');
  });
});

it('opens the most recently updated conversation bound to the current version from quick debug', async () => {
  await Promise.all([
    import('../components/skill-workspace/SkillDetailWorkspace'),
    import('../components/skill-workspace/SkillRunWorkspace'),
  ]);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=overview&skill=7%3A11']}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(() => expect(button('调试 Skill')).toBeDefined());
  await act(async () => button('调试 Skill')!.click());

  await vi.waitFor(() => {
    const params = new URLSearchParams(
      container.querySelector('[data-route]')!.textContent!,
    );
    expect(params.get('view')).toBe('run');
    expect(params.get('conversation')).toBe('92');
  });
});

it('opens the latest conversation and uniquely highlights a clicked recent debug Skill', async () => {
  await import('../components/skill-workspace/SkillRunWorkspace');
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=home']}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(() =>
    expect(
      container.querySelector<HTMLButtonElement>(
        '.is-debug-history .isk-sidebar-skill-main',
      ),
    ).not.toBeNull(),
  );
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>(
        '.is-debug-history .isk-sidebar-skill-main',
      )!
      .click(),
  );

  await vi.waitFor(async () => {
    await act(async () => {});
    const params = new URLSearchParams(
      container.querySelector('[data-route]')!.textContent!,
    );
    expect(params.get('view')).toBe('run');
    expect(params.get('conversation')).toBe('92');
  });

  const activeRows = container.querySelectorAll('.isk-sidebar-skill.is-active');
  expect(activeRows).toHaveLength(1);
  expect(activeRows[0]?.closest('.is-debug-history')).not.toBeNull();
  expect(activeRows[0]?.classList.contains('is-expanded')).toBe(true);
  expect(activeRows[0]?.nextElementSibling?.className).toContain(
    'isk-sidebar-current-skill',
  );
  expect(navButton('新建 Skill')?.classList.contains('is-active')).toBe(false);
  expect(navButton('我的 Skill')?.classList.contains('is-active')).toBe(false);
});

it('opens and expands a recent debug Skill before its conversations finish loading', async () => {
  const pending = deferred<{ items: typeof threads; nextCursor: null }>();
  api.listThreadPage.mockReturnValue(pending.promise);
  await Promise.all([
    import('../components/skill-workspace/SkillDetailWorkspace'),
    import('../components/skill-workspace/SkillRunWorkspace'),
  ]);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=home']}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(() =>
    expect(
      container.querySelector<HTMLButtonElement>(
        '.is-debug-history .isk-sidebar-skill-main',
      ),
    ).not.toBeNull(),
  );
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>(
        '.is-debug-history .isk-sidebar-skill-main',
      )!
      .click(),
  );

  await vi.waitFor(() => {
    const params = new URLSearchParams(
      container.querySelector('[data-route]')!.textContent!,
    );
    expect(params.get('view')).toBe('debug');
    expect(params.get('skill')).toBe('7:11');
    expect(
      container.querySelector('.isk-sidebar-current-skill'),
    ).not.toBeNull();
    expect(container.querySelector('.skill-debug-page')).not.toBeNull();
  });

  await act(async () => pending.resolve({ items: threads, nextCursor: null }));
  await vi.waitFor(() => {
    const params = new URLSearchParams(
      container.querySelector('[data-route]')!.textContent!,
    );
    expect(params.get('view')).toBe('run');
    expect(params.get('conversation')).toBe('92');
  });
});

it('keeps the clicked recent debug Skill open when conversation loading fails', async () => {
  api.listThreadPage.mockRejectedValue(new Error('对话列表暂时不可用'));
  await import('../components/skill-workspace/SkillDetailWorkspace');
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=home']}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(() =>
    expect(
      container.querySelector<HTMLButtonElement>(
        '.is-debug-history .isk-sidebar-skill-main',
      ),
    ).not.toBeNull(),
  );
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>(
        '.is-debug-history .isk-sidebar-skill-main',
      )!
      .click(),
  );

  await vi.waitFor(() => {
    const params = new URLSearchParams(
      container.querySelector('[data-route]')!.textContent!,
    );
    expect(params.get('view')).toBe('debug');
    expect(params.get('skill')).toBe('7:11');
    expect(
      container.querySelector('.isk-sidebar-current-skill'),
    ).not.toBeNull();
    expect(container.querySelector('.skill-debug-page')).not.toBeNull();
  });
});

it('keeps only the generated Skill highlighted after continuing optimization', async () => {
  api.listGuidedCreations.mockResolvedValue({
    items: [completedGuidedCreation],
  });
  api.getGuidedCreationDetail.mockResolvedValue(completedGuidedCreation);
  api.createArenaThread.mockResolvedValue({ id: 93 });
  api.diagnosePackage.mockResolvedValue({
    issues: [],
    session: { id: 'session-1' },
  });
  await Promise.all([
    import('../components/skill-workspace/SkillGenerationHistoryPanel'),
    import('../components/skill-workspace/SkillOptimizeWorkspace'),
  ]);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=home']}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(() =>
    expect(
      container.querySelector<HTMLButtonElement>(
        '.is-generated-history .isk-sidebar-skill-main',
      ),
    ).not.toBeNull(),
  );
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>(
        '.is-generated-history .isk-sidebar-skill-main',
      )!
      .click(),
  );
  await vi.waitFor(() =>
    expect(
      container.querySelector<HTMLButtonElement>(
        '.skill-generation-history-continue-button',
      ),
    ).not.toBeNull(),
  );
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>(
        '.skill-generation-history-continue-button',
      )!
      .click(),
  );

  await vi.waitFor(() => {
    const params = new URLSearchParams(
      container.querySelector('[data-route]')!.textContent!,
    );
    expect(params.get('view')).toBe('optimize');
  });
  const activeRows = container.querySelectorAll('.isk-sidebar-skill.is-active');
  expect(activeRows).toHaveLength(1);
  expect(activeRows[0]?.closest('.is-generated-history')).not.toBeNull();
  expect(
    container.querySelector('.is-debug-history .isk-sidebar-skill.is-active'),
  ).toBeNull();
  expect(navButton('新建 Skill')?.classList.contains('is-active')).toBe(false);
  expect(navButton('我的 Skill')?.classList.contains('is-active')).toBe(false);
});

it('starts a current-version draft when quick debug has no existing conversation', async () => {
  api.listThreadPage.mockResolvedValue({ items: [], nextCursor: null });
  await Promise.all([
    import('../components/skill-workspace/SkillDetailWorkspace'),
    import('../components/skill-workspace/SkillRunWorkspace'),
  ]);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=overview&skill=7%3A11']}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(() => expect(button('调试 Skill')).toBeDefined());
  await act(async () => button('调试 Skill')!.click());

  await vi.waitFor(() => {
    const params = new URLSearchParams(
      container.querySelector('[data-route]')!.textContent!,
    );
    expect(params.get('view')).toBe('run');
    expect(params.get('conversation')).toBeNull();
    expect(
      container.querySelector<HTMLSelectElement>('.skill-version-picker select')
        ?.value,
    ).toBe('1');
  });
});

it('resumes an unfinished guided draft after opening the Skill repository', async () => {
  await configureUnfinishedDraft();
  await import('../components/skill-workspace/SkillRepositoryWorkspace');
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=create']}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(async () => {
    await act(async () => {});
    expect(button('我的 Skill')).toBeDefined();
  });
  await act(async () => button('我的 Skill')!.click());
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(
      new URLSearchParams(
        container.querySelector('[data-route]')!.textContent!,
      ).get('view'),
    ).toBe('my-skills');
    expect(draftButton()).not.toBeNull();
  });

  await act(async () => draftButton()!.click());
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.textContent).toContain('确认这个 Skill 的工作方式');
    expect(
      new URLSearchParams(
        container.querySelector('[data-route]')!.textContent!,
      ).get('view'),
    ).toBe('create');
  });
});

it('opens the repository card homepage at the current version while version management stays list-only', async () => {
  const newerVersion = {
    ...version,
    id: '2',
    versionNumber: 2,
    skill: { ...version.skill, skillMd: 'newer but not current' },
  };
  api.listRepositorySkills.mockResolvedValue({
    items: [
      {
        id: '11',
        packageId: '7',
        name: 'Fixture',
        description: 'Repository fixture',
        updatedAt: '2026-10-17T00:00:00Z',
        latestVersionId: '2',
        latestVersionNumber: 2,
        currentVersionId: '1',
        currentVersionNumber: 1,
      },
    ],
    nextCursor: null,
  });
  api.listSkillVersions.mockResolvedValue({
    items: [newerVersion, version],
    currentVersionId: '1',
    currentPackageVersionId: '99',
    nextCursor: null,
  });
  await Promise.all([
    import('../components/skill-workspace/SkillRepositoryWorkspace'),
    import('../components/skill-workspace/SkillDetailWorkspace'),
    import('../components/skill-workspace/SkillVersionWorkspace'),
  ]);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=repository']}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(async () => {
    await act(async () => {});
    expect(
      container.querySelector<HTMLButtonElement>(
        '[aria-label="进入Fixture主页"]',
      ),
    ).not.toBeNull();
  });
  await act(async () => {
    container
      .querySelector<HTMLButtonElement>('[aria-label="进入Fixture主页"]')
      ?.click();
  });

  await vi.waitFor(async () => {
    await act(async () => {});
    const params = new URLSearchParams(
      container.querySelector('[data-route]')!.textContent!,
    );
    expect(params.get('view')).toBe('overview');
    expect(container.textContent).toContain('当前使用 v1');
    expect(container.textContent).toContain('Fixture');
    expect(container.textContent).not.toContain('newer but not current');
  });

  await act(async () => button('版本管理')?.click());
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(
      new URLSearchParams(
        container.querySelector('[data-route]')!.textContent!,
      ).get('view'),
    ).toBe('versions');
  });
  expect(document.body.querySelector('[role="dialog"]')).toBeNull();
});

it.each(['run', 'test'] as const)(
  'opens a %s conversation from versions without stale synchronization restoring the previous view and inspector',
  async (surface) => {
    threads[1].skillArenaConfig.surface = surface;
    const selectedLabel = `使用 Conversation 92`;
    await Promise.all([
      import('../components/skill-workspace/SkillDetailWorkspace'),
      import('../components/skill-workspace/SkillVersionWorkspace'),
      import('../components/skill-workspace/SkillRunWorkspace'),
    ]);
    await act(async () =>
      root.render(
        <MemoryRouter
          initialEntries={[
            '/?view=versions&skill=7%3A11&conversation=91&inspector=guided%3Asummary',
          ]}
        >
          <SkillFirstWorkspace />
          <RouteEvidence />
        </MemoryRouter>,
      ),
    );
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(button('使用与调试')).toBeDefined();
    });
    await act(async () => button('使用与调试')!.click());
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(button(selectedLabel)).toBeDefined();
    });
    await act(async () => button(selectedLabel)!.click());
    await vi.waitFor(async () => {
      await act(async () => {});
      const params = new URLSearchParams(
        container.querySelector('[data-route]')!.textContent!,
      );
      expect(params.get('view')).toBe('run');
      expect(params.get('conversation')).toBe('92');
      expect(params.has('inspector')).toBe(false);
      expect(
        container.querySelector('textarea[aria-label="输入 Skill 使用任务"]'),
      ).not.toBeNull();
    });
  },
);

it('refreshes the repository summary after saving through the actual optimization workspace', async () => {
  let head = 1;
  api.listRepositorySkills.mockImplementation(async () => ({
    items: [
      {
        id: '11',
        packageId: '7',
        name: 'Fixture',
        updatedAt: version.createdAt,
        latestVersionId: String(head),
        latestVersionNumber: head,
      },
    ],
    nextCursor: null,
  }));
  api.listSkillVersions.mockImplementation(async () => ({
    items: [{ ...version, id: String(head), versionNumber: head }],
    currentVersionId: String(head),
    currentPackageVersionId: '99',
    nextCursor: null,
  }));
  api.createArenaThread.mockResolvedValue({ id: 93 });
  api.diagnosePackage.mockResolvedValue({
    issues: [],
    session: { id: 'session-1' },
  });
  api.renameArenaThread.mockResolvedValue({ id: 93 });
  api.chatOptimize.mockResolvedValue({
    reply: '',
    newAdoptions: [
      {
        id: 'change',
        target: 'skill',
        targetId: 's',
        targetName: 'Fixture',
        original: 'Fixture',
        modified: 'Updated',
        reason: '补充可执行的处理步骤',
      },
    ],
  });
  api.applyInteractiveChanges.mockImplementation(async () => {
    head = 2;
    return { versionNumber: 2 };
  });
  await Promise.all([
    import('../components/skill-workspace/SkillOptimizeWorkspace'),
    import('../components/skill-workspace/SkillRepositoryWorkspace'),
  ]);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=optimize&skill=7%3A11']}>
        <SkillFirstWorkspace />
      </MemoryRouter>,
    ),
  );
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.textContent).toContain('我已读取当前 v1');
  });
  const input = container.querySelector<HTMLTextAreaElement>(
    '.skill-optimize-workspace textarea',
  )!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )!.set!.call(input, '更新示例');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>(
        '.skill-optimize-workspace .skill-test-composer button',
      )!
      .click(),
  );
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(button('查看本次改动')).not.toBeUndefined();
    expect(container.textContent).toContain('修改草稿已生成');
    expect(
      [...container.querySelectorAll('.skill-assistant-message')].some(
        (message) => !message.textContent?.trim(),
      ),
    ).toBe(false);
  });
  await act(async () => button('查看本次改动')!.click());
  expect(container.textContent).toContain('本次修改内容');
  expect(container.textContent).toContain('原始版本 v1');
  expect(container.textContent).toContain('待保存草稿 · 尚无正式版本号');
  expect(container.textContent).toContain('补充可执行的处理步骤');
  expect(container.textContent).toContain('Updated');
  expect(api.applyInteractiveChanges).not.toHaveBeenCalled();
  await act(async () => button('保存为新版本')!.click());
  expect(api.applyInteractiveChanges.mock.calls[0]?.[3]?.[0]?.modified).toBe(
    'Updated',
  );
  await act(async () => button('我的 Skill')!.click());
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(
      container.querySelector('.skill-repository-card-version')?.textContent,
    ).toBe('最新版本 v2');
  });
}, 20000);

it('leaves the optimize loading state after failure and can retry safely', async () => {
  api.createArenaThread.mockResolvedValue({ id: 93 });
  api.diagnosePackage
    .mockRejectedValueOnce(new Error('分析服务暂时不可用'))
    .mockResolvedValueOnce({
      issues: [],
      session: { id: 'session-1' },
    });
  await import('../components/skill-workspace/SkillOptimizeWorkspace');

  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=optimize&skill=7%3A11']}>
        <SkillFirstWorkspace />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.textContent).toContain('分析服务暂时不可用');
    expect(container.textContent).not.toContain('正在分析这个 Skill');
    expect(button('重新分析')).not.toBeUndefined();
  });
  expect(navButton('我的 Skill')?.classList.contains('is-active')).toBe(false);

  await act(async () => button('重新分析')!.click());
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.textContent).toContain('我已读取当前 v1');
  });
  expect(navButton('我的 Skill')?.classList.contains('is-active')).toBe(false);
  expect(api.createArenaThread).toHaveBeenCalledTimes(1);
  expect(api.diagnosePackage).toHaveBeenCalledTimes(2);
  expect(api.createArenaThread.mock.calls[0]?.[3]).toBeInstanceOf(AbortSignal);
  expect(api.diagnosePackage.mock.calls[0]?.[5]).toBeInstanceOf(AbortSignal);
});

it('does not mark My Skill active while an optimization workspace is loading', async () => {
  api.createArenaThread.mockResolvedValue({ id: 93 });
  api.diagnosePackage.mockImplementation(() => new Promise(() => {}));
  await import('../components/skill-workspace/SkillOptimizeWorkspace');

  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=optimize&skill=7%3A11']}>
        <SkillFirstWorkspace />
      </MemoryRouter>,
    ),
  );

  await vi.waitFor(async () => {
    await act(async () => {});
    expect(container.textContent).toContain('正在分析这个 Skill');
  });
  expect(navButton('我的 Skill')?.classList.contains('is-active')).toBe(false);
});

it('keeps the newest repository summary when refresh responses arrive out of order', async () => {
  const item = (n: number) => ({
    id: '11',
    packageId: '7',
    name: 'Fixture',
    updatedAt: version.createdAt,
    latestVersionId: String(n),
    latestVersionNumber: n,
  });
  let finishOld!: (value: unknown) => void;
  api.listRepositorySkills
    .mockResolvedValueOnce({ items: [item(1)], nextCursor: null })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    )
    .mockResolvedValue({ items: [item(3)], nextCursor: null });
  await Promise.all([
    import('../components/skill-workspace/SkillVersionWorkspace'),
    import('../components/skill-workspace/SkillRepositoryWorkspace'),
  ]);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/?view=versions&skill=7%3A11']}>
        <SkillFirstWorkspace />
      </MemoryRouter>,
    ),
  );
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(button('刷新版本')).toBeDefined();
  });
  await act(async () => button('刷新版本')!.click());
  await act(async () => button('刷新版本')!.click());
  await act(async () => button('我的 Skill')!.click());
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(
      container.querySelector('.skill-repository-card-version')?.textContent,
    ).toBe('最新版本 v3');
  });
  await act(async () => finishOld({ items: [item(2)], nextCursor: null }));
  expect(
    container.querySelector('.skill-repository-card-version')?.textContent,
  ).toBe('最新版本 v3');
}, 20000);

it.each(['rollback', 'discard', 'restore'] as const)(
  'refreshes the actual repository card after %s without a browser reload',
  async (action) => {
    let latest = action === 'restore' ? 2 : 3;
    let discarded = action === 'restore';
    let current = action === 'rollback' ? 3 : 2;
    const repositoryItem = () => ({
      id: '11',
      packageId: '7',
      name: 'Fixture',
      description: '',
      updatedAt: '2026-10-16T00:00:00Z',
      latestVersionId: String(latest),
      latestVersionNumber: latest,
      currentVersionId: String(current),
      currentVersionNumber: current,
    });
    api.listRepositorySkills.mockImplementation(async () => ({
      items: [repositoryItem()],
      nextCursor: null,
    }));
    api.listSkillVersions.mockImplementation(async () => ({
      items: [3, 2, 1].map((n) => ({
        ...version,
        id: String(n),
        versionNumber: n,
        status: n === 3 && discarded ? 'discarded' : 'active',
      })),
      currentVersionId: String(current),
      currentPackageVersionId: '99',
      nextCursor: null,
    }));
    api.rollbackSkillVersion.mockImplementation(async () => {
      latest = 4;
      current = 4;
      return {};
    });
    api.discardSkillVersion.mockImplementation(async () => {
      discarded = true;
      latest = 2;
      return {};
    });
    api.undiscardSkillVersion.mockImplementation(async () => {
      discarded = false;
      latest = 3;
      return {};
    });
    await Promise.all([
      import('../components/skill-workspace/SkillDetailWorkspace'),
      import('../components/skill-workspace/SkillVersionWorkspace'),
      import('../components/skill-workspace/SkillRepositoryWorkspace'),
    ]);
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={['/?view=versions&skill=7%3A11']}>
          <SkillFirstWorkspace />
        </MemoryRouter>,
      ),
    );
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(
        container.querySelectorAll('.skill-version-row').length,
      ).toBeGreaterThan(0);
    });
    if (action === 'restore')
      await act(async () =>
        container
          .querySelector<HTMLInputElement>(
            '[name="include-discarded-versions"]',
          )!
          .click(),
      );
    const target = [...container.querySelectorAll('.skill-version-row')].find(
      (row) =>
        row.querySelector('.skill-version-identity > span')?.textContent ===
        (action === 'rollback' ? 'v1' : 'v3'),
    )!;
    const label =
      action === 'rollback' ? '回退' : action === 'discard' ? '废弃' : '恢复';
    await act(async () =>
      [...target.querySelectorAll('button')]
        .find((b) => b.textContent?.trim() === label)!
        .click(),
    );
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(
          '.skill-version-confirm .skill-primary-button',
        )!
        .click(),
    );
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.querySelector('.skill-version-confirm')).toBeNull();
    });
    await act(async () => button('我的 Skill')!.click());
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(
        container.querySelector('.skill-repository-card-version')?.textContent,
      ).toBe(`最新版本 v${latest}`);
    });
  },
  20000,
);

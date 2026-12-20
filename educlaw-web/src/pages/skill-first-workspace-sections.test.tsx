// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  adaptiveCreationCapability: vi.fn(async () => ({ enabled: false })),
  startAdaptiveCreation: vi.fn(),
  startGuidedAdaptiveCreation: vi.fn(),
  adaptiveCreationSession: vi.fn(),
  summarizeGuidedCreationStream: vi.fn(),
  changeAdaptiveCreation: vi.fn(),
  adaptiveCreationArtifacts: vi.fn(),
  listRepositorySkills: vi.fn(),
  listGuidedCreations: vi.fn(),
  getGuidedCreationDetail: vi.fn(),
  listThreadPage: vi.fn(),
  listSkillVersions: vi.fn(),
  recoverArenaRun: vi.fn(),
  getArenaThreadDetail: vi.fn(),
  createArenaThread: vi.fn(),
}));
const agents = vi.hoisted(() => ({
  list: vi.fn(async (): Promise<Array<{ id: string; name: string }>> => []),
  listConversations: vi.fn(
    async (): Promise<
      Array<{
        id: number;
        packageId: number;
        title: string;
        arenaKind: string;
        createdAt: string;
        updatedAt: string;
        skillArenaConfig: null;
      }>
    > => [],
  ),
}));
vi.mock('../api/agents', () => ({ agentsApi: agents }));
vi.mock('../api/lite-api', () => ({ liteApi: api }));
vi.mock('../stores/auth', () => ({
  useAuthStore: (select: (state: object) => unknown) =>
    select({
      token: 'test-token',
      user: { id: 'owner', username: 'owner' },
      logout: () => {},
    }),
}));
vi.mock('../components/agent-workspace/AgentWorkspacePanel', () => ({
  AgentWorkspacePanel: () => <div data-probe="agent-panel">Agent 工作区</div>,
}));
vi.mock('./WorkflowLibrary', () => ({
  default: ({ onCreate }: { onCreate: () => void }) => (
    <div data-probe="workflow-library">
      <button type="button" onClick={onCreate}>
        新建工作流
      </button>
    </div>
  ),
}));
vi.mock('./WorkflowDemo', () => ({
  default: ({ onOpenLibrary }: { onOpenLibrary?: () => void }) => (
    <div data-probe="workflow-editor">
      <button type="button" onClick={onOpenLibrary}>
        工作流库
      </button>
    </div>
  ),
}));
vi.mock('../components/skill-workspace/SkillDetailWorkspace', () => ({
  SkillDetailWorkspace: () => <div data-probe="skill-detail">Skill 详情</div>,
}));
import SkillFirstWorkspace from './SkillFirstWorkspace';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;

function RouteEvidence() {
  return <output data-route>{useLocation().search}</output>;
}

function routeSearch() {
  return container.querySelector('[data-route]')?.textContent ?? '';
}

function sidebar() {
  return container.querySelector('.isk-sidebar');
}

function navButton(label: string) {
  return [...container.querySelectorAll('.isk-nav-button')].find((item) =>
    item.textContent?.replace(/\s+/g, '').includes(label.replace(/\s+/g, '')),
  ) as HTMLButtonElement | undefined;
}

function stage() {
  return container.querySelector('.skill-main-stage');
}

async function mount(initialEntry: string) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <SkillFirstWorkspace />
        <RouteEvidence />
      </MemoryRouter>,
    );
  });
}

async function waitFor(check: () => void, timeout = 4000) {
  const started = Date.now();
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() - started > timeout) throw error;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    }
  }
}

async function click(element: HTMLElement | undefined | null) {
  expect(element).toBeTruthy();
  await act(async () => {
    element!.click();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  agents.list.mockResolvedValue([]);
  agents.listConversations.mockResolvedValue([]);
  api.adaptiveCreationCapability.mockResolvedValue({ enabled: false });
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
  api.listGuidedCreations.mockResolvedValue({ items: [] });
  api.listThreadPage.mockResolvedValue({ items: [], nextCursor: null });
  api.listSkillVersions.mockResolvedValue({
    items: [],
    currentVersionId: null,
    currentPackageVersionId: null,
    nextCursor: null,
  });
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
});

it('keeps one fixed sidebar while switching to Agent, Workflow and back home', async () => {
  await mount('/skills');
  await waitFor(() => expect(sidebar()).not.toBeNull());
  const initialSidebar = sidebar();
  const initialStage = stage();
  expect(stage()).toBe(initialStage);

  // 我的 Agent：同一页面内切到 Agent 工作区，左栏保持不动
  await waitFor(() => expect(navButton('我的 Agent')).toBeTruthy());
  await click(navButton('我的 Agent'));
  await waitFor(() => {
    expect(routeSearch()).toContain('view=agents');
    expect(container.querySelector('[data-probe="agent-panel"]')).not.toBeNull();
  });
  expect(sidebar()).toBe(initialSidebar);
  expect(navButton('我的 Agent')?.classList.contains('is-active')).toBe(true);
  expect(stage()?.className).toContain('is-agents');
  expect(stage()).not.toBe(initialStage);
  expect(container.querySelector('.agent-workspace-page')).not.toBeNull();

  // 工作流库：仍在同一工作台，左栏不动
  await click(navButton('工作流库'));
  await waitFor(() => {
    expect(routeSearch()).toContain('view=workflow');
    expect(container.querySelector('[data-probe="workflow-library"]')).not.toBeNull();
  });
  expect(sidebar()).toBe(initialSidebar);
  expect(navButton('工作流库')?.classList.contains('is-active')).toBe(true);
  expect(stage()?.className).toContain('is-workflow');

  // 新建工作流：进入编辑器，左栏仍在
  await click(
    [...container.querySelectorAll('[data-probe="workflow-library"] button')][0] as HTMLElement,
  );
  await waitFor(() =>
    expect(container.querySelector('[data-probe="workflow-editor"]')).not.toBeNull(),
  );
  expect(sidebar()).toBe(initialSidebar);
  expect(container.querySelector('.workflow-page.is-editor')).not.toBeNull();

  // 工作流库按钮回到列表
  await click(
    [...container.querySelectorAll('[data-probe="workflow-editor"] button')][0] as HTMLElement,
  );
  await waitFor(() =>
    expect(container.querySelector('[data-probe="workflow-library"]')).not.toBeNull(),
  );
  expect(sidebar()).toBe(initialSidebar);

  // 新建 Skill：回到首页，左栏仍不动
  await click(navButton('新建 Skill'));
  await waitFor(() => {
    expect(routeSearch()).toContain('view=home');
    expect(stage()?.className).not.toContain('is-workflow');
  });
  expect(sidebar()).toBe(initialSidebar);
  expect(stage()?.className).not.toContain('is-agents');
});

it('opens Agent, Workflow and Skill pages from deep links inside the fixed shell', async () => {
  await mount('/?view=agents');
  await waitFor(() => {
    expect(container.querySelector('[data-probe="agent-panel"]')).not.toBeNull();
    expect(sidebar()).not.toBeNull();
  });
  expect(navButton('我的 Agent')?.classList.contains('is-active')).toBe(true);
  expect(stage()?.className).toContain('is-agents');
  await act(async () => root.unmount());
  container.remove();

  await mount('/?view=workflow');
  await waitFor(() => {
    expect(container.querySelector('[data-probe="workflow-library"]')).not.toBeNull();
    expect(sidebar()).not.toBeNull();
  });
  expect(navButton('工作流库')?.classList.contains('is-active')).toBe(true);
  expect(stage()?.className).toContain('is-workflow');
  await act(async () => root.unmount());
  container.remove();

  await mount('/?view=overview&skill=7%3A11');
  await waitFor(() => {
    expect(container.querySelector('[data-probe="skill-detail"]')).not.toBeNull();
    expect(sidebar()).not.toBeNull();
  });
  expect(navButton('技能库')?.classList.contains('is-active')).toBe(true);
  expect(container.querySelector('.workspace-inspector')).not.toBeNull();
});

it('lists Agent conversations in the sidebar and opens them inside the fixed shell', async () => {
  agents.list.mockResolvedValue([{ id: 'a1', name: '课程助手' }]);
  agents.listConversations.mockResolvedValue([
    {
      id: 91,
      packageId: 7,
      title: '帮我设计一节课',
      arenaKind: 'skill_arena',
      createdAt: '2026-12-20T00:00:00Z',
      updatedAt: '2026-12-20T01:00:00Z',
      skillArenaConfig: null,
    },
  ]);
  await mount('/skills?view=agents');
  await waitFor(() =>
    expect(container.querySelector('.isk-agent-conversation')).not.toBeNull(),
  );
  const row = container.querySelector<HTMLButtonElement>(
    '.isk-agent-conversation',
  )!;
  expect(row.textContent).toContain('帮我设计一节课');
  expect(row.textContent).toContain('课程助手');
  expect(sidebar()).not.toBeNull();

  await click(row);
  await waitFor(() => {
    expect(routeSearch()).toContain('view=agents');
    expect(routeSearch()).toContain('agentId=a1');
    expect(routeSearch()).toContain('conversation=91');
  });
  expect(sidebar()).not.toBeNull();
  expect(
    container.querySelector('.isk-agent-conversation.is-active'),
  ).not.toBeNull();
  expect(container.querySelector('[data-probe="agent-panel"]')).not.toBeNull();
});

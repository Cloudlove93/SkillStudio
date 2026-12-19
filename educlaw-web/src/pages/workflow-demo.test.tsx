// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getPackage: vi.fn(),
  listVersions: vi.fn(),
  listRepositorySkills: vi.fn(), listSkillVersions: vi.fn(),
  runWorkflow: vi.fn(), saveWorkflow: vi.fn(), listWorkflows: vi.fn(), renamePackage: vi.fn(), deleteWorkflow: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock('../api/lite-api', () => ({ liteApi: mocks }));
vi.mock('sonner', () => ({
  toast: { success: mocks.success, error: mocks.error },
}));
// The canvas is unrelated to execution feedback; exercise the real page, form and API handler.
vi.mock('@xyflow/react', () => ({
  ReactFlow: (props: {
    onDrop?: (event: unknown) => void;
    nodes: Array<{ id: string; data: { node: { name: string } } }>;
    onNodeClick: (event: unknown, node: unknown) => void;
  }) => (
    <div data-canvas onDrop={props.onDrop}>{props.nodes.map((n) =>
      <button key={n.id} data-node={n.id} onClick={() => props.onNodeClick(null, n)}>{n.data.node.name}</button>)}</div>
  ),
  Background: () => null,
  BaseEdge: () => null,
  Controls: () => null,
  EdgeLabelRenderer: () => null,
  Handle: () => null,
  MiniMap: () => null,
  MarkerType: { ArrowClosed: 'arrow' },
  Position: { Left: 'left', Right: 'right' },
  getBezierPath: vi.fn(),
  useNodesState: (initial: []) => [...useState(initial), vi.fn()],
  useEdgesState: (initial: []) => [...useState(initial), vi.fn()],
}));
import WorkflowDemo from './WorkflowDemo';
import WorkflowLibrary from './WorkflowLibrary';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
beforeEach(async () => {
  vi.clearAllMocks();
  mocks.getPackage.mockResolvedValue({
    id: 'pkg',
    name: '课堂工作流',
    snapshot: { skills: [] },
  });
  mocks.listVersions.mockResolvedValue([{ id: 'version-1' }]);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <WorkflowDemo
        token="test"
        packageId="pkg"
        packageVersionId="version-1"
      />,
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function execute() {
  const input = container.querySelector('textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )!.set!.call(input, '浮力教学');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const button = Array.from(container.querySelectorAll('button')).find(
    (item) => item.textContent === '整体试跑',
  )!;
  await act(async () => button.click());
  expect(button.disabled).toBe(false);
}

describe('workflow run feedback', () => {
  it('shows success after a successful run', async () => {
    mocks.runWorkflow.mockResolvedValue({ runId: 'run-42', status: 'succeeded', output: '**最终文本**', traces: [{ nodeId: 'start', status: 'succeeded', durationMs: 8, input: '浮力教学' }] });
    await execute();
    expect(mocks.runWorkflow).toHaveBeenCalledWith(
      'test',
      'pkg',
      expect.objectContaining({
        content: '浮力教学',
        packageVersionId: 'version-1',
      }), expect.any(AbortSignal),
    );
    expect(container.textContent).toContain('开始 · 开始 · 已完成 · 8 ms');
    expect(container.textContent).toContain('run-42');
    expect([...container.querySelectorAll('strong')].some(el => el.textContent === '最终文本')).toBe(true);
    expect(mocks.success).toHaveBeenCalledWith('试跑完成');
    expect(mocks.error).not.toHaveBeenCalled();
  });
  it.each([
    ['节点失败', '节点失败'],
    [undefined, '试跑失败'],
  ])('shows failed run feedback with message %s', async (message, expected) => {
    mocks.runWorkflow.mockResolvedValue({
      status: 'failed',
      traces: [],
      error: { message },
    });
    await execute();
    expect(mocks.error).toHaveBeenCalledWith(expected);
    expect(mocks.success).not.toHaveBeenCalled();
  });
  it('shows network failure and releases the busy state', async () => {
    mocks.runWorkflow.mockRejectedValue(new Error('连接失败'));
    await execute();
    expect(mocks.error).toHaveBeenCalledWith('连接失败');
  });
});

it('accepts a loop drop', async () => {
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.assign(event, { dataTransfer: { getData: () => 'loop' } });
  await act(async () => { container.querySelector('[data-canvas]')!.dispatchEvent(event); });
  expect(container.querySelector('[data-node^="loop-"]')).toBeTruthy();
});

it('inserts a variable from two steps upstream', async () => {
  const nodes = ['start','first','second','end'].map((id, i) => ({
    id, name: id, type: ['start','llm','llm','end'][i], position: {x:i,y:0}, params: {outputTemplate:''},
  }));
  mocks.getPackage.mockResolvedValue({ name: '链', snapshot: { skills: [], workflow: { schemaVersion:1, nodes,
    edges: nodes.slice(1).map((n,i) => ({ id: String(i), from:nodes[i].id, to:n.id })) } } });
  await act(async () => root.render(<WorkflowDemo token="test" packageId="chain" packageVersionId="2" />));
  await act(async () => (container.querySelector('[data-node="end"]') as HTMLButtonElement).click());
  await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent?.includes('first 的输出'))!.click());
  expect(container.textContent).toContain('已引用：上游节点输出');
});

it('renames and confirms deletion from the library', async () => {
  mocks.listWorkflows.mockResolvedValue([{ id: '1', name: '原名', updatedAt: '2026-01-01' }]);
  mocks.renamePackage.mockResolvedValue({name:'新名称'});
  const prompt = vi.spyOn(window,'prompt').mockReturnValue('新名称');
  const confirm = vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  try {
    await act(async () => root.render(<WorkflowLibrary token="test" onCreate={() => {}} onOpen={() => {}} />));
    const click = (name: string) => act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === name)!.click());
    await click('重命名');
    expect(container.textContent).toContain('新名称');
    await click('删除');
    expect(mocks.deleteWorkflow).not.toHaveBeenCalled();
    await click('删除');
    expect(mocks.deleteWorkflow).toHaveBeenCalledWith('test','1');
    expect(container.textContent).not.toContain('新名称');
  } finally { prompt.mockRestore(); confirm.mockRestore(); }
});

it('automatically saves edits and runs exactly the returned version', async () => {
  const title = container.querySelector<HTMLInputElement>('[aria-label="工作流标题"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(title,'新标题');
    title.dispatchEvent(new Event('input',{bubbles:true}));
  });
  mocks.saveWorkflow.mockResolvedValue({id:'pkg',savedVersionId:'version-2',snapshot:{skills:[]}});
  mocks.runWorkflow.mockResolvedValue({status:'succeeded',traces:[]});
  await execute();
  expect(mocks.saveWorkflow).toHaveBeenCalledWith('test','pkg',expect.objectContaining({expectedPackageVersionId:'version-1',name:'新标题'}));
  expect(mocks.runWorkflow).toHaveBeenCalledWith('test','pkg',expect.objectContaining({packageVersionId:'version-2'}),expect.any(AbortSignal));
});

it('pins the current library version and lets the user select an older one', async () => {
  mocks.listRepositorySkills.mockResolvedValue({items:[{id:'8', packageId:'9', name:'备课',packageName:'教学',currentVersionId:'15',latestVersionId:'16'}]});
  mocks.listSkillVersions.mockResolvedValue({items:[{id:'15',versionNumber:2},{id:'14',versionNumber:1}],currentVersionId:'15'});
  await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === '调用 Skill')!.click());
  await act(async () => container.querySelector<HTMLButtonElement>('[data-node^="skill-"]')!.click());
  const choose = async (select: HTMLSelectElement, value: string) => act(async () => {
    select.value = value;
    select.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await choose(container.querySelector('aside select')!, 'lib-9-8');
  const versions = container.querySelectorAll<HTMLSelectElement>('aside select')[1];
  expect(versions.value).toBe('15');
  await choose(versions,'14');
  expect(versions.value).toBe('14');
  expect([...container.querySelectorAll('button')].find(b=>b.textContent==='整体试跑')!.disabled).toBe(false);
});

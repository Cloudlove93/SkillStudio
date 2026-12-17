import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  Background, BaseEdge, Controls, EdgeLabelRenderer, Handle, MarkerType, MiniMap,
  Position, ReactFlow, getBezierPath, useEdgesState, useNodesState,
  type Connection, type Edge, type EdgeProps, type Node, type NodeProps, type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ChevronLeft, ChevronRight, FolderOpen, GitBranch, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Play, Plus, Save, Trash2 } from 'lucide-react';
import type { AgentPackageDetail, WorkflowDefinition, WorkflowEdge, WorkflowNode, WorkflowRunReport } from '@educlaw/shared';
import { validateWorkflowDefinition, type WorkflowValidationError, type WorkflowNodeTrace } from '@educlaw/shared';
import { useAuthStore } from '../stores/auth';
import { WorkflowSkillPicker } from './WorkflowSkillPicker';
import { WorkflowResults, nodeLabels, statusLabels } from './WorkflowResults';
import { toast } from 'sonner';
import { liteApi } from '../api/lite-api';

type Props = { embedded?: boolean; token?: string; packageId?: string; packageVersionId?: string | null; onOpenLibrary?: () => void };
type InsertableNodeType = 'llm' | 'skill' | 'condition' | 'loop';
type CanvasNodeData = { node: WorkflowNode; selected: boolean; invalid: boolean; trace?: WorkflowNodeTrace['status'] };

function isBound(node: WorkflowNode) {
  return Boolean(node.params.skillVersionId || node.params.skillDirName || (!node.params.packageId && node.params.skillId));
}
function upstream(workflow: WorkflowDefinition, id: string) {
  const seen = new Set([id]), queue = [id];
  while (queue.length) {
    const target = queue.pop();
    for (const edge of workflow.edges) if (edge.to === target && !seen.has(edge.from)) {
      seen.add(edge.from); queue.push(edge.from);
    }
  }
  return workflow.nodes.filter(node => node.id !== id && seen.has(node.id));
}
const nodeColors: Record<WorkflowNode['type'], string> = { start: '#2563eb', llm: '#7c3aed', skill: '#0f766e', condition: '#b45309', loop: '#be185d', end: '#475569' };

function id(prefix: string) {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? `${prefix}-${crypto.randomUUID()}` : `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
function defaultWorkflow(): WorkflowDefinition {
  return { schemaVersion: 1, nodes: [
    { id: 'start', type: 'start', name: '开始', position: { x: 80, y: 180 }, params: {} },
    { id: 'end', type: 'end', name: '结束', position: { x: 420, y: 180 }, params: { outputTemplate: '{{ $input }}' } },
  ], edges: [{ id: 'start-end', from: 'start', to: 'end' }] };
}
function newWorkflowNode(type: InsertableNodeType, position: { x: number; y: number }): WorkflowNode {
  const nodeId = id(type);
  if (type === 'skill') return { id: nodeId, type, name: '调用 Skill', position, params: { skillId: '', inputTemplate: '' } };
  if (type === 'condition') return { id: nodeId, type, name: '条件分支', position, params: { left: '', operator: 'not_empty', right: '' } };
  if (type === 'loop') return { id: nodeId, type, name: '循环处理', position, params: { iterations: 3, promptTemplate: '根据工作流输入逐轮完善结果。' } };
  return { id: nodeId, type, name: 'LLM 步骤', position, params: { promptTemplate: '' } };
}
function edgeFor(from: string, to: string, condition?: WorkflowEdge['condition']): WorkflowEdge {
  return { id: id('edge'), from, to, ...(condition ? { condition } : {}) };
}
function insertNodeOnEdge(workflow: WorkflowDefinition, type: InsertableNodeType, edgeId: string, position?: { x: number; y: number }): WorkflowDefinition {
  const edge = workflow.edges.find(item => item.id === edgeId);
  const source = edge ? workflow.nodes.find(node => node.id === edge.from) : undefined;
  const target = edge ? workflow.nodes.find(node => node.id === edge.to) : undefined;
  const fallbackPosition = source && target
    ? { x: Math.round((source.position.x + target.position.x) / 2), y: Math.round((source.position.y + target.position.y) / 2) }
    : { x: 260, y: 160 };
  const node = newWorkflowNode(type, position || fallbackPosition);
  return { ...workflow, nodes: [...workflow.nodes, node] };
}
function wouldCreateCycle(workflow: WorkflowDefinition, from: string, to: string) {
  const visited = new Set<string>();
  const visit = (nodeId: string): boolean => {
    if (nodeId === from) return true;
    if (visited.has(nodeId)) return false;
    visited.add(nodeId);
    return workflow.edges.filter(edge => edge.from === nodeId).some(edge => visit(edge.to));
  };
  return visit(to);
}
function deleteWorkflowNode(workflow: WorkflowDefinition, nodeId: string): WorkflowDefinition {
  const node = workflow.nodes.find(item => item.id === nodeId);
  if (!node || node.type === 'start' || node.type === 'end') return workflow;
  const incoming = workflow.edges.find(edge => edge.to === nodeId);
  const outgoing = workflow.edges.filter(edge => edge.from === nodeId);
  const remaining = workflow.edges.filter(edge => edge.from !== nodeId && edge.to !== nodeId);
  if (incoming && outgoing[0] && !remaining.some(edge => edge.from === incoming.from && edge.to === outgoing[0].to && edge.condition === incoming.condition)) remaining.push(edgeFor(incoming.from, outgoing[0].to, incoming.condition));
  return { ...workflow, nodes: workflow.nodes.filter(item => item.id !== nodeId), edges: remaining };
}

function WorkflowCanvasNode(props: NodeProps) {
  const data = props.data as unknown as CanvasNodeData;
  const node = data.node;
  const isCondition = node.type === 'condition';
  return <div className={`min-w-40 rounded-xl border bg-card px-3 py-2.5 shadow-sm ${data.invalid ? 'border-destructive ring-2 ring-destructive' : data.selected ? 'border-primary ring-2 ring-primary/25' : 'border-border'}`}>
    {node.type !== 'start' ? <Handle type="target" position={Position.Left} className="!bg-primary" /> : null}
    <div className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ backgroundColor: nodeColors[node.type] }} /><span className="text-xs font-medium text-muted-foreground">{nodeLabels[node.type]}</span></div>
    <strong className="mt-1 block max-w-36 truncate text-sm">{node.name}</strong>
    <span className="mt-1 block text-xs text-muted-foreground">{(data.trace && statusLabels[data.trace]) || (node.type === 'skill' && !isBound(node) ? '未绑定 Skill' : '待运行')}</span>
    {node.type !== 'end' && !isCondition ? <Handle type="source" position={Position.Right} className="!bg-primary" /> : null}
    {isCondition ? <><Handle id="true" type="source" position={Position.Right} className="!top-[38%] !bg-emerald-600" /><Handle id="false" type="source" position={Position.Right} className="!top-[72%] !bg-amber-600" /></> : null}
  </div>;
}
function InsertableEdge(props: EdgeProps) {
  const [path, labelX, labelY] = getBezierPath(props);
  const onInsert = (props.data as { onInsert?: (edgeId: string) => void } | undefined)?.onInsert;
  return <><BaseEdge path={path} markerEnd={props.markerEnd} style={props.style} /><EdgeLabelRenderer><button type="button" className="nodrag nopan absolute grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border bg-background text-xs text-muted-foreground shadow-sm hover:border-primary hover:text-primary" style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }} onClick={() => onInsert?.(props.id)} aria-label="在线路中插入节点" title="在线路中插入节点">+</button></EdgeLabelRenderer></>;
}
const nodeTypes = { workflow: WorkflowCanvasNode };
const edgeTypes = { insertable: InsertableEdge };

type TemplateField = 'promptTemplate' | 'inputTemplate' | 'left' | 'right' | 'outputTemplate';
type NodeConfigPanelProps = {
  token?: string;
  node: WorkflowNode;
  skills: Array<{ id: string; name: string }>;
  upstreamNodes: WorkflowNode[];
  input: string;
  onInputChange: (value: string) => void;
  onClose: () => void;
  onDelete: () => void;
  onRename: (value: string) => void;
  onUpdateParams: (params: Record<string, unknown>) => void;
};

function initialTemplateField(type: WorkflowNode['type']): TemplateField | null {
  switch (type) {
    case 'llm':
    case 'loop': return 'promptTemplate';
    case 'skill': return 'inputTemplate';
    case 'condition': return 'left';
    case 'end': return 'outputTemplate';
    default: return null;
  }
}

function TemplateParameterField({
  node,
  field,
  label,
  multiline = true,
  placeholder,
  onFocusField,
  onUpdateParams,
}: {
  node: WorkflowNode;
  field: TemplateField;
  label: string;
  multiline?: boolean;
  placeholder?: string;
  onFocusField: (field: TemplateField) => void;
  onUpdateParams: (params: Record<string, unknown>) => void;
}) {
  const value = String(node.params[field] || '');
  const referencesVariable = /{{\s*\$/.test(value);
  const isInputReference = /^{{\s*\$input\s*}}$/.test(value);
  const isNodeReference = /^{{\s*\$node\.[A-Za-z0-9_-]+\.output\.(?:text|passed)\s*}}$/.test(value);
  const referenceName = isInputReference ? '工作流输入' : isNodeReference ? '上游节点输出' : '';
  return <div className="rounded-xl border p-3">
    <div className="flex items-center justify-between gap-2"><label className="text-sm font-medium" htmlFor={`${node.id}-${field}`}>{label}</label><div className="flex rounded-md bg-muted p-0.5 text-xs"><button type="button" className={`rounded px-2 py-1 ${!referencesVariable ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`} onClick={() => onFocusField(field)}>固定值</button><button type="button" className={`rounded px-2 py-1 ${referencesVariable ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`} onClick={() => onFocusField(field)}>引用变量</button></div></div>
    {referenceName ? <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-dashed bg-muted/40 px-3 py-2 text-sm"><span>已引用：<strong>{referenceName}</strong></span><button type="button" className="text-xs text-primary hover:underline" onClick={() => { onFocusField(field); onUpdateParams({ ...node.params, [field]: '' }); }}>改为固定值</button></div> : multiline ? <textarea id={`${node.id}-${field}`} className="mt-2 min-h-24 w-full resize-y rounded-lg border bg-background p-2 text-sm outline-none focus:border-primary" value={value} placeholder={placeholder} onFocus={() => onFocusField(field)} onChange={event => onUpdateParams({ ...node.params, [field]: event.target.value })} /> : <input id={`${node.id}-${field}`} className="mt-2 w-full rounded-lg border bg-background p-2 text-sm outline-none focus:border-primary" value={value} placeholder={placeholder} onFocus={() => onFocusField(field)} onChange={event => onUpdateParams({ ...node.params, [field]: event.target.value })} />}
    <p className="mt-2 text-xs text-muted-foreground">{referencesVariable ? '当前使用变量。可在下方变量列表中更换。' : '当前使用固定值；点击“引用变量”后可从下方选择。'}</p>
  </div>;
}

function NodeInputFields({
  node,
  token,
  skills,
  onFocusField,
  onUpdateParams,
}: {
  node: WorkflowNode;
  token?: string;
  skills: Array<{ id: string; name: string }>;
  onFocusField: (field: TemplateField) => void;
  onUpdateParams: (params: Record<string, unknown>) => void;
}) {
  switch (node.type) {
    case 'llm':
      return <TemplateParameterField node={node} field="promptTemplate" label="提示词" placeholder="描述这个 LLM 节点要完成的任务" onFocusField={onFocusField} onUpdateParams={onUpdateParams} />;
    case 'loop':
      return <>
        <div className="rounded-xl border p-3"><label className="block text-sm font-medium">循环次数<input className="mt-2 w-full rounded-lg border bg-background p-2 text-sm font-normal outline-none focus:border-primary" type="number" min="1" max="20" value={String(node.params.iterations || 1)} onChange={event => onUpdateParams({ ...node.params, iterations: Math.max(1, Math.min(20, Number(event.target.value) || 1)) })} /></label><p className="mt-2 text-xs leading-5 text-muted-foreground">每轮会带入上一轮结果，最多 20 轮；不需要额外回连画布。</p></div>
        <TemplateParameterField node={node} field="promptTemplate" label="每轮处理说明" placeholder="例如：检查并完善上一轮结果，直到内容更清晰完整" onFocusField={onFocusField} onUpdateParams={onUpdateParams} />
      </>;
    case 'skill':
      return <>
        <WorkflowSkillPicker key={node.id} token={token} skills={skills} node={node} change={onUpdateParams} />
        <TemplateParameterField node={node} field="inputTemplate" label="输入内容" placeholder="填写固定内容，或引用上游节点输出" onFocusField={onFocusField} onUpdateParams={onUpdateParams} />
      </>;
    case 'condition': {
      const operator = String(node.params.operator || 'not_empty');
      return <>
        <div className="rounded-xl border p-3"><label className="block text-sm font-medium">判断方式<select className="mt-2 w-full rounded-lg border bg-background p-2 text-sm font-normal outline-none focus:border-primary" value={operator} onChange={event => onUpdateParams({ ...node.params, operator: event.target.value })}><option value="not_empty">不为空</option><option value="is_empty">为空</option><option value="equals">等于</option><option value="not_equals">不等于</option><option value="contains">包含</option><option value="not_contains">不包含</option></select></label></div>
        <TemplateParameterField node={node} field="left" label="待判断内容" multiline={false} placeholder="例如：用户提交的内容" onFocusField={onFocusField} onUpdateParams={onUpdateParams} />
        {!['is_empty', 'not_empty'].includes(operator) ? <TemplateParameterField node={node} field="right" label="比较值" multiline={false} placeholder="例如：通过" onFocusField={onFocusField} onUpdateParams={onUpdateParams} /> : null}
      </>;
    }
    case 'end':
      return <TemplateParameterField node={node} field="outputTemplate" label="工作流输出" placeholder="设置最终输出内容" onFocusField={onFocusField} onUpdateParams={onUpdateParams} />;
    case 'start':
      return <div className="rounded-xl border border-dashed p-3 text-sm"><p className="font-medium">工作流输入</p><p className="mt-1 text-xs leading-5 text-muted-foreground">试运行时填写的内容会作为工作流输入，供后续节点按需引用。</p></div>;
  }
}

function AdvancedNodeSettings({ node, onUpdateParams }: { node: WorkflowNode; onUpdateParams: (params: Record<string, unknown>) => void }) {
  return <details className="mt-4 rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">高级设置</summary><div className="mt-3 grid gap-3"><label className="block text-sm">失败处理<select className="mt-1 w-full rounded-lg border bg-background p-2 text-sm" value={String(node.params.errorMode || 'fail')} onChange={event => onUpdateParams({ ...node.params, errorMode: event.target.value })}><option value="fail">中断工作流</option><option value="continue">继续后续节点</option></select></label><label className="block text-sm">失败重试次数<input className="mt-1 w-full rounded-lg border bg-background p-2 text-sm" type="number" min="0" max="3" value={String(node.params.retryCount || 0)} onChange={event => onUpdateParams({ ...node.params, retryCount: Number(event.target.value) || 0 })} /></label><p className="text-xs leading-5 text-muted-foreground">失败后最多重试 3 次。选择继续时，后续节点仍可使用可用的上游输出。</p></div></details>;
}

function NodeConfigPanel({ token, node, skills, upstreamNodes, input, onInputChange, onClose, onDelete, onRename, onUpdateParams }: NodeConfigPanelProps) {
  const initialField = initialTemplateField(node.type);
  const [activeField, setActiveField] = useState<TemplateField | null>(initialField);
  useEffect(() => setActiveField(initialField), [initialField, node.id]);
  const availableVariables = [{ label: '工作流输入', detail: '开始节点 · 用户输入', value: '{{ $input }}' }, ...upstreamNodes.filter(item => item.type !== 'start').map(item => ({ label: `${item.name} 的输出`, detail: `${nodeLabels[item.type]} · ${item.id.slice(0, 8)}`, value: `{{ $node.${item.id}.output.${item.type === 'condition' ? 'passed' : 'text'} }}` }))];
  const insertVariable = (value: string) => {
    if (!activeField) { toast.error('请先选择一个输入参数'); return; }
    const current = String(node.params[activeField] || '');
    onUpdateParams({ ...node.params, [activeField]: current ? `${current}${value}` : value });
  };
  return <aside className="max-h-[calc(100vh-7rem)] overflow-y-auto rounded-2xl border bg-card p-4">
    <div className="flex items-center justify-between gap-2"><div><h2 className="text-sm font-semibold">节点配置</h2><p className="mt-1 text-xs text-muted-foreground">{nodeLabels[node.type]} 节点</p></div><button type="button" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onClose} title="隐藏节点配置" aria-label="隐藏节点配置"><PanelRightClose className="size-4" /></button></div>
    <section className="mt-4 border-b pb-4"><label className="block text-sm font-medium" htmlFor="workflow-node-name">节点名称<input id="workflow-node-name" className="mt-2 w-full rounded-lg border bg-background p-2 text-sm outline-none focus:border-primary" value={node.name} onChange={event => onRename(event.target.value)} /></label></section>
    <section className="mt-4"><div className="flex items-center justify-between"><h3 className="text-sm font-semibold">输入</h3><span className="text-xs text-muted-foreground">固定值或变量引用</span></div><div className="mt-3 grid gap-3">
      <NodeInputFields node={node} token={token} skills={skills} onFocusField={setActiveField} onUpdateParams={onUpdateParams} />
    </div></section>
    {node.type !== 'start' ? <section className="mt-4"><h3 className="text-sm font-semibold">可用变量</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">点击变量，插入到当前选中的输入参数。</p><div className="mt-2 grid gap-2">{availableVariables.map(variable => <button key={variable.value} type="button" className="rounded-lg border px-3 py-2 text-left hover:border-primary hover:bg-muted/50" onClick={() => insertVariable(variable.value)}><span className="block text-xs font-medium">{variable.label}</span><span className="mt-1 block text-[11px] text-muted-foreground">{variable.detail}</span></button>)}</div></section> : null}
    {['llm', 'skill', 'loop'].includes(node.type) ? <AdvancedNodeSettings node={node} onUpdateParams={onUpdateParams} /> : null}
    {node.type !== 'start' && node.type !== 'end' ? <button type="button" className="mt-5 inline-flex items-center gap-2 rounded-lg border border-destructive/40 px-3 py-2 text-sm text-destructive hover:bg-destructive/5" onClick={onDelete}><Trash2 className="size-4" />删除节点</button> : null}
    <section className="mt-5 border-t pt-4"><label className="block text-sm font-medium">试运行输入<textarea className="mt-2 min-h-24 w-full rounded-lg border bg-background p-2 text-sm outline-none focus:border-primary" value={input} onChange={event => onInputChange(event.target.value)} placeholder="输入一项教学任务" /></label></section>
  </aside>;
}

function computeWorkspaceGridClass(nodeLibraryOpen: boolean, nodeConfigOpen: boolean) {
  if (nodeLibraryOpen && nodeConfigOpen) return 'xl:grid-cols-[220px_minmax(0,1fr)_340px]';
  if (nodeLibraryOpen) return 'xl:grid-cols-[220px_minmax(0,1fr)]';
  if (nodeConfigOpen) return 'xl:grid-cols-[minmax(0,1fr)_340px]';
  return 'xl:grid-cols-[minmax(0,1fr)]';
}

function applyWorkflowConnection(current: WorkflowDefinition, connection: Connection): WorkflowDefinition {
  const source = current.nodes.find(node => node.id === connection.source);
  const target = current.nodes.find(node => node.id === connection.target);
  if (!source || !target || source.type === 'end' || target.type === 'start') return current;
  if (wouldCreateCycle(current, connection.source!, connection.target!)) { toast.error('工作流不能形成循环'); return current; }
  const condition = source.type === 'condition' ? (connection.sourceHandle === 'false' ? 'false' : 'true') : undefined;
  const rewired = current.edges.filter(edge => {
    const replacesSource = edge.from === connection.source && (source.type === 'condition' ? edge.condition === condition : true);
    const replacesTarget = target.type !== 'end' && edge.to === connection.target;
    return !replacesSource && !replacesTarget;
  });
  return { ...current, edges: [...rewired, edgeFor(connection.source!, connection.target!, condition)] };
}

function WorkflowHeader({
  name, description, dirty, busy, loaded, running, workflowPackageId, versionId, canUndo, canRedo, unboundSkillCount,
  onNameChange, onDescriptionChange, onOpenLibrary, onUndo, onRedo, onSave, onExecute, onValidate, onStop,
}: {
  name: string; description: string; dirty: boolean; busy: boolean; loaded: boolean; running: boolean;
  workflowPackageId: string | null; versionId: string; canUndo: boolean; canRedo: boolean; unboundSkillCount: number;
  onNameChange: (value: string) => void; onDescriptionChange: (value: string) => void;
  onOpenLibrary?: () => void; onUndo: () => void; onRedo: () => void; onSave: () => void; onExecute: () => void; onValidate: () => void; onStop: () => void;
}) {
  const disabled = busy || !loaded;
  const saveLabel = dirty || !workflowPackageId ? '未保存' : '已保存';
  const versionHint = workflowPackageId
    ? `当前版本 ${versionId || '加载中'}；可先保存未绑定 Skill 的草稿。`
    : '直接编辑画布；首次保存时创建工作流草稿。';
  return <header className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-4">
    <div><input className="block text-lg font-semibold" disabled={disabled} aria-label="工作流标题" value={name} onChange={e => onNameChange(e.target.value)} /><input disabled={disabled} aria-label="工作流描述" placeholder="添加工作流描述" value={description} onChange={e => onDescriptionChange(e.target.value)} /><small>{saveLabel}</small><p className="text-sm text-muted-foreground">{versionHint}</p></div>
    <div className="flex flex-wrap gap-2">{onOpenLibrary ? <button className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm" onClick={() => { if (!dirty || window.confirm('放弃未保存的改动并返回工作流库？')) onOpenLibrary(); }}><FolderOpen className="size-4" />工作流库</button> : null}<button className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:opacity-50" disabled={!canUndo || busy} onClick={onUndo}><ChevronLeft className="size-4" />撤销</button><button className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:opacity-50" disabled={!canRedo || busy} onClick={onRedo}>重做<ChevronRight className="size-4" /></button><button className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm" disabled={disabled} onClick={onSave}><Save className="size-4" />保存草稿</button><button className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60" disabled={disabled || unboundSkillCount > 0} onClick={onExecute} title={unboundSkillCount ? '请先为所有 Skill 节点选择 Skill' : undefined}><Play className="size-4" />整体试跑</button><button disabled={disabled} onClick={onValidate}>校验</button>{running && <button onClick={onStop}>停止试跑</button>}</div>
  </header>;
}

function WorkflowNodeLibrary({ insertEdgeId, onClose, onInsert }: { insertEdgeId: string | null; onClose: () => void; onInsert: (type: InsertableNodeType, edgeId?: string) => void }) {
  return <aside className="rounded-2xl border bg-card p-4"><div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">节点库</h2><button type="button" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onClose} title="隐藏节点库" aria-label="隐藏节点库"><PanelLeftClose className="size-4" /></button></div><p className="mt-1 text-xs leading-5 text-muted-foreground">拖入画布，或点击添加节点。</p><div className="mt-3 grid gap-2">{([['llm', 'LLM 步骤'], ['skill', '调用 Skill'], ['condition', '条件分支'], ['loop', '循环处理']] as Array<[InsertableNodeType, string]>).map(([type, label]) => <button key={type} type="button" draggable onDragStart={event => event.dataTransfer.setData('application/educlaw-workflow-node', type)} className="cursor-grab rounded-lg border px-3 py-2 text-left text-sm active:cursor-grabbing" onClick={() => onInsert(type, insertEdgeId || undefined)}><Plus className="mr-2 inline size-4" />{label}</button>)}</div><p className="mt-4 text-xs leading-5 text-muted-foreground">点击连线中的 ＋ 可在附近放置节点；新节点不会自动连线，需要拖动端点自行连接。</p></aside>;
}

function WorkflowCanvasOverlays({
  nodeLibraryOpen, nodeConfigOpen, selectedEdgeId, insertEdgeId,
  onOpenLibraryPanel, onOpenConfigPanel, onDeleteSelectedEdge, onInsertOnEdge, onCancelInsert,
}: {
  nodeLibraryOpen: boolean; nodeConfigOpen: boolean; selectedEdgeId: string | null; insertEdgeId: string | null;
  onOpenLibraryPanel: () => void; onOpenConfigPanel: () => void; onDeleteSelectedEdge: () => void;
  onInsertOnEdge: (type: InsertableNodeType, edgeId: string) => void; onCancelInsert: () => void;
}) {
  return <>
    <div className="absolute left-4 top-4 z-10 rounded-lg bg-background/90 px-3 py-2 text-xs text-muted-foreground shadow-sm"><GitBranch className="mr-1 inline size-3.5" />拖拽端点即可连线或重连</div>
    {!nodeLibraryOpen ? <button type="button" className="absolute left-0 top-1/2 z-10 flex -translate-y-1/2 items-center gap-1 rounded-r-lg border border-l-0 bg-background/95 px-2 py-3 text-xs font-medium text-muted-foreground shadow-sm hover:bg-muted hover:text-foreground" onClick={onOpenLibraryPanel} title="显示节点库" aria-label="显示节点库"><PanelLeftOpen className="size-4" /><span>节点库</span></button> : null}
    {!nodeConfigOpen ? <button type="button" className="absolute right-0 top-1/2 z-10 flex -translate-y-1/2 items-center gap-1 rounded-l-lg border border-r-0 bg-background/95 px-2 py-3 text-xs font-medium text-muted-foreground shadow-sm hover:bg-muted hover:text-foreground" onClick={onOpenConfigPanel} title="显示节点配置" aria-label="显示节点配置"><span>节点配置</span><PanelRightOpen className="size-4" /></button> : null}
    {selectedEdgeId ? <button type="button" className="absolute bottom-4 right-4 z-10 inline-flex items-center gap-2 rounded-lg border border-destructive/40 bg-background px-3 py-2 text-xs text-destructive shadow-sm" onClick={onDeleteSelectedEdge}><Trash2 className="size-3.5" />删除连线</button> : null}
    {insertEdgeId ? <div className="absolute right-4 top-4 z-10 flex items-center gap-2 rounded-xl border bg-background p-2 shadow-lg"><span className="px-1 text-xs text-muted-foreground">在此处添加节点</span>{([['llm', 'LLM'], ['skill', 'Skill'], ['condition', '条件'], ['loop', '循环']] as Array<[InsertableNodeType, string]>).map(([type, label]) => <button type="button" key={type} className="rounded-md border px-2 py-1 text-xs hover:border-primary" onClick={() => onInsertOnEdge(type, insertEdgeId)}>{label}</button>)}<button type="button" className="px-1 text-xs text-muted-foreground" onClick={onCancelInsert}>取消</button></div> : null}
  </>;
}

export default function WorkflowDemo({ embedded = false, token: providedToken, packageId, packageVersionId, onOpenLibrary }: Props) {
  const authToken = useAuthStore(state => state.token);
  const token = providedToken || authToken || undefined;
  const [name, setName] = useState('未命名工作流');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<WorkflowValidationError[]>([]);
  const [loaded, setLoaded] = useState(!packageId);
  const resultsPanel = useRef<HTMLDetailsElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [running, setRunning] = useState(false);
  const [baseline, setBaseline] = useState(() => JSON.stringify([defaultWorkflow(), '未命名工作流', '']));
  const [pkg, setPkg] = useState<AgentPackageDetail | null>(null);
  const [versionId, setVersionId] = useState(packageVersionId || '');
  const [createdPackageId, setCreatedPackageId] = useState<string | null>(null);
  const [workflow, setWorkflow] = useState<WorkflowDefinition>(defaultWorkflow);
  const [selectedId, setSelectedId] = useState('start');
  const [input, setInput] = useState('');
  const [run, setRun] = useState<WorkflowRunReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [insertEdgeId, setInsertEdgeId] = useState<string | null>(null);
  const [flowInstance, setFlowInstance] = useState<ReactFlowInstance | null>(null);
  const [nodeLibraryOpen, setNodeLibraryOpen] = useState(true);
  const [nodeConfigOpen, setNodeConfigOpen] = useState(true);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [flowNodes, setFlowNodes, onFlowNodesChange] = useNodesState<Node>([]);
  const [flowEdges, setFlowEdges, onFlowEdgesChange] = useEdgesState<Edge>([]);
  const undoStack = useRef<WorkflowDefinition[]>([]);
  const redoStack = useRef<WorkflowDefinition[]>([]);
  const workflowPackageId = packageId || createdPackageId;

  useEffect(() => {
    if (!token || !packageId) return;
    let active = true;
    setLoaded(false);
    void Promise.all([liteApi.getPackage(token, packageId), liteApi.listVersions(token, packageId)]).then(([detail, versions]) => {
      if (!active) return;
      const graph = detail.snapshot.workflow || defaultWorkflow();
      const head = packageVersionId || versions.find(v => v.versionNumber === detail.versionNumber)?.id;
      setPkg(detail); setWorkflow(graph); setName(detail.name); setDescription(detail.description || '');
      setBaseline(JSON.stringify([graph, detail.name, detail.description || '']));
      setSelectedId(graph.nodes[0].id); setVersionId(String(head || '')); setRun(null); setErrors([]); setLoaded(!!head);
      undoStack.current = []; redoStack.current = [];
    }).catch(error => { if (active) toast.error(error instanceof Error ? error.message : '无法加载工作流'); });
    return () => { active = false; };
  }, [packageVersionId, token, packageId]);
  const dirty = JSON.stringify([workflow, name, description]) !== baseline;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => () => controller.current?.abort(), []);

  const updateWorkflow = (recipe: (current: WorkflowDefinition) => WorkflowDefinition) => setWorkflow(current => {
    const next = recipe(current);
    if (next !== current) { undoStack.current.push(current); redoStack.current = []; }
    return next;
  });
  const undo = () => { const previous = undoStack.current.pop(); if (previous) setWorkflow(current => { redoStack.current.push(current); return previous; }); };
  const redo = () => { const next = redoStack.current.pop(); if (next) setWorkflow(current => { undoStack.current.push(current); return next; }); };
  const updateParams = (params: Record<string, unknown>) => updateWorkflow(current => ({ ...current, nodes: current.nodes.map(node => node.id === selectedId ? { ...node, params } : node) }));
  const insertNode = (type: InsertableNodeType, edgeId?: string, position?: { x: number; y: number }) => {
    updateWorkflow(current => insertNodeOnEdge(current, type, edgeId || current.edges.find(edge => edge.to === 'end')?.id || current.edges[0]?.id || '', position));
    setInsertEdgeId(null);
  };

  const selected = useMemo(() => workflow.nodes.find(node => node.id === selectedId) || workflow.nodes[0], [selectedId, workflow.nodes]);
  const canvasNodes = useMemo<Node[]>(() => {
    const traceByNode = new Map(run?.traces.map(trace => [trace.nodeId, trace]) || []);
    return workflow.nodes.map(node => ({ id: node.id, type: 'workflow', position: node.position, data: { node, invalid: errors.some(e => e.nodeId === node.id), selected: node.id === selectedId, trace: traceByNode.get(node.id)?.status } }));
  }, [selectedId, workflow.nodes, run, errors]);
  const canvasEdges = useMemo<Edge[]>(() => workflow.edges.map(edge => ({ id: edge.id, style: errors.some(e => e.edgeId === edge.id) ? { stroke: '#dc2626', strokeWidth: 3 } : undefined, source: edge.from, target: edge.to, sourceHandle: edge.condition, type: 'insertable', label: edge.condition, markerEnd: { type: MarkerType.ArrowClosed }, data: { onInsert: (edgeId: string) => setInsertEdgeId(edgeId) }, labelStyle: { fontSize: 11, fill: '#64748b' } })), [workflow.edges, errors]);
  useEffect(() => { setFlowNodes(canvasNodes); }, [canvasNodes, setFlowNodes]);
  useEffect(() => { setFlowEdges(canvasEdges); }, [canvasEdges, setFlowEdges]);
  const layout = embedded ? 'min-h-full p-4 lg:p-5' : 'min-h-screen p-6';
  const unboundSkillNodes = workflow.nodes.filter(node => node.type === 'skill' && !isBound(node));

  function reportError(error: unknown) {
    const issues = (error as { details?: { validationErrors?: WorkflowValidationError[] } })?.details?.validationErrors;
    setErrors(issues || []);
    toast.error(error instanceof Error ? error.message : '工作流请求失败');
  }
  async function validate() {
    if (!token) return;
    setBusy(true);
    try {
      const issues = validateWorkflowDefinition(workflow);
      if (issues.length) { setErrors(issues); return; }
      await liteApi.validateWorkflow(token, workflowPackageId, workflow);
      setErrors([]); toast.success('校验通过');
    } catch (error) { reportError(error); } finally { setBusy(false); }
  }
  async function persist() {
    if (!token || !name.trim()) throw new Error('请填写工作流名称并登录');
    const meta = { name: name.trim(), description };
    const detail = workflowPackageId
      ? await liteApi.saveWorkflow(token, workflowPackageId, { expectedPackageVersionId: versionId, definition: workflow, ...meta })
      : await liteApi.createWorkflow(token, workflow, meta);
    setPkg(detail); setCreatedPackageId(String(detail.id)); setVersionId(detail.savedVersionId);
    setName(meta.name); setBaseline(JSON.stringify([workflow, meta.name, description])); setErrors([]);
    return { packageId: String(detail.id), versionId: detail.savedVersionId };
  }
  async function save() {
    setBusy(true);
    try { await persist(); toast.success('工作流已保存'); } catch (error) { reportError(error); } finally { setBusy(false); }
  }
  async function execute() {
    if (!input.trim()) { toast.error('请先填写试跑输入'); return; }
    setBusy(true);
    try {
      const target = dirty || !workflowPackageId ? await persist() : { packageId: workflowPackageId, versionId };
      const abort = new AbortController();
      controller.current = abort; setRunning(true);
      const report = await liteApi.runWorkflow(token!, target.packageId, {
        packageVersionId: target.versionId, requestId: id('run'), content: input,
      }, abort.signal);
      setRun(report); setErrors([]);
      if (report.status === 'succeeded') toast.success('试跑完成');
      else toast.error(report.error?.message || '试跑失败');
    } catch (error) {
      if (controller.current?.signal.aborted) toast.info('已停止试跑');
      else reportError(error);
    } finally { controller.current = null; setBusy(false); setRunning(false); }
  }
  const onConnect = (connection: Connection) => {
    if (!connection.source || !connection.target) return;
    updateWorkflow(current => applyWorkflowConnection(current, connection));
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault(); const type = event.dataTransfer.getData('application/educlaw-workflow-node') as InsertableNodeType;
    if (!['llm', 'skill', 'condition', 'loop'].includes(type)) return;
    insertNode(type, insertEdgeId || undefined, flowInstance?.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  };

  return <main className={layout}>
    <WorkflowHeader
      name={name} description={description} dirty={dirty} busy={busy} loaded={loaded} running={running}
      workflowPackageId={workflowPackageId} versionId={versionId} canUndo={undoStack.current.length > 0} canRedo={redoStack.current.length > 0}
      unboundSkillCount={unboundSkillNodes.length} onNameChange={setName} onDescriptionChange={setDescription}
      onOpenLibrary={onOpenLibrary} onUndo={undo} onRedo={redo} onSave={() => void save()} onExecute={() => void execute()}
      onValidate={() => void validate()} onStop={() => controller.current?.abort()}
    />
    {errors.length > 0 && <ul role="alert" className="mx-auto max-w-[1440px] rounded border border-destructive p-3 text-destructive">{errors.map((e,i) => <li key={i}><button onClick={() => { if (e.nodeId) setSelectedId(e.nodeId); if (e.edgeId) setSelectedEdgeId(e.edgeId); }}>{e.nodeId || e.edgeId} {e.message}</button></li>)}</ul>}
    <div inert={busy || !loaded} className={`mx-auto mt-4 grid max-w-[1440px] gap-4 ${computeWorkspaceGridClass(nodeLibraryOpen, nodeConfigOpen)}`}>
      {nodeLibraryOpen ? <WorkflowNodeLibrary insertEdgeId={insertEdgeId} onClose={() => setNodeLibraryOpen(false)} onInsert={insertNode} /> : null}
      <section className="relative min-h-[560px] overflow-hidden rounded-2xl border bg-card">
        <WorkflowCanvasOverlays
          nodeLibraryOpen={nodeLibraryOpen} nodeConfigOpen={nodeConfigOpen} selectedEdgeId={selectedEdgeId} insertEdgeId={insertEdgeId}
          onOpenLibraryPanel={() => setNodeLibraryOpen(true)} onOpenConfigPanel={() => setNodeConfigOpen(true)}
          onDeleteSelectedEdge={() => { updateWorkflow(current => ({ ...current, edges: current.edges.filter(edge => edge.id !== selectedEdgeId) })); setSelectedEdgeId(null); }}
          onInsertOnEdge={(type, edgeId) => insertNode(type, edgeId)} onCancelInsert={() => setInsertEdgeId(null)}
        />
        <ReactFlow nodes={flowNodes} edges={flowEdges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onInit={setFlowInstance} onConnect={onConnect} onNodeClick={(_, node) => { setSelectedId(node.id); setSelectedEdgeId(null); if (run && resultsPanel.current) resultsPanel.current.open = true; }} onEdgeClick={(_, edge) => setSelectedEdgeId(edge.id)} onPaneClick={() => setSelectedEdgeId(null)} onNodesChange={onFlowNodesChange} onEdgesChange={onFlowEdgesChange} onNodeDragStop={(_, node) => updateWorkflow(current => ({ ...current, nodes: current.nodes.map(item => item.id === node.id ? { ...item, position: node.position } : item) }))} onNodesDelete={nodes => updateWorkflow(current => nodes.reduce((next, node) => deleteWorkflowNode(next, node.id), current))} onEdgesDelete={edges => { updateWorkflow(current => ({ ...current, edges: current.edges.filter(edge => !edges.some(item => item.id === edge.id)) })); setSelectedEdgeId(null); }} onDrop={onDrop} onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }} fitView deleteKeyCode={['Backspace', 'Delete']}><Background gap={18} size={1} /><Controls /><MiniMap nodeColor={node => nodeColors[((node.data as unknown as CanvasNodeData).node.type)]} /></ReactFlow>
      </section>
      {nodeConfigOpen ? <NodeConfigPanel node={selected} skills={pkg?.snapshot.skills || []} token={token} upstreamNodes={upstream(workflow, selected.id)} input={input} onInputChange={setInput} onClose={() => setNodeConfigOpen(false)} onRename={name => updateWorkflow(current => ({ ...current, nodes: current.nodes.map(node => node.id === selected.id ? { ...node, name } : node) }))} onUpdateParams={updateParams} onDelete={() => { updateWorkflow(current => deleteWorkflowNode(current, selected.id)); setSelectedId('start'); }} /> : null}
    </div>
    <WorkflowResults panelRef={resultsPanel} run={run} nodes={workflow.nodes} selected={selectedId} token={token} packageId={workflowPackageId} onReport={setRun} />
  </main>;
}

import { randomUUID } from 'node:crypto';
import {
  validateWorkflowDefinition,
  type AgentPackageDetail,
  type WorkflowDefinition,
  type PackageSkill,
  type WorkflowSkillNodeParams,
  type WorkflowNode,
  type WorkflowNodeTrace,
  type WorkflowRunReport,
} from '@educlaw/shared';
import { query, withTransaction } from './db.js';
import {
  createPackageWithSnapshotTx,
  createPackageVersionWithSnapshotTx,
  getPackage,
  getVersion,
} from './package-service.js';
import { getSkillVersionDetail, listSkillVersions } from './skill-version-service.js';
import { generateText } from './llm-service.js';

const MAX_CAPTURED_TEXT = 32 * 1024;

export class WorkflowServiceError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status = 422,
  ) {
    super(message);
    this.name = 'WorkflowServiceError';
  }
}

function asDefinition(value: unknown): WorkflowDefinition {
  const errors = validateWorkflowDefinition(value);
  if (errors.length) {
    const error = new WorkflowServiceError('工作流结构不合法，请修复标记的节点或连线。', 'WORKFLOW_INVALID');
    Object.assign(error, { validationErrors: errors });
    throw error;
  }
  return value as WorkflowDefinition;
}

function clip(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return value.length > MAX_CAPTURED_TEXT
    ? { text: value.slice(0, MAX_CAPTURED_TEXT), truncated: true }
    : { text: value };
}

function renderTemplate(template: unknown, input: string, results: Map<string, unknown>): string {
  if (typeof template !== 'string') {
    throw new WorkflowServiceError('节点模板必须是文本。', 'WORKFLOW_INVALID');
  }
  return template.replace(/{{\s*\$(input|node\.([A-Za-z0-9_-]+)\.output(?:\.(text|passed))?)\s*}}/g, (_all, value: string, nodeId?: string, field?: string) => {
    if (value === 'input') return input;
    const output = nodeId ? results.get(nodeId) : undefined;
    if (field === 'passed' && output && typeof output === 'object' && 'passed' in output && typeof output.passed === 'boolean') {
      return String(output.passed);
    }
    const text = field !== 'passed' && output && typeof output === 'object' && 'text' in output
      ? (output as { text?: unknown }).text
      : undefined;
    if (typeof text !== 'string') {
      throw new WorkflowServiceError('模板引用的上游节点输出不可用。', 'WORKFLOW_VARIABLE_UNAVAILABLE');
    }
    return text;
  });
}

function conditionPassed(node: WorkflowNode, input: string, results: Map<string, unknown>): boolean {
  const params = node.params;
  const left = renderTemplate(params.left, input, results);
  const right = params.right === undefined ? '' : renderTemplate(String(params.right), input, results);
  switch (params.operator) {
    case 'equals': return left === right;
    case 'not_equals': return left !== right;
    case 'contains': return left.includes(right);
    case 'not_contains': return !left.includes(right);
    case 'is_empty': return !left.trim();
    case 'not_empty': return Boolean(left.trim());
    default: throw new WorkflowServiceError('条件节点使用了不支持的比较方式。', 'WORKFLOW_INVALID');
  }
}

function traceFor(nodeId: string, status: WorkflowNodeTrace['status']): WorkflowNodeTrace {
  return { nodeId, status };
}

function dbReport(value: unknown): WorkflowRunReport | null {
  if (!value || typeof value !== 'object') return null;
  const report = value as Partial<WorkflowRunReport>;
  return typeof report.runId === 'string' && typeof report.status === 'string'
    ? report as WorkflowRunReport
    : null;
}

export function validateWorkflowForSnapshot(
  definition: unknown,
  snapshot: AgentPackageDetail['snapshot'],
  options: { requireSkillBindings?: boolean } = {},
) {
  const parsed = asDefinition(definition);
  const errors = [];
  for (const node of parsed.nodes) {
    if (node.type !== 'skill') continue;
    const { skillVersionId, packageId, skillId, skillDirName } = node.params;
    if (skillVersionId || packageId || (skillId && !skillDirName && !snapshot.skills.some(s => s.id === skillId))) continue;
    if (snapshot.skills.some(s => (skillId && s.id === skillId) || (skillDirName && s.dirName === skillDirName))) continue;
    if (!skillId && !skillDirName && !options.requireSkillBindings) continue;
    errors.push({
        code: 'WORKFLOW_SKILL_UNAVAILABLE',
        nodeId: node.id,
        message: !skillId
          ? '请先为这个 Skill 节点选择一个 Skill，再试跑工作流。'
          : 'Skill 节点引用的 Skill 不在当前 Agent 版本中。',
      });
  }
  if (errors.length) {
    const error = new WorkflowServiceError('工作流引用了不可用的 Skill。', 'WORKFLOW_SKILL_UNAVAILABLE');
    Object.assign(error, { validationErrors: errors });
    throw error;
  }
  return parsed;
}

function needsExternalSkillResolution(
  params: WorkflowSkillNodeParams,
  snapshot: AgentPackageDetail['snapshot'],
): boolean {
  const { packageId, skillVersionId, skillId, skillDirName } = params;
  if (skillVersionId || packageId) return true;
  return Boolean(skillId && !skillDirName && !snapshot.skills.some(s => s.id === skillId));
}

async function resolveExternalSkillBinding(
  userId: string,
  params: WorkflowSkillNodeParams,
): Promise<PackageSkill> {
  const { packageId, skillVersionId, skillId } = params;
  let ownerPackage = packageId;
  if (!ownerPackage) {
    const table = skillVersionId ? 'agent_skill_versions' : 'agent_package_skills';
    const result = await query<{ package_id: string }>(
      `select s.package_id from ${table} s join agent_packages p on p.id=s.package_id where s.id=$1 and p.user_id=$2`,
      [skillVersionId || skillId, userId],
    );
    ownerPackage = result.rows[0]?.package_id;
  }
  if (!ownerPackage) throw new Error();

  let versionId = skillVersionId;
  if (!versionId && skillId) {
    versionId = (await listSkillVersions({ authUserId: userId, packageId: ownerPackage, skillId, limit: 1 })).currentVersionId || undefined;
  }
  if (!versionId) throw new Error();

  const version = await getSkillVersionDetail({ authUserId: userId, packageId: String(ownerPackage), versionId });
  if (version.status !== 'active' || (skillId && version.skillId !== skillId)) throw new Error();
  return version.skill;
}

// Resolve external references before inserting a run or invoking a model.
export async function validateWorkflowForPackage(userId: string, definition: unknown, snapshot: AgentPackageDetail['snapshot'], requireSkillBindings = false) {
  const parsed = validateWorkflowForSnapshot(definition, snapshot, { requireSkillBindings });
  const bindings = new Map<string, PackageSkill>();
  for (const node of parsed.nodes) {
    if (node.type !== 'skill') continue;
    const params = node.params as WorkflowSkillNodeParams;
    if (!needsExternalSkillResolution(params, snapshot)) continue;
    try {
      bindings.set(node.id, await resolveExternalSkillBinding(userId, params));
    } catch {
      const error = new WorkflowServiceError('绑定的 Skill 版本不可用。', 'WORKFLOW_SKILL_UNAVAILABLE');
      throw Object.assign(error, { validationErrors: [{ code: error.code, message: error.message, nodeId: node.id }] });
    }
  }
  return { definition: parsed, bindings };
}

type Metadata = { name?: string; description?: string };
function metadata(input: Metadata) {
  if (input.name !== undefined && (typeof input.name !== 'string' || !input.name.trim())) throw new WorkflowServiceError('工作流名称不能为空。','WORKFLOW_INVALID');
  if (input.description !== undefined && typeof input.description !== 'string') throw new WorkflowServiceError('描述必须是文本。','WORKFLOW_INVALID');
  return { ...(input.name !== undefined && { name: input.name.trim() }), ...(input.description !== undefined && { description: input.description }) };
}

export async function saveWorkflow(
  userId: string,
  packageId: string,
  input: { expectedPackageVersionId: string; definition: unknown; note?: string } & Metadata,
) {
  const pkg = await getPackage(userId, packageId);
  const { definition } = await validateWorkflowForPackage(userId, input.definition, pkg.snapshot);
  const saved = await withTransaction(client => createPackageVersionWithSnapshotTx(client, {
    userId,
    packageId,
    expectedPackageVersionId: input.expectedPackageVersionId,
    source: 'manual',
    note: input.note || '保存工作流',
    snapshot: { ...pkg.snapshot, name: pkg.name, description: pkg.description, ...metadata(input), workflow: definition },
  }));
  return { ...await getPackage(userId, packageId), savedVersionId: String(saved.packageVersionId) };
}

/**
 * A workflow is versioned through the same durable container as an Agent, but
 * its first save must not require a pre-existing Skill or Agent selection.
 */
export async function createWorkflow(
  userId: string,
  definition: unknown,
  meta: Metadata = {},
) {
  const snapshot = {
    name: '未命名工作流',
    description: '通过工作流编辑器创建的草稿。',
    versionLabel: 'v1',
    agentMd: '按照工作流节点完成用户请求。',
    rubricMd: '',
    skills: [],
    ...metadata(meta),
  } satisfies AgentPackageDetail['snapshot'];
  const { definition: parsed } = await validateWorkflowForPackage(userId, definition, snapshot);
  const created = await withTransaction(client => createPackageWithSnapshotTx(
    client,
    userId,
    { ...snapshot, workflow: parsed },
    'manual',
  ));
  return { ...await getPackage(userId, created.packageId), savedVersionId: String(created.packageVersionId) };
}

interface WorkflowExecutionContext {
  input: { content: string; model?: string };
  snapshot: AgentPackageDetail['snapshot'];
  signal?: AbortSignal;
  recordInput: (value: unknown) => void;
  bindings: Map<string, PackageSkill>;
  results: Map<string, unknown>;
}

async function executeLoopNode(node: WorkflowNode, context: WorkflowExecutionContext) {
  const { input, snapshot, results } = context;
  const iterations = Number(node.params.iterations);
  const instruction = renderTemplate(node.params.promptTemplate, input.content, results);
  context.recordInput(instruction);
  let previous = '';
  for (let index = 0; index < iterations; index += 1) {
    previous = await generateText({
      model: typeof node.params.model === 'string' ? node.params.model : input.model,
      systemPrompt: snapshot.agentMd,
      userPrompt: [
        `循环任务：${instruction}`,
        `工作流输入：${input.content}`,
        previous ? `上一轮结果：${previous}` : '这是第一轮处理，请直接开始。',
        `当前为第 ${index + 1} / ${iterations} 轮，请输出可供下一轮继续使用的结果。`,
      ].join('\n\n'),
      signal: context.signal,
      maxTokens: 2_000,
      hidePromptContentInLogs: true,
    });
  }
  return { text: previous, iterations };
}

async function executeWorkflowNode(node: WorkflowNode, context: WorkflowExecutionContext): Promise<unknown> {
  const { input, snapshot, results } = context;
  switch (node.type) {
    case 'start': return { text: input.content };
    case 'condition': return { passed: conditionPassed(node, input.content, results) };
    case 'loop': return executeLoopNode(node, context);
    case 'end': return { text: renderTemplate(node.params.outputTemplate, input.content, results) };
  }
  const template = node.type === 'skill' ? node.params.inputTemplate : node.params.promptTemplate;
  const prompt = renderTemplate(template, input.content, results);
  context.recordInput(prompt);
  let systemPrompt = snapshot.agentMd;
  if (node.type === 'skill') {
    const skill = context.bindings.get(node.id) || snapshot.skills.find(item => item.id === node.params.skillId || (node.params.skillDirName && item.dirName === node.params.skillDirName));
    if (!skill) {
      throw new WorkflowServiceError('试跑时找不到固定版本的 Skill。', 'WORKFLOW_SKILL_UNAVAILABLE');
    }
    systemPrompt = `${snapshot.agentMd}\n\n[Skill: ${skill.name}]\n${skill.skillMd}`;
  }
  return {
    text: await generateText({
      model: typeof node.params.model === 'string' ? node.params.model : input.model,
      systemPrompt,
      userPrompt: prompt,
      signal: context.signal,
      maxTokens: 2_000,
      hidePromptContentInLogs: true,
    }),
  };
}

async function findExistingWorkflowRun(
  userId: string,
  packageId: string,
  sessionId: string,
): Promise<WorkflowRunReport | null> {
  const existing = await query<{ report_json: unknown }>(
    `select r.report_json from arena_runs r
       join agent_packages p on p.id = r.package_id
      where r.package_id = $1 and p.user_id = $2 and r.target_kind = 'workflow' and r.session_id = $3
      order by r.id desc limit 1`,
    [packageId, userId, sessionId],
  );
  return dbReport(existing.rows[0]?.report_json);
}

function reorderTraceToExecutionOrder(traces: WorkflowNodeTrace[], currentTrace: WorkflowNodeTrace) {
  // Move visited nodes to execution order, keeping untaken branches at the end.
  const firstQueuedIndex = traces.findIndex(t => t.status === 'queued');
  const currentIndex = traces.indexOf(currentTrace);
  if (firstQueuedIndex >= 0 && firstQueuedIndex < currentIndex) {
    traces.splice(currentIndex, 1);
    traces.splice(firstQueuedIndex, 0, currentTrace);
  }
}

function isNodeBlockedByUnavailableUpstream(node: WorkflowNode, unavailable: Set<string>): boolean {
  const templates = node.type === 'condition'
    ? [node.params.left, node.params.right]
    : [node.params.promptTemplate, node.params.inputTemplate, node.params.outputTemplate];
  return templates.some(
    t => typeof t === 'string' && [...t.matchAll(/{{\s*\$node\.([A-Za-z0-9_-]+)\.output(?:\.(?:text|passed))?\s*}}/g)].some(m => unavailable.has(m[1])),
  );
}

function isConfigurableRetryNode(node: WorkflowNode): boolean {
  return node.type === 'llm' || node.type === 'skill' || node.type === 'loop';
}

function resolveNodeRetries(node: WorkflowNode): number {
  if (!isConfigurableRetryNode(node)) return 0;
  return Math.min(3, Math.max(0, Math.trunc(Number(node.params.retryCount) || 0)));
}

function recordContinuableNodeFailure(
  node: WorkflowNode,
  currentTrace: WorkflowNodeTrace,
  caught: unknown,
  report: WorkflowRunReport,
  unavailable: Set<string>,
) {
  const error = caught instanceof WorkflowServiceError
    ? caught
    : new WorkflowServiceError('节点执行失败。', 'WORKFLOW_RUN_FAILED');
  unavailable.add(node.id);
  currentTrace.status = 'failed';
  currentTrace.error = { code: error.code, message: error.message, retryable: !(caught instanceof WorkflowServiceError) };
  report.error ??= { code: error.code, message: error.message };
}

async function executeNodeWithRetry(
  node: WorkflowNode,
  currentTrace: WorkflowNodeTrace,
  context: Omit<WorkflowExecutionContext, 'recordInput'>,
  report: WorkflowRunReport,
  unavailable: Set<string>,
): Promise<unknown> {
  const configurable = isConfigurableRetryNode(node);
  const retries = resolveNodeRetries(node);
  for (let attempt = 0; ; attempt++) {
    if (context.signal?.aborted) throw new WorkflowServiceError('试跑已停止或超时。', 'WORKFLOW_ABORTED');
    try {
      const output = await executeWorkflowNode(node, {
        ...context,
        recordInput: value => { currentTrace.input = clip(value); },
      });
      context.results.set(node.id, output);
      currentTrace.output = clip(output);
      currentTrace.status = 'succeeded';
      return output;
    } catch (caught) {
      if (context.signal?.aborted) throw new WorkflowServiceError('试跑已停止或超时。', 'WORKFLOW_ABORTED');
      if (attempt < retries && !(caught instanceof WorkflowServiceError)) continue;
      if (!configurable || node.params.errorMode !== 'continue') throw caught;
      recordContinuableNodeFailure(node, currentTrace, caught, report, unavailable);
      return undefined;
    }
  }
}

function findNextWorkflowNode(
  definition: WorkflowDefinition,
  current: WorkflowNode,
  output: unknown,
): WorkflowNode {
  const nextEdge = definition.edges.find(edge => edge.from === current.id && (
    current.type !== 'condition' || edge.condition === String((output as { passed: boolean }).passed)
  ));
  if (!nextEdge) throw new WorkflowServiceError('工作流找不到下一节点。', 'WORKFLOW_INVALID');
  return definition.nodes.find(node => node.id === nextEdge.to)!;
}

function markRemainingQueuedAsSkipped(traces: WorkflowNodeTrace[]) {
  for (const item of traces) {
    if (item.status === 'queued') item.status = 'skipped';
  }
}

function finalizeFailedWorkflowReport(report: WorkflowRunReport, caught: unknown) {
  const error = caught instanceof WorkflowServiceError
    ? caught
    : new WorkflowServiceError('工作流试跑失败，请检查节点配置或稍后重试。', 'WORKFLOW_RUN_FAILED', 502);
  const active = report.traces.find(item => item.status === 'running');
  if (active) {
    active.status = 'failed';
    active.endedAt = new Date().toISOString();
    active.durationMs = Date.parse(active.endedAt) - Date.parse(active.startedAt!);
    active.error = { code: error.code, message: error.message, retryable: error.code === 'WORKFLOW_RUN_FAILED' };
  }
  markRemainingQueuedAsSkipped(report.traces);
  report.status = 'failed';
  report.error = { code: error.code, message: error.message };
}

export async function runWorkflow(
  userId: string,
  packageId: string,
  input: { packageVersionId: string; requestId: string; content: string; model?: string },
  signal?: AbortSignal,
): Promise<WorkflowRunReport> {
  if (!input.requestId.trim() || !input.content.trim()) {
    throw new WorkflowServiceError('requestId 和输入内容不能为空。', 'WORKFLOW_INVALID');
  }
  const sessionId = `workflow:${input.requestId}`;
  const previous = await findExistingWorkflowRun(userId, packageId, sessionId);
  if (previous) return previous;

  const version = await getVersion(userId, packageId, input.packageVersionId);
  if (!version.snapshot.workflow) {
    throw new WorkflowServiceError('该 Agent 版本尚未配置工作流。', 'WORKFLOW_NOT_CONFIGURED');
  }
  const { definition, bindings } = await validateWorkflowForPackage(userId, version.snapshot.workflow, version.snapshot, true);
  const now = new Date().toISOString();
  const report: WorkflowRunReport = {
    runId: randomUUID(),
    packageId,
    packageVersionId: String(version.id),
    requestId: input.requestId,
    status: 'running',
    input: input.content,
    traces: definition.nodes.map(node => ({ ...traceFor(node.id, 'queued'), name: node.name, type: node.type })),
    startedAt: now,
  };
  const inserted = await query<{ id: number }>(
    `insert into arena_runs (session_id, package_id, target_kind, target_ref, model, state, report_json, created_at, updated_at)
     values ($1, $2, 'workflow', $3, $4, 1, $5, $6, $6) returning id`,
    [sessionId, packageId, String(version.id), input.model || null, JSON.stringify(report), now],
  );
  const runRowId = inserted.rows[0]!.id;
  const unavailable = new Set<string>();
  const nodeResults = new Map<string, unknown>();
  const trace = (nodeId: string) => report.traces.find(item => item.nodeId === nodeId)!;

  try {
    let current = definition.nodes.find(node => node.type === 'start')!;
    while (current) {
      const currentTrace = trace(current.id);
      currentTrace.status = 'running';
      currentTrace.startedAt = new Date().toISOString();
      reorderTraceToExecutionOrder(report.traces, currentTrace);
      currentTrace.input = current.type === 'start' ? clip(input.content) : clip(current.params);

      if (isNodeBlockedByUnavailableUpstream(current, unavailable)) {
        unavailable.add(current.id);
        currentTrace.status = 'skipped';
        currentTrace.endedAt = currentTrace.startedAt;
        currentTrace.durationMs = 0;
        // An unavailable predicate cannot choose either branch.
        if (current.type === 'end' || current.type === 'condition') break;
        current = findNextWorkflowNode(definition, current, undefined);
        continue;
      }

      const output = await executeNodeWithRetry(
        current,
        currentTrace,
        { input, snapshot: version.snapshot, results: nodeResults, bindings, signal },
        report,
        unavailable,
      );
      currentTrace.endedAt = new Date().toISOString();
      currentTrace.durationMs = Date.parse(currentTrace.endedAt) - Date.parse(currentTrace.startedAt!);
      if (current.type === 'end') {
        report.output = (output as { text: string }).text;
        break;
      }
      current = findNextWorkflowNode(definition, current, output);
    }
    report.status = report.error ? 'failed' : 'succeeded';
    markRemainingQueuedAsSkipped(report.traces);
  } catch (caught) {
    finalizeFailedWorkflowReport(report, caught);
  } finally {
    report.endedAt = new Date().toISOString();
    await query('update arena_runs set state = $1, report_json = $2, updated_at = $3 where id = $4', [
      report.status === 'succeeded' ? 2 : 3,
      JSON.stringify(report),
      report.endedAt,
      runRowId,
    ]);
  }
  return report;
}

export async function getWorkflowRun(userId: string, packageId: string, runId: string) {
  const result = await query<{ report_json: unknown }>(
    `select r.report_json from arena_runs r join agent_packages p on p.id = r.package_id
      where r.package_id = $1 and p.user_id = $2 and r.target_kind = 'workflow'
        and r.report_json->>'runId' = $3 order by r.id desc limit 1`,
    [packageId, userId, runId],
  );
  const report = dbReport(result.rows[0]?.report_json);
  if (!report) throw new WorkflowServiceError('找不到工作流运行记录。', 'WORKFLOW_RUN_NOT_FOUND', 404);
  return report;
}

export async function listWorkflowRuns(userId: string, packageId: string) {
  const result = await query<{ runId: string; status: WorkflowRunReport['status']; startedAt: string }>(
    `select r.report_json->>'runId' as "runId", r.report_json->>'status' as status, r.report_json->>'startedAt' as "startedAt"
       from arena_runs r join agent_packages p on p.id=r.package_id
       where p.id=$1 and p.user_id=$2 and r.target_kind='workflow' order by r.id desc limit 20`, [packageId, userId]);
  return result.rows;
}

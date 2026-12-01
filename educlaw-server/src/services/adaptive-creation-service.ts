import { createHash, randomUUID } from 'node:crypto';
import { getAdaptiveExecutionQuestion } from '@educlaw/shared';
import type {
  AdaptiveCandidate,
  AdaptiveArtifactList,
  AdaptiveCreationChange,
  AdaptiveCreationQuestion,
  AdaptiveCreationSession,
  AdaptiveEvidence,
  AdaptiveFileEdit,
  AdaptiveShareMaterials,
  AgentPackageSnapshot,
  PackageSkill,
  SkillFileChange,
} from '@educlaw/shared';
import { query, withTransaction, type Queryable } from './db.js';
import {
  adaptiveBundleFiles,
  adaptiveFileChange,
  mergeAdaptiveBundle,
} from './adaptive-bundle-merge.js';
import {
  applyAdaptiveCreationBaseChanges,
  resolveAdaptiveCreationBase,
  saveAdaptiveCreationBasePreview,
  validateAdaptiveCreationAllowedPaths,
} from './adaptive-creation-base.js';
import {
  applyAdaptiveCognition,
  pendingTeacherTurns,
  type AdaptiveCognitionProposal,
} from './adaptive-creation-cognition.js';
import { createPackageWithSnapshotTx } from './package-service.js';
import { attachAdaptiveSkillMatchingScope } from './skill-auto-selection.js';
import { normalizeEducationEvidence } from './guided-education-policy.js';
import { missingSkillBundleLinks } from './skill-bundle.js';
import {
  extractSkillFrontmatterValue,
  validateSkillMdStandard,
} from './skill-markdown-validation.js';

export type AdaptiveProposal = Pick<
  AdaptiveCandidate,
  'rule' | 'sourceId' | 'quote'
> & { conflictsWith?: { sourceId: string; quote: string }[] };
type Manuscript = { name: string; skillMd: string; matchingScope?: string[][] };
type Preview = NonNullable<AdaptiveCreationSession['preview']>;
type Adaptation = NonNullable<AdaptiveCreationSession['adaptation']>;
type PreviewRequest = NonNullable<
  AdaptiveCreationSession['previewRequests']
>[number];
const scopeDimensions = [
  'educational_goal',
  'audience_context',
  'completion_evidence',
] as const;
type CreationScope = Partial<Record<(typeof scopeDimensions)[number], string>>;
type CreationInput = { goal: string; rules: string[]; scope?: CreationScope };

export interface AdaptiveCreationHarness {
  analyse(
    evidence: readonly AdaptiveEvidence[],
    signal?: AbortSignal,
    context?: {
      teacherTurns: readonly AdaptiveEvidence[];
      educationDraft: AdaptiveCreationSession['educationDraft'];
      hasBase: boolean;
      question: AdaptiveCreationSession['creationQuestion'];
    },
  ): Promise<{
    objective: string;
    candidates: AdaptiveProposal[];
    cognition?: AdaptiveCognitionProposal;
  }>;
  compose(input: CreationInput, signal: AbortSignal): Promise<Manuscript>;
  adapt?(
    input: CreationInput & {
      skill: PackageSkill;
      paths: string[];
      previousRules?: string[];
    },
    signal: AbortSignal,
  ): Promise<unknown>;
}

export class AdaptiveCreationError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = 'AdaptiveCreationError';
  }
}

function conflict(): never {
  throw new AdaptiveCreationError(
    'ADAPTIVE_REVISION_CONFLICT',
    '草稿已更新，请重新打开当前版本。',
    409,
  );
}

function checkRevision(session: AdaptiveCreationSession, revision: number) {
  if (session.revision !== revision || session.saved) conflict();
}

function findPreviewRequest(
  session: AdaptiveCreationSession,
  request: PreviewRequest,
) {
  const original = session.previewRequests?.find(
    (item) => item.id === request.id,
  );
  if (
    original &&
    (original.allowPending !== request.allowPending ||
      original.revision !== request.revision)
  ) {
    throw new AdaptiveCreationError(
      'ADAPTIVE_PREVIEW_REQUEST_CONFLICT',
      '该预览请求已对应另一份输入，若要重新生成请发起新的请求。',
      409,
    );
  }
  if (
    original &&
    ((original.previewHash &&
      (session.preview?.hash !== original.previewHash ||
        session.preview.stale)) ||
      (!original.previewHash &&
        session.previewRequests?.at(-1)?.id !== original.id))
  ) {
    throw new AdaptiveCreationError(
      'ADAPTIVE_PREVIEW_SUPERSEDED',
      '这次预览已有后续变更，请核对当前预览。',
      409,
    );
  }
  return original;
}

function archiveManuscript(
  draft: AdaptiveCreationSession,
): Pick<AdaptiveCreationSession, 'archivedManuscripts'> {
  if (
    !draft.preview ||
    draft.archivedManuscripts?.some(({ hash }) => hash === draft.preview?.hash)
  )
    return {};
  const { name, skillMd, hash, fileDiffs } = draft.preview;
  return {
    archivedManuscripts: [
      ...(draft.archivedManuscripts ?? []),
      { name, skillMd, hash, fileDiffs },
    ],
  };
}

function packageSnapshot({ name, skillMd }: Manuscript): AgentPackageSnapshot {
  const slug = extractSkillFrontmatterValue(skillMd, 'name') ?? '';
  const errors = validateSkillMdStandard(skillMd, slug);
  const missing = missingSkillBundleLinks(
    { path: 'SKILL.md', purpose: 'Skill', content: skillMd },
    new Set(['SKILL.md']),
  );
  if (missing.length) errors.push(`引用的文件不存在：${missing.join('、')}`);
  if (errors.length) {
    throw new AdaptiveCreationError(
      'ADAPTIVE_INVALID_MANUSCRIPT',
      errors.join('。'),
      422,
    );
  }
  const description = extractSkillFrontmatterValue(skillMd, 'description')!;
  return {
    name: name.trim() || slug,
    description,
    versionLabel: 'v1',
    agentMd: '# 教学助手\n\n按固定版本中的 Skill 完成老师交办的任务。',
    rubricMd: '',
    skills: [
      {
        id: slug,
        dirName: slug,
        name: name.trim() || slug,
        description,
        skillMd,
      },
    ],
  };
}

function preparePreview(draft: Manuscript): Preview {
  const snapshot = packageSnapshot(draft);
  const hash = createHash('sha256')
    .update(JSON.stringify(snapshot))
    .digest('hex');
  return {
    name: snapshot.name,
    skillMd: snapshot.skills[0].skillMd,
    hash,
    stale: false,
  };
}

function prepareAdaptationPreview(
  adaptation: Adaptation,
  changes: unknown,
): Preview {
  const { base, paths, target } = adaptation;
  const { skill, fileChanges, fileDiffs } = applyAdaptiveCreationBaseChanges(
    base,
    paths,
    changes,
    true,
  );
  const hash = createHash('sha256')
    .update(
      JSON.stringify({
        ...(base.source === 'zip'
          ? {
              source: 'zip',
              uploadId: base.uploadId,
              baseHash: createHash('sha256')
                .update(JSON.stringify(base.skill))
                .digest('hex'),
            }
          : {
              packageId: base.packageId,
              version: base.skillVersionId,
              head: base.expectedPackageVersionId,
            }),
        target,
        paths,
        changes: fileChanges.map(
          ({ path, operation, reason, content, purpose }) => [
            path,
            operation,
            reason,
            content,
            purpose,
          ],
        ),
      }),
    )
    .digest('hex');
  return {
    name: skill.name,
    skillMd: skill.skillMd,
    hash,
    stale: false,
    fileChanges,
    fileDiffs,
  };
}

function verifyProposals(
  evidence: readonly AdaptiveEvidence[],
  suggestions: AdaptiveProposal[],
  previous: AdaptiveCandidate[],
) {
  const existing = new Set(previous.map(({ rule }) => rule));
  const candidates = [...previous];
  for (const suggestion of suggestions) {
    const rule = suggestion.rule.trim();
    const quote = suggestion.quote.trim();
    const source = evidence.find(({ id }) => id === suggestion.sourceId);
    if (
      !rule ||
      !quote ||
      !source?.content.includes(quote) ||
      existing.has(rule)
    )
      continue;
    existing.add(rule);
    candidates.push({
      id: randomUUID(),
      rule,
      quote,
      sourceId: source.id,
      status: 'pending',
    });
  }
  const links = new Map(
    candidates.map((candidate) => [
      candidate.id,
      new Set(candidate.conflictsWith),
    ]),
  );
  for (const suggestion of suggestions) {
    const candidate = candidates.find(
      (item) =>
        item.sourceId === suggestion.sourceId &&
        item.quote === suggestion.quote.trim(),
    );
    if (!candidate) continue;
    for (const reference of suggestion.conflictsWith ?? []) {
      const other = candidates.find(
        (item) =>
          item.sourceId === reference.sourceId &&
          item.quote === reference.quote.trim(),
      );
      if (other && other.id !== candidate.id) {
        links.get(candidate.id)!.add(other.id);
        links.get(other.id)!.add(candidate.id);
      }
    }
  }
  return candidates.map((item) => {
    const related = links.get(item.id)!;
    return related.size ? { ...item, conflictsWith: [...related] } : item;
  });
}

function sameExecutionQuestion(
  left: AdaptiveCreationQuestion | null | undefined,
  right: AdaptiveCreationQuestion,
) {
  return (
    left?.impact === 'execution_rule' &&
    left.dimension === right.dimension &&
    left.text === right.text
  );
}

function bindQuestionOptions(
  question: AdaptiveCreationQuestion,
  candidates: AdaptiveCandidate[],
) {
  return question.options?.flatMap((option) => {
    const matches = candidates.filter(
      (candidate) =>
        candidate.sourceId === option.sourceId &&
        candidate.quote === option.quote.trim() &&
        (option.candidateId
          ? candidate.id === option.candidateId
          : !option.rule || candidate.rule === option.rule.trim()),
    );
    return matches.length === 1
      ? [{ ...option, candidateId: matches[0].id }]
      : [];
  });
}

async function readSessionState(
  db: Queryable,
  userId: string,
  id: string,
  lock = false,
) {
  const result = await db.query<{
    draft: AdaptiveCreationSession;
    workspace: string;
    previewLeaseExpired: boolean;
  }>(
    `select draft, coalesce(workspace_id, id) as workspace,
      (preview_lease_expires_at is null or preview_lease_expires_at <= clock_timestamp())
        as "previewLeaseExpired"
      from skill_adaptive_creation_sessions where user_id = $1 and id = $2${lock ? ' for update' : ''}`,
    [userId, id],
  );
  if (!result.rows[0]) {
    throw new AdaptiveCreationError(
      'ADAPTIVE_SESSION_NOT_FOUND',
      '找不到此创建草稿。',
      404,
    );
  }
  const { draft, workspace, previewLeaseExpired } = result.rows[0];
  return { session: { ...draft, workspaceId: workspace }, previewLeaseExpired };
}

async function readSession(
  db: Queryable,
  userId: string,
  id: string,
  lock = false,
) {
  return (await readSessionState(db, userId, id, lock)).session;
}

// Check expiry after locking the claimed revision, including after any lock wait.
const activePreviewLeaseFence = `exists (
  select 1 from (
    select preview_lease_expires_at from skill_adaptive_creation_sessions
    where user_id = $1 and id = $2 and revision = $3 for update
  ) locked where locked.preview_lease_expires_at > clock_timestamp()
)`;

async function writeSession(
  db: Queryable,
  userId: string,
  current: AdaptiveCreationSession,
  changes: Partial<AdaptiveCreationSession>,
  options: { leaseMs?: number; leaseFence?: 'active' | 'expired' } = {},
): Promise<AdaptiveCreationSession> {
  const next = { ...current, ...changes, revision: current.revision + 1 };
  const leaseFence =
    options.leaseFence === 'active'
      ? `and ${activePreviewLeaseFence}`
      : options.leaseFence === 'expired'
        ? 'and (preview_lease_expires_at is null or preview_lease_expires_at <= clock_timestamp())'
        : '';
  const result = await db.query(
    `with changed as (
       update skill_adaptive_creation_sessions
       set draft = $4::jsonb, revision = $5,
         preview_lease_expires_at = clock_timestamp() + $6::integer * interval '1 millisecond'
       where user_id = $1 and id = $2 and revision = $3 ${leaseFence}
       returning coalesce(workspace_id, id) as workspace
     )
     insert into skill_adaptive_creation_workspaces (id, user_id, revision)
       select workspace, $1, 1 from changed
     on conflict (id) do update set revision = skill_adaptive_creation_workspaces.revision + 1`,
    [
      userId,
      current.id,
      current.revision,
      JSON.stringify(next),
      next.revision,
      options.leaseMs ?? null,
    ],
  );
  if (result.rowCount !== 1) conflict();
  return next;
}

async function heartbeatPreview(
  userId: string,
  id: string,
  revision: number,
  leaseMs: number,
) {
  const lease = await query<{ remainingMs: number }>(
    `select floor(extract(epoch from (preview_lease_expires_at - clock_timestamp())) * 1000)::integer as "remainingMs"
      from skill_adaptive_creation_sessions
      where user_id = $1 and id = $2 and revision = $3
        and preview_lease_expires_at > clock_timestamp()`,
    [userId, id, revision],
  );
  const remaining = lease.rows[0]?.remainingMs ?? 0;
  // Poll for ownership loss without writing on every poll.
  if (remaining <= 0 || remaining > leaseMs / 2) return remaining;
  const renewed = await query(
    `update skill_adaptive_creation_sessions
      set preview_lease_expires_at = clock_timestamp() + $4::integer * interval '1 millisecond'
      where user_id = $1 and id = $2 and revision = $3
        and ${activePreviewLeaseFence}`,
    [userId, id, revision, leaseMs],
  );
  return renewed.rowCount === 1 ? leaseMs : 0;
}

function acceptedRules(draft: AdaptiveCreationSession) {
  return draft.candidates
    .filter(({ status }) => status === 'accepted')
    .map(({ rule }) => rule);
}

function activeRuleConflicts(
  draft: AdaptiveCreationSession,
  candidate: AdaptiveCandidate,
) {
  return draft.candidates.filter(
    (item) =>
      item.status === 'accepted' && candidate.conflictsWith?.includes(item.id),
  );
}

function conflictingRules(): never {
  throw new AdaptiveCreationError(
    'ADAPTIVE_RULE_CONFLICT',
    '这几条做法在同一情境下有冲突。请核对后明确选择要采纳的做法。',
    409,
  );
}

function instructionsSection(markdown: string) {
  const headings: { text: string; start: number; end: number }[] = [];
  const fences: { start: number; end: number }[] = [];
  let open: { marker: string; start: number } | undefined;
  for (const line of markdown.matchAll(
    /^ {0,3}(`{3,}|~{3,}|#{1,2})([^\r\n]*)\r?$/gm,
  )) {
    const [, marker, text] = line;
    if (open) {
      if (
        marker[0] === open.marker[0] &&
        marker.length >= open.marker.length &&
        !text.trim()
      ) {
        fences.push({ start: open.start, end: line.index! + line[0].length });
        open = undefined;
      }
    } else if (marker[0] !== '#') {
      open = { marker, start: line.index! };
    } else if (/^[ \t]+\S/u.test(text)) {
      headings.push({
        text: text.trim(),
        start: line.index!,
        end: line.index! + line[0].length,
      });
    }
  }
  if (open) fences.push({ start: open.start, end: markdown.length });
  const instructions = headings.filter(({ text }) =>
    /^Instructions$/i.test(text),
  );
  if (instructions.length !== 1) return undefined;
  const start = instructions[0].end;
  const end =
    headings[headings.indexOf(instructions[0]) + 1]?.start ?? markdown.length;
  return {
    start,
    end,
    fences,
    endsInFence: Boolean(open && end === markdown.length),
  };
}

type ManagedRule = { id: string; rule: string };
const ruleMarker = (id: string) => `<!-- innoskill-rule:${id} -->`;

function ruleBlock({ id, rule }: ManagedRule, eol: string) {
  return [
    '',
    ruleMarker(id),
    `- ${rule.replace(/\r?\n/g, eol + '  ')}`,
    `<!-- /innoskill-rule:${id} -->`,
    '',
    '',
  ].join(eol);
}

function managedRulePosition(markdown: string, id: string, block: string) {
  const section = instructionsSection(markdown);
  const position = markdown.indexOf(block);
  const marker = ruleMarker(id);
  if (
    !section ||
    position < section.start ||
    position + block.length > section.end ||
    markdown.indexOf(marker) !== markdown.lastIndexOf(marker) ||
    section.fences.some(
      ({ start, end }) => position < end && position + block.length > start,
    )
  )
    return -1;
  return position;
}

function appendManagedRules(markdown: string, rules: readonly ManagedRule[]) {
  if (!rules.length) return markdown;
  const section = instructionsSection(markdown);
  if (!section || section.endsInFence)
    throw new AdaptiveCreationError(
      'ADAPTIVE_RECONCILIATION_REQUIRED',
      '手稿中的 Instructions 无法安全定位，请核对后重试。',
      409,
    );
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  return (
    markdown.slice(0, section.end) +
    rules.map((rule) => ruleBlock(rule, eol)).join('') +
    markdown.slice(section.end)
  );
}

function mergeManuscript(
  draft: AdaptiveCreationSession,
  previous: Preview,
  rules: string[],
) {
  const reconcile = (message: string): never => {
    throw new AdaptiveCreationError(
      'ADAPTIVE_RECONCILIATION_REQUIRED',
      message,
      409,
    );
  };
  const prior = draft.mergeBase?.rules ?? [];
  const base = draft.mergeBase?.managedRules ?? [];
  const unmanaged = prior.filter(
    (rule) => !base.some((item) => item.rule === rule),
  );
  const accepted = draft.candidates.filter(
    ({ status }) => status === 'accepted',
  );
  const byId = new Map(accepted.map(({ id, rule }) => [id, rule]));
  const unanchored = unmanaged.find((rule) => !rules.includes(rule));
  if (unanchored)
    reconcile(
      `原先采纳的做法「${unanchored}」已撤回。请核对手稿中对应的内容，再确认预览。`,
    );

  let skillMd = previous.skillMd;
  const eol = skillMd.includes('\r\n') ? '\r\n' : '\n';
  const managedRules: ManagedRule[] = [];
  for (const { id, rule } of base) {
    const updated = byId.get(id);
    if (updated !== rule) {
      const original = ruleBlock({ id, rule }, eol);
      const position = managedRulePosition(skillMd, id, original);
      if (position < 0)
        reconcile(
          `手稿中「${rule}」的位置已改动或不唯一。请核对手稿并保留你希望采用的内容。`,
        );
      skillMd =
        skillMd.slice(0, position) +
        (updated ? ruleBlock({ id, rule: updated }, eol) : '') +
        skillMd.slice(position + original.length);
    }
    if (updated) managedRules.push({ id, rule: updated });
  }

  const included = new Set([
    ...unmanaged,
    ...managedRules.map(({ rule }) => rule),
  ]);
  const added: ManagedRule[] = [];
  for (const { id, rule } of accepted) {
    if (included.has(rule)) continue;
    if (skillMd.includes(ruleMarker(id)))
      reconcile(`请核对手稿中「${rule}」的位置。`);
    added.push({ id, rule });
    included.add(rule);
  }
  return {
    skillMd: appendManagedRules(skillMd, added),
    managedRules: [...managedRules, ...added],
  };
}

function requirePreview(session: AdaptiveCreationSession): Preview {
  if (!session.preview || session.generating) conflict();
  return session.preview;
}

function stalePreview(preview: Preview | null) {
  return preview && { ...preview, stale: true };
}

function generationGoal(
  session: AdaptiveCreationSession,
  scope?: CreationScope,
) {
  if (scope?.educational_goal) return scope.educational_goal;
  if (
    scopeDimensions.some((dimension) =>
      session.educationWithdrawn?.includes(dimension),
    )
  ) {
    return '为老师创建一个教学 Skill。';
  }
  const opening = session.evidence.find(({ kind }) => kind === 'teacher');
  const unadoptedQuotes = session.candidates
    .filter(
      ({ sourceId, status }) =>
        sourceId === opening?.id && status !== 'accepted',
    )
    .map(({ quote }) => quote)
    .sort((a, b) => b.length - a.length);
  const goal = unadoptedQuotes.reduce(
    (current, quote) => current.replaceAll(quote, ''),
    session.goal,
  );
  return /[\p{L}\p{N}]/u.test(goal)
    ? goal.trim()
    : '为老师创建一个教学 Skill。';
}

function generationScope(
  session: AdaptiveCreationSession,
): CreationScope | undefined {
  const unadopted = session.candidates
    .filter(({ status }) => status !== 'accepted')
    .map(({ quote }) => normalizeEducationEvidence(quote))
    .filter(Boolean);
  const scope: CreationScope = {};
  for (const dimension of scopeDimensions) {
    const section = session.educationDraft?.[dimension];
    if (!section) continue;
    const quotes = section.evidence.flatMap(({ source, quote }) => {
      if (source !== 'user_explicit' || !quote) return [];
      const normalized = normalizeEducationEvidence(quote);
      return normalized &&
        !unadopted.some(
          (pending) =>
            normalized.includes(pending) || pending.includes(normalized),
        )
        ? [quote]
        : [];
    });
    if (quotes.length) scope[dimension] = [...new Set(quotes)].join('\n');
  }
  return Object.keys(scope).length ? scope : undefined;
}

export function createAdaptiveCreationService(
  harness: AdaptiveCreationHarness,
  { leaseMs = 60_000, pollMs = 1_000 } = {},
) {
  const activeAnalyses = new Map<string, Promise<AdaptiveCreationSession>>();
  const activePreviews = new Map<
    string,
    { revision: number; controller: AbortController }
  >();

  async function get(userId: string, id: string) {
    const { session, previewLeaseExpired } = await readSessionState(
      { query },
      userId,
      id,
    );
    if (!session.generating || !previewLeaseExpired) return session;
    try {
      return await writeSession(
        { query },
        userId,
        session,
        { generating: false },
        { leaseFence: 'expired' },
      );
    } catch (error) {
      if (
        error instanceof AdaptiveCreationError &&
        error.code === 'ADAPTIVE_REVISION_CONFLICT'
      ) {
        return readSession({ query }, userId, id);
      }
      throw error;
    }
  }

  async function writeInputs(
    userId: string,
    current: AdaptiveCreationSession,
    changes: Partial<AdaptiveCreationSession>,
  ) {
    const next = await writeSession({ query }, userId, current, {
      bundleMerge: undefined,
      ...changes,
      generating: false,
    });
    if (current.generating) {
      const active = activePreviews.get(current.id);
      if (active?.revision === current.revision) active.controller.abort();
    }
    return next;
  }

  async function recordPreviewRequest(
    userId: string,
    current: AdaptiveCreationSession,
    request: PreviewRequest,
    changes: Partial<AdaptiveCreationSession>,
    leaseDurationMs?: number,
  ) {
    try {
      const session = await writeSession(
        { query },
        userId,
        current,
        {
          ...changes,
          previewRequests: [...(current.previewRequests ?? []), request],
        },
        { leaseMs: leaseDurationMs },
      );
      return { session, claimed: true };
    } catch (error) {
      if (
        error instanceof AdaptiveCreationError &&
        error.code === 'ADAPTIVE_REVISION_CONFLICT'
      ) {
        const latest = await get(userId, current.id);
        if (findPreviewRequest(latest, request))
          return { session: latest, claimed: false };
      }
      throw error;
    }
  }

  async function analyse(userId: string, draft: AdaptiveCreationSession) {
    const key = `${draft.id}:${draft.revision}`;
    const existing = activeAnalyses.get(key);
    if (existing) return existing;
    const work = (async () => {
      let proposed;
      const teacherTurns = pendingTeacherTurns(draft);
      const executionQuestion = getAdaptiveExecutionQuestion(draft);
      const question = executionQuestion ?? draft.creationQuestion;
      try {
        proposed = await harness.analyse(draft.evidence, undefined, {
          teacherTurns,
          educationDraft: draft.educationDraft,
          hasBase: Boolean(draft.adaptation),
          question,
        });
      } catch (error) {
        return writeSession({ query }, userId, draft, {
          analysisError:
            error instanceof AdaptiveCreationError
              ? error.message
              : '暂时无法分析，可以重试。',
        });
      }
      const candidates = verifyProposals(
        draft.evidence,
        proposed.candidates,
        draft.candidates,
      );
      const cognition =
        proposed.cognition &&
        applyAdaptiveCognition(
          { ...draft, creationQuestion: question },
          teacherTurns,
          proposed.cognition,
        );
      if (cognition?.creationQuestion?.options) {
        const question = cognition.creationQuestion;
        cognition.creationQuestion = {
          ...question,
          options: bindQuestionOptions(question, candidates),
        };
      }
      const answered =
        executionQuestion &&
        cognition &&
        !sameExecutionQuestion(cognition.creationQuestion, executionQuestion);
      return writeSession({ query }, userId, draft, {
        ...cognition,
        ...(answered && {
          executionRuleDecisions: draft.executionRuleDecisions?.filter(
            ({ question }) =>
              !sameExecutionQuestion(question, executionQuestion),
          ),
        }),
        goal:
          draft.goal ||
          proposed.objective.trim() ||
          '为老师创建一个教学 Skill。',
        candidates,
        analysisPending: false,
        analysisError: null,
      });
    })();
    activeAnalyses.set(key, work);
    try {
      return await work;
    } finally {
      activeAnalyses.delete(key);
    }
  }

  async function start(userId: string): Promise<AdaptiveCreationSession> {
    return createArtifact({ query }, userId);
  }

  async function stageZipBase(
    userId: string,
    id: string,
    revision: number,
    fileName: string,
    skills: PackageSkill[],
  ) {
    const current = await get(userId, id);
    checkRevision(current, revision);
    if (current.generating) conflict();
    return writeSession({ query }, userId, current, {
      zipBaseUpload: { id: randomUUID(), fileName, skills },
    });
  }

  async function createArtifact(
    db: Queryable,
    userId: string,
    workspaceId?: string,
    name?: string,
  ) {
    const id = randomUUID();
    const next: AdaptiveCreationSession = {
      id,
      workspaceId: workspaceId ?? id,
      ...(name ? { artifactName: name } : {}),
      revision: 0,
      goal: '',
      evidence: [],
      candidates: [],
      generating: false,
      preview: null,
      saved: null,
    };
    await db.query(
      `with member as (
        insert into skill_adaptive_creation_sessions (user_id, id, draft, workspace_id)
          values ($1, $2, $3::jsonb, $4) returning workspace_id
      )
      insert into skill_adaptive_creation_workspaces (id, user_id, revision)
        select workspace_id, $1, 0 from member
      on conflict (id) do update set revision = skill_adaptive_creation_workspaces.revision + 1`,
      [userId, id, JSON.stringify(next), next.workspaceId],
    );
    return next;
  }

  async function listArtifacts(
    userId: string,
    id: string,
  ): Promise<AdaptiveArtifactList> {
    const source = await readSession({ query }, userId, id);
    const list = await query<{
      revision: string;
      draft: AdaptiveCreationSession;
    }>(
      `select coalesce(workspace.revision, 0) as revision, member.draft
         from skill_adaptive_creation_sessions member
         left join skill_adaptive_creation_workspaces workspace
           on workspace.id = coalesce(member.workspace_id, member.id) and workspace.user_id = member.user_id
        where member.user_id = $1 and (member.workspace_id = $2 or member.id = $2)
        order by member.id <> $2, member.id`,
      [userId, source.workspaceId],
    );
    return {
      id: source.workspaceId!,
      revision: Number(list.rows[0]?.revision ?? 0),
      artifacts: list.rows.map(({ draft }) => ({
        id: draft.id,
        revision: draft.revision,
        name: draft.artifactName || draft.goal || '未命名产物',
        saved: !!draft.saved,
      })),
    };
  }

  async function addArtifact(userId: string, id: string, name: string) {
    const source = await readSession({ query }, userId, id);
    return createArtifact({ query }, userId, source.workspaceId!, name);
  }

  async function shareEvidence(
    userId: string,
    id: string,
    input: AdaptiveShareMaterials,
  ) {
    const stopped: { id: string; revision: number }[] = [];
    await withTransaction(async (db) => {
      const ids = [id, ...input.targets.map(({ artifactId }) => artifactId)];
      if (new Set(ids).size !== ids.length) conflict();
      const result = await db.query<{
        draft: AdaptiveCreationSession;
        workspace: string;
      }>(
        `select draft, coalesce(workspace_id, id) as workspace from skill_adaptive_creation_sessions
          where user_id = $1 and id = any($2::uuid[]) order by id for update`,
        [userId, ids],
      );
      const source = result.rows.find(({ draft }) => draft.id === id);
      if (
        !source ||
        result.rows.length !== ids.length ||
        result.rows.some(({ workspace }) => workspace !== source.workspace)
      ) {
        throw new AdaptiveCreationError(
          'ADAPTIVE_ARTIFACT_NOT_FOUND',
          '找不到同一工作区内的产物。',
          404,
        );
      }
      if (source.draft.revision !== input.revision) conflict();
      const evidence = source.draft.evidence.filter(
        ({ id: evidenceId, kind }) =>
          kind === 'material' && input.evidenceIds.includes(evidenceId),
      );
      if (
        !evidence.length ||
        evidence.length !== new Set(input.evidenceIds).size
      ) {
        throw new AdaptiveCreationError(
          'ADAPTIVE_MATERIAL_NOT_FOUND',
          '找不到要共享的材料。',
          422,
        );
      }
      for (const { draft } of result.rows) {
        const target = input.targets.find(
          ({ artifactId }) => artifactId === draft.id,
        );
        if (!target) continue;
        checkRevision(draft, target.revision);
        const additions = evidence.filter(
          (material) =>
            !draft.evidence.some(
              (other) =>
                other.kind === 'material' &&
                other.name === material.name &&
                other.location === material.location &&
                other.content === material.content &&
                other.uploadId === material.uploadId,
            ),
        );
        if (!additions.length) continue;
        await writeSession(
          db,
          userId,
          { ...draft, workspaceId: source.workspace },
          {
            evidence: [
              ...draft.evidence,
              ...additions.map((entry) => ({ ...entry, id: randomUUID() })),
            ],
            preview: stalePreview(draft.preview),
            bundleMerge: undefined,
            analysisPending: true,
            analysisError: null,
            generating: false,
          },
        );
        if (draft.generating) stopped.push(draft);
      }
    });
    for (const entry of stopped) {
      const active = activePreviews.get(entry.id);
      if (active?.revision === entry.revision) active.controller.abort();
    }
    return listArtifacts(userId, id);
  }

  async function save(
    userId: string,
    id: string,
    revision: number,
    hash: string,
  ) {
    return withTransaction(async (db) => {
      const current = await readSession(db, userId, id, true);
      if (
        current.saved &&
        current.preview?.hash === hash &&
        current.revision === revision + 1
      )
        return current;
      checkRevision(current, revision);
      const preview = requirePreview(current);
      if (preview.stale || preview.hash !== hash || current.bundleMerge)
        conflict();
      const executionQuestion = getAdaptiveExecutionQuestion(current);
      if (executionQuestion) {
        throw new AdaptiveCreationError(
          'ADAPTIVE_EXECUTION_DECISION_REQUIRED',
          `请先明确这项执行要求，再保存正式版本。${executionQuestion.text}`,
          409,
        );
      }
      if (
        current.candidates.some(
          (item) =>
            item.status === 'accepted' &&
            activeRuleConflicts(current, item).length,
        )
      )
        conflictingRules();
      if (current.adaptation) {
        if (!preview.fileChanges) conflict();
        if (!preview.fileChanges.length) {
          throw new AdaptiveCreationError(
            'ADAPTIVE_NO_FILE_CHANGES',
            '预览与底稿相同。修改文件后可保存为新版本。',
            422,
          );
        }
        const { base, paths, target } = current.adaptation;
        if (
          prepareAdaptationPreview(current.adaptation, preview.fileChanges)
            .hash !== hash
        )
          conflict();
        const saved = await saveAdaptiveCreationBasePreview(
          db,
          userId,
          base,
          paths,
          preview.fileChanges,
          target,
        );
        return writeSession(db, userId, current, { saved });
      }
      const created = await createPackageWithSnapshotTx(
        db,
        userId,
        packageSnapshot(preview),
        'generated',
      );
      const skillVersionId = Object.values(created.skillVersionIds)[0];
      if (!skillVersionId)
        throw new Error('Adaptive creation package missing skill version');
      return writeSession(db, userId, current, {
        saved: {
          packageId: String(created.packageId),
          skillVersionId: String(skillVersionId),
        },
      });
    });
  }

  async function generate(
    userId: string,
    current: AdaptiveCreationSession,
    request: PreviewRequest,
  ) {
    if (
      current.candidates.some(
        (item) =>
          item.status === 'accepted' &&
          activeRuleConflicts(current, item).length,
      )
    )
      conflictingRules();
    if (!current.goal && !current.preview && !current.adaptation) {
      throw new AdaptiveCreationError(
        'ADAPTIVE_EMPTY_GOAL',
        '请先描述你想创建的 Skill。',
        422,
      );
    }
    if (
      !request.allowPending &&
      (current.analysisPending ||
        current.candidates.some(({ status }) => status === 'pending'))
    ) {
      throw new AdaptiveCreationError(
        'ADAPTIVE_PENDING_CANDIDATES',
        '还有候选做法待查看。你可以采纳、搁置，或继续生成预览。',
        409,
      );
    }
    const rules = acceptedRules(current);
    if (
      current.adaptation &&
      current.mergeBase?.retainManuscript &&
      !current.mergeBase.generatedFiles &&
      current.mergeBase.rules.some((rule) => !rules.includes(rule))
    ) {
      throw new AdaptiveCreationError(
        'ADAPTIVE_RECONCILIATION_REQUIRED',
        '旧手稿没有可比较的共同稿。请核对涉及撤回做法的文件并确认当前预览。',
        409,
      );
    }
    if (current.bundleMerge) {
      throw new AdaptiveCreationError(
        'ADAPTIVE_RECONCILIATION_REQUIRED',
        '请先核对手稿与清单重叠修改的文件。',
        409,
      );
    }
    if (
      !current.adaptation &&
      current.preview &&
      current.mergeBase?.retainManuscript
    ) {
      const { skillMd, managedRules } = mergeManuscript(
        current,
        current.preview,
        rules,
      );
      const preview = preparePreview({ name: current.preview.name, skillMd });
      const recorded = await recordPreviewRequest(
        userId,
        current,
        { ...request, previewHash: preview.hash },
        {
          preview,
          mergeBase: { ...current.mergeBase, rules, managedRules },
        },
      );
      return recorded.session;
    }
    const claim = await recordPreviewRequest(
      userId,
      current,
      request,
      { generating: true },
      leaseMs,
    );
    if (!claim.claimed) return claim.session;
    const claimed = claim.session;
    const controller = new AbortController();
    const active = { revision: claimed.revision, controller };
    activePreviews.set(current.id, active);
    let finished = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    async function refreshLease() {
      if (finished || controller.signal.aborted) return;
      const startedAt = performance.now();
      const remaining =
        (await heartbeatPreview(
          userId,
          current.id,
          claimed.revision,
          leaseMs,
        )) -
        (performance.now() - startedAt);
      if (finished || controller.signal.aborted) return;
      if (remaining <= 0) {
        controller.abort();
        return;
      }
      clearTimeout(expiryTimer);
      expiryTimer = setTimeout(() => controller.abort(), remaining).unref();
      pollTimer = setTimeout(() => {
        void refreshLease().catch(() => {
          if (!finished) controller.abort();
        });
      }, pollMs).unref();
    }
    const finishPreview = (changes: Partial<AdaptiveCreationSession>) =>
      writeSession(
        { query },
        userId,
        claimed,
        { ...changes, generating: false },
        { leaseFence: 'active' },
      );
    try {
      await refreshLease();
      if (controller.signal.aborted) conflict();
      const scope = generationScope(current);
      const input = { goal: generationGoal(current, scope), rules, scope };
      let preview: Preview;
      let managedRules: ManagedRule[] | undefined;
      let generatedFiles: SkillFileChange[] | undefined;
      const retainManuscript = Boolean(
        current.adaptation &&
        current.preview &&
        current.mergeBase?.retainManuscript,
      );
      if (current.adaptation) {
        if (!harness.adapt)
          throw new Error('Adaptive creation model adapter unavailable');
        const { base, paths } = current.adaptation;
        const comparison = retainManuscript
          ? applyAdaptiveCreationBaseChanges(
              base,
              paths,
              current.mergeBase?.generatedFiles ?? [],
              true,
            ).skill
          : base.skill;
        const changes = await harness.adapt(
          {
            ...input,
            skill: comparison,
            paths,
            ...(retainManuscript && {
              previousRules: current.mergeBase?.rules,
            }),
          },
          controller.signal,
        );
        if (controller.signal.aborted) conflict();
        if (retainManuscript && current.preview) {
          const teacher = applyAdaptiveCreationBaseChanges(
            base,
            paths,
            current.preview.fileChanges ?? [],
            true,
          ).skill;
          const suggested = applyAdaptiveCreationBaseChanges(
            { ...base, skill: comparison },
            paths,
            changes,
            true,
          ).skill;
          generatedFiles = mergeAdaptiveBundle(
            base.skill,
            base.skill,
            base.skill,
            suggested,
          ).changes;
          const merged = mergeAdaptiveBundle(
            base.skill,
            comparison,
            teacher,
            suggested,
          );
          if (merged.conflicts.length) {
            return await finishPreview({
              preview: stalePreview(current.preview),
              bundleMerge: {
                previewHash: current.preview.hash,
                ...merged,
                generatedFiles,
              },
            });
          }
          preview = prepareAdaptationPreview(
            current.adaptation,
            merged.changes,
          );
        } else {
          preview = prepareAdaptationPreview(current.adaptation, changes);
          generatedFiles = preview.fileChanges;
        }
      } else {
        const manuscript = await harness.compose(input, controller.signal);
        if (controller.signal.aborted) conflict();
        const seen = new Set<string>();
        managedRules = current.candidates.flatMap(({ id, rule, status }) => {
          if (status !== 'accepted' || seen.has(rule)) return [];
          seen.add(rule);
          return [{ id, rule }];
        });
        preview = preparePreview({
          ...manuscript,
          skillMd: appendManagedRules(
            attachAdaptiveSkillMatchingScope(
              manuscript.skillMd,
              manuscript.matchingScope,
            ),
            managedRules,
          ),
        });
      }
      return await finishPreview({
        preview,
        previewRequests: claimed.previewRequests?.map((item) =>
          item.id === request.id
            ? { ...item, previewHash: preview.hash }
            : item,
        ),
        authority: retainManuscript ? current.authority : 'checklist',
        mergeBase: { rules, retainManuscript, managedRules, generatedFiles },
      });
    } catch (error) {
      const latest = await get(userId, current.id);
      if (latest.revision !== claimed.revision) conflict();
      await finishPreview({});
      throw error;
    } finally {
      finished = true;
      clearTimeout(pollTimer);
      clearTimeout(expiryTimer);
      if (activePreviews.get(current.id) === active)
        activePreviews.delete(current.id);
    }
  }

  async function change(
    userId: string,
    id: string,
    command: AdaptiveCreationChange,
  ) {
    if (command.type === 'save')
      return save(userId, id, command.revision, command.previewHash);
    if (command.type === 'cancelPreview') {
      let cancelledRevision: number | undefined;
      const next = await withTransaction(async (db) => {
        const current = await readSession(db, userId, id, true);
        const targetMatches =
          current.revision === command.revision ||
          (current.generating && current.revision === command.revision + 1);
        if (current.saved || !targetMatches) return current;
        if (current.generating) cancelledRevision = current.revision;
        return writeSession(db, userId, current, { generating: false });
      });
      const active = activePreviews.get(id);
      if (active && active.revision === cancelledRevision)
        active.controller.abort();
      return next;
    }
    const current =
      command.type === 'preview'
        ? await get(userId, id)
        : await readSession({ query }, userId, id);
    if (command.type === 'preview') {
      const request = {
        id: command.requestId ?? `revision-${command.revision}`,
        revision: command.revision,
        allowPending: command.allowPending,
      };
      if (findPreviewRequest(current, request)) return current;
      checkRevision(current, command.revision);
      if (current.generating) conflict();
      if (
        current.adaptation?.base.source === 'zip' &&
        !current.adaptation.paths.length
      ) {
        throw new AdaptiveCreationError(
          'ADAPTIVE_ZIP_SCOPE_REQUIRED',
          '请先确认这份 ZIP 底稿允许修改的文件。',
          422,
        );
      }
      return generate(userId, current, request);
    }
    checkRevision(current, command.revision);

    switch (command.type) {
      case 'turn': {
        const instruction = command.instruction.trim();
        const turnId = String(current.revision + 1);
        const added: AdaptiveEvidence[] = [
          ...(instruction
            ? [
                {
                  id: `t${turnId}`,
                  name: '老师输入',
                  kind: 'teacher' as const,
                  content: instruction,
                },
              ]
            : []),
          ...command.materials.map((material, i) => ({
            ...material,
            id: `m${turnId}-${i + 1}`,
            kind: 'material' as const,
          })),
        ];
        if (!added.length) {
          throw new AdaptiveCreationError(
            'ADAPTIVE_EMPTY_INPUT',
            '请描述教学任务或添加材料。',
            422,
          );
        }
        const draft = await writeInputs(userId, current, {
          evidence: [...current.evidence, ...added],
          analysisPending: true,
          analysisError: null,
          preview: stalePreview(current.preview),
        });
        return analyse(userId, draft);
      }
      case 'retryAnalysis':
        if (current.generating) conflict();
        return current.analysisPending ? analyse(userId, current) : current;
      case 'adopt':
      case 'defer':
      case 'reject':
      case 'localOnly': {
        const selected = current.candidates.find(
          ({ id }) => id === command.candidateId,
        );
        if (!selected) {
          throw new AdaptiveCreationError(
            'ADAPTIVE_CANDIDATE_NOT_FOUND',
            '找不到此候选做法。',
            404,
          );
        }
        const status = {
          adopt: 'accepted',
          defer: 'deferred',
          reject: 'rejected',
          localOnly: 'local_only',
        }[command.type] as Exclude<AdaptiveCandidate['status'], 'pending'>;
        const competing =
          status === 'accepted' ? activeRuleConflicts(current, selected) : [];
        if (competing.length && !command.replaceConflicts) conflictingRules();
        const executionQuestion = getAdaptiveExecutionQuestion(current);
        const resolvedQuestion =
          status === 'accepted' &&
          executionQuestion?.options?.some(
            (option) => option.candidateId === selected.id,
          )
            ? executionQuestion
            : undefined;
        if (
          selected.status === status &&
          !competing.length &&
          !resolvedQuestion
        )
          return current;
        const replaced = new Set(competing.map(({ id }) => id));
        const decision = {
          actorId: userId,
          revision: current.revision,
          at: new Date().toISOString(),
        };
        const record = (
          item: AdaptiveCandidate,
          next: typeof status,
        ): AdaptiveCandidate => ({
          ...item,
          status: next,
          decisions: [...(item.decisions ?? []), { ...decision, status: next }],
        });
        const candidates = current.candidates.map(
          (item): AdaptiveCandidate =>
            item.id === command.candidateId
              ? record(item, status)
              : replaced.has(item.id)
                ? record(item, 'deferred')
                : item,
        );
        const acceptedChanged =
          replaced.size > 0 ||
          current.candidates.some(
            (item) =>
              item.id === command.candidateId &&
              (item.status === 'accepted') !== (status === 'accepted'),
          );
        return writeInputs(userId, current, {
          candidates,
          ...(resolvedQuestion && {
            ...(sameExecutionQuestion(
              current.creationQuestion,
              resolvedQuestion,
            ) && { creationQuestion: null }),
            executionRuleDecisions: [
              ...(current.executionRuleDecisions?.filter(
                ({ question }) =>
                  !sameExecutionQuestion(question, resolvedQuestion),
              ) ?? []),
              {
                question: resolvedQuestion,
                candidateId: selected.id,
                rule: selected.rule,
              },
            ],
          }),
          preview:
            acceptedChanged || resolvedQuestion
              ? stalePreview(current.preview)
              : current.preview,
        });
      }
      case 'editRule': {
        const selected = current.candidates.find(
          ({ id }) => id === command.candidateId,
        );
        if (!selected)
          throw new AdaptiveCreationError(
            'ADAPTIVE_CANDIDATE_NOT_FOUND',
            '找不到此候选做法。',
            404,
          );
        const rule = command.rule.trim();
        if (!rule)
          throw new AdaptiveCreationError(
            'ADAPTIVE_EMPTY_RULE',
            '请填写要核对的做法。',
            422,
          );
        if (selected.rule === rule) return current;
        const candidates = current.candidates.map((item) =>
          item.id === selected.id ? { ...item, rule } : item,
        );
        return writeInputs(userId, current, {
          candidates,
          preview:
            selected.status === 'accepted'
              ? stalePreview(current.preview)
              : current.preview,
        });
      }
      case 'addRule': {
        const rule = command.rule.trim();
        if (!rule)
          throw new AdaptiveCreationError(
            'ADAPTIVE_EMPTY_RULE',
            '请填写要添加的做法。',
            422,
          );
        const source: AdaptiveEvidence = {
          id: randomUUID(),
          kind: 'teacher',
          name: '老师手写规则',
          content: rule,
        };
        return writeInputs(userId, current, {
          evidence: [...current.evidence, source],
          candidates: [
            ...current.candidates,
            {
              id: randomUUID(),
              rule,
              sourceId: source.id,
              quote: rule,
              status: 'accepted',
              decisions: [
                {
                  status: 'accepted',
                  actorId: userId,
                  revision: current.revision,
                  at: new Date().toISOString(),
                },
              ],
            },
          ],
          preview: stalePreview(current.preview),
        });
      }
      case 'selectBase': {
        const base = await resolveAdaptiveCreationBase(
          { query },
          userId,
          command.selection,
        );
        return writeInputs(userId, current, {
          ...archiveManuscript(current),
          adaptation: { base, paths: ['SKILL.md'], target: 'new-package' },
          ...(current.creationQuestion?.impact === 'base_version' && {
            creationQuestion: null,
          }),
          authority: 'checklist',
          mergeBase: undefined,
          preview: null,
        });
      }
      case 'selectZipBase': {
        const upload = current.zipBaseUpload;
        const skill = upload?.skills.find(({ id }) => id === command.skillId);
        if (!upload || upload.id !== command.uploadId || !skill) {
          throw new AdaptiveCreationError(
            'ADAPTIVE_ZIP_BASE_NOT_FOUND',
            '这份 ZIP 底稿已更新，请重新选择其中的 Skill。',
            409,
          );
        }
        return writeInputs(userId, current, {
          ...archiveManuscript(current),
          adaptation: {
            base: {
              source: 'zip',
              uploadId: upload.id,
              fileName: upload.fileName,
              skill,
            },
            paths: [],
            target: 'new-package',
          },
          ...(current.creationQuestion?.impact === 'base_version' && {
            creationQuestion: null,
          }),
          authority: 'checklist',
          mergeBase: undefined,
          preview: null,
        });
      }
      case 'adaptationScope': {
        if (!current.adaptation) conflict();
        if (
          current.adaptation.base.source === 'zip' &&
          command.target !== 'new-package'
        ) {
          throw new AdaptiveCreationError(
            'ADAPTIVE_INVALID_FILE_SCOPE',
            'ZIP 底稿的改编结果只能保存为新 Skill。',
            422,
          );
        }
        const paths = validateAdaptiveCreationAllowedPaths(command.paths);
        const adaptation = {
          ...current.adaptation,
          paths,
          target: command.target,
        };
        const previousChanges = current.preview?.fileChanges ?? [];
        const kept = previousChanges.filter(({ path }) => paths.includes(path));
        const removedChanges = kept.length < previousChanges.length;
        const mergeBase = current.mergeBase && {
          ...current.mergeBase,
          generatedFiles: current.mergeBase.generatedFiles?.filter(({ path }) =>
            paths.includes(path),
          ),
        };
        return writeInputs(userId, current, {
          adaptation,
          mergeBase: removedChanges && !kept.length ? undefined : mergeBase,
          ...(removedChanges
            ? {
                ...archiveManuscript(current),
                preview: kept.length
                  ? stalePreview(prepareAdaptationPreview(adaptation, kept))
                  : null,
                authority: kept.length ? current.authority : 'checklist',
              }
            : { preview: stalePreview(current.preview) }),
        });
      }
      case 'author': {
        if (current.adaptation) conflict();
        const preview = preparePreview(command);
        return writeInputs(userId, current, {
          goal: current.goal || command.name,
          preview,
          authority: 'raw_draft',
          mergeBase: { rules: acceptedRules(current), retainManuscript: true },
        });
      }
      case 'chooseChecklist': {
        const preview = requirePreview(current);
        if (
          preview.stale ||
          preview.hash !== command.previewHash ||
          !current.mergeBase?.retainManuscript
        )
          conflict();
        return writeSession({ query }, userId, current, {
          authority: 'checklist',
        });
      }
      case 'resolveBundleMerge': {
        const merge = current.bundleMerge;
        if (
          !current.adaptation ||
          !merge ||
          !current.preview ||
          current.preview.hash !== command.previewHash ||
          merge.previewHash !== command.previewHash
        )
          conflict();
        const resolutions = new Map(
          command.files.map((file) => [file.path, file.content]),
        );
        if (
          command.files.length !== merge.conflicts.length ||
          resolutions.size !== merge.conflicts.length ||
          merge.conflicts.some(({ path }) => !resolutions.has(path))
        )
          conflict();
        const edits = merge.conflicts.map(({ path, purpose }) => ({
          path,
          purpose,
          content: resolutions.get(path)!,
        }));
        const preview = applyAdaptationEdits(
          current.adaptation,
          merge.changes,
          edits,
        );
        return writeInputs(userId, current, {
          preview,
          authority: 'raw_draft',
          mergeBase: {
            rules: acceptedRules(current),
            retainManuscript: true,
            generatedFiles: merge.generatedFiles,
          },
        });
      }
      case 'edit': {
        const previous = current.preview;
        if (!previous || current.bundleMerge) conflict();
        if (
          command.files?.some(({ path }) => path === 'SKILL.md') ||
          (command.files?.length && !current.adaptation)
        )
          conflict();
        if (
          (previous.stale || command.checkedHash !== undefined) &&
          command.checkedHash !== previous.hash
        )
          conflict();
        const preview = current.adaptation
          ? applyAdaptationEdits(
              current.adaptation,
              previous.fileChanges ?? [],
              [
                ...(command.skillMd === previous.skillMd
                  ? []
                  : [{ path: 'SKILL.md', content: command.skillMd }]),
                ...(command.files ?? []),
              ],
            )
          : preparePreview({
              name: previous.name,
              skillMd: command.skillMd,
            });
        const rules =
          current.adaptation &&
          !(previous.stale && !current.mergeBase?.generatedFiles)
            ? (current.mergeBase?.rules ?? [])
            : acceptedRules(current);
        const managedRules = current.mergeBase?.managedRules?.flatMap(
          (entry) => {
            const active = current.candidates.find(
              (item) => item.id === entry.id && item.status === 'accepted',
            );
            if (!active) return [];
            if (!previous.stale) return [entry];
            const eol = preview.skillMd.includes('\r\n') ? '\r\n' : '\n';
            const updated = { id: active.id, rule: active.rule };
            return managedRulePosition(
              preview.skillMd,
              updated.id,
              ruleBlock(updated, eol),
            ) >= 0
              ? [updated]
              : [];
          },
        );
        return writeInputs(userId, current, {
          preview,
          authority: 'raw_draft',
          mergeBase: {
            ...current.mergeBase,
            rules,
            retainManuscript: true,
            managedRules,
          },
        });
      }
    }
  }

  return {
    start,
    stageZipBase,
    get,
    change,
    listArtifacts,
    addArtifact,
    shareEvidence,
  };
}

function applyAdaptationEdits(
  adaptation: Adaptation,
  previous: SkillFileChange[],
  edits: (AdaptiveFileEdit & { purpose?: string })[],
) {
  const fixed = adaptiveBundleFiles(adaptation.base.skill);
  const changes = new Map(previous.map((change) => [change.path, change]));
  const seen = new Set<string>();
  for (const { path, content, purpose } of edits) {
    if (!adaptation.paths.includes(path) || seen.has(path)) {
      throw new AdaptiveCreationError(
        'ADAPTIVE_INVALID_FILE_SCOPE',
        `${path} 不在确认的范围内，或重复提交了同一文件。`,
        422,
      );
    }
    seen.add(path);
    const previous = changes.get(path);
    if (previous?.content === content) continue;
    const [next] = adaptiveFileChange(
      fixed,
      path,
      content,
      '老师核对并编辑手稿',
      purpose ?? previous?.purpose,
    );
    if (next) changes.set(path, next);
    else changes.delete(path);
  }
  return prepareAdaptationPreview(adaptation, [...changes.values()]);
}

export type AdaptiveCreationService = ReturnType<
  typeof createAdaptiveCreationService
>;

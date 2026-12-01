import { createHash, randomUUID } from 'node:crypto';
import type {
  AdaptiveCandidate,
  AdaptiveCreationChange,
  AdaptiveCreationSession,
  AdaptiveEvidence,
  AgentPackageSnapshot,
} from '@educlaw/shared';
import { query, withTransaction, type Queryable } from './db.js';
import { createPackageWithSnapshotTx } from './package-service.js';
import { missingSkillBundleLinks } from './skill-bundle.js';
import {
  extractSkillFrontmatterValue,
  validateSkillMdStandard,
} from './skill-markdown-validation.js';

export type AdaptiveProposal = Pick<
  AdaptiveCandidate,
  'rule' | 'sourceId' | 'quote'
>;
type Manuscript = { name: string; skillMd: string };
type Preview = NonNullable<AdaptiveCreationSession['preview']>;

export interface AdaptiveCreationHarness {
  analyse(
    evidence: readonly AdaptiveEvidence[],
    signal?: AbortSignal,
  ): Promise<{ objective: string; candidates: AdaptiveProposal[] }>;
  compose(
    input: { goal: string; rules: string[] },
    signal: AbortSignal,
  ): Promise<Manuscript>;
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
  return candidates;
}

async function readSession(
  db: Queryable,
  userId: string,
  id: string,
  lock = false,
): Promise<AdaptiveCreationSession> {
  const result = await db.query<{ draft: AdaptiveCreationSession }>(
    `select draft from skill_adaptive_creation_sessions where user_id = $1 and id = $2${lock ? ' for update' : ''}`,
    [userId, id],
  );
  if (!result.rows[0]) {
    throw new AdaptiveCreationError(
      'ADAPTIVE_SESSION_NOT_FOUND',
      '找不到此创建草稿。',
      404,
    );
  }
  return result.rows[0].draft;
}

async function writeSession(
  db: Queryable,
  userId: string,
  current: AdaptiveCreationSession,
  changes: Partial<AdaptiveCreationSession>,
): Promise<AdaptiveCreationSession> {
  const next = { ...current, ...changes, revision: current.revision + 1 };
  const result = await db.query(
    `update skill_adaptive_creation_sessions
        set draft = $4::jsonb, revision = $5
      where user_id = $1 and id = $2 and revision = $3`,
    [userId, current.id, current.revision, JSON.stringify(next), next.revision],
  );
  if (result.rowCount !== 1) conflict();
  return next;
}

function requirePreview(session: AdaptiveCreationSession): Preview {
  if (!session.preview || session.generating) conflict();
  return session.preview;
}

function stalePreview(preview: Preview | null) {
  return preview && { ...preview, stale: true };
}

function generationGoal(session: AdaptiveCreationSession) {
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

export function createAdaptiveCreationService(
  harness: AdaptiveCreationHarness,
) {
  const activeAnalyses = new Map<string, Promise<AdaptiveCreationSession>>();
  const activePreviews = new Map<
    string,
    { revision: number; controller: AbortController }
  >();

  async function analyse(userId: string, draft: AdaptiveCreationSession) {
    const key = `${draft.id}:${draft.revision}`;
    const existing = activeAnalyses.get(key);
    if (existing) return existing;
    const work = (async () => {
      let proposed;
      try {
        proposed = await harness.analyse(draft.evidence);
      } catch (error) {
        return writeSession({ query }, userId, draft, {
          analysisError:
            error instanceof AdaptiveCreationError
              ? error.message
              : '暂时无法分析，可以重试。',
        });
      }
      return writeSession({ query }, userId, draft, {
        goal:
          draft.goal ||
          proposed.objective.trim() ||
          '为老师创建一个教学 Skill。',
        candidates: verifyProposals(
          draft.evidence,
          proposed.candidates,
          draft.candidates,
        ),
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
    const next: AdaptiveCreationSession = {
      id: randomUUID(),
      revision: 0,
      goal: '',
      evidence: [],
      candidates: [],
      generating: false,
      preview: null,
      saved: null,
    };
    await query(
      'insert into skill_adaptive_creation_sessions (user_id, id, draft) values ($1, $2, $3::jsonb)',
      [userId, next.id, JSON.stringify(next)],
    );
    return next;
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
      if (preview.stale || preview.hash !== hash) conflict();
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
    allowPending: boolean,
  ) {
    if (!current.goal) {
      throw new AdaptiveCreationError(
        'ADAPTIVE_EMPTY_GOAL',
        '请先描述你想创建的 Skill。',
        422,
      );
    }
    if (
      !allowPending &&
      (current.analysisPending ||
        current.candidates.some(({ status }) => status === 'pending'))
    ) {
      throw new AdaptiveCreationError(
        'ADAPTIVE_PENDING_CANDIDATES',
        '还有候选做法待查看。你可以采纳、搁置，或继续生成预览。',
        409,
      );
    }
    const claimed = await writeSession({ query }, userId, current, {
      generating: true,
    });
    const controller = new AbortController();
    const active = { revision: claimed.revision, controller };
    activePreviews.set(current.id, active);
    try {
      if (
        (await readSession({ query }, userId, current.id)).revision !==
        claimed.revision
      )
        conflict();
      const manuscript = await harness.compose(
        {
          goal: generationGoal(current),
          rules: current.candidates
            .filter(({ status }) => status === 'accepted')
            .map(({ rule }) => rule),
        },
        controller.signal,
      );
      return await writeSession({ query }, userId, claimed, {
        preview: preparePreview(manuscript),
        generating: false,
      });
    } catch (error) {
      const latest = await readSession({ query }, userId, current.id);
      if (latest.revision !== claimed.revision) conflict();
      await writeSession({ query }, userId, claimed, { generating: false });
      throw error;
    } finally {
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
    const current = await readSession({ query }, userId, id);
    checkRevision(current, command.revision);
    if (current.generating) conflict();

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
        const draft = await writeSession({ query }, userId, current, {
          evidence: [...current.evidence, ...added],
          analysisPending: true,
          analysisError: null,
          preview: stalePreview(current.preview),
        });
        return analyse(userId, draft);
      }
      case 'retryAnalysis':
        return current.analysisPending ? analyse(userId, current) : current;
      case 'adopt':
      case 'defer': {
        if (!current.candidates.some(({ id }) => id === command.candidateId)) {
          throw new AdaptiveCreationError(
            'ADAPTIVE_CANDIDATE_NOT_FOUND',
            '找不到此候选做法。',
            404,
          );
        }
        const status = command.type === 'adopt' ? 'accepted' : 'deferred';
        const candidates = current.candidates.map(
          (item): AdaptiveCandidate =>
            item.id === command.candidateId ? { ...item, status } : item,
        );
        const acceptedChanged = current.candidates.some(
          (item) =>
            item.id === command.candidateId &&
            (item.status === 'accepted') !== (status === 'accepted'),
        );
        return writeSession({ query }, userId, current, {
          candidates,
          preview: acceptedChanged
            ? stalePreview(current.preview)
            : current.preview,
        });
      }
      case 'preview':
        return generate(userId, current, command.allowPending);
      case 'edit': {
        const previous = requirePreview(current);
        const preview = preparePreview({
          name: previous.name,
          skillMd: command.skillMd,
        });
        return writeSession({ query }, userId, current, { preview });
      }
    }
  }

  return {
    start,
    get: (userId: string, id: string) => readSession({ query }, userId, id),
    change,
  };
}

export type AdaptiveCreationService = ReturnType<
  typeof createAdaptiveCreationService
>;

import type {
  GuidedEducationDimension,
  GuidedEducationDraft,
  PackageSkill,
  SkillFileChange,
  SkillFileDiff,
} from '../index.js';

export const ADAPTIVE_CREATION_ACTION = 'creation.adaptive';
export const ADAPTIVE_TEACHING_TASK_QUESTION =
  '你想让这个 Skill 帮你完成哪件教学任务？';

export const GUIDED_EDUCATION_LABELS = {
  educational_goal: '教育目标',
  audience_context: '对象与情境',
  input_evidence: '输入与依据',
  teaching_strategy: '教育策略',
  action_adaptation: '行动与调整',
  boundaries_responsibility: '边界与责任',
  completion_evidence: '完成与证据',
} satisfies Record<GuidedEducationDimension, string>;

export function recordedAdaptiveRequirements(
  draft?: GuidedEducationDraft,
): GuidedEducationDraft {
  const recorded: GuidedEducationDraft = {};
  for (const dimension of Object.keys(
    GUIDED_EDUCATION_LABELS,
  ) as GuidedEducationDimension[]) {
    const section = draft?.[dimension];
    if (
      section?.content.trim() &&
      section.evidence.some(
        ({ source }) => source === 'user_explicit' || source === 'user_adopted',
      )
    ) {
      recorded[dimension] = section;
    }
  }
  return recorded;
}

export interface AdaptiveMaterial {
  name: string;
  content: string;
  location?: string;
  uploadId?: string;
}

export interface AdaptiveEvidence extends AdaptiveMaterial {
  id: string;
  kind: 'teacher' | 'material';
}

export type AdaptiveCandidateStatus =
  | 'pending'
  | 'accepted'
  | 'deferred'
  | 'rejected'
  | 'local_only';

export interface AdaptiveCandidate {
  id: string;
  rule: string;
  sourceId: string;
  quote: string;
  status: AdaptiveCandidateStatus;
  conflictsWith?: string[];
  decisions?: {
    status: Exclude<AdaptiveCandidateStatus, 'pending'>;
    actorId: string;
    revision: number;
    at: string;
  }[];
}

export interface AdaptiveCreationQuestion {
  dimension: GuidedEducationDimension;
  impact: 'deliverable' | 'base_version' | 'execution_rule';
  text: string;
  options?: {
    sourceId: string;
    quote: string;
    rule?: string;
    candidateId?: string;
  }[];
}

export interface AdaptiveFileEdit {
  path: string;
  content: string;
}
export interface AdaptiveFileConflict {
  path: string;
  base: string;
  teacher: string;
  proposed: string;
  purpose?: string;
}

export interface AdaptiveCreationSession {
  id: string;
  guidedSessionId?: string;
  workspaceId?: string;
  artifactName?: string;
  revision: number;
  goal: string;
  evidence: AdaptiveEvidence[];
  candidates: AdaptiveCandidate[];
  educationDraft?: GuidedEducationDraft;
  guidanceStyle?: 'guided' | 'concise';
  guidanceLevel?: AdaptiveGuidanceLevel;
  guidanceLevelPending?: { level: AdaptiveGuidanceLevel; count: number } | null;
  educationThrough?: string;
  educationWithdrawn?: GuidedEducationDimension[];
  creationQuestion?: AdaptiveCreationQuestion | null;
  executionRuleDecisions?: {
    question: AdaptiveCreationQuestion;
    candidateId: string;
    rule: string;
  }[];
  analysisPending?: boolean;
  analysisError?: string | null;
  generating: boolean;
  previewRequests?: {
    id: string;
    revision: number;
    allowPending: boolean;
    previewHash?: string;
  }[];
  authority?: 'checklist' | 'raw_draft';
  archivedManuscripts?: {
    name: string;
    skillMd: string;
    hash: string;
    fileDiffs?: SkillFileDiff[];
  }[];
  mergeBase?: {
    rules: string[];
    retainManuscript: boolean;
    scope?: Partial<Record<GuidedEducationDimension, string>>;
    managedRules?: { id: string; rule: string }[];
    generatedFiles?: SkillFileChange[];
  };
  bundleMerge?: {
    previewHash: string;
    conflicts: AdaptiveFileConflict[];
    changes: SkillFileChange[];
    generatedFiles: SkillFileChange[];
  };
  adaptation?: {
    base: AdaptiveRepositoryBase | AdaptiveZipBase;
    paths: string[];
    target: 'new-package' | 'original-package';
  };
  zipBaseUpload?: AdaptiveZipBaseUpload;
  preview: {
    name: string;
    skillMd: string;
    hash: string;
    stale: boolean;
    fileChanges?: SkillFileChange[];
    fileDiffs?: SkillFileDiff[];
  } | null;
  saved: { packageId: string; skillVersionId: string } | null;
}

export function adaptiveGuidanceStyle(
  session?: Pick<
    AdaptiveCreationSession,
    'educationDraft' | 'guidanceStyle'
  > | null,
): NonNullable<AdaptiveCreationSession['guidanceStyle']> {
  if (session?.guidanceStyle) return session.guidanceStyle;
  const draft = recordedAdaptiveRequirements(session?.educationDraft);
  return draft.educational_goal &&
    draft.completion_evidence &&
    (draft.audience_context || draft.input_evidence)
    ? 'concise'
    : 'guided';
}

const WANTS_HAND_HOLDING =
  /(不熟悉|不太懂|不懂|不太会|不会用|不会弄|第一次做|第一次用|没做过|新手|小白|菜鸟|傻子|笨蛋|零基础|从零开始|带着我|一步一步|一步步|手把手|详细(?:一点|点|讲|说|带)|慢慢来|说人话|大白话|直白|简单(?:点|说|讲)|别用术语|不要术语|通俗|怎么弄|怎么开始|教我)/;
const WANTS_BREVITY =
  /(很熟悉|熟悉|有经验|老手|高手|专家|教研组长|骨干|做过多轮|直接(?:给|说|来|上)|简短|简洁|不用解释|少说|直奔主题|进阶|专业术语|专业一点)/;
const EXPERT_TERMS =
  /(核心素养|大概念|单元整体|逆向设计|UbD|形成性评价|表现性评价|量规|rubric|分层任务|差异化教学|认知负荷|SOLO|布鲁姆|Bloom|5E|PBL|项目式|学业质量|学习进阶|增值评价|元认知|脚手架|变式|学习迁移|跨学科|AI素养|数据驱动|教学评一致性|同课异构|公开课|课题研究|命题|双向细目表)/gi;

export type AdaptiveGuidanceLevel = 'beginner' | 'intermediate' | 'expert';

/**
 * Teachers sometimes state how much guidance they want ("第一次做" / "我是老手").
 * Honour that explicit preference instead of leaving it to model variance.
 */
export function explicitGuidancePreference(
  texts: readonly string[],
): NonNullable<AdaptiveCreationSession['guidanceStyle']> | null {
  const joined = texts.join('\n');
  if (WANTS_HAND_HOLDING.test(joined)) return 'guided';
  if (WANTS_BREVITY.test(joined)) return 'concise';
  return null;
}

/**
 * Infer how technical the conversation should be. Explicit self-description wins;
 * otherwise count distinct education terms the teacher already uses. Unknown stays
 * intermediate so we neither talk down nor bury the teacher in jargon.
 */
export function inferGuidanceLevel(
  texts: readonly string[],
  previous?: AdaptiveGuidanceLevel,
): { level: AdaptiveGuidanceLevel; explicit: boolean } {
  // Later statements win, so a teacher can switch from "第一次做" to "给我进阶方案".
  for (let index = texts.length - 1; index >= 0; index -= 1) {
    const text = texts[index];
    if (WANTS_HAND_HOLDING.test(text)) return { level: 'beginner', explicit: true };
    if (WANTS_BREVITY.test(text)) return { level: 'expert', explicit: true };
  }
  const joined = texts.join('\n');
  const terms = new Set(
    (joined.match(EXPERT_TERMS) ?? []).map((term) => term.toLowerCase()),
  );
  if (terms.size >= 2) return { level: 'expert', explicit: false };
  if (terms.size === 1) return { level: 'intermediate', explicit: false };
  return { level: previous ?? 'intermediate', explicit: false };
}

export function explicitGuidanceLevel(
  texts: readonly string[],
): Exclude<AdaptiveGuidanceLevel, 'intermediate'> | null {
  for (let index = texts.length - 1; index >= 0; index -= 1) {
    const text = texts[index];
    if (WANTS_HAND_HOLDING.test(text)) return 'beginner';
    if (WANTS_BREVITY.test(text)) return 'expert';
  }
  return null;
}

/** Objective clues handed to the model; the final judgement is still the model's. */
export function summarizeGuidanceSignals(texts: readonly string[]): {
  explicit: Exclude<AdaptiveGuidanceLevel, 'intermediate'> | null;
  termCount: number;
  strongTerm: boolean;
  experienced: boolean;
} {
  const joined = texts.join('\n');
  const terms = new Set(
    (joined.match(EXPERT_TERMS) ?? []).map((term) => term.toLowerCase()),
  );
  return {
    explicit: explicitGuidanceLevel(texts),
    termCount: terms.size,
    strongTerm:
      /(SOLO|UbD|逆向设计|教学评一致性|表现性评价|形成性评价|量规)/i.test(joined),
    experienced:
      /(做过.{0,8}(次|轮|届|年)|带过.{0,6}(届|轮)|教龄|同课异构|公开课|课题研究|教研组长|骨干教师)/.test(
        joined,
      ),
  };
}

/**
 * Model judgement is the primary signal. Rule-based inference only fills the gap
 * when the model omits a level, and a direct teacher instruction always wins.
 */
export interface GuidanceLevelDecision {
  level: AdaptiveGuidanceLevel;
  pending: { level: AdaptiveGuidanceLevel; count: number } | null;
}

/**
 * Model judgement is the primary signal. Guardrails correct obvious misses and
 * low-confidence flips need confirmation on two consecutive turns.
 */
export function resolveGuidanceLevel(
  current: AdaptiveCreationSession['guidanceLevel'],
  proposed: AdaptiveCreationSession['guidanceLevel'],
  texts: readonly string[],
  options: {
    confidence?: number;
    pending?: AdaptiveCreationSession['guidanceLevelPending'];
  } = {},
): GuidanceLevelDecision {
  const explicit = explicitGuidanceLevel(texts);
  if (explicit) return { level: explicit, pending: null };
  const signals = summarizeGuidanceSignals(texts);
  if (signals.termCount >= 2 || signals.strongTerm || signals.experienced) {
    return { level: 'expert', pending: null };
  }
  if (proposed === 'beginner' || proposed === 'intermediate' || proposed === 'expert') {
    if (!current || proposed === current) return { level: proposed, pending: null };
    if (options.confidence !== undefined && options.confidence >= 0.65) {
      return { level: proposed, pending: null };
    }
    const count = options.pending?.level === proposed ? options.pending.count + 1 : 1;
    return count >= 2
      ? { level: proposed, pending: null }
      : { level: current, pending: { level: proposed, count } };
  }
  return { level: inferGuidanceLevel(texts, current).level, pending: null };
}

export function hasAdaptiveCreationTask(
  session: AdaptiveCreationSession,
): boolean {
  return Boolean(
    recordedAdaptiveRequirements(session.educationDraft).educational_goal ||
    session.candidates.length ||
    session.adaptation ||
    session.preview,
  );
}

export interface AdaptiveBaseSelection {
  packageId: string;
  skillVersionId: string;
}

export interface AdaptiveRepositoryBase extends AdaptiveBaseSelection {
  source?: 'repository';
  skillId: string;
  skillVersionNumber: number;
  expectedPackageVersionId: string;
  skill: PackageSkill;
}

export interface AdaptiveZipBase {
  source: 'zip';
  uploadId: string;
  fileName: string;
  skill: PackageSkill;
}

export interface AdaptiveZipBaseUpload {
  id: string;
  fileName: string;
  skills: PackageSkill[];
}

export interface AdaptiveArtifactList {
  id: string;
  revision: number;
  artifacts: { id: string; revision: number; name: string; saved: boolean }[];
}

export interface AdaptiveShareMaterials {
  revision: number;
  evidenceIds: string[];
  targets: { artifactId: string; revision: number }[];
}

export type AdaptiveCreationChange =
  | {
      type: 'turn';
      revision: number;
      instruction: string;
      clientMessageId?: string;
      materials: AdaptiveMaterial[];
    }
  | {
      type: 'adopt' | 'defer' | 'reject' | 'localOnly';
      revision: number;
      candidateId: string;
      replaceConflicts?: boolean;
    }
  | { type: 'editRule'; revision: number; candidateId: string; rule: string }
  | { type: 'addRule'; revision: number; rule: string }
  | { type: 'retryAnalysis'; revision: number }
  | {
      type: 'preview';
      revision: number;
      allowPending: boolean;
      requestId?: string;
    }
  | { type: 'cancelPreview'; revision: number }
  | {
      type: 'edit';
      revision: number;
      skillMd: string;
      files?: AdaptiveFileEdit[];
      checkedHash?: string;
    }
  | {
      type: 'resolveBundleMerge';
      revision: number;
      previewHash: string;
      files: AdaptiveFileEdit[];
    }
  | { type: 'author'; revision: number; name: string; skillMd: string }
  | { type: 'chooseChecklist'; revision: number; previewHash: string }
  | { type: 'selectBase'; revision: number; selection: AdaptiveBaseSelection }
  | {
      type: 'selectZipBase';
      revision: number;
      uploadId: string;
      skillId: string;
    }
  | {
      type: 'adaptationScope';
      revision: number;
      paths: string[];
      target: 'new-package' | 'original-package';
    }
  | { type: 'save'; revision: number; previewHash: string };

export type AdaptiveCreationRequest =
  | { type: 'capability' }
  | { type: 'start' }
  | { type: 'get'; sessionId: string }
  | { type: 'listArtifacts'; sessionId: string }
  | { type: 'addArtifact'; sessionId: string; name: string }
  | { type: 'shareEvidence'; sessionId: string; share: AdaptiveShareMaterials }
  | { type: 'change'; sessionId: string; change: AdaptiveCreationChange };

/** A checked execution choice remains valid only while its adopted rule is current. */
export function getAdaptiveExecutionQuestion(session: AdaptiveCreationSession) {
  const question = session.creationQuestion;
  if (question?.impact === 'execution_rule') {
    // An inclusion question can cite the evidence verbatim even if the model
    // omitted its structured option. Other questions still require a decision.
    const trimCitation = (value: string) =>
      value.trim().replace(/[。！？.!?]+$/u, '');
    const quotes = [...question.text.matchAll(/「([^」]+)」|“([^”]+)”/gu)].map(
      ([, cornerQuote, curlyQuote]) => trimCitation(cornerQuote ?? curlyQuote),
    );
    const cited =
      !question.options?.length &&
      /(?:这|该)条做法(?:是否|要不要)(?:写入|纳入|加入)\s*Skill[？?]\s*$/u.test(
        question.text,
      )
        ? session.candidates.filter(({ quote }) =>
            quotes.includes(trimCitation(quote)),
          )
        : [];
    if (cited.length !== 1) return question;
    const candidate = cited[0]!;
    if (candidate.status !== 'accepted') {
      return {
        ...question,
        options: [
          {
            candidateId: candidate.id,
            rule: candidate.rule,
            sourceId: candidate.sourceId,
            quote: candidate.quote,
          },
        ],
      };
    }
  }
  return session.executionRuleDecisions?.find(
    ({ candidateId, rule }) =>
      !session.candidates.some(
        (candidate) =>
          candidate.id === candidateId &&
          candidate.status === 'accepted' &&
          candidate.rule === rule,
      ),
  )?.question;
}

import {
  GUIDED_EDUCATION_LABELS,
  recordedAdaptiveRequirements,
} from '@educlaw/shared';
import type {
  AdaptiveCreationQuestion,
  AdaptiveCreationSession,
  AdaptiveEvidence,
  GuidedEducationDimension,
  GuidedEducationDraft,
  GuidedEducationDraftOp,
} from '@educlaw/shared';
import {
  applyEducationOperations,
  GUIDED_EDUCATION_DIMENSIONS,
  isClearStageConfirmation,
  normalizeEducationEvidence,
  sanitizeEducationOperations,
} from './guided-education-policy.js';

export interface AdaptiveCognitionProposal {
  guidanceStyle?: AdaptiveCreationSession['guidanceStyle'];
  guidanceLevel?: AdaptiveCreationSession['guidanceLevel'];
  guidanceConfidence?: number;
  taskPresent?: boolean;
  guidanceExample?: string;
  observations: {
    dimension: GuidedEducationDimension;
    op: GuidedEducationDraftOp;
    sourceId: string;
    quote: string;
  }[];
  question?: AdaptiveCreationQuestion | null;
  answer?: { sourceId: string; quote: string } | null;
}

export function confirmedAdaptiveRequirements(
  session: AdaptiveCreationSession,
): GuidedEducationDraft {
  const unadopted = session.candidates
    .filter(({ status }) => status !== 'accepted')
    .map(({ quote }) => normalizeEducationEvidence(quote))
    .filter(Boolean);
  const draft: GuidedEducationDraft = {};
  for (const dimension of GUIDED_EDUCATION_DIMENSIONS) {
    const evidence =
      session.educationDraft?.[dimension]?.evidence.flatMap((item) => {
        if (item.source !== 'user_explicit' || !item.quote) return [];
        const normalized = normalizeEducationEvidence(item.quote);
        return normalized &&
          !unadopted.some(
            (pending) =>
              normalized.includes(pending) || pending.includes(normalized),
          )
          ? [{ ...item, quote: item.quote }]
          : [];
      }) ?? [];
    if (evidence.length) {
      draft[dimension] = {
        content: [...new Set(evidence.map(({ quote }) => quote))].join('\n'),
        evidence,
      };
    }
  }
  return draft;
}

export function acceptedAdaptiveRules(draft: AdaptiveCreationSession) {
  return draft.candidates
    .filter(({ status }) => status === 'accepted')
    .map(({ rule }) => rule);
}

export function describeAdaptiveRevision(
  previous: AdaptiveCreationSession,
  current: AdaptiveCreationSession,
) {
  const before = recordedAdaptiveRequirements(previous.educationDraft);
  const after = recordedAdaptiveRequirements(current.educationDraft);
  return GUIDED_EDUCATION_DIMENSIONS.flatMap((dimension) => {
    const oldValue = before[dimension]?.content;
    const newValue = after[dimension]?.content;
    if (oldValue === newValue) return [];
    const label = GUIDED_EDUCATION_LABELS[dimension];
    if (!newValue) {
      return current.educationWithdrawn?.includes(dimension)
        ? [`- **${label}**  已移除这项要求。`]
        : [];
    }
    const previousLines = new Set(oldValue?.split('\n'));
    const added = newValue
      .split('\n')
      .filter((line) => !previousLines.has(line));
    return [`- **${label}**  ${added.length ? added.join(' ') : newValue}`];
  });
}

export function adaptiveGuidedSummary(
  session: AdaptiveCreationSession,
): GuidedEducationDraft {
  const draft = confirmedAdaptiveRequirements(session);
  const materials = session.evidence
    .filter(({ kind }) => kind === 'material')
    .map(({ name }) => name);
  const additions = [
    ['input_evidence', materials, 'user_explicit'],
    ['teaching_strategy', acceptedAdaptiveRules(session), 'user_adopted'],
  ] as const;
  for (const [dimension, lines, source] of additions) {
    if (!lines.length) continue;
    const existing = draft[dimension];
    draft[dimension] = {
      content: [
        ...new Set([...(existing?.content.split('\n') ?? []), ...lines]),
      ].join('\n'),
      evidence: [...(existing?.evidence ?? []), { source }],
    };
  }
  return draft;
}

function isAcknowledgement(text: string) {
  const normalized = text.normalize('NFKC').toLowerCase();
  if (isClearStageConfirmation(normalized)) return true;
  const words = normalized.split(/[\p{P}\s]+/u).filter(Boolean);
  return (
    words.length > 0 &&
    words.every(
      (word) => /^(?:是|嗯+)$/u.test(word) || isClearStageConfirmation(word),
    )
  );
}

export function pendingTeacherTurns(session: AdaptiveCreationSession) {
  const cursor = session.evidence.findIndex(
    ({ id }) => id === session.educationThrough,
  );
  return session.evidence
    .slice(cursor + 1)
    .filter(({ kind }) => kind === 'teacher');
}

export function applyAdaptiveCognition(
  session: AdaptiveCreationSession,
  turns: readonly AdaptiveEvidence[],
  proposal: AdaptiveCognitionProposal,
): Pick<
  AdaptiveCreationSession,
  | 'educationDraft'
  | 'educationThrough'
  | 'educationWithdrawn'
  | 'creationQuestion'
> {
  let educationDraft = session.educationDraft ?? {};
  const withdrawn = new Set(session.educationWithdrawn);
  const lastTurn = turns.at(-1);
  const confirmsDeliverable =
    session.creationQuestion?.impact === 'deliverable' &&
    proposal.question?.impact !== 'deliverable';
  for (const turn of turns) {
    // A bare acknowledgement cannot authorize model-authored facts.
    if (isAcknowledgement(turn.content)) continue;
    const operations = proposal.observations
      .filter(({ sourceId }) => sourceId === turn.id)
      .map(({ dimension, op, quote }) => ({
        dimension,
        op:
          confirmsDeliverable &&
          dimension === 'completion_evidence' &&
          turn.id === lastTurn?.id &&
          op === 'set'
            ? ('replace' as const)
            : op,
        quote,
        content: quote,
        source: 'user_explicit' as const,
      }));
    const verified = sanitizeEducationOperations(
      educationDraft,
      operations,
      turn.content,
    ).filter(({ source }) => source === 'user_explicit');
    for (const { dimension, op } of verified) {
      if (op === 'remove') withdrawn.add(dimension);
      else withdrawn.delete(dimension);
    }
    educationDraft = applyEducationOperations(educationDraft, verified);
  }
  const lastInput = session.evidence.at(-1);
  const previous = session.creationQuestion;
  const answer = proposal.answer;
  const reply = answer
    ? turns.find(({ id }) => id === answer.sourceId)
    : undefined;
  const confirmedExecution =
    previous?.impact === 'execution_rule' &&
    answer &&
    reply &&
    !isAcknowledgement(reply.content) &&
    !isAcknowledgement(answer.quote) &&
    sanitizeEducationOperations(
      {},
      [
        {
          dimension: previous.dimension,
          content: answer.quote,
          quote: answer.quote,
          source: 'user_explicit',
        },
      ],
      reply.content,
    ).some(({ source }) => source === 'user_explicit');
  const bareAcknowledgement =
    lastTurn?.id === lastInput?.id &&
    lastTurn &&
    isAcknowledgement(lastTurn.content);
  const question =
    (previous?.impact === 'execution_rule' && !confirmedExecution) ||
    bareAcknowledgement
      ? previous
      : proposal.question;
  const dimension = question?.dimension;
  const clarifiedRepeat =
    previous?.impact === 'deliverable' &&
    question?.impact === 'deliverable' &&
    dimension === previous.dimension &&
    normalizeEducationEvidence(question.text) ===
      normalizeEducationEvidence(previous.text) &&
    Boolean(educationDraft[dimension]?.content) &&
    educationDraft[dimension]?.content !==
      session.educationDraft?.[dimension]?.content;
  const creationQuestion =
    question?.text.trim() &&
    !clarifiedRepeat &&
    !(question.impact === 'base_version' && session.adaptation)
      ? { ...question, text: question.text.trim() }
      : null;
  return {
    educationDraft,
    educationThrough: lastTurn?.id ?? session.educationThrough,
    educationWithdrawn: [...withdrawn],
    creationQuestion,
  };
}

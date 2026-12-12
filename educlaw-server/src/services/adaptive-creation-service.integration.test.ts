import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getAdaptiveExecutionQuestion } from '@educlaw/shared';
import type { GuidedEducationDimension } from '@educlaw/shared';
import type {
  AdaptiveCreationHarness,
  AdaptiveCreationService,
} from './adaptive-creation-service.js';

const url = process.env.TEST_ADAPTIVE_DATABASE_URL;
if (
  url &&
  !/^postgres(?:ql)?:\/\/[^/]+@127\.0\.0\.1:\d+\/innoskill_adaptive_test$/.test(
    url,
  )
) {
  throw new Error(
    'Adaptive creation tests require an isolated local test database',
  );
}

const owner = 'adaptive-test-teacher';
const classroomDimensions = {
  educational_goal: '帮老师点评课堂练习。',
  audience_context: '面向七年级语文课堂。',
  input_evidence: '依据学生的作答和参考答案。',
  teaching_strategy: '先指出一处值得保留的做法。',
  action_adaptation: '学生卡住时，先给一个提示。',
  boundaries_responsibility: '教师负责决定最终评分。',
  completion_evidence: '交付一条有依据的改进建议。',
} satisfies Record<GuidedEducationDimension, string>;
const classroomBrief = Object.values(classroomDimensions).join('\n');
const shorterFeedback = '正式反馈每句不超过 20 字。';
const existingFeedback = '正式反馈每句不超过 30 字。';
const helpWithExamples = '我有了这些要求，但想你带着我用例子逐步核对。';
const classroomRevision = '交付两句建议，每句最多 20 字。';
const manuscript = `---
name: adaptive-feedback
description: 用于老师复核学生课堂反馈的任务。
---
# 课堂反馈

## Instructions
先提醒学生补写单位，然后记录明确的课堂观察。保留老师手写的例外，不推断材料没有明确提供的信息。

## Workflow
核对老师给出的标准，逐项检查学生作品。先核对是否漏写单位，再用简洁句子请学生订正。等待老师确认后进行下一步。

## Output Format
给出一条带例子的改进反馈，说明这一次反馈涉及的作品和课堂任务。

## Examples
学生漏写长度单位时，先提醒学生在答案后补上厘米。

## Common Issues
材料不足时请老师补充依据，并保持学生已经写对的内容。
`;

let service: AdaptiveCreationService;
let closeDb: (() => Promise<void>) | undefined;
let packageCount: () => Promise<number>;
let start: (actor?: string) => Promise<string>;
let lastComposedRules: string[];
let lastComposedGoal: string;
let lastComposedPreviousDraft: { name: string; skillMd: string } | undefined;
let lastComposedScope: Parameters<
  AdaptiveCreationHarness['compose']
>[0]['scope'];
let delayCompose: Promise<void> | undefined;
let composeStarted: (() => void) | undefined;
let failAnalysis = false;
let omitManualScopePatch = false;

describe.skipIf(!url)(
  'adaptive creation with PostgreSQL and real package version persistence',
  () => {
    beforeAll(async () => {
      process.env.DATABASE_URL = url!;
      const { initDbSchema } = await import('./db-schema.js');
      const { query, closeDbPool } = await import('./db.js');
      closeDb = closeDbPool;
      await initDbSchema();
      const { createAdaptiveCreationService } =
        await import('./adaptive-creation-service.js');
      service = createAdaptiveCreationService({
        analyse: async (evidence, _signal, context) => {
          if (failAnalysis) throw new Error('transient test provider error');
          const revision = evidence.at(-1);
          if (revision?.content === shorterFeedback)
            return {
              objective: '课堂反馈',
              candidates: [],
              cognition: {
                observations: [
                  {
                    dimension: 'completion_evidence' as const,
                    op: 'replace' as const,
                    quote: revision.content,
                    sourceId: revision.id,
                  },
                ],
              },
            };
          if (revision?.content === helpWithExamples)
            return {
              objective: '课堂反馈',
              candidates: [],
              cognition: {
                observations: [],
                guidanceStyle: 'guided' as const,
                guidanceExample:
                  '例如，先用一份没有引用原文的学生答案来核对做法。',
              },
            };
          if (revision?.content === classroomRevision) {
            return {
              objective: classroomDimensions.educational_goal,
              candidates: [
                {
                  rule: classroomRevision,
                  quote: classroomRevision,
                  sourceId: revision.id,
                },
              ],
              cognition: {
                observations: [
                  {
                    dimension: 'completion_evidence' as const,
                    quote: classroomRevision,
                    sourceId: revision.id,
                    op: 'replace' as const,
                  },
                ],
                question: {
                  dimension: 'completion_evidence' as const,
                  impact: 'execution_rule' as const,
                  text: `新要求「${classroomRevision.slice(0, -1)}」，这条做法是否写入 Skill？`,
                  options: [],
                },
              },
            };
          }
          const classroom = evidence.find(
            ({ content }) => content === classroomBrief,
          );
          if (classroom)
            return {
              objective: '语文课堂练习点评',
              candidates: [],
              cognition: {
                question: context?.question,
                observations: (
                  Object.entries(classroomDimensions) as [
                    GuidedEducationDimension,
                    string,
                  ][]
                ).map(([dimension, quote]) => ({
                  dimension,
                  quote,
                  sourceId: classroom.id,
                  op: 'set' as const,
                })),
              },
            };
          if (
            evidence[0]?.content === '你好' &&
            evidence[0]?.kind === 'teacher'
          ) {
            const clarification = evidence.find(
              ({ content }) => content === '帮我给学生的课堂练习写一条反馈。',
            );
            return {
              objective: clarification
                ? '课堂练习反馈'
                : '老师尚未说明具体的教学场景与交付物，需先确认任务范围。',
              candidates: [],
              cognition: {
                observations: clarification
                  ? [
                      {
                        dimension: 'educational_goal' as const,
                        op: 'set' as const,
                        sourceId: clarification.id,
                        quote: clarification.content,
                      },
                    ]
                  : [],
                question: null,
              },
            };
          }
          const mixed = evidence.find(
            (item) => item.content === '面向高二！解释给 2 分。',
          );
          if (mixed) {
            const removal = evidence.find(
              (item) => item.content === '请撤回对象与情境。',
            );
            return {
              objective: '高二作业复核',
              candidates: [
                {
                  rule: '解释给 2 分',
                  sourceId: mixed.id,
                  quote: '解释给 2 分',
                },
              ],
              cognition: {
                observations: [
                  {
                    dimension: 'audience_context' as const,
                    op: removal ? ('remove' as const) : ('set' as const),
                    sourceId: (removal ?? mixed).id,
                    quote: removal?.content ?? '面向高二!解释给2分。',
                  },
                ],
              },
            };
          }
          const calibration = evidence.find(
            (item) => item.content === '目标是复核高中数学作业。',
          );
          if (calibration) {
            const answer = evidence.find(
              (item) => item.content === '面向高二学生。',
            );
            const incidental = evidence.at(-1);
            if (incidental?.content === '好的。版式简洁。') {
              return {
                objective: '复核高中数学作业',
                candidates: [],
                cognition: {
                  question: null,
                  answer: { sourceId: incidental.id, quote: '好的。' },
                  observations: [
                    {
                      dimension: 'completion_evidence' as const,
                      op: 'set' as const,
                      sourceId: incidental.id,
                      quote: '版式简洁。',
                    },
                  ],
                },
              };
            }
            const acknowledgement = evidence.find(
              (item) => item.content === '对，没错。',
            );
            if (acknowledgement && !answer) {
              return {
                objective: '复核高中数学作业',
                candidates: [],
                cognition: {
                  observations: [
                    {
                      dimension: 'audience_context' as const,
                      op: 'set' as const,
                      sourceId: acknowledgement.id,
                      quote: acknowledgement.content,
                    },
                  ],
                },
              };
            }
            const deliverable = evidence.find(
              ({ content }) => content === '交付一页错因概述。',
            );
            const undecided = evidence.find(
              ({ content }) => content === '交付格式还没决定。',
            );
            return {
              objective: '复核高中数学作业',
              candidates: [],
              cognition: {
                observations: [
                  {
                    dimension: 'educational_goal' as const,
                    op: 'set' as const,
                    sourceId: calibration.id,
                    quote: calibration.content,
                  },
                  {
                    dimension: 'audience_context' as const,
                    op: answer ? ('replace' as const) : ('set' as const),
                    sourceId: (answer ?? calibration).id,
                    quote: (answer ?? calibration).content,
                  },
                  ...(deliverable
                    ? [
                        {
                          dimension: 'completion_evidence' as const,
                          op: 'set' as const,
                          sourceId: deliverable.id,
                          quote: deliverable.content,
                        },
                      ]
                    : undecided
                      ? [
                          {
                            dimension: 'completion_evidence' as const,
                            op: 'set' as const,
                            sourceId: undecided.id,
                            quote: undecided.content,
                          },
                        ]
                      : []),
                ],
                answer: answer
                  ? { sourceId: answer.id, quote: answer.content }
                  : null,
                question: answer
                  ? undecided && !deliverable
                    ? {
                        dimension: 'completion_evidence' as const,
                        impact: 'deliverable' as const,
                        text: '要逐题表格还是概述？',
                      }
                    : undefined
                  : {
                      dimension: 'audience_context' as const,
                      impact: 'execution_rule' as const,
                      text: '这次按哪个年级的课程要求复核？',
                    },
              },
            };
          }
          const primary = evidence.find(
            (item) => item.content === '正文：解释给 2 分。',
          );
          const comment = evidence.find(
            (item) => item.content === '批注：解释给 3 分。',
          );
          if (primary && comment) {
            return {
              objective: '整理评价规则',
              ...(evidence.some(
                ({ content }) => content === '必须确定正式评分口径。',
              ) && {
                cognition: {
                  observations: [],
                  question: {
                    dimension: 'teaching_strategy' as const,
                    impact: 'execution_rule' as const,
                    text: '这次解释给 2 分还是 3 分？',
                    options: [primary, comment].map(
                      ({ id: sourceId, content: quote }, index) => ({
                        sourceId,
                        quote,
                        rule: index === 0 ? '解释给 2 分。' : '解释给 3 分。',
                      }),
                    ),
                  },
                },
              }),
              candidates: [
                {
                  rule: '解释给 2 分。',
                  quote: primary.content,
                  sourceId: primary.id,
                },
                {
                  rule: '解释给 3 分。',
                  quote: comment.content,
                  sourceId: comment.id,
                  conflictsWith: [
                    { sourceId: primary.id, quote: primary.content },
                  ],
                },
                ...(evidence.some(
                  ({ content }) => content === '必须确定正式评分口径。',
                )
                  ? [
                      {
                        rule: '记录评分依据',
                        quote: primary.content,
                        sourceId: primary.id,
                      },
                    ]
                  : []),
              ],
            };
          }
          return {
            objective: '制作课堂反馈 Skill',
            candidates: [
              {
                rule: '先提醒学生补写单位',
                sourceId: evidence[0].id,
                quote: '先提醒学生补写单位',
              },
              {
                rule: '追加作业',
                sourceId: evidence[evidence.length - 1].id,
                quote: '追加作业',
              },
            ],
          };
        },
        compose: async ({ goal, rules, scope, previousDraft }) => {
          lastComposedGoal = goal;
          lastComposedRules = rules;
          lastComposedScope = scope;
          lastComposedPreviousDraft = previousDraft;
          composeStarted?.();
          await delayCompose;
          return { name: '课堂反馈', skillMd: manuscript };
        },
        adapt: async ({ skill, rules, scope }) => {
          if (
            scope?.completion_evidence === shorterFeedback &&
            skill.skillMd.includes(existingFeedback)
          )
            return omitManualScopePatch
              ? []
              : [
                  {
                    path: 'SKILL.md',
                    operation: 'update',
                    content: skill.skillMd.replace(
                      existingFeedback,
                      shorterFeedback,
                    ),
                    reason: '更新老师指定的输出长度',
                  },
                ];
          const original = skill.bundle?.files[0];
          if (!original) return [];
          let content = original.content;
          if (rules.includes('更新第一条'))
            content = content.replace(/^甲项$/m, '清单甲项');
          if (rules.includes('更新第三条'))
            content = content.replace(/^丙项$/m, '清单丙项');
          return content === original.content
            ? []
            : [
                {
                  path: original.path,
                  operation: 'update',
                  content,
                  reason: '按清单修订评分表',
                },
              ];
        },
      });
      packageCount = async () =>
        Number(
          (
            await query<{ count: string }>(
              'select count(*) from agent_packages where user_id = $1',
              [owner],
            )
          ).rows[0].count,
        );
      start = async (actor = owner) => (await service.start(actor)).id;
    });

    it('records a grounded revision in the conversation and updates the previous generated draft', async () => {
      const actor = `${owner}-guided-revision-${randomUUID()}`;
      const { getGuidedCreationDetail, summarizeGuidedCreation } =
        await import('./guided-creation-service.js');
      const started = await service.startGuided(actor, 'guided-revision');
      const selector = {
        auth_user_id: actor,
        session_id: started.guidedSessionId!,
      };
      const initial = await service.change(actor, started.id, {
        type: 'turn',
        revision: started.revision,
        instruction: classroomBrief,
        materials: [],
      });
      const firstSummary = await getGuidedCreationDetail(selector);
      await summarizeGuidedCreation({
        ...selector,
        revision_no: firstSummary.revision_no,
      });
      const generated = await service.change(actor, started.id, {
        type: 'preview',
        revision: initial.revision,
        allowPending: false,
      });
      expect(lastComposedScope).toMatchObject({
        input_evidence: classroomDimensions.input_evidence,
        boundaries_responsibility:
          classroomDimensions.boundaries_responsibility,
      });
      const updated = await service.change(actor, started.id, {
        type: 'turn',
        revision: generated.revision,
        instruction: classroomRevision,
        materials: [],
      });
      const reply = await getGuidedCreationDetail(selector);
      expect(reply.status).toBe('collecting');
      expect(reply.messages.at(-1)?.content).toContain(classroomRevision);
      expect(updated.candidates[0].status).toBe('pending');
      expect(updated.preview?.stale).toBe(true);
      const adopted = await service.change(actor, started.id, {
        type: 'adopt',
        revision: updated.revision,
        candidateId: updated.candidates[0].id,
      });
      expect(adopted.creationQuestion).toBeNull();
      expect(
        getAdaptiveExecutionQuestion({
          ...adopted,
          creationQuestion: updated.creationQuestion,
        }),
      ).toBeUndefined();
      const current = await getGuidedCreationDetail(selector);
      await summarizeGuidedCreation({
        ...selector,
        revision_no: current.revision_no,
      });
      const revised = await service.change(actor, started.id, {
        type: 'preview',
        revision: adopted.revision,
        allowPending: false,
      });
      expect(lastComposedScope?.completion_evidence).toBe(classroomRevision);
      expect(lastComposedPreviousDraft).toEqual({
        name: generated.preview!.name,
        skillMd: generated.preview!.skillMd,
      });
      await service.change(actor, started.id, {
        type: 'save',
        revision: revised.revision,
        previewHash: revised.preview!.hash,
      });
      expect((await getGuidedCreationDetail(selector)).status).toBe(
        'completed',
      );
    });

    afterAll(async () => {
      await closeDb?.();
    });

    it('returns all seven recorded dimensions when reopening and confirming the original guided draft', async () => {
      const actor = `${owner}-guided-dimensions-${randomUUID()}`;
      const { getGuidedCreationDetail, summarizeGuidedCreation } =
        await import('./guided-creation-service.js');
      const { query } = await import('./db.js');
      const adaptive = await service.startGuided(actor, 'guided-dimensions');
      const selector = {
        auth_user_id: actor,
        session_id: adaptive.guidedSessionId!,
      };
      await service.change(actor, adaptive.id, {
        type: 'turn',
        revision: adaptive.revision,
        clientMessageId: 'guided-dimensions-turn',
        instruction: classroomBrief,
        materials: [],
      });
      const stored = await query<{
        draft_json: Record<string, { content: string }>;
      }>(
        'select draft_json from skill_guided_creation_sessions where id = $1 and user_id = $2',
        [selector.session_id, actor],
      );
      const readContent = (draft: Record<string, { content: string }> = {}) =>
        Object.fromEntries(
          Object.entries(draft).map(([key, entry]) => [key, entry.content]),
        );
      expect(readContent(stored.rows[0].draft_json)).toEqual(
        classroomDimensions,
      );

      // Earlier versions projected only the generation scope into guided drafts.
      await query(
        'update skill_guided_creation_sessions set draft_json = draft_json - $3::text[] where id = $1 and user_id = $2',
        [
          selector.session_id,
          actor,
          [
            'input_evidence',
            'teaching_strategy',
            'action_adaptation',
            'boundaries_responsibility',
          ],
        ],
      );
      const reopened = await getGuidedCreationDetail(selector);
      expect(readContent(reopened.education_draft)).toEqual(
        classroomDimensions,
      );
      const confirmed = await summarizeGuidedCreation({
        ...selector,
        revision_no: reopened.revision_no,
      });
      expect(
        Object.fromEntries(
          confirmed.confirmation?.sections.map(({ key, content }) => [
            key,
            content,
          ]) ?? [],
        ),
      ).toEqual(classroomDimensions);
    });

    it('asks for the task rather than recording a missing task as an educational goal', async () => {
      const actor = `${owner}-guided-greeting-${randomUUID()}`;
      const { getGuidedCreationDetail } =
        await import('./guided-creation-service.js');
      const started = await service.startGuided(actor, 'guided-greeting');
      const selector = {
        auth_user_id: actor,
        session_id: started.guidedSessionId!,
      };
      const greeting = await service.change(actor, started.id, {
        type: 'turn',
        revision: started.revision,
        clientMessageId: 'guided-greet-turn',
        instruction: '你好',
        materials: [],
      });
      expect(greeting.goal).toBe('');
      expect(greeting.creationQuestion?.text).toContain('哪件教学任务');
      const pending = await getGuidedCreationDetail(selector);
      expect(pending.education_draft).toEqual({});
      expect(pending.messages.at(-1)?.content).toBe(
        greeting.creationQuestion?.text,
      );

      const task = '帮我给学生的课堂练习写一条反馈。';
      const clarified = await service.change(actor, started.id, {
        type: 'turn',
        revision: greeting.revision,
        clientMessageId: 'guided-clarify-turn',
        instruction: task,
        materials: [],
      });
      expect(clarified.goal).toBe(task);
      expect(
        (await getGuidedCreationDetail(selector)).education_draft
          ?.educational_goal?.content,
      ).toBe(task);
    });

    it('resumes an adaptive conversation and its completed version in guided history', async () => {
      const actor = `${owner}-guided-conversation-${randomUUID()}`;
      const {
        getGuidedCreationDetail,
        listGuidedCreations,
        summarizeGuidedCreation,
      } = await import('./guided-creation-service.js');
      const [started, replayedStart] = await Promise.all([
        service.startGuided(actor, 'guided-start'),
        service.startGuided(actor, 'guided-start'),
      ]);
      expect(replayedStart.id).toBe(started.id);
      const selector = {
        auth_user_id: actor,
        session_id: started.guidedSessionId!,
      };
      const first = await service.change(actor, started.id, {
        type: 'turn',
        revision: started.revision,
        clientMessageId: 'guided-first',
        instruction: '制作课堂反馈 Skill，先提醒学生补写单位。',
        materials: [],
      });
      const secondTurn = {
        type: 'turn' as const,
        revision: first.revision,
        clientMessageId: 'guided-second',
        instruction: '',
        materials: [
          { name: '评分表.txt', content: '追加作业须由老师另行批准。' },
        ],
      };
      failAnalysis = true;
      try {
        const failed = await service.change(actor, started.id, secondTurn);
        expect(failed.analysisPending).toBe(true);
        expect(
          (await getGuidedCreationDetail(selector)).messages.map(
            ({ role }) => role,
          ),
        ).toEqual(['user', 'assistant', 'user']);
      } finally {
        failAnalysis = false;
      }
      const second = await service.change(actor, started.id, secondTurn);
      expect(
        (await service.change(actor, started.id, secondTurn)).evidence,
      ).toEqual(second.evidence);
      expect(second.evidence).toHaveLength(2);
      expect(second.candidates.map(({ status }) => status)).toEqual([
        'pending',
        'pending',
      ]);
      const detail = await getGuidedCreationDetail(selector);
      expect(detail.adaptive_session_id).toBe(started.id);
      expect(detail.messages.map(({ role }) => role)).toEqual([
        'user',
        'assistant',
        'user',
        'assistant',
      ]);
      expect(detail.messages[2].metadata.adaptive_evidence_ids).toEqual([
        second.evidence[1].id,
      ]);
      expect(
        (await listGuidedCreations({ auth_user_id: actor })).items.map(
          ({ id }) => id,
        ),
      ).toEqual([started.guidedSessionId]);
      const adopted = await service.change(actor, started.id, {
        type: 'adopt',
        revision: second.revision,
        candidateId: second.candidates[0].id,
      });
      const latest = await getGuidedCreationDetail(selector);
      const summary = await summarizeGuidedCreation({
        ...selector,
        revision_no: latest.revision_no,
      });
      expect(summary.status).toBe('ready_for_confirmation');
      expect(summary.current_step).toBeNull();
      expect(
        summary.confirmation?.sections.map(({ content }) => content),
      ).not.toContain('待确认');
      expect(summary.confirmation?.sections).toContainEqual(
        expect.objectContaining({ content: '先提醒学生补写单位' }),
      );
      expect(
        summary.confirmation?.sections.map(({ content }) => content).join(' '),
      ).not.toContain('追加作业');
      const preview = await service.change(actor, started.id, {
        type: 'preview',
        revision: adopted.revision,
        allowPending: true,
      });
      const save = {
        type: 'save' as const,
        revision: preview.revision,
        previewHash: preview.preview!.hash,
      };
      const saved = await service.change(actor, started.id, save);
      expect((await service.change(actor, started.id, save)).saved).toEqual(
        saved.saved,
      );
      expect(await getGuidedCreationDetail(selector)).toMatchObject({
        status: 'completed',
        package_id: saved.saved!.packageId,
        skill_id: expect.any(String),
        skill_version_id: saved.saved!.skillVersionId,
      });
      const sibling = await service.addArtifact(actor, started.id, '补充产物');
      expect(sibling.workspaceId).toBe(started.workspaceId);
      expect(sibling.guidedSessionId).not.toBe(started.guidedSessionId);
      expect(
        await getGuidedCreationDetail({
          ...selector,
          session_id: sibling.guidedSessionId!,
        }),
      ).toMatchObject({
        adaptive_session_id: sibling.id,
        display_name: '补充产物',
      });
    });

    it('records explicitly shared material in the linked artifact conversation', async () => {
      const actor = `${owner}-guided-share`;
      const { deleteGuidedCreation, getGuidedCreationDetail } =
        await import('./guided-creation-service.js');
      const parent = await service.startGuided(actor);
      const source = await service.change(actor, parent.id, {
        type: 'turn',
        revision: parent.revision,
        instruction: '',
        materials: [{ name: '评分表.txt', content: '先提醒学生补写单位。' }],
      });
      const child = await service.addArtifact(actor, source.id, '课堂记录');
      await service.shareEvidence(actor, source.id, {
        revision: source.revision,
        evidenceIds: [source.evidence[0].id],
        targets: [{ artifactId: child.id, revision: child.revision }],
      });
      const draft = await service.get(actor, child.id);
      await service.change(actor, child.id, {
        type: 'retryAnalysis',
        revision: draft.revision,
      });
      const selector = {
        auth_user_id: actor,
        session_id: child.guidedSessionId!,
      };
      const detail = await getGuidedCreationDetail(selector);
      expect(detail.messages.map(({ role }) => role)).toEqual([
        'user',
        'assistant',
      ]);
      expect(detail.messages[0].metadata.adaptive_evidence_ids).toEqual([
        draft.evidence[0].id,
      ]);
      await deleteGuidedCreation({
        ...selector,
        revision_no: detail.revision_no,
      });
      expect(
        (await service.listArtifacts(actor, source.id)).artifacts.map(
          ({ id }) => id,
        ),
      ).toEqual([source.id]);
      await expect(service.get(actor, child.id)).rejects.toMatchObject({
        statusCode: 404,
      });
    });

    it('keeps a critical execution question through unrelated edits and rejects publishing until answered', async () => {
      const actor = `${owner}-question`;
      const id = await start(actor);
      const opening = await service.change(actor, id, {
        type: 'turn',
        revision: 0,
        instruction: '目标是复核高中数学作业。',
        materials: [],
      });
      const incidental = await service.change(actor, id, {
        type: 'turn',
        revision: opening.revision,
        instruction: '好的。版式简洁。',
        materials: [],
      });
      expect(incidental.creationQuestion).toEqual(opening.creationQuestion);
      const provisional = await service.change(actor, id, {
        type: 'preview',
        revision: incidental.revision,
        allowPending: true,
      });
      expect(provisional.preview?.skillMd).toBeTruthy();
      await expect(
        service.change(actor, id, {
          type: 'save',
          revision: provisional.revision,
          previewHash: provisional.preview!.hash,
        }),
      ).rejects.toMatchObject({ code: 'ADAPTIVE_EXECUTION_DECISION_REQUIRED' });
      const answered = await service.change(actor, id, {
        type: 'turn',
        revision: provisional.revision,
        instruction: '面向高二学生。',
        materials: [],
      });
      expect(answered.creationQuestion).toBeNull();
      const checked = await service.change(actor, id, {
        type: 'preview',
        revision: answered.revision,
        allowPending: true,
      });
      const saved = await service.change(actor, id, {
        type: 'save',
        revision: checked.revision,
        previewHash: checked.preview!.hash,
      });
      expect(saved.saved?.skillVersionId).toBeTruthy();
    });

    it('records rejected and local-only decisions separately and leaves both out of generation', async () => {
      const id = await start();
      const draft = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '先提醒学生补写单位。追加作业。',
        materials: [],
      });
      const [first, second] = draft.candidates;
      const rejected = await service.change(owner, id, {
        type: 'reject',
        revision: draft.revision,
        candidateId: first.id,
      });
      const local = await service.change(owner, id, {
        type: 'localOnly',
        revision: rejected.revision,
        candidateId: second.id,
      });
      const restored = await service.get(owner, id);
      expect(restored.candidates.map(({ status }) => status)).toEqual([
        'rejected',
        'local_only',
      ]);
      expect(restored.candidates[0].decisions?.at(-1)).toMatchObject({
        status: 'rejected',
        actorId: owner,
        revision: draft.revision,
      });
      expect(restored.candidates[1].decisions?.at(-1)).toMatchObject({
        status: 'local_only',
        actorId: owner,
        revision: rejected.revision,
      });
      await service.change(owner, id, {
        type: 'preview',
        revision: local.revision,
        allowPending: false,
      });
      expect(lastComposedRules).toEqual([]);
    });

    it('resolves a score conflict by adopting one source-linked option rather than repeating the answer', async () => {
      const actor = `${owner}-rubric-choice`;
      const id = await start(actor);
      const draft = await service.change(actor, id, {
        type: 'turn',
        revision: 0,
        instruction: '必须确定正式评分口径。',
        materials: [
          { name: '正文', content: '正文：解释给 2 分。' },
          { name: '批注', content: '批注：解释给 3 分。' },
        ],
      });
      const unrelated = await service.change(actor, id, {
        type: 'adopt',
        revision: draft.revision,
        candidateId: draft.candidates[2].id,
      });
      expect(unrelated.creationQuestion?.text).toBe(
        '这次解释给 2 分还是 3 分？',
      );
      const reviewed = await service.change(actor, id, {
        type: 'adopt',
        revision: unrelated.revision,
        candidateId: draft.candidates[0].id,
      });
      expect(reviewed.creationQuestion).toBeNull();
      const preview = await service.change(actor, id, {
        type: 'preview',
        revision: reviewed.revision,
        allowPending: true,
      });
      expect(lastComposedRules).toEqual(['解释给 2 分。', '记录评分依据']);
      expect(preview.preview?.skillMd).toContain('解释给 2 分。');
      const withdrawn = await service.change(actor, id, {
        type: 'reject',
        revision: preview.revision,
        candidateId: draft.candidates[0].id,
      });
      const newPreview = await service.change(actor, id, {
        type: 'preview',
        revision: withdrawn.revision,
        allowPending: true,
      });
      await expect(
        service.change(actor, id, {
          type: 'save',
          revision: newPreview.revision,
          previewHash: newPreview.preview!.hash,
        }),
      ).rejects.toMatchObject({ code: 'ADAPTIVE_EXECUTION_DECISION_REQUIRED' });
    });

    it('stages a ZIP snapshot in the draft and only creates a repository version after explicit saving', async () => {
      const actor = `${owner}-zip`;
      const { query } = await import('./db.js');
      const count = async () =>
        Number(
          (
            await query<{ count: string }>(
              'select count(*) from agent_packages where user_id = $1',
              [actor],
            )
          ).rows[0].count,
        );
      const initialPackageCount = await count();
      const id = await start(actor);
      const skill = {
        id: 'feedback',
        dirName: 'adaptive-feedback',
        name: '课堂反馈',
        description: '用于老师复核学生课堂反馈的任务。',
        skillMd: manuscript,
        bundle: {
          formatVersion: 1 as const,
          files: [
            {
              path: 'references/rubric.md',
              content: '甲项\n乙项\n丙项\n',
              purpose: '评分',
            },
          ],
        },
      };
      const staged = await service.stageZipBase(actor, id, 0, '课堂反馈.zip', [
        skill,
      ]);
      expect(staged.adaptation).toBeUndefined();
      expect(await count()).toBe(initialPackageCount);
      await expect(
        service.stageZipBase(owner, id, staged.revision, '另一份.zip', [skill]),
      ).rejects.toMatchObject({ statusCode: 404 });
      const selected = await service.change(actor, id, {
        type: 'selectZipBase',
        revision: staged.revision,
        uploadId: staged.zipBaseUpload!.id,
        skillId: skill.id,
      });
      await expect(
        service.change(actor, id, {
          type: 'preview',
          revision: selected.revision,
          allowPending: true,
        }),
      ).rejects.toMatchObject({ code: 'ADAPTIVE_ZIP_SCOPE_REQUIRED' });
      const paths = ['references/rubric.md'];
      await expect(
        service.change(actor, id, {
          type: 'adaptationScope',
          revision: selected.revision,
          paths,
          target: 'original-package',
        }),
      ).rejects.toMatchObject({ statusCode: 422 });
      const scoped = await service.change(actor, id, {
        type: 'adaptationScope',
        revision: selected.revision,
        paths,
        target: 'new-package',
      });
      const rules = await service.change(actor, id, {
        type: 'addRule',
        revision: scoped.revision,
        rule: '更新第一条',
      });
      const preview = await service.change(actor, id, {
        type: 'preview',
        revision: rules.revision,
        allowPending: true,
      });
      expect(await count()).toBe(initialPackageCount);
      expect(preview.preview?.fileChanges?.[0]).toMatchObject({
        path: paths[0],
        content: '清单甲项\n乙项\n丙项\n',
      });
      const saved = await service.change(actor, id, {
        type: 'save',
        revision: preview.revision,
        previewHash: preview.preview!.hash,
      });
      expect(await count()).toBe(initialPackageCount + 1);
      const { rows } = await query<{ based_on_version_id: number | null }>(
        'select based_on_version_id from agent_skill_versions where id = $1',
        [saved.saved?.skillVersionId],
      );
      expect(rows[0]?.based_on_version_id).toBeNull();
    });

    it('merges an authorized supporting file and saves only after the teacher resolves overlap', async () => {
      const actor = `${owner}-bundle`;
      const { withTransaction } = await import('./db.js');
      const { createPackageWithSnapshotTx } =
        await import('./package-service.js');
      const created = await withTransaction((db) =>
        createPackageWithSnapshotTx(
          db,
          actor,
          {
            name: '原评分包',
            description: '教师的原始评分材料',
            versionLabel: 'v1',
            agentMd: '',
            rubricMd: '',
            skills: [
              {
                id: 'adaptive-feedback',
                dirName: 'adaptive-feedback',
                name: '课堂反馈',
                description: '用于老师复核学生课堂反馈的任务。',
                skillMd: manuscript,
                bundle: {
                  formatVersion: 1,
                  files: [
                    {
                      path: 'references/rubric.md',
                      purpose: '评分口径',
                      content: '甲项\n乙项\n丙项\n',
                    },
                  ],
                },
              },
            ],
          },
          'generated',
        ),
      );
      const session = await service.start(actor);
      const fixed = await service.change(actor, session.id, {
        type: 'selectBase',
        revision: session.revision,
        selection: {
          packageId: String(created.packageId),
          skillVersionId: created.skillVersionIds['adaptive-feedback'],
        },
      });
      const path = 'references/rubric.md';
      const scoped = await service.change(actor, session.id, {
        type: 'adaptationScope',
        revision: fixed.revision,
        paths: ['SKILL.md', path],
        target: 'original-package',
      });
      const initial = await service.change(actor, session.id, {
        type: 'preview',
        revision: scoped.revision,
        allowPending: true,
      });
      await expect(
        service.change(actor, session.id, {
          type: 'save',
          revision: initial.revision,
          previewHash: initial.preview!.hash,
        }),
      ).rejects.toMatchObject({ code: 'ADAPTIVE_NO_FILE_CHANGES' });
      await expect(
        service.change(actor, session.id, {
          type: 'edit',
          revision: initial.revision,
          checkedHash: initial.preview!.hash,
          skillMd: initial.preview!.skillMd,
          files: [{ path: 'references/outside.md', content: '不可越权' }],
        }),
      ).rejects.toMatchObject({ code: 'ADAPTIVE_INVALID_FILE_SCOPE' });
      const edited = await service.change(actor, session.id, {
        type: 'edit',
        revision: initial.revision,
        checkedHash: initial.preview!.hash,
        skillMd: initial.preview!.skillMd,
        files: [{ path, content: '甲项\n乙项\n老师例外\n' }],
      });
      const firstRule = await service.change(actor, session.id, {
        type: 'addRule',
        revision: edited.revision,
        rule: '更新第一条',
      });
      const merged = await service.change(actor, session.id, {
        type: 'preview',
        revision: firstRule.revision,
        allowPending: true,
      });
      expect(
        merged.preview?.fileDiffs?.find((file) => file.path === path)?.after,
      ).toBe('清单甲项\n乙项\n老师例外\n');
      const secondRule = await service.change(actor, session.id, {
        type: 'addRule',
        revision: merged.revision,
        rule: '更新第三条',
      });
      const overlap = await service.change(actor, session.id, {
        type: 'preview',
        revision: secondRule.revision,
        allowPending: true,
      });
      expect(overlap.bundleMerge?.conflicts.map((file) => file.path)).toEqual([
        path,
      ]);
      await expect(
        service.change(actor, session.id, {
          type: 'resolveBundleMerge',
          revision: overlap.revision,
          previewHash: fixed.id,
          files: [{ path, content: '旧版确认' }],
        }),
      ).rejects.toMatchObject({ statusCode: 409 });
      await expect(
        service.change(actor, session.id, {
          type: 'save',
          revision: overlap.revision,
          previewHash: overlap.preview!.hash,
        }),
      ).rejects.toMatchObject({ statusCode: 409 });
      const resolved = await service.change(actor, session.id, {
        type: 'resolveBundleMerge',
        revision: overlap.revision,
        previewHash: overlap.preview!.hash,
        files: [{ path, content: '清单甲项\n乙项\n老师核对的例外\n' }],
      });
      expect(resolved.bundleMerge).toBeUndefined();
      expect(
        resolved.preview?.fileDiffs?.find((file) => file.path === path)?.after,
      ).toBe('清单甲项\n乙项\n老师核对的例外\n');
      const saved = await service.change(actor, session.id, {
        type: 'save',
        revision: resolved.revision,
        previewHash: resolved.preview!.hash,
      });
      expect(saved.saved?.packageId).toBe(String(created.packageId));
    });

    it('excludes a pending rule from scope even if its punctuation changes and drops withdrawn context', async () => {
      const id = await start();
      const mixed = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '面向高二！解释给 2 分。',
        materials: [],
      });
      const preview = await service.change(owner, id, {
        type: 'preview',
        revision: mixed.revision,
        allowPending: true,
      });
      expect(lastComposedScope?.audience_context).toBeUndefined();
      expect(lastComposedRules).toEqual([]);
      const removed = await service.change(owner, id, {
        type: 'turn',
        revision: preview.revision,
        instruction: '请撤回对象与情境。',
        materials: [],
      });
      expect(removed.educationDraft?.audience_context).toBeUndefined();
      await service.change(owner, id, {
        type: 'preview',
        revision: removed.revision,
        allowPending: true,
      });
      expect(lastComposedGoal).not.toContain('高二');
    });

    it('retains verified V3 dimensions, asks one consequential question and absorbs the next answer', async () => {
      const id = await start();
      const first = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '目标是复核高中数学作业。',
        materials: [],
      });
      expect(first.educationDraft?.educational_goal?.content).toBe(
        '目标是复核高中数学作业。',
      );
      expect(first.creationQuestion?.text).toBe(
        '这次按哪个年级的课程要求复核？',
      );
      const acknowledgement = await service.change(owner, id, {
        type: 'turn',
        revision: first.revision,
        instruction: '对，没错。',
        materials: [],
      });
      expect(acknowledgement.educationDraft?.audience_context).toEqual(
        first.educationDraft?.audience_context,
      );
      expect(acknowledgement.creationQuestion).toEqual(first.creationQuestion);
      const second = await service.change(owner, id, {
        type: 'turn',
        revision: acknowledgement.revision,
        instruction: '面向高二学生。',
        materials: [],
      });
      expect(second.educationDraft).toMatchObject({
        educational_goal: { content: '目标是复核高中数学作业。' },
        audience_context: { content: '面向高二学生。' },
      });
      expect(second.creationQuestion).toBeNull();
      expect(second).toEqual(await service.get(owner, id));
      const third = await service.change(owner, id, {
        type: 'turn',
        revision: second.revision,
        instruction: '交付格式还没决定。',
        materials: [],
      });
      expect(third.creationQuestion?.impact).toBe('deliverable');
      const completed = await service.change(owner, id, {
        type: 'turn',
        revision: third.revision,
        instruction: '交付一页错因概述。',
        materials: [],
      });
      expect(completed.educationDraft?.completion_evidence?.content).toBe(
        '交付一页错因概述。',
      );
      await service.change(owner, id, {
        type: 'preview',
        revision: completed.revision,
        allowPending: true,
      });
      expect(lastComposedScope?.completion_evidence).toBe('交付一页错因概述。');
    });

    it('requires explicit replacement for a linked competing rule and keeps source when a teacher edits the rule', async () => {
      const id = await start();
      const draft = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '提炼评价口径。',
        materials: [
          { name: '原文', content: '正文：解释给 2 分。' },
          { name: '旧意见', content: '批注：解释给 3 分。' },
        ],
      });
      const [primary, comment] = draft.candidates;
      const approved = await service.change(owner, id, {
        type: 'adopt',
        revision: draft.revision,
        candidateId: primary.id,
      });
      await expect(
        service.change(owner, id, {
          type: 'adopt',
          revision: approved.revision,
          candidateId: comment.id,
        }),
      ).rejects.toMatchObject({ code: 'ADAPTIVE_RULE_CONFLICT' });
      const replacement = await service.change(owner, id, {
        type: 'adopt',
        revision: approved.revision,
        candidateId: comment.id,
        replaceConflicts: true,
      });
      expect(replacement.candidates.map(({ status }) => status)).toEqual([
        'deferred',
        'accepted',
      ]);
      const edited = await service.change(owner, id, {
        type: 'editRule',
        revision: replacement.revision,
        candidateId: comment.id,
        rule: '只在正式测验中解释给 3 分。',
      });
      expect(edited.candidates[1]).toMatchObject({
        rule: '只在正式测验中解释给 3 分。',
        status: 'accepted',
        quote: '批注：解释给 3 分。',
      });
      const direct = await service.change(owner, id, {
        type: 'addRule',
        revision: edited.revision,
        rule: '日常练习先给学生口头反馈。',
      });
      const authored = direct.candidates.at(-1)!;
      expect(authored).toMatchObject({
        rule: '日常练习先给学生口头反馈。',
        status: 'accepted',
      });
      expect(
        direct.evidence.find(({ id }) => id === authored.sourceId),
      ).toMatchObject({
        kind: 'teacher',
        content: '日常练习先给学生口头反馈。',
      });
    });

    it('keeps artifact revisions independent and applies shared evidence to explicitly chosen drafts', async () => {
      const id = await start();
      const source = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '创建课堂反馈。',
        materials: [
          {
            name: '评分表.txt',
            content: '先提醒学生补写单位。',
            uploadId: 'first-upload',
          },
          {
            name: '评分表.txt',
            content: '第二份同名材料。',
            uploadId: 'second-upload',
          },
        ],
      });
      const shared = await service.addArtifact(owner, id, '反馈附录');
      const independent = await service.addArtifact(owner, id, '独立任务');
      const before = await service.listArtifacts(owner, id);
      const untouched = await service.change(owner, independent.id, {
        type: 'author',
        revision: 0,
        name: '独立任务',
        skillMd: manuscript,
      });
      await service.shareEvidence(owner, id, {
        revision: source.revision,
        evidenceIds: [source.evidence[1].id],
        targets: [{ artifactId: shared.id, revision: 0 }],
      });
      const collection = await service.listArtifacts(owner, shared.id);
      expect(collection.id).toBe(before.id);
      expect(collection.revision).toBeGreaterThan(before.revision);
      expect(collection.artifacts.map(({ id }) => id)).toEqual(
        expect.arrayContaining([id, shared.id, independent.id]),
      );
      const stored = await service.get(owner, shared.id);
      expect(stored.evidence.map(({ name }) => name)).toEqual(['评分表.txt']);
      expect(stored.evidence[0].uploadId).toBe('first-upload');
      expect(stored.analysisPending).toBe(true);
      expect(await service.get(owner, independent.id)).toEqual(untouched);
      expect(
        (
          await service.change(owner, independent.id, {
            type: 'save',
            revision: untouched.revision,
            previewHash: untouched.preview!.hash,
          })
        ).saved?.skillVersionId,
      ).toBeTruthy();
      await expect(
        service.listArtifacts('other-teacher', id),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it('merges later checklist additions without replacing a teacher-authored manuscript', async () => {
      const id = await start();
      const raw = await service.change(owner, id, {
        type: 'author',
        revision: 0,
        name: '教师手稿',
        skillMd:
          manuscript + '\n教师手写例外：学生有合理单位换算时先请其口述。\n',
      });
      const evidence = await service.change(owner, id, {
        type: 'turn',
        revision: raw.revision,
        instruction: '先提醒学生补写单位。',
        materials: [
          { name: '评分表.txt', content: '追加作业须由老师另行批准。' },
        ],
      });
      const candidate = evidence.candidates.find(
        ({ rule }) => rule === '追加作业',
      )!;
      const adopted = await service.change(owner, id, {
        type: 'adopt',
        revision: evidence.revision,
        candidateId: candidate.id,
      });
      const merged = await service.change(owner, id, {
        type: 'preview',
        revision: adopted.revision,
        allowPending: true,
      });
      expect(merged.authority).toBe('raw_draft');
      expect(merged.preview?.skillMd).toContain(
        '教师手写例外：学生有合理单位换算时先请其口述。',
      );
      expect(merged.preview?.skillMd).toContain('追加作业');
      expect(merged.preview?.hash).not.toBe(raw.preview?.hash);
      const deferred = await service.change(owner, id, {
        type: 'defer',
        revision: merged.revision,
        candidateId: candidate.id,
      });
      const withdrawn = await service.change(owner, id, {
        type: 'preview',
        revision: deferred.revision,
        allowPending: true,
      });
      expect(withdrawn.preview?.skillMd).toBe(raw.preview?.skillMd);
    });

    it('applies a new confirmed requirement to an authored draft before allowing it to be saved', async () => {
      const actor = `${owner}-manual-update-${randomUUID()}`;
      const initial = await service.startGuided(actor, 'authored-update');
      const skillMd =
        manuscript + '\n' + existingFeedback + '\n教师手写的教学例外。';
      const authored = await service.change(actor, initial.id, {
        type: 'author',
        revision: initial.revision,
        name: '教师手稿',
        skillMd,
      });
      const updated = await service.change(actor, initial.id, {
        type: 'turn',
        revision: authored.revision,
        instruction: shorterFeedback,
        materials: [],
      });
      const { getGuidedCreationDetail, summarizeGuidedCreation } =
        await import('./guided-creation-service.js');
      const selector = {
        auth_user_id: actor,
        session_id: initial.guidedSessionId!,
      };
      const detail = await getGuidedCreationDetail(selector);
      await summarizeGuidedCreation({
        ...selector,
        revision_no: detail.revision_no,
      });
      omitManualScopePatch = true;
      try {
        await expect(
          service.change(actor, initial.id, {
            type: 'preview',
            revision: updated.revision,
            allowPending: false,
          }),
        ).rejects.toMatchObject({ code: 'ADAPTIVE_RECONCILIATION_REQUIRED' });
      } finally {
        omitManualScopePatch = false;
      }
      const stillStale = await service.get(actor, initial.id);
      expect(stillStale.preview?.stale).toBe(true);
      await expect(
        service.change(actor, initial.id, {
          type: 'save',
          revision: stillStale.revision,
          previewHash: stillStale.preview!.hash,
        }),
      ).rejects.toMatchObject({ code: 'ADAPTIVE_REVISION_CONFLICT' });
      const revised = await service.change(actor, initial.id, {
        type: 'preview',
        revision: stillStale.revision,
        allowPending: false,
      });
      expect(revised.preview?.skillMd).toBe(
        skillMd.replace(existingFeedback, shorterFeedback),
      );
      expect(revised.authority).toBe('raw_draft');
      await service.change(actor, initial.id, {
        type: 'save',
        revision: revised.revision,
        previewHash: revised.preview!.hash,
      });
      expect((await getGuidedCreationDetail(selector)).status).toBe(
        'completed',
      );
    });

    it('switches between concise and guided responses as the teacher supplies requirements or asks for help', async () => {
      const actor = `${owner}-guidance-${randomUUID()}`;
      const initial = await service.startGuided(actor, 'guidance');
      const { getGuidedCreationDetail } =
        await import('./guided-creation-service.js');
      const read = () =>
        getGuidedCreationDetail({
          auth_user_id: actor,
          session_id: initial.guidedSessionId!,
        });
      const opening = await service.change(actor, initial.id, {
        type: 'turn',
        revision: initial.revision,
        instruction: '你好',
        materials: [],
      });
      expect(opening.creationQuestion?.dimension).toBe('educational_goal');
      const ready = await service.change(actor, initial.id, {
        type: 'turn',
        revision: opening.revision,
        instruction: classroomBrief,
        materials: [],
      });
      expect(ready.creationQuestion).toBeNull();
      expect((await read()).messages.at(-1)?.content).toContain(
        '关键要求已记下',
      );
      const guided = await service.change(actor, initial.id, {
        type: 'turn',
        revision: ready.revision,
        instruction: helpWithExamples,
        materials: [],
      });
      expect(guided.guidanceStyle).toBe('guided');
      expect(guided.educationDraft).toEqual(ready.educationDraft);
      expect((await read()).messages.at(-1)?.content).toContain(
        '讲一个课堂例子',
      );
      expect((await read()).messages.at(-1)?.content).toContain(
        '先用一份没有引用原文的学生答案',
      );
    });

    it('archives an authored manuscript when the teacher chooses to generate from the checklist', async () => {
      const id = await start();
      const original = manuscript + '\n教师手写例外，保留在旧手稿。';
      const raw = await service.change(owner, id, {
        type: 'author',
        revision: 0,
        name: '教师手稿',
        skillMd: original,
      });
      const selected = await service.change(owner, id, {
        type: 'chooseChecklist',
        revision: raw.revision,
        previewHash: raw.preview!.hash,
      });
      expect(selected.preview?.stale).toBe(true);
      expect(selected.archivedManuscripts?.at(-1)?.skillMd).toBe(original);
      const generated = await service.change(owner, id, {
        type: 'preview',
        revision: selected.revision,
        allowPending: false,
      });
      expect(generated.preview?.skillMd).toBe(manuscript);
      expect(generated.archivedManuscripts?.at(-1)?.skillMd).toBe(original);
    });

    it('preserves teacher wording and asks for review when a withdrawn rule overlaps it', async () => {
      const id = await start();
      const raw = await service.change(owner, id, {
        type: 'author',
        revision: 0,
        name: '教师手稿',
        skillMd: manuscript,
      });
      const accepted = await service.change(owner, id, {
        type: 'addRule',
        revision: raw.revision,
        rule: '追加作业',
      });
      const merged = await service.change(owner, id, {
        type: 'preview',
        revision: accepted.revision,
        allowPending: true,
      });
      const edited = await service.change(owner, id, {
        type: 'edit',
        revision: merged.revision,
        skillMd: merged.preview!.skillMd.replace(
          '追加作业',
          '老师口头确认以后才追加作业',
        ),
      });
      const deferred = await service.change(owner, id, {
        type: 'defer',
        revision: edited.revision,
        candidateId: accepted.candidates[0].id,
      });
      await expect(
        service.change(owner, id, {
          type: 'preview',
          revision: deferred.revision,
          allowPending: true,
        }),
      ).rejects.toMatchObject({ code: 'ADAPTIVE_RECONCILIATION_REQUIRED' });
      expect((await service.get(owner, id)).preview?.skillMd).toContain(
        '老师口头确认以后才追加作业',
      );
    });

    it('rebases a manually resolved overlap and can merge the next rule', async () => {
      const id = await start();
      const raw = await service.change(owner, id, {
        type: 'author',
        revision: 0,
        name: '教师手稿',
        skillMd: manuscript,
      });
      const first = await service.change(owner, id, {
        type: 'addRule',
        revision: raw.revision,
        rule: '追加作业',
      });
      const merged = await service.change(owner, id, {
        type: 'preview',
        revision: first.revision,
        allowPending: true,
      });
      const handwritten = await service.change(owner, id, {
        type: 'edit',
        revision: merged.revision,
        skillMd: merged.preview!.skillMd.replace('追加作业', '手稿中的例外'),
      });
      const checklist = await service.change(owner, id, {
        type: 'editRule',
        revision: handwritten.revision,
        candidateId: first.candidates[0].id,
        rule: '确认后追加作业',
      });
      const resolved = await service.change(owner, id, {
        type: 'edit',
        revision: checklist.revision,
        checkedHash: handwritten.preview!.hash,
        skillMd: handwritten.preview!.skillMd.replace(
          '手稿中的例外',
          '确认后追加作业',
        ),
      });
      const next = await service.change(owner, id, {
        type: 'addRule',
        revision: resolved.revision,
        rule: '记录每次反馈',
      });
      const regenerated = await service.change(owner, id, {
        type: 'preview',
        revision: next.revision,
        allowPending: true,
      });
      expect(regenerated.preview?.skillMd).toContain('确认后追加作业');
      expect(regenerated.preview?.skillMd).toContain('记录每次反馈');
    });

    it('retains an independently accepted rule when identical wording is withdrawn elsewhere', async () => {
      const id = await start();
      const raw = await service.change(owner, id, {
        type: 'author',
        revision: 0,
        name: '教师手稿',
        skillMd: manuscript,
      });
      const first = await service.change(owner, id, {
        type: 'addRule',
        revision: raw.revision,
        rule: '追加作业',
      });
      const merged = await service.change(owner, id, {
        type: 'preview',
        revision: first.revision,
        allowPending: true,
      });
      const second = await service.change(owner, id, {
        type: 'addRule',
        revision: merged.revision,
        rule: '追加作业',
      });
      const deferred = await service.change(owner, id, {
        type: 'defer',
        revision: second.revision,
        candidateId: first.candidates[0].id,
      });
      const regenerated = await service.change(owner, id, {
        type: 'preview',
        revision: deferred.revision,
        allowPending: true,
      });
      expect(regenerated.preview?.skillMd.match(/追加作业/g)).toHaveLength(1);
    });

    it('starts from a material without requiring a separate teacher instruction', async () => {
      const id = await start();
      const draft = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '',
        materials: [{ name: '评分表.txt', content: '先提醒学生补写单位。' }],
      });
      expect(draft.goal).toBe('制作课堂反馈 Skill');
      expect(draft.evidence).toMatchObject([
        { name: '评分表.txt', kind: 'material' },
      ]);
      expect(draft.candidates).toMatchObject([
        { rule: '先提醒学生补写单位', status: 'pending' },
      ]);
    });

    it('preserves an adopted exact scoring rule when the model omits it from the manuscript', async () => {
      const id = await start();
      const draft = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '为物理测量复核作业。',
        materials: [],
      });
      const rule = '测量值能解释有效数字时，本项计 0.75 分。';
      const adopted = await service.change(owner, id, {
        type: 'addRule',
        revision: draft.revision,
        rule,
      });
      const preview = await service.change(owner, id, {
        type: 'preview',
        revision: adopted.revision,
        allowPending: true,
      });
      expect(lastComposedRules).toContain(rule);
      expect(preview.preview?.skillMd).toContain(rule);
      expect(
        preview.mergeBase?.managedRules?.some((entry) => entry.rule === rule),
      ).toBe(true);
    });

    it('preserves a submitted turn when the provider fails and retries it without duplicating evidence', async () => {
      const id = await start();
      failAnalysis = true;
      try {
        const failed = await service.change(owner, id, {
          type: 'turn',
          revision: 0,
          instruction: '先提醒学生补写单位。',
          materials: [
            { name: '评分表.txt', content: '追加作业须由老师另行批准。' },
          ],
        });
        expect(failed.analysisPending).toBe(true);
        expect(failed.analysisError).toBeTruthy();
        expect(failed.analysisError).not.toContain(
          'transient test provider error',
        );
        expect(
          (await service.get(owner, id)).evidence.map((item) => item.content),
        ).toEqual(['先提醒学生补写单位。', '追加作业须由老师另行批准。']);
        failAnalysis = false;
        const recovered = await service.change(owner, id, {
          type: 'retryAnalysis',
          revision: failed.revision,
        });
        expect(recovered.analysisPending).toBe(false);
        expect(recovered.analysisError).toBeNull();
        expect(recovered.evidence).toEqual(failed.evidence);
        expect(recovered.candidates).toHaveLength(2);
      } finally {
        failAnalysis = false;
      }
    });

    it('requires the teacher to review pending candidates and saves only a confirmed preview once', async () => {
      const id = await start();
      const before = await packageCount();
      const proposed = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '制作课堂反馈 Skill，先提醒学生补写单位。',
        materials: [
          { name: '评分表.txt', content: '追加作业须由老师另行批准。' },
        ],
      });
      expect(proposed.candidates.map(({ status }) => status)).toEqual([
        'pending',
        'pending',
      ]);
      expect(proposed.candidates[1].sourceId).toBeDefined();
      await expect(service.get('another-teacher', id)).rejects.toMatchObject({
        statusCode: 404,
      });
      const adopted = await service.change(owner, id, {
        type: 'adopt',
        revision: proposed.revision,
        candidateId: proposed.candidates[0].id,
      });
      await expect(
        service.change(owner, id, {
          type: 'preview',
          revision: adopted.revision,
          allowPending: false,
        }),
      ).rejects.toMatchObject({ code: 'ADAPTIVE_PENDING_CANDIDATES' });
      const preview = await service.change(owner, id, {
        type: 'preview',
        revision: adopted.revision,
        allowPending: true,
      });
      expect(lastComposedRules).toEqual(['先提醒学生补写单位']);
      expect(await packageCount()).toBe(before);
      expect((await service.get(owner, id)).preview).toEqual(preview.preview);
      await expect(
        service.change(owner, id, {
          type: 'edit',
          revision: preview.revision,
          skillMd: manuscript + '\n查看[反馈表](references/feedback.md)。',
        }),
      ).rejects.toMatchObject({ code: 'ADAPTIVE_INVALID_MANUSCRIPT' });
      const edited = await service.change(owner, id, {
        type: 'edit',
        revision: preview.revision,
        skillMd: manuscript.replace(
          '然后记录明确的课堂观察',
          '由老师确认后记录明确的课堂观察',
        ),
      });
      expect(edited.preview?.hash).not.toBe(preview.preview?.hash);
      await expect(
        service.change(owner, id, {
          type: 'save',
          revision: edited.revision,
          previewHash: preview.preview!.hash,
        }),
      ).rejects.toMatchObject({ statusCode: 409 });
      const command = {
        type: 'save' as const,
        revision: edited.revision,
        previewHash: edited.preview!.hash,
      };
      const [saved, replay] = await Promise.all([
        service.change(owner, id, command),
        service.change(owner, id, command),
      ]);
      expect(saved.saved?.packageId).toBeTruthy();
      expect(replay.saved).toEqual(saved.saved);
      expect(await packageCount()).toBe(before + 1);
      const { query } = await import('./db.js');
      const existing = await query<{
        snapshot_json: { skills: { skillMd: string }[] };
      }>(
        'select snapshot_json from agent_package_versions where package_id = $1',
        [saved.saved!.packageId],
      );
      expect(existing.rows[0].snapshot_json.skills[0].skillMd).toContain(
        '由老师确认后记录明确的课堂观察',
      );
    });

    it('keeps an unadopted instruction from being reintroduced in the generation goal', async () => {
      const id = await start();
      const draft = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '制作 Skill，先提醒学生补写单位，并扣除三分。',
        materials: [],
      });
      await service.change(owner, id, {
        type: 'preview',
        revision: draft.revision,
        allowPending: true,
      });
      expect(lastComposedRules).toEqual([]);
      expect(lastComposedGoal).not.toContain('先提醒学生补写单位');
      expect(lastComposedGoal).not.toContain('扣除三分');
    });

    it('fences a preview request cancelled before its generation claim', async () => {
      const id = await start();
      const draft = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '制作 Skill，先提醒学生补写单位。',
        materials: [],
      });
      await service.change(owner, id, {
        type: 'cancelPreview',
        revision: draft.revision,
      });
      await expect(
        service.change(owner, id, {
          type: 'preview',
          revision: draft.revision,
          allowPending: true,
        }),
      ).rejects.toMatchObject({ statusCode: 409 });
      expect(await service.get(owner, id)).toMatchObject({
        preview: null,
        generating: false,
      });
    });

    it('replays a preview request without another model call and rejects a changed intent', async () => {
      const id = await start();
      const draft = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '先提醒学生补写单位。',
        materials: [],
      });
      const command = {
        type: 'preview' as const,
        revision: draft.revision,
        allowPending: true,
        requestId: 'preview-replay-1',
      };
      const first = await service.change(owner, id, command);
      const replay = await service.change(owner, id, command);
      expect(replay.preview).toEqual(first.preview);
      expect(replay.revision).toBe(first.revision);
      await expect(
        service.change(owner, id, { ...command, allowPending: false }),
      ).rejects.toMatchObject({ code: 'ADAPTIVE_PREVIEW_REQUEST_CONFLICT' });
      await service.change(owner, id, {
        type: 'edit',
        revision: first.revision,
        skillMd: first.preview!.skillMd + '\n教师补充说明。',
      });
      await expect(service.change(owner, id, command)).rejects.toMatchObject({
        code: 'ADAPTIVE_PREVIEW_SUPERSEDED',
      });
    });

    it('publishes no preview derived from a draft that the teacher edits while generation is running', async () => {
      const id = await start();
      const draft = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '制作 Skill，先提醒学生补写单位。',
        materials: [],
      });
      let finish!: () => void;
      delayCompose = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const started = new Promise<void>((resolve) => {
        composeStarted = resolve;
      });
      const working = service.change(owner, id, {
        type: 'preview',
        revision: draft.revision,
        allowPending: true,
      });
      const rejected = expect(working).rejects.toMatchObject({
        statusCode: 409,
      });
      await started;
      try {
        const generating = await service.get(owner, id);
        const edited = await service.change(owner, id, {
          type: 'turn',
          revision: generating.revision,
          instruction: '请在展示结果前由老师复核。',
          materials: [],
        });
        expect(edited.evidence.at(-1)?.content).toBe(
          '请在展示结果前由老师复核。',
        );
        expect(edited.generating).toBe(false);
      } finally {
        finish();
        delayCompose = undefined;
        composeStarted = undefined;
      }
      await rejected;
      expect(await service.get(owner, id)).toMatchObject({
        preview: null,
        generating: false,
      });
    });

    it('prevents a cancelled preview from being published by a late model result', async () => {
      const id = await start();
      const draft = await service.change(owner, id, {
        type: 'turn',
        revision: 0,
        instruction: '制作 Skill，先提醒学生补写单位。',
        materials: [],
      });
      let finish!: () => void;
      delayCompose = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const started = new Promise<void>((resolve) => {
        composeStarted = resolve;
      });
      const working = service.change(owner, id, {
        type: 'preview',
        revision: draft.revision,
        allowPending: true,
      });
      const rejected = expect(working).rejects.toMatchObject({
        statusCode: 409,
      });
      await started;
      try {
        const locked = await service.get(owner, id);
        expect(locked.generating).toBe(true);
        await service.change(owner, id, {
          type: 'cancelPreview',
          revision: locked.revision,
        });
      } finally {
        finish();
        delayCompose = undefined;
        composeStarted = undefined;
      }
      await rejected;
      expect(await service.get(owner, id)).toMatchObject({
        preview: null,
        generating: false,
      });
    });

    describe('durable adaptive preview execution', () => {
      const fixtureLease = { leaseMs: 800, pollMs: 25 };
      const analyse: AdaptiveCreationHarness['analyse'] = async () => ({
        objective: '为课堂作业生成反馈',
        candidates: [],
      });
      const compose: AdaptiveCreationHarness['compose'] = async () => ({
        name: '课堂反馈',
        skillMd: manuscript,
      });
      let db: typeof import('./db.js');
      let createService: typeof import('./adaptive-creation-service.js').createAdaptiveCreationService;

      beforeAll(async () => {
        db = await import('./db.js');
        ({ createAdaptiveCreationService: createService } =
          await import('./adaptive-creation-service.js'));
      });

      async function newDraft(worker: AdaptiveCreationService) {
        const draft = await worker.start(owner);
        return worker.change(owner, draft.id, {
          type: 'turn',
          revision: draft.revision,
          instruction: '制作一个供老师复核课堂作业的 Skill。',
          materials: [],
        });
      }

      it('closes the active provider connection when another service cancels the preview', async () => {
        let started = false;
        let providerClosed = false;
        const provider = createServer((_request, response) => {
          started = true;
          response.on('close', () => {
            providerClosed = true;
          });
        });
        await new Promise<void>((resolve) =>
          provider.listen(0, '127.0.0.1', resolve),
        );
        const { port } = provider.address() as AddressInfo;
        const worker = createService(
          {
            analyse,
            compose: async (_input, signal) => {
              await fetch(`http://127.0.0.1:${port}/`, { signal });
              return compose(_input, signal);
            },
          },
          fixtureLease,
        );
        const other = createService({ analyse, compose }, fixtureLease);
        try {
          const draft = await newDraft(worker);
          const work = worker
            .change(owner, draft.id, {
              type: 'preview',
              revision: draft.revision,
              allowPending: true,
            })
            .catch((error: unknown) => error);
          await vi.waitFor(() => expect(started).toBe(true));
          const claimed = await other.get(owner, draft.id);
          expect(claimed.generating).toBe(true);
          const cancelled = await other.change(owner, draft.id, {
            type: 'cancelPreview',
            revision: draft.revision,
          });
          expect(cancelled.generating).toBe(false);
          await vi.waitFor(() => expect(providerClosed).toBe(true));
          expect(await work).toMatchObject({ statusCode: 409 });
          expect(await other.get(owner, draft.id)).toEqual(cancelled);
        } finally {
          provider.closeAllConnections();
          await new Promise<void>((resolve) => provider.close(() => resolve()));
        }
      });

      it.each([
        ['legacy', null],
        ['expired', '2000-01-01T00:00:00Z'],
      ])(
        'recovers an abandoned %s preview and waits for an explicit retry',
        async (_kind, expiry) => {
          const worker = createService({ analyse, compose }, fixtureLease);
          const draft = await newDraft(worker);
          const request = {
            id: 'abandoned-preview',
            revision: draft.revision,
            allowPending: true,
          };
          const claimed = {
            ...draft,
            revision: draft.revision + 1,
            generating: true,
            previewRequests: [request],
          };
          await db.query(
            `update skill_adaptive_creation_sessions
            set draft = $2::jsonb, revision = $3, preview_lease_expires_at = $4
            where id = $1`,
            [draft.id, JSON.stringify(claimed), claimed.revision, expiry],
          );

          const model = vi.fn(compose);
          const restarted = createService(
            { analyse, compose: model },
            fixtureLease,
          );
          const recoveringPeer = createService(
            { analyse, compose: model },
            fixtureLease,
          );
          const [recovered, concurrentStatus] = await Promise.all([
            restarted.get(owner, draft.id),
            recoveringPeer.get(owner, draft.id),
          ]);
          expect(recovered).toEqual({
            ...claimed,
            revision: claimed.revision + 1,
            generating: false,
          });
          expect(concurrentStatus).toEqual(recovered);
          const replay = await restarted.change(owner, draft.id, {
            type: 'preview',
            revision: request.revision,
            requestId: request.id,
            allowPending: request.allowPending,
          });
          expect(replay).toEqual(recovered);
          expect(model).not.toHaveBeenCalled();

          const retry = await restarted.change(owner, draft.id, {
            type: 'preview',
            revision: recovered.revision,
            allowPending: true,
          });
          expect(retry.preview?.skillMd).toContain('先提醒学生补写单位');
          expect(retry.evidence).toEqual(draft.evidence);
          expect(model).toHaveBeenCalledTimes(1);
        },
      );

      it('renews an active lease without changing the teacher-facing revision', async () => {
        let started = false;
        let finish!: () => void;
        const wait = new Promise<void>((resolve) => {
          finish = resolve;
        });
        const worker = createService(
          {
            analyse,
            compose: async (input, signal) => {
              started = true;
              await wait;
              return compose(input, signal);
            },
          },
          fixtureLease,
        );
        const draft = await newDraft(worker);
        const work = worker.change(owner, draft.id, {
          type: 'preview',
          revision: draft.revision,
          allowPending: true,
        });
        const rendered = expect(work).resolves.toMatchObject({
          generating: false,
          preview: { skillMd: expect.stringContaining('先提醒学生补写单位') },
        });
        try {
          await vi.waitFor(() => expect(started).toBe(true));
          const claim = await worker.get(owner, draft.id);
          const shortened = await db.query<{ expires: Date }>(
            `update skill_adaptive_creation_sessions
              set preview_lease_expires_at = clock_timestamp() + interval '300 milliseconds'
              where id = $1 returning preview_lease_expires_at as expires`,
            [draft.id],
          );
          await vi.waitFor(async () => {
            const current = await db.query<{ expires: Date }>(
              `select preview_lease_expires_at as expires
                from skill_adaptive_creation_sessions where id = $1`,
              [draft.id],
            );
            expect(current.rows[0].expires.getTime()).toBeGreaterThan(
              shortened.rows[0].expires.getTime(),
            );
          });
          expect(await worker.get(owner, draft.id)).toEqual(claim);
        } finally {
          finish();
          await rendered;
        }
      });

      it('fences a late model result after expiry even before any status poll', async () => {
        let started = false;
        let abortedAtProviderReturn: boolean | undefined;
        let finish!: () => void;
        const wait = new Promise<void>((resolve) => {
          finish = resolve;
        });
        const worker = createService(
          {
            analyse,
            compose: async (input, signal) => {
              started = true;
              await wait;
              abortedAtProviderReturn = signal.aborted;
              return compose(input, signal);
            },
          },
          { leaseMs: 10_000, pollMs: 5_000 },
        );
        const draft = await newDraft(worker);
        const work = worker.change(owner, draft.id, {
          type: 'preview',
          revision: draft.revision,
          allowPending: true,
        });
        const rejected = expect(work).rejects.toMatchObject({
          statusCode: 409,
        });
        try {
          await vi.waitFor(() => expect(started).toBe(true));
          await db.query(
            `update skill_adaptive_creation_sessions
              set preview_lease_expires_at = clock_timestamp() - interval '1 second'
              where id = $1`,
            [draft.id],
          );
        } finally {
          finish();
          await rejected;
        }
        expect(abortedAtProviderReturn).toBe(false);
        expect(await worker.get(owner, draft.id)).toMatchObject({
          generating: false,
          preview: null,
          revision: draft.revision + 2,
        });
      });
    });
  },
);

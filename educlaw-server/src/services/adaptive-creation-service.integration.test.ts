import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdaptiveCreationService } from './adaptive-creation-service.js';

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
let lastComposedScope:
  | {
      educational_goal?: string;
      audience_context?: string;
      completion_evidence?: string;
    }
  | undefined;
let delayCompose: Promise<void> | undefined;
let composeStarted: (() => void) | undefined;
let failAnalysis = false;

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
        analyse: async (evidence) => {
          if (failAnalysis) throw new Error('transient test provider error');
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
        compose: async ({ goal, rules, scope }) => {
          lastComposedGoal = goal;
          lastComposedRules = rules;
          lastComposedScope = scope;
          composeStarted?.();
          await delayCompose;
          return { name: '课堂反馈', skillMd: manuscript };
        },
        adapt: async ({ skill, rules }) => {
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

    afterAll(async () => {
      await closeDb?.();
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
  },
);

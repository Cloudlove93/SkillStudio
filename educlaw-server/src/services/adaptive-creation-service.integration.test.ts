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
        compose: async ({ goal, rules }) => {
          lastComposedGoal = goal;
          lastComposedRules = rules;
          composeStarted?.();
          await delayCompose;
          return { name: '课堂反馈', skillMd: manuscript };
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

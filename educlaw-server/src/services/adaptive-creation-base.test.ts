import type { AgentPackageSnapshot, PackageSkill } from '@educlaw/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.TEST_ADAPTIVE_DATABASE_URL;
if (
  url &&
  !/^postgres(?:ql)?:\/\/[^/]+@127\.0\.0\.1:\d+\/innoskill_adaptive_test$/.test(
    url,
  )
) {
  throw new Error(
    'Fixed adaptation tests require an isolated local test database',
  );
}
if (url) process.env.DATABASE_URL = url;

const actor = 'adaptive-fixed-base-owner';
const skill: PackageSkill = {
  id: 'review-feedback',
  dirName: 'review-feedback',
  name: '课堂反馈 Skill',
  description: '用于老师复核学生课堂反馈的任务。',
  skillMd: `---
name: review-feedback
description: 用于老师复核学生课堂反馈的任务。
---
# 课堂反馈

## Instructions
先提醒学生补写单位，然后记录明确的课堂观察。

## Workflow
核对老师给出的标准，逐项检查学生作品。

## Output Format
给出一条带例子的改进反馈，说明作品和课堂任务。

## Examples
学生漏写长度单位时，先提醒学生在答案后补上厘米。

## Common Issues
材料不足时请老师补充依据，并保留学生已经写对的内容。`,
  bundle: {
    formatVersion: 1,
    files: [
      {
        path: 'references/criteria.md',
        content: '原始标准。',
        purpose: '标准',
      },
      { path: 'examples/feedback.md', content: '原始样例。', purpose: '样例' },
    ],
  },
};
const sibling: PackageSkill = {
  ...skill,
  id: 'peer-feedback',
  dirName: 'peer-feedback',
  name: '同伴反馈 Skill',
  skillMd: skill.skillMd.replace('review-feedback', 'peer-feedback'),
};
const snapshot: AgentPackageSnapshot = {
  name: '教学助手',
  description: '反馈工作包',
  versionLabel: 'v1',
  agentMd: '# 教学助手',
  rubricMd: '',
  skills: [skill, sibling],
};
const changes = [
  {
    path: 'SKILL.md',
    operation: 'update',
    reason: '增加订正提示。',
    content: skill.skillMd.replace('先提醒学生补写单位', '请学生写清长度单位'),
  },
  {
    path: 'references/criteria.md',
    operation: 'update',
    reason: '同步老师规则。',
    content: '修改标准。',
    purpose: '模型提出的其他用途',
  },
];
const allowed = ['SKILL.md', 'references/criteria.md'];

it('rejects saving a ZIP base into the original repository package before any query', async () => {
  const { saveAdaptiveCreationBasePreview } =
    await import('./adaptive-creation-base.js');
  const db = {
    query: () => {
      throw new Error('ZIP adaptation has no original repository package');
    },
  };
  await expect(
    saveAdaptiveCreationBasePreview(
      db,
      actor,
      { source: 'zip', uploadId: 'upload-id', fileName: 'feedback.zip', skill },
      allowed,
      changes,
      'original-package',
    ),
  ).rejects.toMatchObject({ code: 'ADAPTIVE_INVALID_ZIP_TARGET' });
});

describe('fixed-version adaptation file scope', () => {
  const base = {
    packageId: '1',
    skillId: '2',
    skillVersionId: '3',
    skillVersionNumber: 1,
    expectedPackageVersionId: '4',
    skill,
  };

  it('previews changes and displays the exact content diff against the immutable base', async () => {
    const { applyAdaptiveCreationBaseChanges } =
      await import('./adaptive-creation-base.js');
    const preview = applyAdaptiveCreationBaseChanges(base, allowed, changes);
    expect(preview.fileDiffs).toEqual([
      {
        path: 'SKILL.md',
        operation: 'update',
        reason: changes[0].reason,
        before: skill.skillMd,
        after: changes[0].content,
      },
      {
        path: 'references/criteria.md',
        operation: 'update',
        reason: changes[1].reason,
        before: '原始标准。',
        after: '修改标准。',
      },
    ]);
    expect(
      preview.skill.bundle?.files.find(
        (file) => file.path === 'examples/feedback.md',
      )?.content,
    ).toBe('原始样例。');
  });

  it('rejects otherwise valid changes outside the selected paths', async () => {
    const { applyAdaptiveCreationBaseChanges } =
      await import('./adaptive-creation-base.js');
    expect(() =>
      applyAdaptiveCreationBaseChanges(base, ['SKILL.md'], changes),
    ).toThrow(expect.objectContaining({ code: 'ADAPTIVE_INVALID_FILE_SCOPE' }));
  });

  it('preserves the selected Skill framework through the ordinary file optimizer', async () => {
    const { applyAdaptiveCreationBaseChanges } =
      await import('./adaptive-creation-base.js');
    expect(() =>
      applyAdaptiveCreationBaseChanges(base, allowed, [
        {
          ...changes[0],
          content: skill.skillMd.replace('## Workflow', '## Procedure'),
        },
      ]),
    ).toThrow(
      expect.objectContaining({ code: 'ADAPTIVE_INVALID_FILE_CHANGES' }),
    );
  });

  it('requires an explicit deletion operation outside the proposed file changes', async () => {
    const { applyAdaptiveCreationBaseChanges } =
      await import('./adaptive-creation-base.js');
    expect(() =>
      applyAdaptiveCreationBaseChanges(base, allowed, [
        {
          ...changes[1],
          operation: 'delete',
          content: undefined,
        },
      ]),
    ).toThrow(
      expect.objectContaining({ code: 'ADAPTIVE_FILE_DELETION_NOT_ALLOWED' }),
    );
  });

  it('rejects a metadata-only file edit that the content diff cannot display', async () => {
    const { applyAdaptiveCreationBaseChanges } =
      await import('./adaptive-creation-base.js');
    expect(() =>
      applyAdaptiveCreationBaseChanges(base, allowed, [
        changes[0],
        {
          ...changes[1],
          content: '原始标准。',
          purpose: '另一项用途',
        },
      ]),
    ).toThrow(
      expect.objectContaining({ code: 'ADAPTIVE_INVALID_FILE_CHANGES' }),
    );
  });

  it('preserves the existing purpose when updating a supporting file', async () => {
    const { applyAdaptiveCreationBaseChanges } =
      await import('./adaptive-creation-base.js');
    const preview = applyAdaptiveCreationBaseChanges(base, allowed, [
      {
        ...changes[1],
        purpose: '模型尝试改写用途',
      },
    ]);
    expect(preview.skill.bundle?.files).toContainEqual({
      path: 'references/criteria.md',
      content: '修改标准。',
      purpose: '标准',
    });
    expect(preview.fileChanges[0].purpose).toBeUndefined();
  });

  it('displays a new supporting file purpose in the reviewable diff', async () => {
    const { applyAdaptiveCreationBaseChanges } =
      await import('./adaptive-creation-base.js');
    const path = 'references/units.md';
    const preview = applyAdaptiveCreationBaseChanges(
      base,
      [path],
      [
        {
          path,
          operation: 'create',
          reason: '补充课堂规则',
          content: '长度使用厘米。',
          purpose: '长度单位参考',
        },
      ],
    );
    expect(preview.fileDiffs[0].reason).toContain('长度单位参考');
    expect(preview.skill.bundle?.files).toContainEqual({
      path,
      content: '长度使用厘米。',
      purpose: '长度单位参考',
    });
  });
});

describe.skipIf(!url)('fixed-version adaptation on PostgreSQL', () => {
  let db: typeof import('./db.js');
  let packages: typeof import('./package-service.js');
  let helper: typeof import('./adaptive-creation-base.js');

  beforeAll(async () => {
    db = await import('./db.js');
    packages = await import('./package-service.js');
    helper = await import('./adaptive-creation-base.js');
    const { initDbSchema } = await import('./db-schema.js');
    await initDbSchema();
  });

  afterAll(async () => db?.closeDbPool());

  async function seed(initialSnapshot = snapshot) {
    const first = await db.withTransaction((client) =>
      packages.createPackageWithSnapshotTx(
        client,
        actor,
        initialSnapshot,
        'generated',
      ),
    );
    const selection = {
      packageId: String(first.packageId),
      skillVersionId: first.skillVersionIds[skill.id],
    };
    return { first, selection };
  }

  async function advance(
    first: Awaited<ReturnType<typeof seed>>['first'],
    path: string,
  ) {
    return db.withTransaction((client) =>
      packages.createPackageVersionWithSnapshotTx(client, {
        userId: actor,
        packageId: first.packageId,
        expectedPackageVersionId: first.packageVersionId,
        source: 'manual',
        snapshot: {
          ...snapshot,
          skills: [
            {
              ...skill,
              bundle: {
                formatVersion: 1,
                files: skill.bundle!.files.map((file) =>
                  file.path === path
                    ? { ...file, content: '后来更新。' }
                    : file,
                ),
              },
            },
            sibling,
          ],
        },
      }),
    );
  }

  it('loads a historical version only within its owner and package scope', async () => {
    const { first, selection } = await seed();
    const second = await advance(first, 'examples/feedback.md');
    const other = await seed();
    const base = await helper.resolveAdaptiveCreationBase(db, actor, selection);
    expect(base).toMatchObject({
      skillVersionId: selection.skillVersionId,
      skillVersionNumber: 1,
      expectedPackageVersionId: String(second.packageVersionId),
    });
    expect(
      base.skill.bundle?.files.find(
        (file) => file.path === 'examples/feedback.md',
      )?.content,
    ).toBe('原始样例。');
    await expect(
      helper.resolveAdaptiveCreationBase(db, 'another-owner', selection),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      helper.resolveAdaptiveCreationBase(db, actor, {
        ...selection,
        packageId: other.selection.packageId,
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('keeps other package skills and untouched files when saving into the original package', async () => {
    const { first, selection } = await seed();
    const second = await advance(first, 'examples/feedback.md');
    const base = await helper.resolveAdaptiveCreationBase(db, actor, selection);
    const saved = await db.withTransaction((client) =>
      helper.saveAdaptiveCreationBasePreview(
        client,
        actor,
        base,
        allowed,
        changes,
        'original-package',
      ),
    );
    expect(saved.packageId).toBe(selection.packageId);
    const { getSkillVersionDetail, listSkillVersions } =
      await import('./skill-version-service.js');
    const version = await getSkillVersionDetail({
      authUserId: actor,
      packageId: saved.packageId,
      versionId: saved.skillVersionId,
    });
    expect(version.basedOnVersionId).toBe(selection.skillVersionId);
    expect(version.skill.skillMd).toBe(changes[0].content);
    expect(version.skill.bundle?.files).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'examples/feedback.md',
          content: '后来更新。',
        }),
        expect.objectContaining({
          path: 'references/criteria.md',
          content: '修改标准。',
          purpose: '标准',
        }),
      ]),
    );
    const current = await packages.getPackage(actor, saved.packageId);
    expect(current.snapshot.skills[1]).toEqual(sibling);
    const siblingVersion = await getSkillVersionDetail({
      authUserId: actor,
      packageId: saved.packageId,
      versionId: second.skillVersionIds[sibling.id],
    });
    const siblingHistory = await listSkillVersions({
      authUserId: actor,
      packageId: saved.packageId,
      skillId: siblingVersion.skillId,
    });
    expect(siblingHistory.currentVersionId).toBe(
      second.skillVersionIds[sibling.id],
    );
  });

  it('requires a new review when package head changes after selection', async () => {
    const { first, selection } = await seed();
    const base = await helper.resolveAdaptiveCreationBase(db, actor, selection);
    const latest = await advance(first, 'examples/feedback.md');
    await expect(
      db.withTransaction((client) =>
        helper.saveAdaptiveCreationBasePreview(
          client,
          actor,
          base,
          allowed,
          changes,
          'original-package',
        ),
      ),
    ).rejects.toMatchObject({
      code: 'PACKAGE_VERSION_CONFLICT',
      statusCode: 409,
    });
    expect(
      (await packages.getPackageWithVersionId(actor, selection.packageId))
        .versionId,
    ).toBe(latest.packageVersionId);
  });

  it('preserves a package rename made after selecting its base', async () => {
    const { selection } = await seed();
    const base = await helper.resolveAdaptiveCreationBase(db, actor, selection);
    await packages.renamePackage(
      actor,
      selection.packageId,
      '已重命名的教学助手',
    );
    await db.withTransaction((client) =>
      helper.saveAdaptiveCreationBasePreview(
        client,
        actor,
        base,
        allowed,
        changes,
        'original-package',
      ),
    );
    expect((await packages.getPackage(actor, selection.packageId)).name).toBe(
      '已重命名的教学助手',
    );
  });

  it('retains the main file bytes when scope covers only a supporting file', async () => {
    const skillMd = `${skill.skillMd}\n`;
    const { selection } = await seed({
      ...snapshot,
      skills: [{ ...skill, skillMd }, sibling],
    });
    const base = await helper.resolveAdaptiveCreationBase(db, actor, selection);
    await db.withTransaction((client) =>
      helper.saveAdaptiveCreationBasePreview(
        client,
        actor,
        base,
        ['references/criteria.md'],
        [changes[1]],
        'original-package',
      ),
    );
    expect(
      (await packages.getPackage(actor, selection.packageId)).snapshot.skills[0]
        .skillMd,
    ).toBe(skillMd);
  });

  it('rejects a discarded version when selecting or saving an existing base', async () => {
    const { first, selection } = await seed();
    await advance(first, 'examples/feedback.md');
    const base = await helper.resolveAdaptiveCreationBase(db, actor, selection);
    const { discardSkillVersion } = await import('./skill-version-service.js');
    await discardSkillVersion({
      authUserId: actor,
      packageId: selection.packageId,
      versionId: selection.skillVersionId,
      reason: '老师淘汰这一历史版本',
    });
    await expect(
      helper.resolveAdaptiveCreationBase(db, actor, selection),
    ).rejects.toMatchObject({ code: 'ADAPTIVE_BASE_NOT_FOUND' });
    await expect(
      db.withTransaction((client) =>
        helper.saveAdaptiveCreationBasePreview(
          client,
          actor,
          base,
          allowed,
          changes,
          'new-package',
        ),
      ),
    ).rejects.toMatchObject({ code: 'ADAPTIVE_BASE_NOT_FOUND' });
  });

  it('rejects changes to files that diverged from the selected base at the current head', async () => {
    const { first, selection } = await seed();
    await advance(first, 'references/criteria.md');
    const base = await helper.resolveAdaptiveCreationBase(db, actor, selection);
    await expect(
      db.withTransaction((client) =>
        helper.saveAdaptiveCreationBasePreview(
          client,
          actor,
          base,
          allowed,
          changes,
          'original-package',
        ),
      ),
    ).rejects.toMatchObject({
      code: 'ADAPTIVE_BASE_FILE_CONFLICT',
      statusCode: 409,
    });
  });

  it('creates a separate package from the pinned files without touching the source package', async () => {
    const { first, selection } = await seed();
    const second = await advance(first, 'examples/feedback.md');
    const base = await helper.resolveAdaptiveCreationBase(db, actor, selection);
    const saved = await db.withTransaction((client) =>
      helper.saveAdaptiveCreationBasePreview(
        client,
        actor,
        base,
        allowed,
        changes,
        'new-package',
      ),
    );
    expect(saved.packageId).not.toBe(selection.packageId);
    const savedPackage = await packages.getPackage(actor, saved.packageId);
    expect(savedPackage.snapshot.skills).toHaveLength(1);
    expect(
      savedPackage.snapshot.skills[0].bundle?.files.find(
        (file) => file.path === 'examples/feedback.md',
      )?.content,
    ).toBe('原始样例。');
    expect(
      (await packages.getPackageWithVersionId(actor, selection.packageId))
        .versionId,
    ).toBe(second.packageVersionId);
  });
});

import type {
  AdaptiveBaseSelection,
  AdaptiveRepositoryBase,
  AdaptiveZipBase,
  AgentPackageSnapshot,
  PackageSkill,
  SkillFileChange,
} from '@educlaw/shared';
import type { Queryable } from './db.js';
import {
  createPackageVersionWithSnapshotTx,
  createPackageWithSnapshotTx,
  PackageVersionConflictError,
} from './package-service.js';
import {
  assertSkillBundlePath,
  normalizeSkillBundle,
  SKILL_BUNDLE_MAX_FILES,
} from './skill-bundle.js';
import {
  applySkillFileChanges,
  assertSkillFileRebase,
  parseSkillFileChanges,
  skillFileDiffs,
} from './skill-file-optimization.js';
import {
  getActiveSkillVersionSelectionTx,
  SkillVersionError,
} from './skill-version-service.js';

export type AdaptiveCreationBase = AdaptiveRepositoryBase;

export class AdaptiveCreationBaseError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = 'AdaptiveCreationBaseError';
  }
}

function validId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[1-9]\d{0,18}$/.test(value) &&
    BigInt(value) <= 9223372036854775807n
  );
}

async function readBase(
  db: Queryable,
  userId: string,
  selection: AdaptiveBaseSelection,
  options?: { lock: boolean; includePackageSnapshot: boolean },
): Promise<{
  base: AdaptiveCreationBase;
  currentPackageSnapshot?: AgentPackageSnapshot;
}> {
  if (!validId(selection.packageId) || !validId(selection.skillVersionId)) {
    throw new AdaptiveCreationBaseError(
      'ADAPTIVE_INVALID_BASE_SELECTION',
      '请选择已有 Skill 的固定版本。',
      422,
    );
  }
  try {
    const { version, currentPackageVersionId, currentPackageSnapshot } =
      await getActiveSkillVersionSelectionTx(db, {
        authUserId: userId,
        packageId: selection.packageId,
        versionId: selection.skillVersionId,
        ...options,
      });
    if (!version.skill.id || !version.skill.dirName || !version.skill.skillMd) {
      throw new AdaptiveCreationBaseError(
        'ADAPTIVE_BASE_UNAVAILABLE',
        '此 Skill 版本的文件不完整，请选择其他版本。',
        409,
      );
    }
    // 自生成 Skill 的快照可能只有 originPackageId、缺少 originSkillId；
    // 改编到新包时来源校验需要成对的 originPackageId + originSkillId，这里用当前包内该 Skill 的行 ID 补齐。
    const baseSkill =
      version.skill.originPackageId &&
      !version.skill.originSkillId &&
      version.skill.originPackageId === version.packageId
        ? { ...version.skill, originSkillId: version.skillId }
        : version.skill;
    return {
      base: {
        packageId: version.packageId,
        skillId: version.skillId,
        skillVersionId: version.id,
        skillVersionNumber: version.versionNumber,
        expectedPackageVersionId: currentPackageVersionId,
        skill: baseSkill,
      },
      currentPackageSnapshot,
    };
  } catch (error) {
    if (error instanceof SkillVersionError && error.status === 404) {
      throw new AdaptiveCreationBaseError(
        'ADAPTIVE_BASE_NOT_FOUND',
        '该 Skill 版本不可用，请重新选择。',
        404,
      );
    }
    throw error;
  }
}

export async function resolveAdaptiveCreationBase(
  db: Queryable,
  userId: string,
  selection: AdaptiveBaseSelection,
): Promise<AdaptiveCreationBase> {
  return (await readBase(db, userId, selection)).base;
}

/** Validate exact write paths, including paths where a new file may be created. */
export function validateAdaptiveCreationAllowedPaths(paths: unknown): string[] {
  try {
    if (
      !Array.isArray(paths) ||
      !paths.length ||
      paths.length > SKILL_BUNDLE_MAX_FILES + 1
    ) {
      throw new Error();
    }
    const seen = new Set<string>();
    return paths.map((path: unknown) => {
      if (path !== 'SKILL.md') assertSkillBundlePath(path);
      const key = path.toLowerCase();
      if (seen.has(key)) throw new Error();
      seen.add(key);
      return path;
    });
  } catch {
    throw new AdaptiveCreationBaseError(
      'ADAPTIVE_INVALID_FILE_SCOPE',
      '请选择有效且不重复的 Skill 文件路径。',
      422,
    );
  }
}

function applyChanges(
  skill: PackageSkill,
  changes: SkillFileChange[],
): PackageSkill {
  try {
    const updated = applySkillFileChanges(skill, changes);
    if (skill.bundle?.warnings && updated.bundle) {
      updated.bundle.warnings = skill.bundle.warnings;
    }
    return updated;
  } catch (error) {
    throw invalidFileChanges(error);
  }
}

function invalidFileChanges(error: unknown) {
  return new AdaptiveCreationBaseError(
    'ADAPTIVE_INVALID_FILE_CHANGES',
    error instanceof Error ? error.message : '文件变更格式不正确。',
    422,
  );
}

export function applyAdaptiveCreationBaseChanges(
  base: AdaptiveCreationBase | AdaptiveZipBase,
  allowedPaths: readonly string[],
  value: unknown,
  allowUnchangedPreview = false,
) {
  const allowed = new Set(validateAdaptiveCreationAllowedPaths(allowedPaths));
  if (allowUnchangedPreview && Array.isArray(value) && value.length === 0) {
    return { skill: base.skill, fileChanges: [], fileDiffs: [] };
  }
  let fileChanges: SkillFileChange[];
  try {
    fileChanges = parseSkillFileChanges(value).map(({ purpose, ...change }) => {
      if (change.path === 'SKILL.md') {
        return { ...change, content: change.content!.trim() };
      }
      return change.operation === 'create' && purpose
        ? { ...change, purpose: purpose.trim() }
        : change;
    });
  } catch (error) {
    throw invalidFileChanges(error);
  }
  for (const change of fileChanges) {
    if (!allowed.has(change.path)) {
      throw new AdaptiveCreationBaseError(
        'ADAPTIVE_INVALID_FILE_SCOPE',
        `${change.path} 不在你确认的文件范围内。`,
        422,
      );
    }
    if (change.operation === 'delete') {
      throw new AdaptiveCreationBaseError(
        'ADAPTIVE_FILE_DELETION_NOT_ALLOWED',
        '改编预览只支持新增或更新文件。',
        422,
      );
    }
  }
  const skill = applyChanges(base.skill, fileChanges);
  const fileDiffs = skillFileDiffs(base.skill, skill, fileChanges).map(
    (diff) => {
      if (diff.operation !== 'create') return diff;
      const purpose = fileChanges.find(
        ({ path }) => path === diff.path,
      )?.purpose;
      return purpose
        ? { ...diff, reason: `${diff.reason}（文件用途：${purpose}）` }
        : diff;
    },
  );
  if (fileDiffs.length !== fileChanges.length) {
    throw invalidFileChanges(
      new Error('每项文件变更都必须产生可审阅的内容差异。'),
    );
  }
  return { skill, fileChanges, fileDiffs };
}

function packageConflict(): AdaptiveCreationBaseError {
  return new AdaptiveCreationBaseError(
    'PACKAGE_VERSION_CONFLICT',
    '原 Skill 包已经更新，请重新选择版本并审阅变更。',
    409,
  );
}

async function saveNewAdaptationPackage(
  db: Queryable,
  userId: string,
  skill: PackageSkill,
) {
  const created = await createPackageWithSnapshotTx(
    db,
    userId,
    {
      name: skill.name,
      description: skill.description,
      versionLabel: 'v1',
      agentMd: '',
      rubricMd: '',
      skills: [skill],
    },
    'interactive',
  );
  return {
    packageId: String(created.packageId),
    skillVersionId: created.skillVersionIds[skill.id]!,
  };
}

/** Run inside the same transaction that saves the adaptive creation session. */
export async function saveAdaptiveCreationBasePreview(
  db: Queryable,
  userId: string,
  selectedBase: AdaptiveCreationBase | AdaptiveZipBase,
  allowedPaths: readonly string[],
  value: unknown,
  target: 'new-package' | 'original-package',
) {
  if (selectedBase.source === 'zip') {
    if (target !== 'new-package') {
      throw new AdaptiveCreationBaseError(
        'ADAPTIVE_INVALID_ZIP_TARGET',
        'ZIP 底稿只支持另存为新 Skill。',
        422,
      );
    }
    const { skill } = applyAdaptiveCreationBaseChanges(
      selectedBase,
      allowedPaths,
      value,
    );
    return saveNewAdaptationPackage(db, userId, skill);
  }

  const { base, currentPackageSnapshot } = await readBase(
    db,
    userId,
    selectedBase,
    {
      lock: true,
      includePackageSnapshot: target === 'original-package',
    },
  );
  const { skill, fileChanges } = applyAdaptiveCreationBaseChanges(
    base,
    allowedPaths,
    value,
  );
  if (target === 'new-package') {
    return saveNewAdaptationPackage(db, userId, skill);
  }

  if (
    !currentPackageSnapshot ||
    base.expectedPackageVersionId !== selectedBase.expectedPackageVersionId
  ) {
    throw packageConflict();
  }
  const targetIndex = currentPackageSnapshot.skills.findIndex(
    (item) =>
      item.id === base.skill.id ||
      (!item.id && item.dirName === base.skill.dirName),
  );
  const current = currentPackageSnapshot.skills[targetIndex];
  if (!current) throw packageConflict();
  const currentSkill = {
    ...current,
    id: base.skill.id,
    skillMd: fileChanges.some(({ path }) => path === 'SKILL.md')
      ? current.skillMd.trim()
      : current.skillMd,
    ...(current.bundle ? { bundle: normalizeSkillBundle(current.bundle) } : {}),
  };
  let merged: PackageSkill;
  try {
    assertSkillFileRebase(base.skill, currentSkill, fileChanges);
    for (const change of fileChanges) {
      const purpose = (item: PackageSkill) =>
        item.bundle?.files.find((file) => file.path === change.path)?.purpose;
      if (purpose(base.skill) !== purpose(currentSkill)) {
        throw new Error(`${change.path} 在新版本中的文件用途已被修改。`);
      }
    }
    merged = applyChanges(currentSkill, fileChanges);
  } catch (error) {
    throw new AdaptiveCreationBaseError(
      'ADAPTIVE_BASE_FILE_CONFLICT',
      `${error instanceof Error ? error.message : '当前文件状态有冲突。'} 请重新选择版本并审阅变更。`,
      409,
    );
  }

  try {
    const created = await createPackageVersionWithSnapshotTx(db, {
      userId,
      packageId: base.packageId,
      expectedPackageVersionId: selectedBase.expectedPackageVersionId,
      source: 'interactive',
      note: `基于 Skill v${base.skillVersionNumber} 改编`,
      skillLineage: {
        skillUid: skill.id,
        basedOnSkillVersionId: base.skillVersionId,
      },
      snapshot: {
        ...currentPackageSnapshot,
        skills: currentPackageSnapshot.skills.map((item, index) =>
          index === targetIndex ? merged : item,
        ),
      },
    });
    return {
      packageId: base.packageId,
      skillVersionId: created.skillVersionIds[skill.id]!,
    };
  } catch (error) {
    if (error instanceof PackageVersionConflictError) throw packageConflict();
    throw error;
  }
}

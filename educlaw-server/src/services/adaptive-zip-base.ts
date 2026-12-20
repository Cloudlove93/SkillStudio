import { randomUUID } from 'node:crypto';
import type { PackageSkill } from '@educlaw/shared';
import AdmZip from 'adm-zip';
import {
  createPackageZipReader,
  type PackageZipEntry,
  PackageZipSecurityError,
} from './package-import-security.js';
import {
  assertSkillBundlePath,
  normalizeSkillBundle,
  SKILL_BUNDLE_DIRECTORIES,
  SKILL_BUNDLE_MAX_FILE_BYTES,
} from './skill-bundle.js';
import {
  extractSkillFrontmatterValue,
  validateSkillIdentity,
} from './skill-markdown-validation.js';

type ReadText = (entry: PackageZipEntry) => string;
const maxSkillMarkdownBytes = 100_000;

export class AdaptiveZipError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode = 422,
  ) {
    super(message);
    this.name = 'AdaptiveZipError';
  }
}

function invalid(message: string): never {
  throw new AdaptiveZipError('ADAPTIVE_ZIP_INVALID', message);
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    invalid('ZIP 中的 Skill 信息格式不正确。');
  }
  return value as Record<string, unknown>;
}

function cleanLabel(value: unknown, fallback: string) {
  if (typeof value !== 'string') return fallback;
  return (
    value
      .replace(/\p{Cc}/gu, ' ')
      .trim()
      .slice(0, 200) || fallback
  );
}

function normalizedSkill(value: unknown): PackageSkill {
  const { dirName, skillMd, name, description, bundle } = asObject(value);
  if (
    typeof dirName !== 'string' ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(dirName) ||
    /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(dirName) ||
    typeof skillMd !== 'string' ||
    skillMd.includes('\0') ||
    Buffer.byteLength(skillMd, 'utf8') > maxSkillMarkdownBytes ||
    validateSkillIdentity(skillMd, dirName).length
  ) {
    invalid('ZIP 中的 Skill 目录名或 SKILL.md 不符合格式要求。');
  }
  const normalizedBundle =
    bundle === undefined ? undefined : normalizeSkillBundle(bundle);
  const paths =
    normalizedBundle?.files.map(({ path }) => path.toLowerCase()) ?? [];
  if (
    paths.some((path) => paths.some((other) => other.startsWith(`${path}/`)))
  ) {
    invalid('ZIP 中的 Skill 文件与目录使用了相同路径。');
  }
  return {
    id: randomUUID(),
    dirName,
    name: cleanLabel(
      name,
      cleanLabel(skillMd.match(/^#\s+(.+)$/m)?.[1], dirName),
    ),
    description: cleanLabel(
      description,
      extractSkillFrontmatterValue(skillMd, 'description')!,
    ),
    skillMd,
    ...(normalizedBundle ? { bundle: normalizedBundle } : {}),
  };
}

function snapshotSkills(snapshot: unknown) {
  const { skills } = asObject(snapshot);
  if (!Array.isArray(skills) || !skills.length) {
    invalid('ZIP 中没有可选作底稿的 Skill。');
  }
  return skills.map(normalizedSkill);
}

function packageRoot(entries: readonly PackageZipEntry[]) {
  const files = entries.filter((entry) => !entry.isDirectory);
  const first = files[0]?.entryName;
  const separator = first?.indexOf('/') ?? -1;
  const folder = first?.slice(0, separator + 1);
  return folder && files.every(({ entryName }) => entryName.startsWith(folder))
    ? folder
    : '';
}

function latestVersionSnapshot(value: unknown) {
  if (!Array.isArray(value) || !value.length) {
    invalid('ZIP 中的版本历史格式不正确。');
  }
  const latest = value
    .map((item: unknown) => {
      const { versionNumber, snapshot } = asObject(item);
      if (!Number.isSafeInteger(versionNumber) || Number(versionNumber) <= 0) {
        invalid('ZIP 中的版本历史格式不正确。');
      }
      return { versionNumber: Number(versionNumber), snapshot };
    })
    .reduce((head, item) =>
      item.versionNumber >= head.versionNumber ? item : head,
    );
  return latest.snapshot;
}

function folderSkills(entries: readonly PackageZipEntry[], readText: ReadText) {
  const packageRoots = entries.filter(
    ({ entryName, isDirectory }) =>
      !isDirectory && /(?:^|\/)skills\/[^/]+\/SKILL\.md$/.test(entryName),
  );
  const roots = packageRoots.length
    ? packageRoots
    : entries.filter(
        ({ entryName, isDirectory }) =>
          !isDirectory && /^(?:[^/]+\/)?SKILL\.md$/.test(entryName),
      );
  if (!roots.length) invalid('ZIP 中没有可选作底稿的 SKILL.md。');

  return roots.map((entry) => {
    const prefix = entry.entryName.slice(0, -'SKILL.md'.length);
    if (entry.header.size > maxSkillMarkdownBytes) {
      invalid('ZIP 中的 SKILL.md 超过大小限制。');
    }
    const skillMd = readText(entry);
    const dirName = prefix
      ? prefix.split('/').at(-2)
      : extractSkillFrontmatterValue(skillMd, 'name');
    const files = entries
      .filter(
        (file) =>
          !file.isDirectory &&
          file !== entry &&
          file.entryName.startsWith(prefix),
      )
      .map((file) => {
        const path = file.entryName.slice(prefix.length);
        assertSkillBundlePath(path);
        if (file.header.size > SKILL_BUNDLE_MAX_FILE_BYTES) {
          invalid('ZIP 中有 Skill 附属文件超过大小限制。');
        }
        return { path, purpose: path, content: readText(file) };
      });
    const hasBundle =
      files.length > 0 ||
      entries.some(
        ({ entryName, isDirectory }) =>
          isDirectory &&
          SKILL_BUNDLE_DIRECTORIES.some(
            (directory) => entryName === `${prefix}${directory}/`,
          ),
      );
    return normalizedSkill({
      dirName,
      skillMd,
      ...(hasBundle ? { bundle: { formatVersion: 1, files } } : {}),
    });
  });
}

/** Decode only bounded, validated Skill data. No repository or filesystem writes. */
export function readAdaptiveZipSkills(data: Buffer): PackageSkill[] {
  try {
    const entries = new AdmZip(data).getEntries();
    const { readText } = createPackageZipReader(entries);
    const root = packageRoot(entries);
    const metadata = (name: string) =>
      entries.find(
        (entry) => !entry.isDirectory && entry.entryName === `${root}${name}`,
      );
    const snapshot = metadata('snapshot.json');
    if (snapshot) return snapshotSkills(JSON.parse(readText(snapshot)));
    const versions = metadata('versions.json');
    if (versions)
      return snapshotSkills(
        latestVersionSnapshot(JSON.parse(readText(versions))),
      );
    return folderSkills(entries, readText);
  } catch (error) {
    if (error instanceof AdaptiveZipError) throw error;
    if (error instanceof PackageZipSecurityError) invalid(error.message);
    invalid('无法读取 ZIP 中的 Skill，请检查文件格式和附属文件。');
  }
}

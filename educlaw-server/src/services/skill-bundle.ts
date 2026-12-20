import { posix } from 'node:path';
import type { SkillBundle, SkillBundleFile } from '@educlaw/shared';

export const SKILL_BUNDLE_DIRECTORIES = [
  'references',
  'assets',
  'scripts',
] as const;
export const SKILL_BUNDLE_MAX_FILES = 12;
export const SKILL_BUNDLE_MAX_FILE_BYTES = 96 * 1024;
export const SKILL_BUNDLE_MAX_BYTES = 512 * 1024;

const ROOTS = new Set([
  ...SKILL_BUNDLE_DIRECTORIES,
  'tests',
  'examples',
  'docs',
  'data',
  'schemas',
  'lib',
  'templates',
]);
const EXTENSIONS = new Set([
  '.md',
  '.txt',
  '.json',
  '.csv',
  '.tsv',
  '.yaml',
  '.yml',
  '.html',
  '.css',
  '.svg',
  '.py',
  '.js',
  '.mjs',
  '.cjs',
  '.sh',
  '.ps1',
  '.sql',
  '.xml',
]);

export function assertSkillBundlePath(value: unknown): asserts value is string {
  if (typeof value !== 'string' || value.length > 220)
    throw new Error('INVALID_SKILL_BUNDLE_PATH');
  const segments = value.split('/');
  if (
    segments.length < 2 ||
    segments.length > 6 ||
    !ROOTS.has(segments[0]!) ||
    segments.some(
      (part) =>
        !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(part) ||
        part.includes('..') ||
        part.endsWith('.') ||
        /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part),
    ) ||
    !EXTENSIONS.has(posix.extname(value).toLowerCase()) ||
    segments.at(-1)?.toLowerCase() === 'skill.md'
  )
    throw new Error('INVALID_SKILL_BUNDLE_PATH');
}

/** Canonical, lossless contents; old Skills omit bundle entirely to keep their hashes. */
export function normalizeSkillBundle(value: unknown): SkillBundle {
  if (!value || typeof value !== 'object')
    throw new Error('INVALID_SKILL_BUNDLE');
  const bundle = value as Record<string, unknown>;
  if (
    bundle.formatVersion !== 1 ||
    !Array.isArray(bundle.files) ||
    bundle.files.length > SKILL_BUNDLE_MAX_FILES
  ) {
    throw new Error('INVALID_SKILL_BUNDLE');
  }
  const seen = new Set<string>();
  let bytes = 0;
  const files: SkillBundleFile[] = bundle.files
    .map((value: unknown) => {
      if (!value || typeof value !== 'object')
        throw new Error('INVALID_SKILL_BUNDLE_FILE');
      const file = value as Record<string, unknown>;
      assertSkillBundlePath(file.path);
      const key = file.path.toLowerCase();
      if (seen.has(key)) throw new Error('DUPLICATE_SKILL_BUNDLE_PATH');
      seen.add(key);
      if (
        typeof file.content !== 'string' ||
        !file.content.trim() ||
        file.content.includes('\0') ||
        typeof file.purpose !== 'string' ||
        !file.purpose.trim() ||
        file.purpose.length > 300
      )
        throw new Error('INVALID_SKILL_BUNDLE_FILE');
      const size = Buffer.byteLength(file.content, 'utf8');
      bytes += size;
      if (
        size > SKILL_BUNDLE_MAX_FILE_BYTES ||
        bytes > SKILL_BUNDLE_MAX_BYTES
      ) {
        throw new Error('SKILL_BUNDLE_TOO_LARGE');
      }
      return {
        path: file.path,
        purpose: file.purpose.trim(),
        content: file.content,
      };
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const warnings = Array.isArray(bundle.warnings)
    ? bundle.warnings
        .filter(
          (item): item is string =>
            typeof item === 'string' && item.length <= 220,
        )
        .slice(0, 16)
    : [];
  return { formatVersion: 1, files, ...(warnings.length ? { warnings } : {}) };
}

/** Validate Markdown links against this package only; never touch the host filesystem. */
export function missingSkillBundleLinks(
  file: SkillBundleFile,
  paths: ReadonlySet<string>,
): string[] {
  if (!file.path.endsWith('.md')) return [];
  const missing = new Set<string>();
  const text = file.content.replace(/```[^\n]*\n[\s\S]*?```/g, '');
  for (const match of text.matchAll(
    /!?\[[^\]]*\]\(<?([^\s)>]+)>?(?:\s+[^)]*)?\)/g,
  )) {
    const target = match[1]!;
    if (/^(?:https?:|mailto:|#)/i.test(target)) continue;
    let decoded: string;
    try {
      decoded = decodeURIComponent(target.split(/[?#]/)[0]!);
    } catch {
      missing.add(target);
      continue;
    }
    const resolved = posix.normalize(
      posix.join(posix.dirname(file.path), decoded),
    );
    if (
      /^[a-z]+:|^[/\\]/i.test(decoded) ||
      resolved.startsWith('../') ||
      !paths.has(resolved)
    )
      missing.add(target);
  }
  return [...missing];
}

/** Actual directory entries, including empty required directories; no placeholder files. */
export function addSkillBundleToZip(
  zip: { addFile: (path: string, data: Buffer) => unknown },
  value: SkillBundle,
  prefix: string,
) {
  const bundle = normalizeSkillBundle(value);
  for (const dir of SKILL_BUNDLE_DIRECTORIES)
    zip.addFile(`${prefix}${dir}/`, Buffer.alloc(0));
  for (const file of bundle.files)
    zip.addFile(`${prefix}${file.path}`, Buffer.from(file.content, 'utf8'));
}

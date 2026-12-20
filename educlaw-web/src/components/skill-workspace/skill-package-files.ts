import type { PackageSkill } from '@educlaw/shared';

export interface SkillPackageEntry {
  path: string;
  name: string;
  depth: number;
  kind: 'file' | 'directory';
  content?: string;
}

// These directories are included by the fixed-version ZIP exporter, even empty.
const requiredDirectories = ['references', 'assets', 'scripts'];

/** The saved version's files, including empty files, in a fully expanded tree. */
export function getSkillPackageEntries(
  skill: PackageSkill,
): SkillPackageEntry[] {
  const entries = new Map<string, Omit<SkillPackageEntry, 'depth'>>();
  entries.set('SKILL.md', {
    path: 'SKILL.md',
    name: 'SKILL.md',
    kind: 'file',
    content: skill.skillMd,
  });
  for (const path of requiredDirectories) {
    entries.set(path, { path, name: path, kind: 'directory' });
  }
  for (const file of skill.bundle?.files ?? []) {
    const segments = file.path.split('/');
    if (
      segments.some((part) => !part || part === '.' || part === '..') ||
      entries.has(file.path)
    )
      continue;
    for (let index = 1; index < segments.length; index += 1) {
      const path = segments.slice(0, index).join('/');
      if (!entries.has(path))
        entries.set(path, {
          path,
          name: segments[index - 1]!,
          kind: 'directory',
        });
    }
    entries.set(file.path, {
      path: file.path,
      name: segments.at(-1)!,
      kind: 'file',
      content: file.content,
    });
  }
  const children = new Map<string, Array<Omit<SkillPackageEntry, 'depth'>>>();
  for (const entry of entries.values()) {
    const parent = entry.path.includes('/')
      ? entry.path.slice(0, entry.path.lastIndexOf('/'))
      : '';
    const siblings = children.get(parent) ?? [];
    siblings.push(entry);
    children.set(parent, siblings);
  }
  const rank = (path: string) =>
    path === 'SKILL.md'
      ? 0
      : requiredDirectories.includes(path)
        ? requiredDirectories.indexOf(path) + 1
        : 4;
  const result: SkillPackageEntry[] = [];
  const visit = (parent: string, depth: number) => {
    const siblings = children.get(parent) ?? [];
    siblings.sort((a, b) =>
      parent === '' && rank(a.path) !== rank(b.path)
        ? rank(a.path) - rank(b.path)
        : a.kind !== b.kind
          ? a.kind === 'directory'
            ? -1
            : 1
          : a.name.localeCompare(b.name, 'en'),
    );
    for (const entry of siblings) {
      result.push({ ...entry, depth });
      if (entry.kind === 'directory') visit(entry.path, depth + 1);
    }
  };
  visit('', 1);
  return result;
}

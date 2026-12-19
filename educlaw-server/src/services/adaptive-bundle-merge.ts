import { merge } from 'node-diff3';
import type {
  AdaptiveFileConflict,
  PackageSkill,
  SkillFileChange,
} from '@educlaw/shared';

export function adaptiveBundleFiles(skill: PackageSkill) {
  return new Map<string, { content: string; purpose?: string }>([
    ['SKILL.md', { content: skill.skillMd }],
    ...(skill.bundle?.files ?? []).map((file) => [file.path, file] as const),
  ]);
}

export function adaptiveFileChange(
  fixed: ReturnType<typeof adaptiveBundleFiles>,
  path: string,
  content: string,
  reason: string,
  purpose?: string,
): SkillFileChange[] {
  const original = fixed.get(path);
  const next = path === 'SKILL.md' ? content.trim() : content;
  if (
    original &&
    next === (path === 'SKILL.md' ? original.content.trim() : original.content)
  )
    return [];
  return [
    {
      path,
      content: next,
      reason,
      operation: original ? 'update' : 'create',
      ...(!original && purpose && { purpose }),
    },
  ];
}

const lines = (content: string) => content.replace(/\r\n/g, '\n').split('\n');

export function mergeAdaptiveBundle(
  fixed: PackageSkill,
  base: PackageSkill,
  teacher: PackageSkill,
  proposed: PackageSkill,
) {
  const original = adaptiveBundleFiles(fixed);
  const common = adaptiveBundleFiles(base);
  const current = adaptiveBundleFiles(teacher);
  const suggested = adaptiveBundleFiles(proposed);
  const changes: SkillFileChange[] = [];
  const conflicts: AdaptiveFileConflict[] = [];
  for (const path of [
    ...new Set([...current.keys(), ...suggested.keys()]),
  ].sort()) {
    const baseline = common.get(path)?.content;
    const hand = current.get(path);
    const model = suggested.get(path);
    const ours = hand?.content;
    const theirs = model?.content;
    let next = ours === baseline ? theirs : ours;
    if (ours !== baseline && theirs !== baseline && ours !== theirs) {
      const result =
        baseline === undefined || ours === undefined || theirs === undefined
          ? undefined
          : merge(lines(ours), lines(baseline), lines(theirs), {
              excludeFalseConflicts: true,
            });
      if (!result || result.conflict) {
        conflicts.push({
          path,
          base: baseline ?? '',
          teacher: ours ?? '',
          proposed: theirs ?? '',
          purpose: hand?.purpose ?? model?.purpose,
        });
        continue;
      }
      next = result.result.join(ours!.includes('\r\n') ? '\r\n' : '\n');
    }
    if (next !== undefined)
      changes.push(
        ...adaptiveFileChange(
          original,
          path,
          next,
          '核对手稿与清单后合并',
          hand?.purpose ?? model?.purpose,
        ),
      );
  }
  return { changes, conflicts };
}

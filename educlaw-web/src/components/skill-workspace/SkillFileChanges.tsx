import type { PackageSkill, SkillFileDiff } from '@educlaw/shared';
import { createPatch } from 'diff';
import DiffView from '../editor/DiffView';
import './styles/skill-file-changes.css';

export function getSkillFileDiffs(
  before: PackageSkill,
  after: PackageSkill,
): SkillFileDiff[] {
  const files = (skill: PackageSkill) =>
    new Map([
      ['SKILL.md', skill.skillMd],
      ...(skill.bundle?.files ?? []).map(
        (file) => [file.path, file.content] as [string, string],
      ),
    ]);
  const old = files(before),
    next = files(after);
  return [...new Set([...old.keys(), ...next.keys()])]
    .sort()
    .flatMap((path) =>
      old.get(path) === next.get(path)
        ? []
        : [
            {
              path,
              operation: !old.has(path)
                ? ('create' as const)
                : !next.has(path)
                  ? ('delete' as const)
                  : ('update' as const),
              reason: '',
              before: old.get(path) ?? '',
              after: next.get(path) ?? '',
            },
          ],
    );
}

export function SkillFileChanges({ files }: { files: SkillFileDiff[] }) {
  const merged = new Map<string, SkillFileDiff>();
  for (const file of files) {
    const first = merged.get(file.path);
    merged.set(
      file.path,
      first
        ? {
            ...file,
            before: first.before,
            operation:
              first.operation === 'create'
                ? 'create'
                : file.operation === 'delete'
                  ? 'delete'
                  : 'update',
          }
        : file,
    );
  }
  const changes = [...merged.values()].filter(
    (file) => file.before !== file.after,
  );
  if (!changes.length) return null;
  const label = { create: '新增', update: '修改', delete: '删除' };
  return (
    <details className="skill-file-changes">
      <summary>
        文件变更清单 <span>{changes.length} 个文件</span>
      </summary>
      <div className="skill-file-changes-list">
      {changes.some((file) => /^(scripts|tests)\//.test(file.path)) ? <p>脚本与包内验收用例仅做静态检查，尚未执行。</p> : null}
        {changes.map((file) => (
          <details key={file.path}>
            <summary>
              <span
                className={`skill-file-change-operation is-${file.operation}`}
              >
                {label[file.operation]}
              </span>
              <code>{file.path}</code>
            </summary>
            {file.reason ? <p>{file.reason}</p> : null}
            <div className="skill-file-change-diff">
              <DiffView
                diff={createPatch(
                  file.path,
                  file.before,
                  file.after,
                  '修改前',
                  '修改后',
                )}
              />
            </div>
          </details>
        ))}
      </div>
    </details>
  );
}

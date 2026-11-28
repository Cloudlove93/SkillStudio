import { FileText, FolderOpen } from 'lucide-react';
import type { SkillPackageEntry } from './skill-package-files';
import './styles/skill-package-files.css';

type Props = {
  entries: SkillPackageEntry[];
  selectedPath?: string;
  disabled?: boolean;
  onSelect?: (path: string) => void;
};

/** No folding controls: both the homepage and the dialog show every entry. */
export function SkillPackageDirectory({
  entries,
  selectedPath,
  disabled,
  onSelect,
}: Props) {
  return (
    <ul className="skill-package-directory-list" aria-label="压缩包文件目录">
      {entries.map((entry) => {
        const Icon = entry.kind === 'directory' ? FolderOpen : FileText;
        const label =
          entry.kind === 'directory' ? `${entry.name}/` : entry.name;
        const contents = (
          <>
            <Icon size={14} aria-hidden="true" />
            <span>{label}</span>
          </>
        );
        return (
          <li key={entry.path} data-path={entry.path} data-kind={entry.kind}>
            {onSelect && entry.kind === 'file' ? (
              <button
                type="button"
                className={`skill-package-directory-entry${selectedPath === entry.path ? ' is-selected' : ''}`}
                style={{ paddingInlineStart: `${entry.depth * 16 + 8}px` }}
                title={entry.path}
                aria-label={`查看文件 ${entry.path}`}
                aria-current={selectedPath === entry.path ? 'page' : undefined}
                disabled={disabled}
                onClick={() => onSelect(entry.path)}
              >
                {contents}
              </button>
            ) : (
              <div
                className="skill-package-directory-entry"
                style={{ paddingInlineStart: `${entry.depth * 16 + 8}px` }}
                title={entry.path}
              >
                {contents}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

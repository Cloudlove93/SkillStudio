import { useState } from 'react';
import type {
  ManualEditSkillVersionResult,
  SkillVersionDetail,
} from '@educlaw/shared';
import {
  Check,
  Clipboard,
  Code2,
  Eye,
  FileText,
  FolderOpen,
  PencilLine,
} from 'lucide-react';
import { toast } from 'sonner';
import { SkillMarkdownContent } from '../lite/lite-rendering';
import { SkillVersionContentDialog } from './SkillVersionContentDialog';
import type { SkillDetailSelection } from './SkillDetailWorkspace';
import { SkillPackageDirectory } from './SkillPackageDirectory';
import { getSkillPackageEntries } from './skill-package-files';

type Props = {
  token: string;
  packageId: string;
  skill: SkillDetailSelection;
  version: SkillVersionDetail | null;
  currentPackageVersionId: string | null;
  loading: boolean;
  embedded?: boolean;
  onDebug: () => void;
  onReload: () => Promise<void>;
  onVersionChanged: (message: string) => void;
};

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function SkillContentWorkspace({
  token,
  packageId,
  skill,
  version,
  currentPackageVersionId,
  loading,
  embedded = false,
  onReload,
  onVersionChanged,
}: Props) {
  const [mode, setMode] = useState<'preview' | 'source'>('preview');
  const [editing, setEditing] = useState(false);

  const handleSaved = async (result: ManualEditSkillVersionResult) => {
    await onReload();
    setEditing(false);
    onVersionChanged(`已创建手动编辑版本 v${result.skillVersionNumber}`);
    toast.success(`已保存为 Skill v${result.skillVersionNumber}`);
  };

  if (loading) {
    return (
      <div className="skill-home-status" role="status">
        正在读取当前版本…
      </div>
    );
  }

  if (!version) {
    return (
      <div className="skill-home-status is-empty" role="status">
        <BookEmptyState />
        <strong>当前 Skill 暂无可用版本</strong>
        <span>版本创建完成后，SKILL.md 会显示在这里。</span>
      </div>
    );
  }

  const updatedAt = skill.updatedAt || version.createdAt;
  const content = version.skill.skillMd;
  const allEntries = getSkillPackageEntries(version.skill);
  // 隐藏没有文件的空目录，避免目录里只剩占位文件夹。
  const packageEntries = allEntries.filter(
    (entry) =>
      entry.kind === 'file' ||
      allEntries.some((candidate) =>
        candidate.path.startsWith(`${entry.path}/`),
      ),
  );

  return (
    <div
      className={`skill-content-page skill-view-enter${embedded ? ' is-embedded' : ''}`}
    >
      {!embedded ? (
        <header className="skill-content-page-head">
          <div className="skill-content-page-heading">
            <p className="skill-content-breadcrumb">
              <span>我的 Skill</span>
              <span aria-hidden="true">/</span>
              <strong>{skill.name}</strong>
            </p>
            <div className="skill-content-title-row">
              <h1>{skill.name}</h1>
              <span className="skill-current-version-badge">
                <Check size={13} aria-hidden="true" />
                当前使用版本 v{version.versionNumber}
              </span>
            </div>
            <p className="skill-content-description">
              {skill.description || '暂无 Skill 描述'}
            </p>
            <time dateTime={updatedAt}>
              最近更新于 {dateFormatter.format(new Date(updatedAt))}
            </time>
          </div>
        </header>
      ) : null}

      <section className="skill-content-document" aria-label="SKILL.md 内容">
        <section
          className="skill-content-package-directory"
          aria-label="Skill 文件目录"
        >
          <div className="skill-content-package-root">
            <div className="skill-content-package-name">
              <FolderOpen size={16} aria-hidden="true" />
              <strong title={version.skill.dirName}>
                {version.skill.dirName}/
              </strong>
            </div>
            <div className="skill-content-package-actions">
              <button
                type="button"
                className="skill-secondary-button"
                onClick={() => setEditing(true)}
              >
                <PencilLine size={15} aria-hidden="true" />
                {embedded ? '编辑' : '编辑 SKILL.md'}
              </button>
            </div>
          </div>
          {!embedded || packageEntries.length > 1 ? (
            <SkillPackageDirectory entries={packageEntries} />
          ) : null}
        </section>
        <header
          className={`skill-content-document-bar${embedded ? ' is-embedded' : ''}`}
        >
          <div className="skill-content-document-title">
            {embedded ? <FileText size={15} aria-hidden="true" /> : null}
            <strong>SKILL.md</strong>
          </div>
          <div className="skill-content-document-actions">
            <div
              className="skill-content-mode-switch"
              role="group"
              aria-label="内容显示方式"
            >
              <button
                type="button"
                className={mode === 'preview' ? 'is-active' : ''}
                aria-pressed={mode === 'preview'}
                onClick={() => setMode('preview')}
              >
                <Eye size={14} aria-hidden="true" />
                预览
              </button>
              <button
                type="button"
                className={mode === 'source' ? 'is-active' : ''}
                aria-pressed={mode === 'source'}
                onClick={() => setMode('source')}
              >
                <Code2 size={14} aria-hidden="true" />
                源码
              </button>
            </div>
          </div>
        </header>
        {mode === 'preview' ? (
          <div className="skill-content-page-rendered">
            <SkillMarkdownContent content={content} showMetadata={false} />
          </div>
        ) : (
          <div className="skill-content-source-wrap">
            <button
              type="button"
              className="skill-content-copy"
              onClick={() => {
                void navigator.clipboard.writeText(content).then(
                  () => toast.success('SKILL.md 源码已复制'),
                  () => toast.error('复制失败，请手动选择文本'),
                );
              }}
            >
              <Clipboard size={14} aria-hidden="true" />
              复制源码
            </button>
            <pre className="skill-content-source">
              <code>{content}</code>
            </pre>
          </div>
        )}
      </section>

      {editing ? (
        <SkillVersionContentDialog
          key={`${version.skillId}:${version.id}`}
          token={token}
          packageId={packageId}
          version={version}
          currentPackageVersionId={currentPackageVersionId}
          initialEditing
          onClose={() => setEditing(false)}
          onSaved={handleSaved}
        />
      ) : null}
    </div>
  );
}

function BookEmptyState() {
  return (
    <span className="skill-home-empty-mark" aria-hidden="true">
      SKILL.md
    </span>
  );
}

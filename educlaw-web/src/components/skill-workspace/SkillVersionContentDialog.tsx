import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  ManualEditSkillVersionResult,
  SkillVersionDetail,
} from '@educlaw/shared';
import { Eye, FolderOpen, Loader2, PencilLine, Save, X } from 'lucide-react';
import { liteApi } from '../../api/lite-api';
import { SkillMarkdownContent } from '../lite/lite-rendering';
import { SkillPackageDirectory } from './SkillPackageDirectory';
import { SkillPackageFilePreview } from './SkillPackageFilePreview';
import { getSkillPackageEntries } from './skill-package-files';

type Props = {
  token: string;
  packageId: string;
  version: SkillVersionDetail;
  currentPackageVersionId: string | null;
  initialEditing?: boolean;
  onClose: () => void;
  onSaved: (result: ManualEditSkillVersionResult) => Promise<void> | void;
};

export function SkillVersionContentDialog(props: Props) {
  return (
    <SkillVersionContentSession
      key={`${props.packageId}:${props.version.skillId}:${props.version.id}`}
      {...props}
    />
  );
}

function SkillVersionContentSession({
  token,
  packageId,
  version,
  currentPackageVersionId,
  initialEditing = false,
  onClose,
  onSaved,
}: Props) {
  const original = version.skill.skillMd;
  const [editing, setEditing] = useState(initialEditing);
  const [draft, setDraft] = useState(original);
  const [selectedPath, setSelectedPath] = useState('SKILL.md');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [leaveConfirm, setLeaveConfirm] = useState<'close' | 'cancel' | null>(
    null,
  );
  const saveLock = useRef(false);
  const requestKey = useRef<string | null>(null);
  const dirty = editing && draft !== original;
  const title = version.skill.name || version.skill.dirName;
  const packageEntries = useMemo(
    () => getSkillPackageEntries(version.skill),
    [version.skill],
  );
  const selectedFile =
    packageEntries.find(
      (entry) => entry.kind === 'file' && entry.path === selectedPath,
    ) ?? packageEntries[0]!;
  const isSkillMd = selectedFile.path === 'SKILL.md';
  const selectedContent = isSkillMd ? draft : (selectedFile.content ?? '');
  const showSplit = editing || !isSkillMd;
  const requestClose = useCallback(() => {
    if (dirty) {
      setLeaveConfirm('close');
      return;
    }
    onClose();
  }, [dirty, onClose]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) requestClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [requestClose, saving]);
  const cancelEditing = () => {
    if (dirty) {
      setLeaveConfirm('cancel');
      return;
    }
    setDraft(original);
    setError('');
    setEditing(false);
    requestKey.current = null;
  };
  const confirmLeave = () => {
    const action = leaveConfirm;
    setLeaveConfirm(null);
    if (action === 'close') {
      onClose();
      return;
    }
    setDraft(original);
    setError('');
    setEditing(false);
    requestKey.current = null;
  };
  const save = async () => {
    if (saveLock.current || saving || !isSkillMd) return;
    if (!currentPackageVersionId) {
      setError('无法确认当前技能包版本，请刷新版本列表后重试。');
      return;
    }
    if (!draft.trim()) {
      setError('SKILL.md 不能为空。');
      return;
    }
    saveLock.current = true;
    setSaving(true);
    setError('');
    requestKey.current ||= createRequestId('skill-manual-edit');
    try {
      const result = await liteApi.createManualSkillVersion(token, packageId, {
        skillId: version.skillId,
        baseVersionId: version.id,
        expectedPackageVersionId: currentPackageVersionId,
        idempotencyKey: requestKey.current,
        skillMd: draft,
        note: `手动编辑 Skill v${version.versionNumber}`,
      });
      await onSaved(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存新版本失败');
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const filePath = useMemo(
    () => `${version.skill.dirName}/${selectedFile.path}`,
    [version.skill.dirName, selectedFile.path],
  );

  return createPortal(
    <div className="skill-content-dialog" role="dialog" aria-modal="true">
      <section className={`skill-content-shell${error ? ' has-error' : ''}`}>
        <header className="skill-content-head">
          <div>
            <span className="skill-eyebrow">Skill 内容</span>
            <h3>
              {title} · v{version.versionNumber}
            </h3>
            <p>查看此固定版本保存的全部文件；仅 SKILL.md 支持编辑。</p>
          </div>
          <div className="skill-content-head-actions">
            {editing ? (
              <>
                <button
                  type="button"
                  className="skill-secondary-button"
                  onClick={cancelEditing}
                  disabled={saving}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="skill-primary-button"
                  onClick={() => void save()}
                  disabled={saving || !dirty || !isSkillMd}
                >
                  {saving ? (
                    <Loader2 className="spin" size={15} />
                  ) : (
                    <Save size={15} />
                  )}
                  保存为新版本
                </button>
              </>
            ) : (
              <button
                type="button"
                className="skill-secondary-button"
                onClick={() => {
                  setSelectedPath('SKILL.md');
                  setEditing(true);
                }}
              >
                <PencilLine size={15} />
                编辑 SKILL.md
              </button>
            )}
            <button
              type="button"
              className="skill-icon-button"
              onClick={requestClose}
              disabled={saving}
              aria-label="关闭 Skill 内容"
              title="关闭"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {error ? (
          <div className="skill-content-error" role="alert">
            {error}
          </div>
        ) : null}

        <div className={`skill-content-layout ${editing ? 'is-editing' : ''}`}>
          <aside className="skill-content-tree" aria-label="Skill 文件">
            <div
              className="skill-content-tree-root"
              title={version.skill.dirName}
            >
              <FolderOpen size={15} aria-hidden="true" />
              <span>{version.skill.dirName}/</span>
            </div>
            <SkillPackageDirectory
              entries={packageEntries}
              selectedPath={selectedFile.path}
              disabled={saving}
              onSelect={setSelectedPath}
            />
          </aside>

          <main className="skill-content-main">
            <div className="skill-content-filebar">
              <span>{filePath}</span>
              <span>
                {showSplit
                  ? isSkillMd && editing
                    ? '源码编辑 + 实时预览'
                    : '只读源码 + 内容预览'
                  : '只读预览'}
              </span>
            </div>
            {showSplit ? (
              <div className="skill-content-editor-grid">
                <label>
                  <span>
                    {isSkillMd ? 'Markdown 源码' : '文件源码（只读）'}
                  </span>
                  <textarea
                    key={selectedFile.path}
                    aria-label={`${selectedFile.path} 源码`}
                    value={selectedContent}
                    readOnly={!isSkillMd || !editing}
                    spellCheck={false}
                    disabled={saving}
                    onChange={(event) => {
                      if (!isSkillMd || !editing) return;
                      setDraft(event.target.value);
                      setError('');
                      requestKey.current = null;
                    }}
                  />
                </label>
                <section
                  aria-label={`${selectedFile.path} ${isSkillMd && editing ? '实时预览' : '内容预览'}`}
                >
                  <h4>
                    <Eye size={14} />{' '}
                    {isSkillMd && editing ? '实时预览' : '内容预览'}
                  </h4>
                  <div
                    key={selectedFile.path}
                    className="skill-content-rendered"
                  >
                    <SkillPackageFilePreview
                      path={selectedFile.path}
                      content={selectedContent}
                    />
                  </div>
                </section>
              </div>
            ) : (
              <div className="skill-content-rendered">
                <SkillMarkdownContent content={original} />
              </div>
            )}
          </main>
        </div>
      </section>
      {leaveConfirm ? (
        <div
          className="skill-dialog-backdrop"
          onClick={() => setLeaveConfirm(null)}
        >
          <div
            className="skill-dialog-card"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="leave-skill-edit-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="leave-skill-edit-title">放弃未保存的修改？</h3>
            <p>尚未保存的修改将会丢失，确定离开当前编辑吗？</p>
            <div className="skill-dialog-actions">
              <button type="button" onClick={() => setLeaveConfirm(null)}>
                继续编辑
              </button>
              <button
                type="button"
                className="is-destructive"
                onClick={confirmLeave}
              >
                放弃并离开
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

function createRequestId(prefix: string) {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

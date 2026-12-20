import { useState } from 'react';
import { Download, PencilLine, Trash2 } from 'lucide-react';
import { SkillDeleteConfirmDialog } from './SkillDeleteConfirmDialog';
import { SkillExportDialog } from './SkillExportDialog';
import { SkillRenameDialog } from './SkillRenameDialog';
import type { RepositorySkill } from './SkillRepositoryWorkspace';

type Props = {
  token: string;
  skill: RepositorySkill;
  onRename: (skill: RepositorySkill, displayName: string) => Promise<void>;
  onDelete: (skill: RepositorySkill) => Promise<void>;
};

export function SkillManagementWorkspace({ token, skill, onRename, onDelete }: Props) {
  const [renameOpen, setRenameOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const confirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await onDelete(skill);
      setDeleteOpen(false);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : '删除失败，请稍后重试');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="skill-management-page skill-view-enter">
      <header>
        <h1>管理设置</h1>
        <p>管理当前 Skill 的名称、导出文件与生命周期。</p>
      </header>

      <section className="skill-management-section">
        <header><h2>基本信息</h2></header>
        <div className="skill-management-actions">
          <div className="skill-management-row">
            <span className="skill-management-row-icon"><PencilLine size={16} /></span>
            <span className="skill-management-row-copy">
              <strong>Skill 名称</strong>
              <small title={skill.name}>{skill.name}</small>
            </span>
            <button type="button" className="skill-secondary-button" onClick={() => setRenameOpen(true)}>
              <PencilLine size={15} aria-hidden="true" />
              修改
            </button>
          </div>
          <div className="skill-management-row">
            <span className="skill-management-row-icon"><Download size={16} /></span>
            <span className="skill-management-row-copy">
              <strong>导出 Skill</strong>
              <small>按固定版本导出真实保存的 Skill 文件。</small>
            </span>
            <button
              type="button"
              className="skill-secondary-button"
              disabled={!skill.latestVersionId}
              title={!skill.latestVersionId ? '暂无可导出的正常版本' : undefined}
              onClick={() => setExportOpen(true)}
            >
              <Download size={15} aria-hidden="true" />
              导出
            </button>
          </div>
        </div>
      </section>

      <section className="skill-management-section is-danger">
        <header><h2>危险操作</h2></header>
        <div className="skill-management-danger-row">
          <span className="skill-management-row-icon"><Trash2 size={16} /></span>
          <span className="skill-management-row-copy">
            <strong>删除 Skill</strong>
            <small>从仓库与工作区移除；操作前需要再次确认。</small>
          </span>
          <button type="button" className="skill-danger-button" onClick={() => setDeleteOpen(true)}>
            <Trash2 size={15} aria-hidden="true" />
            删除 Skill
          </button>
        </div>
      </section>

      {renameOpen ? (
        <SkillRenameDialog
          skill={skill}
          onCancel={() => setRenameOpen(false)}
          onRename={onRename}
        />
      ) : null}
      <SkillExportDialog
        token={token}
        skill={exportOpen ? skill : null}
        onClose={() => setExportOpen(false)}
      />
      {deleteOpen ? (
        <SkillDeleteConfirmDialog
          skills={[skill]}
          deleting={deleting}
          error={deleteError}
          returnFocusSkillId={null}
          onCancel={() => {
            if (!deleting) {
              setDeleteOpen(false);
              setDeleteError('');
            }
          }}
          onConfirm={() => void confirmDelete()}
        />
      ) : null}
    </div>
  );
}

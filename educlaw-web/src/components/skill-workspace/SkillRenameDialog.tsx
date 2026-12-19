import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LoaderCircle, X } from 'lucide-react';
import type { RepositorySkill } from './SkillRepositoryWorkspace';

type Props = {
  skill: RepositorySkill;
  onCancel: () => void;
  onRename: (skill: RepositorySkill, displayName: string) => Promise<void>;
};

export function SkillRenameDialog({ skill, onCancel, onRename }: Props) {
  const inputId = useId();
  const helpId = useId();
  const errorId = useId();
  const dialogRef = useRef<HTMLFormElement>(null);
  const submittingRef = useRef(false);
  const busyRef = useRef(false);
  const onCancelRef = useRef(onCancel);
  const [name, setName] = useState(skill.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const trimmedName = name.trim();
  busyRef.current = busy;
  onCancelRef.current = onCancel;
  const validationError = !trimmedName
    ? '请输入 Skill 名称'
    : trimmedName.length > 80
      ? '名称不能超过 80 个字符'
      : '';

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) {
        onCancelRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const controls = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
      const first = controls[0];
      const last = controls.at(-1);
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  const submit = async () => {
    if (
      submittingRef.current ||
      validationError ||
      trimmedName === skill.name
    ) {
      return;
    }
    submittingRef.current = true;
    setBusy(true);
    setError('');
    try {
      await onRename(skill, trimmedName);
      onCancel();
    } catch (renameError) {
      setError(
        renameError instanceof Error
          ? renameError.message
          : '名称保存失败，请稍后重试',
      );
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="skill-session-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <form
        ref={dialogRef}
        className="skill-session-dialog skill-rename-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="重命名 Skill"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <header>
          <div>
            <h2>重命名 Skill</h2>
            <p>更新工作区中的展示名称。</p>
          </div>
          <button
            type="button"
            className="skill-dialog-close"
            aria-label="关闭重命名"
            disabled={busy}
            onClick={onCancel}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </header>
        <div className="skill-dialog-body">
          <label htmlFor={inputId}>Skill 名称</label>
          <input
            id={inputId}
            name="skill-display-name"
            autoComplete="off"
            autoFocus
            value={name}
            maxLength={80}
            aria-describedby={`${helpId}${error ? ` ${errorId}` : ''}`}
            aria-invalid={Boolean(validationError || error)}
            onChange={(event) => {
              setName(event.target.value);
              setError('');
            }}
          />
          <div className="skill-rename-dialog-meta" id={helpId}>
            <span>{validationError || '使用清晰、便于识别的名称。'}</span>
            <span>{name.length}/80</span>
          </div>
          {error ? (
            <p id={errorId} className="skill-rename-dialog-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <footer>
          <button type="button" onClick={onCancel} disabled={busy}>
            取消
          </button>
          <button
            type="submit"
            className="is-primary"
            disabled={
              busy || Boolean(validationError) || trimmedName === skill.name
            }
          >
            {busy ? (
              <>
                <LoaderCircle size={14} className="is-spinning" aria-hidden="true" />
                正在保存…
              </>
            ) : (
              '保存名称'
            )}
          </button>
        </footer>
      </form>
    </div>,
    document.body,
  );
}

import { useState } from 'react';
import type {
  AdaptiveCreationSession,
  AdaptiveZipBaseUpload,
} from '@educlaw/shared';

interface ZipBasePickerProps {
  session: AdaptiveCreationSession | null;
  disabled: boolean;
  onUpload?: (file: File) => Promise<void>;
  onSelect: (uploadId: string, skillId: string) => void;
}

export function AdaptiveZipBasePicker({
  session,
  disabled,
  onUpload,
  onSelect,
}: ZipBasePickerProps) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const upload = session?.zipBaseUpload;
  const selected = session?.adaptation?.base;
  const locked = disabled || uploading;

  async function stage(file: File) {
    if (!onUpload) return;
    setUploading(true);
    setUploadError('');
    try {
      await onUpload(file);
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : '读取 ZIP 失败，请重试。',
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <details
      className="adaptive-creation-card"
      open={upload ? true : undefined}
    >
      <summary>从 ZIP 改编</summary>
      {onUpload && (
        <label className="adaptive-creation-file">
          上传 Skill ZIP
          <input
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            disabled={locked}
            onChange={(event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              input.value = '';
              if (file) void stage(file);
            }}
          />
        </label>
      )}
      {uploading && <p role="status">正在读取 ZIP…</p>}
      {uploadError && <p role="alert">{uploadError}</p>}
      {upload && (
        <ZipSkillSelection
          key={upload.id}
          upload={upload}
          selectedId={
            selected?.source === 'zip' && selected.uploadId === upload.id
              ? selected.skill.id
              : ''
          }
          disabled={locked}
          onSelect={onSelect}
        />
      )}
    </details>
  );
}

function ZipSkillSelection({
  upload,
  selectedId,
  disabled,
  onSelect,
}: {
  upload: AdaptiveZipBaseUpload;
  selectedId: string;
  disabled: boolean;
  onSelect: ZipBasePickerProps['onSelect'];
}) {
  const [skillId, setSkillId] = useState(
    selectedId || (upload.skills.length === 1 ? upload.skills[0]!.id : ''),
  );
  return (
    <>
      <p>
        {upload.fileName} · {upload.skills.length} 个 Skill
      </p>
      <label>
        ZIP 中的 Skill
        <select
          value={skillId}
          disabled={disabled}
          onChange={(event) => setSkillId(event.target.value)}
        >
          <option value="">选择 Skill</option>
          {upload.skills.map(({ id, name, dirName }) => (
            <option key={id} value={id}>
              {name === dirName ? name : `${name} · ${dirName}`}
            </option>
          ))}
        </select>
      </label>
      <div className="adaptive-creation-actions">
        <button
          type="button"
          disabled={disabled || !skillId || skillId === selectedId}
          onClick={() => onSelect(upload.id, skillId)}
        >
          选为底稿
        </button>
      </div>
    </>
  );
}

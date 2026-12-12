import { useEffect, useState } from 'react';
import type {
  AdaptiveBaseSelection,
  AdaptiveCreationSession,
  SkillVersionDetail,
} from '@educlaw/shared';
import { liteApi } from '../../api/lite-api';

export interface AdaptiveRepositorySkill {
  packageId: string;
  skillId: string;
  name: string;
}

export function AdaptiveBasePicker({
  token,
  skills,
  adaptation,
  disabled,
  expanded,
  showRepositoryPicker = true,
  onSelect,
  onScope,
}: {
  token: string;
  skills: readonly AdaptiveRepositorySkill[];
  adaptation?: AdaptiveCreationSession['adaptation'];
  disabled: boolean;
  expanded?: boolean;
  showRepositoryPicker?: boolean;
  onSelect: (selection: AdaptiveBaseSelection) => void;
  onScope: (
    paths: string[],
    target: 'new-package' | 'original-package',
  ) => void;
}) {
  const [skillId, setSkillId] = useState('');
  const chosen = skills.find((skill) => skill.skillId === skillId);
  const [versions, setVersions] = useState<SkillVersionDetail[]>([]);
  const [versionId, setVersionId] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const packageId = chosen?.packageId;
  const base = adaptation?.base;

  useEffect(() => {
    if (!packageId) return;
    let live = true;
    liteApi
      .listSkillVersions(token, packageId, skillId)
      .then((result) => {
        if (!live) return;
        const active = result.items.filter(({ status }) => status === 'active');
        setVersions(active);
        setVersionId(active[0]?.id ?? '');
        setNextCursor(result.nextCursor);
      })
      .catch((failure: unknown) => {
        if (live)
          setError(
            failure instanceof Error ? failure.message : '读取版本历史失败。',
          );
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [token, packageId, skillId]);

  async function loadMore() {
    if (!packageId || !nextCursor) return;
    setLoading(true);
    setError('');
    try {
      const result = await liteApi.listSkillVersions(
        token,
        packageId,
        skillId,
        { cursor: nextCursor },
      );
      const active = result.items.filter(({ status }) => status === 'active');
      setVersions((current) => [...current, ...active]);
      setVersionId((current) => current || active[0]?.id || '');
      setNextCursor(result.nextCursor);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : '读取版本历史失败。',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <details
      className="adaptive-creation-card"
      open={expanded ? true : undefined}
    >
      <summary>
        {base?.source === 'zip'
          ? `改编范围 · ${base.skill.name}`
          : base
            ? `底稿 · ${base.skill.name} · v${base.skillVersionNumber}`
            : '从已有版本改编'}
      </summary>
      {showRepositoryPicker && (
        <label>
          仓库 Skill
          <select
            value={skillId}
            disabled={disabled || loading}
            onChange={(event) => {
              setVersions([]);
              setVersionId('');
              setNextCursor(null);
              setError('');
              setLoading(Boolean(event.target.value));
              setSkillId(event.target.value);
            }}
          >
            <option value="">选择 Skill</option>
            {skills.map((skill) => (
              <option key={skill.skillId} value={skill.skillId}>
                {skill.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {showRepositoryPicker && chosen && (
        <>
          <label>
            固定版本
            <select
              value={versionId}
              disabled={disabled || loading}
              onChange={(event) => setVersionId(event.target.value)}
            >
              <option value="">{loading ? '正在读取…' : '选择版本'}</option>
              {versions.map((version) => (
                <option key={version.id} value={version.id}>
                  v{version.versionNumber} · {version.skill.name}
                </option>
              ))}
            </select>
          </label>
          <div className="adaptive-creation-actions">
            <button
              type="button"
              disabled={disabled || !versionId}
              onClick={() =>
                onSelect({
                  packageId: chosen.packageId,
                  skillVersionId: versionId,
                })
              }
            >
              选为底稿
            </button>
            {nextCursor && (
              <button
                type="button"
                disabled={disabled || loading}
                onClick={() => void loadMore()}
              >
                查看更早版本
              </button>
            )}
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {adaptation && (
        <AdaptationScope
          key={JSON.stringify([
            base?.source === 'zip'
              ? [base.uploadId, base.skill.id]
              : [base?.packageId, base?.skillVersionId],
            adaptation.paths,
            adaptation.target,
          ])}
          adaptation={adaptation}
          disabled={disabled}
          onScope={onScope}
        />
      )}
    </details>
  );
}

function AdaptationScope({
  adaptation,
  disabled,
  onScope,
}: {
  adaptation: NonNullable<AdaptiveCreationSession['adaptation']>;
  disabled: boolean;
  onScope: (
    paths: string[],
    target: 'new-package' | 'original-package',
  ) => void;
}) {
  const [paths, setPaths] = useState(adaptation.paths);
  const [newPath, setNewPath] = useState('');
  const [target, setTarget] = useState(adaptation.target);
  const isZip = adaptation.base.source === 'zip';
  const available = [
    ...new Set([
      'SKILL.md',
      ...(adaptation.base.skill.bundle?.files ?? []).map(({ path }) => path),
      ...paths,
    ]),
  ];
  return (
    <>
      <fieldset disabled={disabled}>
        <legend>允许修改的文件</legend>
        {available.map((path) => (
          <label key={path} className="adaptive-creation-scope-option">
            <input
              type="checkbox"
              checked={paths.includes(path)}
              onChange={(event) =>
                setPaths((current) =>
                  event.target.checked
                    ? [...current, path]
                    : current.filter((item) => item !== path),
                )
              }
            />
            {path}
          </label>
        ))}
        <div className="adaptive-creation-actions">
          <input
            aria-label="新增附属文件路径"
            placeholder="references/guide.md"
            value={newPath}
            onChange={(event) => setNewPath(event.target.value)}
          />
          <button
            type="button"
            disabled={!newPath.trim()}
            onClick={() => {
              setPaths((current) => [...new Set([...current, newPath.trim()])]);
              setNewPath('');
            }}
          >
            加入修改范围
          </button>
        </div>
      </fieldset>
      {isZip ? (
        <p>保存时创建新的 Skill。</p>
      ) : (
        <label>
          保存目标
          <select
            value={target}
            disabled={disabled}
            onChange={(event) =>
              setTarget(
                event.target.value === 'original-package'
                  ? 'original-package'
                  : 'new-package',
              )
            }
          >
            <option value="new-package">另存为新 Skill</option>
            <option value="original-package">在原 Skill 中新增版本</option>
          </select>
        </label>
      )}
      <p>已移出范围的手稿改动会保留在旧手稿记录中。</p>
      <button
        type="button"
        disabled={disabled || !paths.length}
        onClick={() => onScope(paths, isZip ? 'new-package' : target)}
      >
        确认修改范围
      </button>
    </>
  );
}

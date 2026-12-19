import { useState } from 'react';
import type {
  AdaptiveArtifactList,
  AdaptiveCreationSession,
  AdaptiveShareMaterials,
} from '@educlaw/shared';

export function AdaptiveArtifactSwitcher({
  collection,
  current,
  disabled,
  onSwitch,
  onAdd,
  onShare,
}: {
  collection: AdaptiveArtifactList;
  current: AdaptiveCreationSession;
  disabled: boolean;
  onSwitch: (id: string) => void;
  onAdd: (name: string) => void;
  onShare: (share: AdaptiveShareMaterials) => void;
}) {
  const [name, setName] = useState('');
  const [material, setMaterial] = useState('');
  const [destination, setDestination] = useState('');
  const materials = current.evidence.filter(({ kind }) => kind === 'material');
  const groups = [
    ...new Map(
      materials.map((item) => [
        item.uploadId ?? item.id,
        item.uploadId || !item.location
          ? item.name
          : `${item.name} · ${item.location}`,
      ]),
    ),
  ];
  const targets = collection.artifacts.filter(
    ({ id, saved }) => id !== current.id && !saved,
  );

  return (
    <section className="adaptive-creation-card" aria-label="当前创建会话的产物">
      <div className="adaptive-creation-actions">
        <label>
          当前产物
          <select
            disabled={disabled}
            value={current.id}
            onChange={(event) => onSwitch(event.target.value)}
          >
            {collection.artifacts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.saved ? ' · 已保存' : ''}
              </option>
            ))}
          </select>
        </label>
        <form
          className="adaptive-creation-actions"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) {
              onAdd(name.trim());
              setName('');
            }
          }}
        >
          <input
            aria-label="新产物名称"
            placeholder="例如：反馈附录"
            value={name}
            disabled={disabled}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" disabled={disabled || !name.trim()}>
            添加产物
          </button>
        </form>
      </div>
      {groups.length > 0 && targets.length > 0 && (
        <details>
          <summary>将已有材料用于另一个产物</summary>
          <div className="adaptive-creation-actions">
            <label>
              共享材料
              <select
                value={material}
                disabled={disabled}
                onChange={(event) => setMaterial(event.target.value)}
              >
                <option value="">选择材料</option>
                {groups.map(([group, name], index) => (
                  <option key={group} value={group}>
                    {groups.filter(([, label]) => label === name).length > 1
                      ? `${name} · ${index + 1}`
                      : name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              接收产物
              <select
                value={destination}
                disabled={disabled}
                onChange={(event) => setDestination(event.target.value)}
              >
                <option value="">选择产物</option>
                {targets.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={disabled || !destination || !material}
              onClick={() => {
                const target = targets.find(({ id }) => id === destination);
                if (!target) return;
                onShare({
                  revision: current.revision,
                  evidenceIds: materials
                    .filter((item) => (item.uploadId ?? item.id) === material)
                    .map(({ id }) => id),
                  targets: [
                    { artifactId: target.id, revision: target.revision },
                  ],
                });
              }}
            >
              共享材料
            </button>
          </div>
        </details>
      )}
    </section>
  );
}

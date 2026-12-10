import { useEffect, useState } from 'react';
import type { WorkflowNode, SkillVersionDetail } from '@educlaw/shared';
import { liteApi, type RepositorySkillRecord } from '../api/lite-api';

export function WorkflowSkillPicker({ token, node, skills, change }: {
  token?: string; node: WorkflowNode; skills: {id: string; name: string; dirName?: string}[];
  change: (params: Record<string, unknown>) => void;
}) {
  const [search, setSearch] = useState('');
  const [library, setLibrary] = useState<RepositorySkillRecord[]>([]);
  const [versions, setVersions] = useState<SkillVersionDetail[]>([]);
  const [error, setError] = useState('');
  const { skillId, packageId, skillVersionId, skillDirName } = node.params;
  useEffect(() => {
    if (!token) return;
    let active = true;
    void (async () => {
      const items: RepositorySkillRecord[] = [];
      let cursor: string | undefined;
      do {
        const page = await liteApi.listRepositorySkills(token, { cursor, limit: 100 });
        items.push(...page.items);
        cursor = page.nextCursor || undefined;
      } while (active && cursor);
      if (active) setLibrary(items);
    })().catch(() => { if (active) setError('技能库加载失败。'); });
    return () => { active = false; };
  }, [token]);
  useEffect(() => {
    setVersions([]);
    if (!token || !packageId || !skillId) return;
    let active = true;
    void (async () => {
      let cursor: string | undefined;
      const items: SkillVersionDetail[] = [];
      do {
        const page = await liteApi.listSkillVersions(token, String(packageId), String(skillId), { cursor, limit: 100 });
        items.push(...page.items);
        cursor = page.nextCursor || undefined;
      } while (active && cursor);
      if (active) setVersions(items);
    })().catch(() => { if (active) setError('Skill 版本加载失败。'); });
    return () => { active = false; };
  }, [token, packageId, skillId]);
  const local = skills.find(s => s.id === skillId || (skillDirName && s.dirName === skillDirName));
  const key = packageId ? `lib-${packageId}-${skillId}` : local ? `local-${local.id}` : '';
  return <div className="grid gap-2 rounded-xl border p-3 text-sm">
    <input aria-label="搜索 Skill" placeholder="搜索技能库" value={search} onChange={e => setSearch(e.target.value)} />
    <label>调用的 Skill<select className="w-full border p-2" value={key} onChange={e => {
      const value = e.target.value;
      const item = library.find(s => `lib-${s.packageId}-${s.id}` === value);
      change({ ...node.params, packageId: item?.packageId, skillId: item?.id || skills.find(s => `local-${s.id}` === value)?.id,
        skillVersionId: item?.currentVersionId || item?.latestVersionId || undefined, skillDirName: undefined });
    }}><option value="">暂不绑定（草稿）</option>
    {skills.map(s => <option key={s.id} value={`local-${s.id}`}>{s.name}（包内）</option>)}
    {library.filter(s => s.id === skillId || s.name.toLowerCase().includes(search.trim().toLowerCase())).map(s =>
      <option key={s.id} value={`lib-${s.packageId}-${s.id}`}>{s.name} · {s.packageName}</option>)}</select></label>
    {packageId ? <label>固定版本<select className="w-full border p-2" value={String(skillVersionId || '')} onChange={e => change({ ...node.params, skillVersionId: e.target.value })}>
      {!versions.some(v => v.id === skillVersionId) && <option value={String(skillVersionId || '')}>{skillVersionId ? `版本 #${skillVersionId}` : '请选择版本'}</option>}
      {versions.map(v => <option key={v.id} value={v.id}>v{v.versionNumber}</option>)}</select></label> : null}
    {error && <p role="alert">{error}</p>}
  </div>;
}

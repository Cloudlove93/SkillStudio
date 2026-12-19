import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PackageSkill, SkillBundle } from '@educlaw/shared';

const query = vi.hoisted(() => vi.fn());
vi.mock('./db.js', () => ({
  query,
  withTransaction: async (work: (client: { query: typeof query }) => unknown) =>
    work({ query }),
}));
import { syncPackageVersionSkillsFromSnapshot } from './skill-version-service.js';

afterEach(() => query.mockReset());

describe('immutable bundle version snapshots', () => {
  it('persists complete files, detects content changes, and preserves the legacy hash without a bundle', async () => {
    const snapshots: PackageSkill[] = [];
    const hashes: string[] = [];
    query.mockImplementation(async (sql: string, values: unknown[]) => {
      if (sql.includes('select skill_uid, dir_name')) return { rows: [] };
      if (sql.startsWith('insert into agent_package_skills'))
        return { rows: [{ id: '11' }] };
      if (sql.startsWith('select sv.id')) return { rows: [] };
      if (
        sql.startsWith('update agent_package_skills') &&
        sql.includes('returning next_version_number')
      )
        return { rows: [{ version_number: snapshots.length + 1 }] };
      if (sql.startsWith('insert into agent_skill_versions')) {
        snapshots.push(JSON.parse(values[6] as string));
        hashes.push(values[7] as string);
        return { rows: [{ id: String(20 + snapshots.length) }] };
      }
      return { rows: [], rowCount: 1 };
    });
    const base: PackageSkill = {
      id: 'feedback',
      dirName: 'feedback',
      name: '课堂反馈',
      description: '用于反馈',
      skillMd: '# Fixed Skill',
    };
    const files = [
      {
        path: 'references/guide.md',
        purpose: '依据',
        content: 'saved guide\n',
      },
      {
        path: 'assets/template.md',
        purpose: '模板',
        content: 'saved template\n',
      },
    ];
    const variants: Array<SkillBundle | undefined> = [
      undefined,
      { formatVersion: 1, files },
      { formatVersion: 1, files: [...files].reverse() },
      {
        formatVersion: 1,
        files: [files[0]!, { ...files[1]!, content: 'changed template\n' }],
      },
    ];
    for (const bundle of variants) {
      await syncPackageVersionSkillsFromSnapshot(
        { query },
        {
          packageId: '1',
          packageVersionId: '10',
          packageVersionNumber: 1,
          source: 'generated',
          snapshot: {
            name: 'Feedback',
            description: '',
            versionLabel: 'v1',
            agentMd: '# Runtime',
            rubricMd: '',
            skills: [{ ...base, ...(bundle ? { bundle } : {}) }],
          },
        },
      );
    }
    expect(hashes[0]).toBe(
      createHash('sha256').update(JSON.stringify(base)).digest('hex'),
    );
    expect(snapshots[0]).not.toHaveProperty('bundle');
    expect(snapshots[1]?.bundle?.files.map((file) => file.path)).toEqual([
      'assets/template.md',
      'references/guide.md',
    ]);
    expect(snapshots[1]?.bundle?.files[0]?.content).toBe('saved template\n');
    expect(hashes[1]).toBe(hashes[2]);
    expect(hashes[1]).not.toBe(hashes[3]);
    expect(snapshots[3]?.bundle?.files[0]?.content).toBe('changed template\n');
  });
});

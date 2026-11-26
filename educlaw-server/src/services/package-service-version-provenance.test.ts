import { describe, expect, it } from 'vitest';
import type { AgentPackageSnapshot } from '@educlaw/shared';
import { buildForcedSkillVersionsForSnapshot } from './package-service.js';

const skill = (skillMd: string) => ({
  id: 'classroom-support',
  dirName: 'classroom-support',
  name: 'Classroom support',
  description: 'Teaching workflow',
  skillMd,
});

const snapshot = (skillMd: string): AgentPackageSnapshot => ({
  name: 'Package',
  description: 'Package description',
  versionLabel: 'v1',
  agentMd: '# Agent',
  rubricMd: '# Rubric',
  skills: [skill(skillMd)],
});

describe('package SkillVersion provenance', () => {
  it('recognizes supporting-file changes with an unchanged SKILL.md and ignores file ordering', () => {
    const previous = snapshot('same');
    const next = snapshot('same');
    const files = [
      { path: 'assets/template.md', purpose: 'Template', content: 'Original template\n' },
      { path: 'references/guide.md', purpose: 'Guide', content: 'Original guide\n' },
    ];
    previous.skills[0]!.bundle = { formatVersion: 1, files };
    next.skills[0]!.bundle = { formatVersion: 1, files: [...files].reverse() };
    const compare = () => buildForcedSkillVersionsForSnapshot('manual', 'file update', previous, next, new Map([['classroom-support', '41']]));
    expect(compare()).toBeUndefined();
    next.skills[0]!.bundle!.files[0] = { ...files[1]!, content: 'Updated guide\n' };
    expect(compare()?.get('classroom-support')).toMatchObject({ basedOnVersionId: '41' });
  });

  it('carries the current SkillVersion for a changed dialogue optimization', () => {
    const forced = buildForcedSkillVersionsForSnapshot(
      'optimized',
      undefined,
      snapshot('old'),
      snapshot('new'),
      new Map([['classroom-support', '41']]),
    );

    expect(forced?.get('classroom-support')).toEqual({
      source: 'optimized',
      basedOnVersionId: '41',
      note: undefined,
    });
  });

  it('does not create provenance for unchanged or newly added Skills', () => {
    const next = snapshot('old');
    next.skills.push({ ...skill('added'), id: 'new-skill', dirName: 'new-skill' });

    expect(
      buildForcedSkillVersionsForSnapshot(
        'interactive',
        'refinement',
        snapshot('old'),
        next,
        new Map([['classroom-support', '41']]),
      ),
    ).toBeUndefined();
  });

  it('does not attach optimization provenance to unrelated package sources', () => {
    expect(
      buildForcedSkillVersionsForSnapshot(
        'generated',
        undefined,
        snapshot('old'),
        snapshot('new'),
        new Map([['classroom-support', '41']]),
      ),
    ).toBeUndefined();
  });
});

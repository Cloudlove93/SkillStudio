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

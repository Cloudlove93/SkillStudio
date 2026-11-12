/// <reference types="node" />

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readSource = (relativePath: string) =>
  readFileSync(new URL(relativePath, import.meta.url), 'utf8');

describe('Skill primary scroll surfaces', () => {
  it('hides only the repository and Skill home page scrollbars', () => {
    const shell = readSource('./SkillHomeShell.tsx');
    const workspace = readSource('../../pages/SkillFirstWorkspace.tsx');
    const styles = readSource('./skill-workspace.css');

    expect(shell).toContain(
      'skill-home-main skill-primary-scroll-surface',
    );
    expect(workspace).toContain(
      "is-repository skill-primary-scroll-surface",
    );
    expect(styles).toContain('.skill-primary-scroll-surface {');
    expect(styles).toContain('scrollbar-width: none;');
    expect(styles).toContain(
      '.skill-primary-scroll-surface::-webkit-scrollbar',
    );
    expect(styles).not.toContain('html::-webkit-scrollbar');
    expect(styles).not.toContain('body::-webkit-scrollbar');
  });

  it('preserves the existing scroll mechanics of both page containers', () => {
    const repositoryStyles = readSource('./styles/repository.css');
    const homeStyles = readSource('./styles/skill-home.css');

    expect(repositoryStyles).toMatch(
      /\.skill-main-stage\.is-repository\s*{[^}]*overflow-y:\s*auto;/s,
    );
    expect(homeStyles).toMatch(
      /\.skill-home-main\s*{[^}]*overflow:\s*auto;/s,
    );
  });
});

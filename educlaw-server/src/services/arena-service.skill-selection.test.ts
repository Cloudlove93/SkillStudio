import type { AgentPackageSnapshot, PackageSkill } from '@educlaw/shared';
import { describe, expect, it } from 'vitest';
import { selectRelevantSkills } from './arena-service.js';
import { attachAdaptiveSkillMatchingScope } from './skill-auto-selection.js';

const legacySkill: PackageSkill = {
  id: 'physics-rubric',
  dirName: 'physics-rubric',
  name: '物理卷评分',
  description: '用于按物理卷评分细则给分。',
  skillMd: [
    '---',
    'name: physics-rubric',
    'description: 用于按物理卷评分细则给分。',
    '---',
    '当学生的受力分析漏标静摩擦方向时，按评分细则核对得分。',
    '如答题漏写单位，按标准给分。例外条件满足时得 0.75 分。',
  ].join('\n'),
};

const scopedSkill: PackageSkill = {
  ...legacySkill,
  skillMd: legacySkill.skillMd.replace(
    '\n---\n',
    "\nmetadata:\n  innoskill-match-v1: '物理|受力分析|静摩擦方向;评分|给分|判分|得几分'\n---\n",
  ),
};

function snapshot(...skills: PackageSkill[]): AgentPackageSnapshot {
  return {
    name: '教师工作台',
    description: '',
    agentMd: '',
    rubricMd: '',
    versionLabel: 'v1',
    skills,
  };
}

describe('automatic Arena skill selection', () => {
  it.each([
    '物理卷判分：学生画出了受力图，方向标错，该给几分？',
    '作业里受力分析方向标错了，请按这份细则给分。',
    '学生漏标静摩擦方向，这道题能得几分？',
  ])('selects a scoped skill for a matching grading request %s', (prompt) => {
    expect(selectRelevantSkills(snapshot(scopedSkill), prompt)).toEqual([
      scopedSkill,
    ]);
  });

  it.each([
    '请按评分细则给这篇语文作文评分，评价论据和结构。',
    '化学实验题漏填气体体积单位，按评分细则怎么给分？',
    '化学实验里提到摩擦力作为背景，请为氧化还原方程式判分。',
    '请解释物理题中受力分析和静摩擦方向的关系。',
    '上一题是物理受力分析。现在请给这篇语文作文评分。',
  ])('skips a scoped skill for a near miss %s', (prompt) => {
    expect(selectRelevantSkills(snapshot(scopedSkill), prompt)).toEqual([]);
  });

  it('keeps legacy selection for a skill without scope metadata', () => {
    expect(
      selectRelevantSkills(snapshot(legacySkill), '化学实验题该怎么评分？'),
    ).toEqual([legacySkill]);
  });

  it('treats an opt-in scope with no clues as unavailable for auto-selection', () => {
    const skill = {
      ...scopedSkill,
      skillMd: scopedSkill.skillMd.replace(/'物理.*?'/, "''"),
    };
    expect(selectRelevantSkills(snapshot(skill), '物理卷评分')).toEqual([]);
  });

  it('does not read scope declarations from the instructions', () => {
    const skill = {
      ...legacySkill,
      skillMd: `${legacySkill.skillMd}\nmetadata:\n  innoskill-match-v1: ''`,
    };
    expect(
      selectRelevantSkills(snapshot(skill), '化学实验题该怎么评分？'),
    ).toEqual([skill]);
  });

  it('looks for complete Latin phrases', () => {
    const skill = {
      ...scopedSkill,
      skillMd: scopedSkill.skillMd.replace(
        /'物理.*?'/,
        "'art history;grade|grading'",
      ),
    };
    expect(
      selectRelevantSkills(
        snapshot(skill),
        'Please grade this art history essay',
      ),
    ).toEqual([skill]);
    expect(
      selectRelevantSkills(
        snapshot(skill),
        'Can I upgrade this smart history tool?',
      ),
    ).toEqual([]);
    expect(
      selectRelevantSkills(
        snapshot(skill),
        'Please grade this smart history essay',
      ),
    ).toEqual([]);
  });

  it('writes a portable scope while preserving other frontmatter and the manuscript', () => {
    const manuscript = legacySkill.skillMd
      .replace('\n---\n', '\nlicense: MIT\nmetadata:\n  author: teacher\n---\n')
      .replace(/\n/g, '\r\n');
    const skillMd = attachAdaptiveSkillMatchingScope(manuscript, [
      ["Newton's laws"],
      ['grade'],
    ]);
    expect(skillMd).toBe(
      manuscript.replace(
        'metadata:\r\n',
        "metadata:\r\n  innoskill-match-v1: 'newton''s laws;grade'\r\n",
      ),
    );
    const skill = { ...legacySkill, skillMd };
    expect(
      selectRelevantSkills(
        snapshot(skill),
        "Please grade the Newton's laws question",
      ),
    ).toEqual([skill]);
  });

  it('leaves a legacy draft unmarked when a compose result has no scope', () => {
    expect(attachAdaptiveSkillMatchingScope(legacySkill.skillMd)).toBe(
      legacySkill.skillMd,
    );
    expect(attachAdaptiveSkillMatchingScope(legacySkill.skillMd, [])).toContain(
      "innoskill-match-v1: ''",
    );
  });

  it('does not let the same clue satisfy both the applicability and the intent', () => {
    const skill = {
      ...legacySkill,
      skillMd: attachAdaptiveSkillMatchingScope(legacySkill.skillMd, [
        ['物理实考', '有效数字'],
        ['评分', '有效数字'],
      ]),
    };
    expect(
      selectRelevantSkills(snapshot(skill), '化学滴定记录中的有效数字'),
    ).toEqual([]);
  });
});

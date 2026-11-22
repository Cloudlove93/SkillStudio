import { describe, expect, it } from 'vitest';
import {
  formatSkillVersionSource,
  getSkillVersionSourceLabel,
  isAutomaticSkillVersionNote,
} from './skill-version-source';

describe('skill version source labels', () => {
  it('uses the same labels for the three optimization sources', () => {
    expect(getSkillVersionSourceLabel('interactive')).toBe('对话优化');
    expect(getSkillVersionSourceLabel('skill_conversation')).toBe('对话优化');
    expect(getSkillVersionSourceLabel('optimized')).toBe('对话优化');
    expect(getSkillVersionSourceLabel('answer_interactive')).toBe(
      '回答级交互式优化',
    );
    expect(getSkillVersionSourceLabel('manual')).toBe('手动编辑');
  });

  it('does not turn unrelated version sources into optimization labels', () => {
    expect(getSkillVersionSourceLabel('generated')).toBe('首次生成');
    expect(getSkillVersionSourceLabel('rollback')).toBe('版本回退');
    expect(getSkillVersionSourceLabel('imported')).toBe('导入创建');
    expect(getSkillVersionSourceLabel('future_source')).toBe('未知来源');
  });

  it('uses the real base version when formatting source descriptions', () => {
    expect(
      formatSkillVersionSource('answer_interactive', {
        baseVersionNumber: 2,
      }).relationLabel,
    ).toBe('基于 v2 的回答修改');
    expect(
      formatSkillVersionSource('manual', { baseVersionNumber: 6 }).relationLabel,
    ).toBe('基于 v6 修改');
    expect(
      formatSkillVersionSource('interactive', { baseVersionNumber: 6 })
        .relationLabel,
    ).toBe('基于 v6 对话优化生成');
    expect(formatSkillVersionSource('optimized').relationLabel).toBe(
      '通过对话优化生成',
    );
    expect(formatSkillVersionSource('generated').relationLabel).toBeNull();
    expect(
      isAutomaticSkillVersionNote('手动编辑 Skill v3', 'manual'),
    ).toBe(true);
    expect(
      isAutomaticSkillVersionNote(
        '通过 Skill 工作台交互式优化生成',
        'optimized',
      ),
    ).toBe(true);
    expect(
      isAutomaticSkillVersionNote('补充一条课堂边界', 'manual'),
    ).toBe(false);
  });
});

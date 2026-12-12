import { describe, expect, it } from 'vitest';
import {
  explicitGuidancePreference,
  inferGuidanceLevel,
} from '@educlaw/shared';

describe('explicitGuidancePreference', () => {
  it.each([
    ['我是傻子', 'guided'],
    ['我是新手，第一次做这个', 'guided'],
    ['不太懂，能一步步带我吗', 'guided'],
    ['我是高手，直接给结论', 'concise'],
    ['我很熟悉，简短说就行', 'concise'],
  ] as const)('maps %s to %s', (text, expected) => {
    expect(explicitGuidancePreference([text])).toBe(expected);
  });

  it('returns null when the teacher did not state a preference', () => {
    expect(
      explicitGuidancePreference(['做一个初二数学错题整理 Skill']),
    ).toBeNull();
    expect(explicitGuidancePreference([])).toBeNull();
  });
});

describe('inferGuidanceLevel', () => {
  it('honours explicit self-description', () => {
    expect(inferGuidanceLevel(['我是新手，第一次做这个']).level).toBe('beginner');
    expect(
      inferGuidanceLevel([
        '我不太会用这些，想帮初二学生复习一次函数，能一步一步告诉我怎么弄吗？',
      ]).level,
    ).toBe('beginner');
    expect(inferGuidanceLevel(['我是老手，直接给我进阶方案']).level).toBe('expert');
  });

  it('detects technical vocabulary as expert signal', () => {
    expect(
      inferGuidanceLevel([
        '我要做一份基于逆向设计的单元整体教学 Skill，包含形成性评价量规和分层任务。',
      ]).level,
    ).toBe('expert');
  });

  it('stays intermediate for ordinary task statements', () => {
    expect(inferGuidanceLevel(['帮我备一节初二数学课']).level).toBe(
      'intermediate',
    );
  });

  it('lets later statements override earlier ones', () => {
    expect(
      inferGuidanceLevel(['我是新手', '现在直接给我进阶方案吧']).level,
    ).toBe('expert');
  });
});

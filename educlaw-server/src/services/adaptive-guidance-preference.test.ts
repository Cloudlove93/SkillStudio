import { describe, expect, it } from 'vitest';
import { explicitGuidancePreference } from '@educlaw/shared';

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

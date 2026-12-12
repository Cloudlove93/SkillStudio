import { describe, expect, it } from 'vitest';
import {
  explicitGuidanceLevel,
  explicitGuidancePreference,
  inferGuidanceLevel,
  resolveGuidanceLevel,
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

describe('resolveGuidanceLevel', () => {
  it('trusts the model judgement when the teacher gave no explicit instruction', () => {
    expect(
      resolveGuidanceLevel(undefined, 'expert', ['帮我备一节初二数学课']).level,
    ).toBe('expert');
  });

  it('lets an explicit teacher instruction override the model', () => {
    expect(
      resolveGuidanceLevel(undefined, 'expert', ['我什么都不懂，说人话，别用术语'])
        .level,
    ).toBe('beginner');
  });

  it('falls back to rules only when the model omits a level', () => {
    expect(
      resolveGuidanceLevel(undefined, undefined, [
        '我要做逆向设计的单元整体教学，包含形成性评价量规',
      ]).level,
    ).toBe('expert');
    expect(resolveGuidanceLevel('expert', undefined, ['好的']).level).toBe(
      'expert',
    );
  });

  it('promotes clear expert evidence even if the model under-rates it', () => {
    expect(
      resolveGuidanceLevel(undefined, 'intermediate', [
        '基于逆向设计做一份含形成性评价量规和分层任务的复习 Skill',
      ]).level,
    ).toBe('expert');
    expect(
      resolveGuidanceLevel(undefined, 'intermediate', [
        '我做过三次同课异构，想把这套复习流程做成能复用的 Skill',
      ]).level,
    ).toBe('expert');
  });

  it('requires two consecutive low-confidence flips before changing level', () => {
    const first = resolveGuidanceLevel('intermediate', 'beginner', ['帮我备一节课'], {
      confidence: 0.4,
    });
    expect(first.level).toBe('intermediate');
    expect(first.pending).toEqual({ level: 'beginner', count: 1 });

    const second = resolveGuidanceLevel('intermediate', 'beginner', ['帮我备一节课'], {
      confidence: 0.4,
      pending: first.pending,
    });
    expect(second.level).toBe('beginner');
    expect(second.pending).toBeNull();
  });

  it('accepts confident flips immediately', () => {
    const decision = resolveGuidanceLevel('intermediate', 'beginner', ['我不太懂'], {
      confidence: 0.9,
    });
    expect(decision.level).toBe('beginner');
    expect(decision.pending).toBeNull();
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

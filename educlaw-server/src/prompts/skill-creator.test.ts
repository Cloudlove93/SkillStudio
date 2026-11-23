import { describe, expect, it } from 'vitest';

import {
  buildSkillCreatorSystemPrompt,
  SKILL_CREATOR_PROMPT_VERSION,
  type SkillCreatorMethod,
} from './skill-creator.js';

describe('skill creator prompt profiles', () => {
  const methods: SkillCreatorMethod[] = [
    'dialogue',
    'behavior',
    'material',
    'adaptation',
    'expert',
  ];

  it('shares grounded, safe and format-stable creator rules', () => {
    for (const method of methods) {
      const prompt = buildSkillCreatorSystemPrompt(method);
      expect(prompt).toContain(SKILL_CREATOR_PROMPT_VERSION);
      expect(prompt).toContain('不得把模型推断冒充用户意见或材料原文');
      expect(prompt).toContain('失败过程只能成为风险、反例或回退规则');
      expect(prompt).toContain('严格遵守当前调用给出的 JSON、Markdown');
    }
  });

  it('keeps each creation method focused on its actual evidence source', () => {
    expect(buildSkillCreatorSystemPrompt('dialogue')).toContain(
      '没有/不需要/无需补充',
    );
    expect(buildSkillCreatorSystemPrompt('dialogue')).toContain(
      '每个环节最多提出两次信息采集问题',
    );
    expect(buildSkillCreatorSystemPrompt('behavior')).toContain(
      '失败动作、用户纠正、恢复步骤',
    );
    expect(buildSkillCreatorSystemPrompt('material')).toContain(
      '上传文档是事实、案例、方法和术语的主要来源',
    );
    expect(buildSkillCreatorSystemPrompt('adaptation')).toContain(
      '保留、修改、删除或新增',
    );
    expect(buildSkillCreatorSystemPrompt('expert')).toContain(
      '表单中没有填写的内容不等于授权模型自由设计',
    );
  });
});


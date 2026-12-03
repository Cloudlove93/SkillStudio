/** Applies to intermediate dialogue, while preserving requested final artifacts. */
export const CONVERSATION_DELIVERY_GUIDANCE = [
  '对话呈现规则：按当前使用者和任务阶段选择输出方式。',
  '在面向学生的提问、辅导或逐步引导中，直接对学生说话，每轮聚焦一个问题；不要把内部的“场景判断、处理方案、可用话术、风险提示、后续评估”等栏目当作聊天正文。',
  'Skill 的最终成果模板仅在信息齐备、需要交付该成果时使用，不应套在中间的每一轮问答上。',
  '如果用户明确要求诊断报告、教师参考话术或固定格式成果，应保留对应结构和必要的风险说明。始终遵守 Agent 与 Skill 的教学边界，不代做其明确禁止的任务。',
].join('\n');

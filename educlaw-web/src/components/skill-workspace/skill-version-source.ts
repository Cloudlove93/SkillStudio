import type { SkillVersionSource } from '@educlaw/shared';

export type SkillVersionSourceLabelInput =
  | SkillVersionSource
  | 'skill_conversation'
  | 'answer_interactive';

export type SkillVersionSourceLabelOptions = {
  answerInteractive?: boolean;
};

export type SkillVersionSourceInfo = {
  sourceLabel: string;
  relationLabel: string | null;
};

/** Keep version provenance values intact while giving every workspace one label vocabulary. */
export function getSkillVersionSourceLabel(
  source: SkillVersionSourceLabelInput | string,
  options: SkillVersionSourceLabelOptions = {},
) {
  if (options.answerInteractive && source === 'interactive') {
    return getSkillVersionSourceLabel('answer_interactive');
  }
  switch (source) {
    case 'interactive':
    case 'skill_conversation':
    case 'optimized':
      return '对话优化';
    case 'answer_interactive':
      return '回答级交互式优化';
    case 'manual':
      return '手动编辑';
    case 'generated':
      return '首次生成';
    case 'imported':
      return '导入创建';
    case 'rollback':
      return '版本回退';
    case 'distilled':
      return '提炼生成';
    default:
      return '未知来源';
  }
}

export function formatSkillVersionSource(
  source: SkillVersionSourceLabelInput | string,
  options: SkillVersionSourceLabelOptions & {
    baseVersionNumber?: number | null;
  } = {},
): SkillVersionSourceInfo {
  const sourceLabel = getSkillVersionSourceLabel(source, options);
  const base =
    options.baseVersionNumber == null ? null : `v${options.baseVersionNumber}`;

  if (options.answerInteractive || source === 'answer_interactive') {
    return {
      sourceLabel,
      relationLabel: base ? `基于 ${base} 的回答修改` : null,
    };
  }
  switch (source) {
    case 'interactive':
    case 'skill_conversation':
    case 'optimized':
      return {
        sourceLabel,
        relationLabel: base ? `基于 ${base} 对话优化生成` : '通过对话优化生成',
      };
    case 'manual':
      return {
        sourceLabel,
        relationLabel: base ? `基于 ${base} 修改` : null,
      };
    case 'generated':
      return { sourceLabel, relationLabel: null };
    case 'rollback':
      return {
        sourceLabel,
        relationLabel: base ? `基于 ${base} 回退` : null,
      };
    case 'imported':
      return { sourceLabel, relationLabel: null };
    case 'distilled':
      return { sourceLabel, relationLabel: null };
    default:
      return { sourceLabel, relationLabel: null };
  }
}

export function isAutomaticSkillVersionNote(note: string, source: string) {
  const value = note.trim();
  if (!value) return true;
  if (source === 'manual') return /^手动编辑 Skill v\d+$/.test(value);
  if (source === 'answer_interactive') return /^改进 v\d+ 的回答$/.test(value);
  if (source === 'skill_conversation' || source === 'optimized') {
    return /^(?:通过 Skill 工作台交互式优化生成|通过对话优化生成)$/.test(
      value,
    );
  }
  return value === '首次生成' || /^从 Skill v\d+ 创建回退版本$/.test(value);
}

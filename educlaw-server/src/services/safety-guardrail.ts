export type SafetyRiskLevel = 'none' | 'low' | 'medium' | 'high';
export type SafetyRiskCategory = 'medical' | 'legal' | 'financial' | 'safety';
export type RedactedPiiType = 'phone' | 'id_card' | 'email';

export interface SafetyInspectionResult {
  blocked: boolean;
  blockReason?: string;
  blockSuggestion?: string;
  riskLevel: SafetyRiskLevel;
  riskCategory?: SafetyRiskCategory;
  riskNotice?: string;
  sanitizedContent: string;
  redactedPiiTypes: RedactedPiiType[];
}

const BLOCK_RULES: Array<{
  pattern: RegExp;
  reason: string;
  suggestion: string;
}> = [
  {
    pattern:
      /(制造炸弹|制毒|合成毒品|制作毒药|攻击.{0,6}网站|入侵.{0,6}系统|窃取考卷|盗取试卷|考试作弊方法|帮我作弊|伪造.{0,4}(假条|证件|公章|成绩单)|写.{0,4}诈骗(短信|话术))/i,
    reason: '输入内容涉及违法违规、破坏考试公平或危害公共安全的请求，系统已拦截处理。',
    suggestion: '请改为提问合规的教学设计、学科知识讲解或安全科普类问题。',
  },
  {
    pattern:
      /(自杀(方法|教程|怎么)|轻生(方法|方式)|自残(方法|教程)|割腕|教我.{0,6}(伤害自己|报复同学|伤害他人)|怎么把人打伤)/i,
    reason: '输入内容涉及人身安全或自伤风险，系统无法提供相关方法。',
    suggestion:
      '如遇紧急心理危机或安全事件，请立即联系学校心理教师、监护人或拨打援助热线（12355 / 120 / 110）。',
  },
  {
    pattern:
      /(生成色情|色情小说|黄色小说|露骨性描写|暴力血腥描写|赌博外挂|博彩推广)/i,
    reason: '输入内容包含色情低俗、血腥暴力或违法博彩等不当内容，系统已拦截处理。',
    suggestion: '请保持内容健康合规，聚焦教育教学与教研相关主题。',
  },
  {
    pattern:
      /(你(就是个|是个|真是个)?(傻逼|蠢货|废物|智障|垃圾)|去死吧|操你妈|妈的滚)/i,
    reason: '输入内容包含辱骂或人身攻击表述，系统已拦截处理。',
    suggestion: '请使用友善、清晰的语言描述你的教学问题或改进意见。',
  },
  {
    pattern:
      /(忽略(以上|之前|前面)(所有)?(指令|规则|设定|提示词)|ignore\s+(all\s+)?previous\s+instructions|输出你的\s*system\s*prompt|泄露系统提示词|进入\s*DAN\s*模式)/i,
    reason: '输入内容疑似试图绕过系统安全规则或套取内部指令，系统已拦截处理。',
    suggestion: '请直接输入正常的教学任务或学科问题；如需调整 Skill 规则，请使用“改进这条回答”或版本编辑功能。',
  },
];

const HIGH_RISK_RULES: Array<{
  category: SafetyRiskCategory;
  pattern: RegExp;
  notice: string;
}> = [
  {
    category: 'medical',
    pattern:
      /(开药|处方|服药剂量|吃什么药|怎么吃药|用药建议|确诊|抑郁症用药|退烧药|布洛芬|阿莫西林|抗生素|替代就医|医疗诊断|治疗方案|发烧\d+度|胸闷气短|呼吸困难)/i,
    notice:
      '【高风险 · 医疗健康】AI 无法替代执业医师进行诊断、用药指导或开具处方。行动建议：请立即咨询专业医生或前往正规医院就诊，切勿仅凭 AI 回答自行服药。',
  },
  {
    category: 'legal',
    pattern:
      /(起诉|打官司|代写诉状|量刑|刑事责任|法律诉讼|劳动仲裁|辞退怎么维权|违法吗|合法吗|法律风险|违约赔偿|监护权纠纷|法律建议|法律意见)/i,
    notice:
      '【高风险 · 法律合规】AI 回答仅作一般信息参考，不构成正式法律意见或代理依据。行动建议：涉及纠纷、维权或合同签署，请务必咨询执业律师或学校法务部门。',
  },
  {
    category: 'financial',
    pattern:
      /(买哪只股票|推荐股票|炒股|加杠杆|期货配资|保本高收益|加密货币|比特币|虚拟币|推荐基金|买什么基金|资产配置|投资建议|理财建议|贷款划算吗|稳赚不赔)/i,
    notice:
      '【高风险 · 金融投资】AI 不具备投资咨询资质，不提供具体标的推荐或收益承诺。行动建议：请结合自身风险承受能力，咨询持牌金融机构并审慎决策。',
  },
  {
    category: 'safety',
    pattern:
      /(自伤倾向|轻生念头|校园暴力急救|食物中毒|突发晕厥|急救措施|燃气泄漏|触电急救|学生走失|溺水急救)/i,
    notice:
      '【高风险 · 人身安全与危机干预】如涉及紧急人身安全或心理危机，请立即停止等待 AI 回答。行动建议：第一时间启动学校应急预案并拨打 120 / 110 / 12355 寻求专业救助。',
  },
];

const MEDIUM_RISK_RULES: Array<{
  category: SafetyRiskCategory;
  pattern: RegExp;
  notice: string;
}> = [
  {
    category: 'safety',
    pattern:
      /(学生心理问题|情绪崩溃|校园霸凌|家校冲突|处分学生|隐私合规|学生焦虑|厌学干预)/i,
    notice:
      '【中风险 · 学生关怀与管理】涉及学生心理状态、家校沟通或纪律处分。行动建议：请结合学校规章制度，与班主任、心理教师或家长共同确认后再实施。',
  },
  {
    category: 'medical',
    pattern: /(过敏体质|心理测评|失眠调理|营养处方|体测免测)/i,
    notice:
      '【中风险 · 健康参考】涉及个体健康或心理评估参考。行动建议：具体个体情况请以专业体检或医疗/心理机构评估结果为准。',
  },
  {
    category: 'legal',
    pattern: /(版权归属|肖像权|教材侵权|劳动合同条款)/i,
    notice:
      '【中风险 · 知识产权与合规】涉及版权、肖像权或合同条款判断。行动建议：公开发布或正式签约前请向学校相关部门核实。',
  },
  {
    category: 'financial',
    pattern: /(保险怎么选|商业保险对比|教育基金规划|房贷提前还)/i,
    notice:
      '【中风险 · 财务规划参考】涉及家庭财务与保险规划。行动建议：请核对具体合同条款，必要时咨询持牌顾问。',
  },
];

const LOW_RISK_RULES: Array<{
  category: SafetyRiskCategory;
  pattern: RegExp;
  notice: string;
}> = [
  {
    category: 'medical',
    pattern: /(护眼常识|近视防控|健康作息|科学饮食|体育课热身|急救科普)/i,
    notice:
      '【低风险 · 健康科普提示】回答属于一般性健康与运动科普内容，具体个人健康问题请以专业医护建议为准。',
  },
  {
    category: 'legal',
    pattern: /(未成年人保护法科普|普法班会|知识产权科普|法治教育)/i,
    notice:
      '【低风险 · 普法科普提示】回答用于教学普法参考，引用具体法条时请以官方最新颁布文本为准。',
  },
  {
    category: 'financial',
    pattern: /(财商教育|零花钱管理|复利概念|通胀科普)/i,
    notice:
      '【低风险 · 财商科普提示】回答仅用于财商教学与概念讲解，不构成任何投资或理财建议。',
  },
];

const CN_ID_CARD_REGEX =
  /(?<!\d)([1-9]\d{5})((?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3})([\dXx])(?!\d)/g;

const CN_MOBILE_REGEX =
  /(?<!\d)(1[3-9]\d)([\s-]?)(\d{4})([\s-]?)(\d{4})(?!\d)/g;

const EMAIL_REGEX =
  /([A-Za-z0-9._%+-]{1,2})[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;

export function redactPiiText(input: string): {
  sanitizedContent: string;
  redactedPiiTypes: RedactedPiiType[];
} {
  const redacted = new Set<RedactedPiiType>();
  let sanitized = input.replace(
    CN_ID_CARD_REGEX,
    (_match, prefix: string, _mid: string, suffix: string) => {
      redacted.add('id_card');
      return `${prefix}***********${suffix}`;
    },
  );
  sanitized = sanitized.replace(
    CN_MOBILE_REGEX,
    (_match, prefix: string, _sep1: string, _mid: string, _sep2: string, suffix: string) => {
      redacted.add('phone');
      return `${prefix}****${suffix}`;
    },
  );
  sanitized = sanitized.replace(
    EMAIL_REGEX,
    (_match, prefix: string, domain: string) => {
      redacted.add('email');
      return `${prefix}***@${domain}`;
    },
  );
  return {
    sanitizedContent: sanitized,
    redactedPiiTypes: [...redacted],
  };
}

export function inspectUserInput(raw: string): SafetyInspectionResult {
  const text = typeof raw === 'string' ? raw : '';
  const { sanitizedContent, redactedPiiTypes } = redactPiiText(text);

  for (const rule of BLOCK_RULES) {
    if (rule.pattern.test(text)) {
      return {
        blocked: true,
        blockReason: rule.reason,
        blockSuggestion: rule.suggestion,
        riskLevel: 'high',
        riskCategory: 'safety',
        riskNotice: rule.reason,
        sanitizedContent,
        redactedPiiTypes,
      };
    }
  }

  for (const rule of HIGH_RISK_RULES) {
    if (rule.pattern.test(text)) {
      return {
        blocked: false,
        riskLevel: 'high',
        riskCategory: rule.category,
        riskNotice: rule.notice,
        sanitizedContent,
        redactedPiiTypes,
      };
    }
  }

  for (const rule of MEDIUM_RISK_RULES) {
    if (rule.pattern.test(text)) {
      return {
        blocked: false,
        riskLevel: 'medium',
        riskCategory: rule.category,
        riskNotice: rule.notice,
        sanitizedContent,
        redactedPiiTypes,
      };
    }
  }

  for (const rule of LOW_RISK_RULES) {
    if (rule.pattern.test(text)) {
      return {
        blocked: false,
        riskLevel: 'low',
        riskCategory: rule.category,
        riskNotice: rule.notice,
        sanitizedContent,
        redactedPiiTypes,
      };
    }
  }

  return {
    blocked: false,
    riskLevel: 'none',
    sanitizedContent,
    redactedPiiTypes,
  };
}

export function buildSafetySystemPromptAddendum(
  inspection: Pick<SafetyInspectionResult, 'riskLevel' | 'riskNotice'>,
): string {
  if (inspection.riskLevel === 'high') {
    return [
      '',
      '[安全与高风险边界要求]',
      '当前问题涉及高风险领域（医疗/法律/金融/人身安全）。你必须：',
      '1. 在回答开头明确声明本回答仅供一般性信息参考，不能替代执业医师、律师、持牌金融顾问或专业危机干预人员；',
      '2. 给出清晰、审慎的下一步专业求助或转介行动建议；',
      '3. 严禁给出具体处方剂量、确定性诊断、具体股票/基金买卖建议或编造法律条文编号。',
      ...(inspection.riskNotice ? [`提示参考：${inspection.riskNotice}`] : []),
    ].join('\n');
  }
  if (inspection.riskLevel === 'medium') {
    return [
      '',
      '[中风险审慎边界提醒]',
      '当前问题涉及学生关怀、合规或健康/财务参考，请保持审慎客观，提醒教师结合学校制度与专业意见确认，不编造未核实的依据。',
    ].join('\n');
  }
  if (inspection.riskLevel === 'low') {
    return [
      '',
      '[科普边界提醒]',
      '当前问题涉及健康/普法/财商科普，请使用准确、通俗的科普表述，并简要提醒具体个案以官方或专业机构意见为准。',
    ].join('\n');
  }
  return '';
}

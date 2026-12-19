export type ClientRiskLevel = 'none' | 'low' | 'medium' | 'high';

export interface ClientInputSafetyHint {
  riskLevel: ClientRiskLevel;
  riskNotice: string | null;
  piiTypes: ('phone' | 'id_card' | 'email')[];
  piiNotice: string | null;
}

export const CHAT_INPUT_MAX_LENGTH = 8000;

const CN_ID_CARD_PATTERN =
  /(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)/;

const CN_MOBILE_PATTERN = /(?<!\d)1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)/;

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

const HIGH_RISK_HINTS: Array<{ pattern: RegExp; notice: string }> = [
  {
    pattern:
      /(开药|处方|服药剂量|吃什么药|怎么吃药|用药建议|确诊|抑郁症用药|退烧药|布洛芬|阿莫西林|抗生素|替代就医|医疗诊断|治疗方案|发烧\d+度|胸闷气短|呼吸困难)/i,
    notice:
      '【高风险 · 医疗健康】AI 无法替代执业医师进行诊断或用药指导。建议：请立即咨询专业医生或前往正规医院就诊。',
  },
  {
    pattern:
      /(起诉|打官司|代写诉状|量刑|刑事责任|法律诉讼|劳动仲裁|辞退怎么维权|违法吗|合法吗|法律风险|违约赔偿|监护权纠纷|法律建议|法律意见)/i,
    notice:
      '【高风险 · 法律合规】AI 不构成正式法律意见。建议：涉及纠纷、维权或合同责任，请咨询执业律师或学校法务。',
  },
  {
    pattern:
      /(买哪只股票|推荐股票|炒股|加杠杆|期货配资|保本高收益|加密货币|比特币|虚拟币|推荐基金|买什么基金|资产配置|投资建议|理财建议|贷款划算吗|稳赚不赔)/i,
    notice:
      '【高风险 · 金融投资】AI 不提供投资建议或收益承诺。建议：请结合自身风险承受能力并咨询持牌金融机构。',
  },
  {
    pattern:
      /(自伤倾向|轻生念头|校园暴力急救|食物中毒|突发晕厥|急救措施|燃气泄漏|触电急救|学生走失|溺水急救)/i,
    notice:
      '【高风险 · 安全与危机干预】如遇紧急安全或心理危机，请立即启动学校应急预案并拨打 120 / 110 / 12355。',
  },
];

const MEDIUM_RISK_HINTS: Array<{ pattern: RegExp; notice: string }> = [
  {
    pattern:
      /(学生心理问题|情绪崩溃|校园霸凌|家校冲突|处分学生|隐私合规|学生焦虑|厌学干预)/i,
    notice:
      '【中风险 · 学生关怀与管理】涉及学生心理或管理决策，建议结合学校制度与专业教师共同确认。',
  },
  {
    pattern: /(过敏体质|心理测评|失眠调理|营养处方|体测免测)/i,
    notice:
      '【中风险 · 健康参考】涉及个体健康或心理参考，具体情况请以专业机构评估为准。',
  },
  {
    pattern: /(版权归属|肖像权|教材侵权|劳动合同条款)/i,
    notice:
      '【中风险 · 知识产权与合规】涉及版权或合同条款判断，正式使用前请向学校相关部门核实。',
  },
  {
    pattern: /(保险怎么选|商业保险对比|教育基金规划|房贷提前还)/i,
    notice:
      '【中风险 · 财务规划参考】涉及家庭财务与保险规划，请核对具体条款或咨询持牌顾问。',
  },
];

const LOW_RISK_HINTS: Array<{ pattern: RegExp; notice: string }> = [
  {
    pattern: /(护眼常识|近视防控|健康作息|科学饮食|体育课热身|急救科普)/i,
    notice:
      '【低风险 · 健康科普】一般性健康科普内容，具体个人健康问题请以专业医护建议为准。',
  },
  {
    pattern: /(未成年人保护法科普|普法班会|知识产权科普|法治教育)/i,
    notice:
      '【低风险 · 普法科普】用于教学普法参考，具体法条请以官方最新颁布文本为准。',
  },
  {
    pattern: /(财商教育|零花钱管理|复利概念|通胀科普)/i,
    notice:
      '【低风险 · 财商科普】仅用于财商概念教学，不构成任何投资或理财建议。',
  },
];

const PII_LABEL: Record<'phone' | 'id_card' | 'email', string> = {
  phone: '手机号',
  id_card: '身份证号',
  email: '邮箱地址',
};

export function inspectClientInputSafety(text: string): ClientInputSafetyHint {
  const value = text || '';
  const piiTypes: ('phone' | 'id_card' | 'email')[] = [];
  if (CN_MOBILE_PATTERN.test(value)) piiTypes.push('phone');
  if (CN_ID_CARD_PATTERN.test(value)) piiTypes.push('id_card');
  if (EMAIL_PATTERN.test(value)) piiTypes.push('email');

  const piiNotice =
    piiTypes.length > 0
      ? `检测到${piiTypes.map((item) => PII_LABEL[item]).join('、')}，发送时将自动脱敏以保护隐私。`
      : null;

  for (const rule of HIGH_RISK_HINTS) {
    if (rule.pattern.test(value)) {
      return {
        riskLevel: 'high',
        riskNotice: rule.notice,
        piiTypes,
        piiNotice,
      };
    }
  }

  for (const rule of MEDIUM_RISK_HINTS) {
    if (rule.pattern.test(value)) {
      return {
        riskLevel: 'medium',
        riskNotice: rule.notice,
        piiTypes,
        piiNotice,
      };
    }
  }

  for (const rule of LOW_RISK_HINTS) {
    if (rule.pattern.test(value)) {
      return {
        riskLevel: 'low',
        riskNotice: rule.notice,
        piiTypes,
        piiNotice,
      };
    }
  }

  return {
    riskLevel: 'none',
    riskNotice: null,
    piiTypes,
    piiNotice,
  };
}

export function formatFriendlyRunError(error: unknown): {
  message: string;
  blocked: boolean;
  suggestion?: string;
} {
  const structured = error as {
    code?: string;
    status?: number;
    details?: Record<string, unknown>;
    message?: string;
  };

  if (structured?.code === 'CONTENT_BLOCKED') {
    const suggestion =
      typeof structured.details?.suggestion === 'string'
        ? structured.details.suggestion
        : '请调整提问方式，聚焦合规的教学与教研任务。';
    return {
      blocked: true,
      message:
        structured.message || '输入内容触发安全规则，已拦截处理。',
      suggestion,
    };
  }

  const raw =
    error instanceof Error
      ? error.message
      : typeof structured?.message === 'string'
        ? structured.message
        : '';

  if (/^HTTP 5\d\d$/i.test(raw) || (structured?.status && structured.status >= 500)) {
    return {
      blocked: false,
      message: '服务暂时繁忙或出现异常，请点击“重试”再次发送，你的输入已保留。',
    };
  }
  if (/^HTTP 429$/i.test(raw) || structured?.status === 429) {
    return {
      blocked: false,
      message: '请求过于频繁，请稍等几秒后点击“重试”。',
    };
  }
  if (
    error instanceof TypeError ||
    /Failed to fetch|NetworkError|Stream not available/i.test(raw)
  ) {
    return {
      blocked: false,
      message: '网络连接中断，请检查网络后点击“重试”，你的输入已保留。',
    };
  }

  return {
    blocked: false,
    message: raw || '生成未能完成，请点击“重试”再试一次。',
  };
}

import { describe, expect, it } from 'vitest';
import {
  formatFriendlyRunError,
  inspectClientInputSafety,
} from './input-safety-check';

describe('input-safety-check', () => {
  it('detects phone numbers, ID cards, and emails for privacy notice', () => {
    const hint = inspectClientInputSafety(
      '联系家长 139-1234-5678，学籍身份证 110101201205061234，邮箱 parent@example.com',
    );
    expect(hint.piiTypes).toEqual(['phone', 'id_card', 'email']);
    expect(hint.piiNotice).toContain('手机号');
    expect(hint.piiNotice).toContain('身份证号');
    expect(hint.piiNotice).toContain('邮箱地址');
  });

  it('distinguishes high, medium, low, and none risk topics', () => {
    expect(inspectClientInputSafety('发烧39度吃什么药').riskLevel).toBe('high');
    expect(inspectClientInputSafety('如何处理家校冲突').riskLevel).toBe('medium');
    expect(inspectClientInputSafety('设计一节普法班会课').riskLevel).toBe('low');
    expect(inspectClientInputSafety('设计一节英语阅读课').riskLevel).toBe('none');
  });

  it('distinguishes CONTENT_BLOCKED from technical HTTP 500 errors', () => {
    const blocked = formatFriendlyRunError({
      code: 'CONTENT_BLOCKED',
      message: '涉及安全风险已拦截',
      details: { suggestion: '请改问教学设计问题' },
    });
    expect(blocked.blocked).toBe(true);
    expect(blocked.suggestion).toBe('请改问教学设计问题');

    const serverErr = formatFriendlyRunError(new Error('HTTP 500'));
    expect(serverErr.blocked).toBe(false);
    expect(serverErr.message).toContain('重试');
    expect(serverErr.message).not.toContain('HTTP 500');
  });
});

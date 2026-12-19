// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AnswerSkillOptimizationDetail,
  AnswerSkillRefinementTurn,
} from '../../api/answer-skill-optimizations';
import type { AnswerOptimizationSelection } from './answer-optimization-selection';

const apiMocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  suggestions: vi.fn(),
  create: vi.fn(),
  get: vi.fn(),
  revise: vi.fn(),
  test: vi.fn(),
  rebase: vi.fn(),
  confirm: vi.fn(),
  cancel: vi.fn(),
}));

vi.mock('../../api/answer-skill-optimizations', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/answer-skill-optimizations')>();
  return {
    ...actual,
    answerSkillOptimizationApi: apiMocks,
  };
});

vi.mock('../lite/lite-rendering', () => ({
  MarkdownContent: ({ content }: { content: string }) => <div>{content}</div>,
}));

import {
  refinementAssistantText,
  SkillAnswerOptimizationPanel,
} from './SkillAnswerOptimizationPanel';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const selection: AnswerOptimizationSelection = {
  origin: 'run',
  packageId: 7,
  threadId: 12,
  questionMessageId: 20,
  enhancedAnswerMessageId: 21,
  baselineAnswerMessageId: null,
  answerMessageId: 21,
  answerSide: 'enhanced',
  answerVersionNumber: 4,
  currentPackageVersionId: 9,
  question: '原问题',
  answer: '原回答',
  feedback: '先简短回复问候',
};

function turn(
  id: string,
  userMessage: string,
  assistantSummary: string,
): AnswerSkillRefinementTurn {
  return {
    id,
    source: 'draft_review',
    fromRevision: 1,
    toRevision: 2,
    userMessage,
    status: 'succeeded',
    createdAt: '2026-11-09T00:00:00.000Z',
    completedAt: '2026-11-09T00:00:01.000Z',
    assistantSummary,
    qualityEvidence: null,
    outcome: { kind: 'applied', assistantSummary },
  };
}

function detail(
  history: AnswerSkillRefinementTurn[] = [],
): AnswerSkillOptimizationDetail {
  return {
    optimizationId: 3,
    packageId: 7,
    threadId: 12,
    baseVersionId: 8,
    evidenceVersionId: 8,
    answerSide: 'enhanced',
    answerMessageId: 21,
    answerSkillVersionId: 8,
    workingSkillVersionId: 8,
    status: 'draft_ready',
    revision: history.length + 1,
    feedback: '先简短回复问候',
    question: { messageId: 20, content: '原问题' },
    originalAnswer: { messageId: 21, content: '原回答' },
    baselineAnswer: null,
    diagnosis: {
      summary: '已根据第一轮要求生成修改草稿。',
      reusability: 'reusable',
      riskNotes: [],
    },
    targetSkill: {
      skillId: 'sample-skill',
      name: '示例 Skill',
      selectionSource: 'recorded',
    },
    candidateSkills: [],
    patch: null,
    draft: null,
    diff: null,
    testResult: null,
    refinementHistory: history,
    failureCode: null,
    finalVersionId: null,
    plannedTargets: [],
    replayAvailability: { available: true, reason: null },
    createdAt: '2026-11-09T00:00:00.000Z',
    updatedAt: '2026-11-09T00:00:01.000Z',
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function updateTextarea(textarea: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    'value',
  )?.set;
  setter?.call(textarea, value);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('answer optimization chat', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    apiMocks.resolve.mockResolvedValue({
      data: { detail: detail(), versionNumber: null },
      requestId: 'resolve-1',
    });
    apiMocks.suggestions.mockResolvedValue({
      data: { suggestions: [] },
      requestId: 'suggestions-1',
    });
    await act(async () => {
      root.render(
        <SkillAnswerOptimizationPanel
          token="test-token"
          selection={selection}
          onSaved={vi.fn()}
          onRerun={vi.fn()}
        />,
      );
      await Promise.resolve();
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('shows submitted feedback before revise resolves and reconciles without duplicates', async () => {
    const pending = deferred<{ data: AnswerSkillOptimizationDetail; requestId: string }>();
    apiMocks.revise.mockReturnValue(pending.promise);
    const next = detail([turn('turn-1', '继续优化约束', '已提升约束优先级。')]);
    apiMocks.rebase.mockResolvedValue({ data: next, requestId: 'rebase-1' });

    const textarea = container.querySelector('textarea')!;
    await act(async () => updateTextarea(textarea, '继续优化约束'));
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.skill-answer-optimization-composer button')!.click();
    });

    expect(container.textContent).toContain('继续优化约束');
    expect(container.querySelector('[aria-label="正在处理"]')).not.toBeNull();
    expect(textarea.value).toBe('');

    await act(async () => {
      pending.resolve({ data: next, requestId: 'revise-1' });
      await pending.promise;
      await Promise.resolve();
    });

    const submitted = [...container.querySelectorAll('.skill-user-message')]
      .filter((node) => node.textContent === '继续优化约束');
    expect(submitted).toHaveLength(1);
    expect(container.textContent).toContain('已提升约束优先级。');
    expect(container.querySelector('[aria-label="正在处理"]')).toBeNull();
  });

  it('keeps earlier assistant replies while a later request is pending and after it completes', async () => {
    const first = turn('turn-1', '第一轮修改', '第一轮 Assistant 回复');
    apiMocks.resolve.mockResolvedValue({
      data: { detail: detail([first]), versionNumber: null },
      requestId: 'resolve-2',
    });
    await act(async () => {
      root.unmount();
      root = createRoot(container);
      root.render(
        <SkillAnswerOptimizationPanel
          token="test-token"
          selection={selection}
          onSaved={vi.fn()}
          onRerun={vi.fn()}
        />,
      );
      await Promise.resolve();
    });

    const pending = deferred<{ data: AnswerSkillOptimizationDetail; requestId: string }>();
    apiMocks.revise.mockReturnValue(pending.promise);
    const second = turn('turn-2', '第二轮修改', '第二轮 Assistant 回复');
    const next = detail([first, second]);
    apiMocks.rebase.mockResolvedValue({ data: next, requestId: 'rebase-2' });
    const textarea = container.querySelector('textarea')!;
    await act(async () => updateTextarea(textarea, '第二轮修改'));
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.skill-answer-optimization-composer button')!.click();
    });

    expect(container.textContent).toContain('第一轮 Assistant 回复');
    expect(container.textContent).toContain('第二轮修改');

    await act(async () => {
      pending.resolve({ data: next, requestId: 'revise-2' });
      await pending.promise;
      await Promise.resolve();
    });

    expect(container.textContent).toContain('第一轮 Assistant 回复');
    expect(container.textContent).toContain('第二轮 Assistant 回复');
  });

  it('keeps failed feedback visible, restores the input, and exposes structured replies', async () => {
    const pending = deferred<{ data: AnswerSkillOptimizationDetail; requestId: string }>();
    apiMocks.revise.mockReturnValue(pending.promise);
    const textarea = container.querySelector('textarea')!;
    await act(async () => updateTextarea(textarea, '不要丢失这条要求'));
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.skill-answer-optimization-composer button')!.click();
    });
    await act(async () => {
      pending.reject(new Error('network failed'));
      await pending.promise.catch(() => undefined);
    });

    expect(container.textContent).toContain('不要丢失这条要求');
    expect(container.textContent).toContain('发送失败，内容已恢复到输入框');
    expect(textarea.value).toBe('不要丢失这条要求');

    const clarification: AnswerSkillRefinementTurn = {
      ...turn('clarify', '请继续', ''),
      assistantSummary: null,
      toRevision: null,
      outcome: {
        kind: 'needs_clarification',
        message: '还需要更多信息。',
        clarificationQuestion: '请说明目标场景。',
        suggestedFeedback: [],
      },
    };
    expect(refinementAssistantText(clarification)).toBe(
      '还需要更多信息。\n\n请说明目标场景。',
    );
  });
});

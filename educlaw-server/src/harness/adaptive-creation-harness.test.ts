import type { StreamFn } from '@earendil-works/pi-agent-core';
import {
  createAssistantMessageEventStream,
  fauxAssistantMessage,
  fauxToolCall,
} from '@earendil-works/pi-ai';
import { describe, expect, it, vi } from 'vitest';
import { adaptiveCreationHarness } from './adaptive-creation-harness.js';

const { streamFn } = vi.hoisted(() => ({ streamFn: vi.fn<StreamFn>() }));

vi.mock('../services/personal-key.js', () => ({
  providerModel: 'test-model',
  providerBaseUrl: 'https://provider.invalid',
  requirePersonalKey: async () => 'test-key',
  resolveLlmCredentials: async () => ({
    apiKey: 'test-key',
    baseUrl: 'https://provider.invalid',
    model: 'test-model',
    source: 'personal' as const,
  }),
}));

vi.mock('./pi-provider-runtime.js', async (importOriginal) => {
  const { createPiProviderRuntime } =
    await importOriginal<typeof import('./pi-provider-runtime.js')>();
  return {
    createPiProviderRuntime: (
      ...args: Parameters<typeof createPiProviderRuntime>
    ) => ({
      ...createPiProviderRuntime(...args),
      streamFn,
    }),
  };
});

const teachingDraft = [
  '---',
  'name: classroom-programming',
  'description: 指导学生分析课堂编程示例。',
  '---',
  '# Instructions',
  '比较课程示例中的 `submit_preview` 与 `publish` 两个接口的返回值。',
].join('\n');

function compose(skillMd: string) {
  streamFn.mockImplementation(() => {
    const message = fauxAssistantMessage(
      fauxToolCall('submit_preview', {
        name: '课堂编程',
        skillMd,
        matchingScope: { applicability: ['课堂编程'], intent: ['分析'] },
      }),
      { stopReason: 'toolUse' },
    );
    const stream = createAssistantMessageEventStream();
    stream.push({ type: 'done', reason: 'toolUse', message });
    return stream;
  });
  return adaptiveCreationHarness.compose(
    { goal: '分析课堂编程示例', rules: [] },
    new AbortController().signal,
  );
}

const baseSkill = {
  id: 'classroom-feedback',
  dirName: 'classroom-feedback',
  name: '课堂反馈',
  description: '当老师核对课堂反馈时使用。',
  skillMd: [
    '---',
    'name: classroom-feedback',
    'description: 当老师核对课堂反馈时使用。',
    '---',
    '# 课堂反馈',
    '',
    '## Instructions',
    '学生漏写单位时提醒补写单位。',
    '',
    '## Workflow',
    '按老师提供的材料核对。',
  ].join('\r\n'),
};

function adaptationProposal(oldText: string, newText: string) {
  const message = fauxAssistantMessage(
    fauxToolCall('submit_adaptation', {
      mainEdits: [{ oldText, newText, reason: '替换教师指定的示例' }],
      fileChanges: [],
    }),
    { stopReason: 'toolUse' },
  );
  const stream = createAssistantMessageEventStream();
  stream.push({ type: 'done', reason: 'toolUse', message });
  return stream;
}

function draftToolReply(tool: string, args: Record<string, unknown>) {
  const stream = createAssistantMessageEventStream();
  const message = fauxAssistantMessage(fauxToolCall(tool, args), {
    stopReason: 'toolUse',
  });
  stream.push({ type: 'done', reason: 'toolUse', message });
  return stream;
}

function adapt(paths = ['SKILL.md']) {
  return adaptiveCreationHarness.adapt!(
    { skill: baseSkill, paths, goal: '只替换课堂示例', rules: [] },
    new AbortController().signal,
  );
}

describe('adaptive creation main file edits', () => {
  it('retries against the original file if an anchor is ambiguous and preserves unrelated text', async () => {
    streamFn.mockClear();
    streamFn
      .mockImplementationOnce(() => adaptationProposal('单位', '原文'))
      .mockImplementationOnce(() =>
        adaptationProposal(
          '学生漏写单位时提醒补写单位。\n',
          '学生缺少原文依据时，请他补引文。\n',
        ),
      );
    await expect(adapt()).resolves.toEqual([
      {
        path: 'SKILL.md',
        operation: 'update',
        reason: '替换教师指定的示例',
        content: baseSkill.skillMd.replace(
          '学生漏写单位时提醒补写单位。',
          '学生缺少原文依据时，请他补引文。',
        ),
      },
    ]);
    expect(streamFn).toHaveBeenCalledTimes(2);
  });

  it('keeps the existing validation for structural changes and unauthorized paths', async () => {
    streamFn.mockImplementation(() =>
      adaptationProposal('## Workflow', '## 流程'),
    );
    await expect(adapt()).rejects.toMatchObject({
      code: 'ADAPTIVE_INVALID_FILE_CHANGES',
    });
    await expect(adapt(['references/guide.md'])).rejects.toMatchObject({
      code: 'ADAPTIVE_INVALID_FILE_SCOPE',
    });
  });
});

describe('adaptive creation manuscript proposals', () => {
  it.each([
    '只调用 submit_preview 提交草稿。',
    '请仅调用 `submit_preview` 工具提交预览。',
  ])(
    'rejects a draft with the preview submission instruction %s',
    async (leak) => {
      await expect(
        compose(`${teachingDraft}\n- ${leak}`),
      ).rejects.toMatchObject({
        code: 'ADAPTIVE_MODEL_OUTPUT',
      });
    },
  );

  it('preserves an ordinary reference to an interface with the same name', async () => {
    await expect(compose(teachingDraft)).resolves.toMatchObject({
      skillMd: teachingDraft,
      matchingScope: [['课堂编程'], ['分析']],
    });
  });

  it('asks the model to write an explicit use condition in the description', async () => {
    await compose(teachingDraft);
    expect(JSON.stringify(streamFn.mock.calls.at(-1)?.[1].messages)).toContain(
      '以「当」开头',
    );
  });

  it('repairs a grounded contradiction while retaining the rest of the generated draft', async () => {
    const conflicting = '需要补引文时，在两句反馈后再加一句。';
    const fixed = '缺少引文时先询问。依据齐备后再给两句正式反馈。';
    const source = `${baseSkill.skillMd}\r\n${conflicting}`;
    const requirement = '正式反馈固定两句。';
    streamFn.mockImplementationOnce(() =>
      draftToolReply('submit_preview', {
        name: baseSkill.name,
        skillMd: source,
        matchingScope: { applicability: ['课堂反馈'], intent: ['核对'] },
      }),
    );
    streamFn.mockImplementation(() =>
      draftToolReply('review_preview', {
        edits: [
          { requirement, oldText: conflicting, newText: fixed },
          {
            requirement: '系统推测分数',
            oldText: '按老师提供的材料核对。',
            newText: '随意给分。',
          },
        ],
      }),
    );
    const result = await adaptiveCreationHarness.compose(
      {
        goal: '课堂作业反馈',
        rules: ['学生缺少原文依据时先请学生补引文。'],
        scope: { completion_evidence: requirement },
      },
      new AbortController().signal,
    );
    expect(result.skillMd).toBe(source.replace(conflicting, fixed));
  });

  it('forces tool_choice and automatically retries once when the model replies with plain text', async () => {
    streamFn.mockClear();
    const payloads: Record<string, unknown>[] = [];
    streamFn
      .mockImplementationOnce((model, _context, options) => {
        void Promise.resolve(options?.onPayload?.({ model: model.id }, model)).then((p) => {
          if (p && typeof p === 'object') payloads.push(p as Record<string, unknown>);
        });
        const stream = createAssistantMessageEventStream();
        const message = fauxAssistantMessage('你好，请问你想做什么教学 Skill？', {
          stopReason: 'stop',
        });
        stream.push({ type: 'done', reason: 'stop', message });
        return stream;
      })
      .mockImplementationOnce(() =>
        draftToolReply('submit_candidates', {
          objective: '',
          cognition: {
            observations: [],
            question: {
              dimension: 'educational_goal',
              impact: 'deliverable',
              text: '你想先解决哪一类课堂任务？',
            },
            answer: null,
          },
          candidates: [],
        }),
      );

    const result = await adaptiveCreationHarness.analyse(
      [{ id: 'e1', kind: 'teacher', name: 'teacher', content: '你好' }],
      new AbortController().signal,
    );

    expect(streamFn).toHaveBeenCalledTimes(2);
    expect(result.cognition?.question?.text).toBe('你想先解决哪一类课堂任务？');
    expect(payloads[0]).toMatchObject({
      thinking: { type: 'disabled' },
      tool_choice: { type: 'function', function: { name: 'submit_candidates' } },
    });
  });
});

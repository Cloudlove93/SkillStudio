// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GuidedCreationSessionDetail,
  SkillVersionDetail,
} from '@educlaw/shared';
import type { InteractiveOptimizationSession } from '../../api/lite-api';
import { liteApi } from '../../api/lite-api';
import {
  answerSkillOptimizationApi,
  type AnswerSkillOptimizationDetail,
} from '../../api/answer-skill-optimizations';
import {
  buildOptimizationRecords,
  getOptimizationDiffChunks,
  getOptimizationFileChanges,
  SkillGenerationHistoryPanel,
} from './SkillGenerationHistoryPanel';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const base: GuidedCreationSessionDetail = {
  id: 'history-1',
  display_name: '函数分层作业',
  deleted_at: null,
  status: 'completed',
  model: null,
  creation_source: 'structured',
  documents: [],
  structured_fields: {
    name: '函数分层作业',
    audience: '初二教师',
    scenario: '课后作业设计',
    task: '生成分层练习',
    input: '教材与学情',
    output: '三层作业',
    boundaries: '不自动评分',
  },
  draft: {},
  field_states: {} as GuidedCreationSessionDetail['field_states'],
  flow_version: 3,
  confirmed_stages: [],
  next_stage: null,
  completed_steps: [],
  current_step: null,
  confirmation: null,
  revision_no: 3,
  package_id: '7',
  skill_id: '11',
  skill_version_id: '12',
  error: null,
  created_at: '2026-11-10T00:00:00Z',
  updated_at: '2026-11-10T00:00:00Z',
  completed_at: '2026-11-10T00:00:00Z',
  messages: [
    {
      id: 'm1',
      session_id: 'history-1',
      message_no: 1,
      client_message_id: null,
      role: 'user',
      content: '结构视图初始内容',
      metadata: {},
      created_at: '2026-11-10T00:00:00Z',
    },
    {
      id: 'm2',
      session_id: 'history-1',
      message_no: 2,
      client_message_id: null,
      role: 'assistant',
      content: '请确认这个教学方案。',
      metadata: {},
      created_at: '2026-11-10T00:00:00Z',
    },
  ],
};

describe('SkillGenerationHistoryPanel', () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it('shows structured fields above the remaining conversation', async () => {
    await act(async () =>
      root.render(<SkillGenerationHistoryPanel session={base} />),
    );
    expect(container.textContent).toContain('已填写的结构视图');
    expect(container.textContent).toContain('初二教师');
    expect(container.textContent).toContain('请确认这个教学方案。');
    expect(container.textContent).not.toContain('结构视图初始内容');
  });

  it('shows document requirements and expandable document content', async () => {
    const session: GuidedCreationSessionDetail = {
      ...base,
      creation_source: 'document',
      structured_fields: undefined,
      generation_instruction: '面向初中教师，输出可执行步骤',
      documents: [{ name: '教学设计.md', content: '# 分层教学' }],
      messages: [],
    };
    await act(async () =>
      root.render(<SkillGenerationHistoryPanel session={session} />),
    );
    expect(container.textContent).toContain('面向初中教师，输出可执行步骤');
    expect(container.textContent).toContain('补充说明');
    expect(container.querySelector('a[download="教学设计.md"]')).not.toBeNull();
    const details = container.querySelector('details') as HTMLDetailsElement;
    expect(details).not.toBeNull();
    await act(async () =>
      details
        .querySelector('summary')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true })),
    );
    expect(container.textContent).toContain('# 分层教学');
  });

  it('shows uploaded files together with conversation-generated history', async () => {
    const session: GuidedCreationSessionDetail = {
      ...base,
      creation_source: 'conversation',
      structured_fields: undefined,
      documents: [{ name: '课堂安全要求.md', content: '# 操作边界' }],
      messages: [
        {
          ...base.messages[0],
          role: 'user',
          content: '请根据上传文件生成课堂安全 Skill',
        },
        base.messages[1],
      ],
    };
    await act(async () =>
      root.render(
        <SkillGenerationHistoryPanel
          session={session}
          skillName="融合教学设计助手"
        />,
      ),
    );

    expect(container.querySelector('h1')?.textContent).toBe('融合教学设计助手');
    expect(container.textContent).toContain('对话中上传的文件');
    expect(container.textContent).toContain('课堂安全要求.md');
    expect(container.textContent).toContain('请根据上传文件生成课堂安全 Skill');
    const details = container.querySelector('details') as HTMLDetailsElement;
    await act(async () =>
      details
        .querySelector('summary')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true })),
    );
    expect(container.textContent).toContain('# 操作边界');
  });

  it('offers a one-click entry to continue optimizing the generated Skill', async () => {
    const onContinueOptimize = vi.fn();
    await act(async () =>
      root.render(
        <SkillGenerationHistoryPanel
          session={base}
          skillName="融合教学设计助手"
          onContinueOptimize={onContinueOptimize}
        />,
      ),
    );
    const button = container.querySelector<HTMLButtonElement>(
      '.skill-generation-history-continue-button',
    );
    expect(button?.textContent).toBe('继续优化');
    await act(async () => button?.click());
    expect(onContinueOptimize).toHaveBeenCalledTimes(1);
  });

  it('shows a truthful compatibility state for legacy Skills without a creation session', async () => {
    await act(async () =>
      root.render(
        <SkillGenerationHistoryPanel
          session={{
            ...base,
            id: 'legacy:7:11',
            history_kind: 'legacy_asset',
            history_available: false,
            messages: [],
          }}
        />,
      ),
    );
    expect(container.textContent).toContain('历史创建记录');
    expect(container.textContent).toContain('原始会话不可用');
    expect(container.textContent).not.toContain('暂无对话内容');
  });

  it('merges saved optimization versions with their persisted conversations', () => {
    const version = {
      id: 'skill-version-2',
      skillId: '11',
      packageId: '7',
      createdInPackageVersionId: 'package-version-2',
      versionNumber: 2,
      source: 'interactive',
      basedOnVersionId: 'skill-version-1',
      skill: {
        id: '11',
        dirName: 'lesson-plan',
        name: '函数分层作业',
        description: '',
        skillMd: '# Skill',
      },
      contentHash: 'hash',
      status: 'active',
      note: '补充执行步骤',
      createdAt: '2026-11-11T10:00:00Z',
      discardedAt: null,
      discardedBy: null,
      discardReason: null,
      restoredAt: null,
      restoredBy: null,
    } as unknown as SkillVersionDetail;
    const optimization = {
      id: 'optimization-1',
      packageId: '7',
      threadId: 'thread-1',
      targetSkillDirName: 'lesson-plan',
      status: 'saved',
      messages: [
        { role: 'user', content: '补充执行步骤' },
        { role: 'assistant', content: '已生成新的执行步骤。' },
      ],
      issues: [],
      adoptedChanges: [
        {
          id: 'change-1',
          target: 'skill',
          targetId: 'lesson-plan',
          targetName: '函数分层作业',
          original: '旧的执行步骤',
          modified: '新的执行步骤',
          reason: '补充执行步骤',
        },
      ],
      summary: '已采纳 1 项修改',
      versionId: 'package-version-2',
      versionNumber: 2,
      createdAt: '2026-11-11T09:55:00Z',
      updatedAt: '2026-11-11T10:01:00Z',
    } as unknown as InteractiveOptimizationSession;
    const draft = {
      ...optimization,
      id: 'optimization-draft',
      status: 'active',
      versionId: undefined,
      versionNumber: undefined,
      updatedAt: '2026-11-11T10:02:00Z',
    } as unknown as InteractiveOptimizationSession;

    const records = buildOptimizationRecords(
      [optimization, draft],
      [version],
      '11',
    );
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      versionNumber: 2,
      source: 'skill_conversation',
      note: '补充执行步骤',
      session: optimization,
    });
    expect(records.some((record) => record.id === 'session-optimization-draft')).toBe(
      false,
    );
  });

  it('shows a file-change list for legacy conversation history without base-version links or file metadata', async () => {
    const version = {
      id: '83',
      skillId: '11',
      packageId: '7',
      createdInPackageVersionId: '76',
      versionNumber: 4,
      source: 'interactive',
      basedOnVersionId: null,
      skill: {
        id: 'skill-uid',
        dirName: 'lesson-plan',
        name: '函数分层作业',
        description: '',
        skillMd: '# Skill\n新的执行步骤',
      },
      createdAt: '2026-11-11T12:56:16Z',
      note: '通过 Skill 工作台交互式优化生成',
    } as unknown as SkillVersionDetail;
    const optimization = {
      id: '14',
      packageId: '7',
      threadId: '1',
      targetSkillDirName: 'lesson-plan',
      status: 'saved',
      versionId: '76',
      versionNumber: 4,
      adoptedChanges: [
        {
          id: 'c1',
          target: 'skill',
          targetId: 'lesson-plan',
          original: '# Skill\n旧的执行步骤',
          modified: '# Skill\n新的执行步骤',
          reason: '补充执行步骤',
        },
      ],
      messages: [
        { role: 'user', content: '请补充执行步骤。' },
        { role: 'assistant', content: '已补充课堂反馈规则。' },
      ],
      summary: '已采纳 1 项修改',
      createdAt: '2026-11-11T12:50:00Z',
      updatedAt: '2026-11-11T12:56:16Z',
    } as unknown as InteractiveOptimizationSession;
    const originalSession = structuredClone(optimization);
    vi.spyOn(liteApi, 'listInteractiveSessions').mockResolvedValue([
      optimization,
    ]);
    vi.spyOn(liteApi, 'listSkillVersions').mockResolvedValue({
      items: [version],
      nextCursor: null,
      currentVersionId: version.id,
      currentPackageVersionId: '76',
    });
    vi.spyOn(answerSkillOptimizationApi, 'listHistory').mockResolvedValue({
      data: [],
      requestId: 'legacy-conversation',
    });
    await act(async () =>
      root.render(
        <SkillGenerationHistoryPanel
          session={base}
          token="token"
          packageId="7"
          skillId="11"
        />,
      ),
    );
    await act(async () => {
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === '优化记录')!
        .click();
    });
    const list = container.querySelector<HTMLDetailsElement>(
      '.skill-file-changes',
    )!;
    expect(list).not.toBeNull();
    expect(list.open).toBe(false);
    expect(list.querySelector('summary')?.textContent).toContain('1 个文件');
    await act(async () => list.querySelector('summary')!.click());
    expect(
      list.querySelector('.skill-file-changes-list summary')?.textContent,
    ).toContain('SKILL.md');
    expect(list.textContent).toContain('旧的执行步骤');
    expect(list.textContent).toContain('新的执行步骤');
    expect(container.textContent).toContain('已补充课堂反馈规则。');
    expect(container.textContent).not.toContain('Skill 内容变更');
    expect(optimization).toEqual(originalSession);
  });

  it('prefers exact package snapshots and otherwise uses stored file diffs or legacy conversation text', () => {
    const saved = {
      id: '11',
      skillId: '11',
      versionNumber: 2,
      source: 'interactive',
      basedOnVersionId: null,
      createdInPackageVersionId: '23',
      skill: {
        id: 'uid',
        dirName: 'lesson-plan',
        skillMd: 'same',
        bundle: {
          formatVersion: 1,
          files: [
            { path: 'assets/template.md', content: '新模板', purpose: '模板' },
          ],
        },
      },
    } as unknown as SkillVersionDetail;
    const session = {
      id: '1',
      versionId: '23',
      versionNumber: 2,
      targetSkillDirName: 'lesson-plan',
      status: 'saved',
      messages: [],
      adoptedChanges: [
        {
          id: 'c',
          target: 'skill',
          targetId: 'lesson-plan',
          original: 'same',
          modified: 'same',
          files: [
            {
              path: 'assets/template.md',
              operation: 'update',
              before: '旧模板',
              after: '新模板',
              reason: '调整模板',
            },
          ],
        },
      ],
    } as unknown as InteractiveOptimizationSession;
    const [record] = buildOptimizationRecords([session], [saved], '11');
    expect(getOptimizationFileChanges(record!)).toEqual(
      session.adoptedChanges[0]!.files,
    );
    expect(getOptimizationFileChanges({ ...record!, version: null })).toEqual(
      session.adoptedChanges[0]!.files,
    );
    const baseline = {
      ...saved,
      id: '10',
      skill: {
        ...saved.skill,
        bundle: {
          formatVersion: 1 as const,
          files: [
            {
              path: 'assets/template.md',
              content: '真实基准模板',
              purpose: '模板',
            },
          ],
        },
      },
    };
    expect(
      getOptimizationFileChanges({ ...record!, baseVersion: baseline })[0]
        ?.before,
    ).toBe('真实基准模板');
    const legacy = {
      ...session,
      adoptedChanges: [
        {
          id: 'c1',
          target: 'skill' as const,
          targetId: 'lesson-plan',
          original: '旧规则',
          modified: '新规则',
          reason: '修改规则',
        },
        {
          id: 'c2',
          target: 'skill' as const,
          targetId: 'other-skill',
          original: '其他旧规则',
          modified: '其他新规则',
          reason: '无关技能',
        },
      ],
    };
    expect(getOptimizationFileChanges({ ...record!, session: legacy })).toEqual(
      [
        {
          path: 'SKILL.md',
          operation: 'update',
          before: '旧规则',
          after: '新规则',
          reason: '修改规则',
        },
      ],
    );
  });

  it('includes manual edits with their persisted base version', () => {
    const baseVersion = {
      id: 'skill-version-1',
      skillId: '11',
      packageId: '7',
      versionNumber: 1,
      source: 'generated',
      basedOnVersionId: null,
      skill: { dirName: 'lesson-plan', skillMd: 'old' },
    } as unknown as SkillVersionDetail;
    const manualVersion = {
      ...baseVersion,
      id: 'skill-version-2',
      createdInPackageVersionId: 'package-version-2',
      versionNumber: 2,
      source: 'manual',
      basedOnVersionId: 'skill-version-1',
      createdAt: '2026-11-12T10:00:00Z',
      note: '手动调整规则',
      skill: { dirName: 'lesson-plan', skillMd: 'new' },
    } as unknown as SkillVersionDetail;

    const records = buildOptimizationRecords(
      [],
      [manualVersion, baseVersion],
      '11',
    );
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      source: 'manual',
      version: manualVersion,
      baseVersion,
      session: null,
    });
  });

  it('associates answer-level optimization by its persisted final package version', () => {
    const version = {
      id: 'skill-version-3',
      skillId: '11',
      packageId: '7',
      createdInPackageVersionId: '23',
      versionNumber: 3,
      source: 'interactive',
      basedOnVersionId: 'skill-version-2',
      createdAt: '2026-11-12T11:00:00Z',
      skill: { dirName: 'lesson-plan', skillMd: 'new' },
    } as unknown as SkillVersionDetail;
    const answerOptimization = {
      optimizationId: 9,
      finalVersionId: 23,
      feedback: '先收集约束',
      originalAnswer: { messageId: 20, content: '原始回答' },
      diagnosis: { summary: '需要补充约束', reusability: 'reusable', riskNotes: [] },
      refinementHistory: [],
      testResult: null,
      diff: { before: 'old', after: 'new' },
      createdAt: '2026-11-12T10:30:00Z',
      updatedAt: '2026-11-12T11:00:00Z',
    } as unknown as AnswerSkillOptimizationDetail;

    const records = buildOptimizationRecords(
      [],
      [version],
      '11',
      [answerOptimization],
    );
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      source: 'answer_interactive',
      answerOptimization,
      session: null,
    });
  });

  it('unwraps answer optimization history and tolerates old records without refinement turns', async () => {
    const version = {
      id: 'skill-version-3',
      skillId: '11',
      packageId: '7',
      createdInPackageVersionId: '23',
      versionNumber: 3,
      source: 'interactive',
      basedOnVersionId: 'skill-version-2',
      createdAt: '2026-11-12T11:00:00Z',
      note: '回答级优化',
      skill: { dirName: 'lesson-plan', skillMd: 'new' },
    } as unknown as SkillVersionDetail;
    const oldAnswerOptimization = {
      optimizationId: 9,
      finalVersionId: 23,
      feedback: '先收集约束',
      originalAnswer: { messageId: 20, content: '原始回答' },
      diagnosis: {
        summary: '需要补充约束',
        reusability: 'reusable',
        riskNotes: [],
      },
      testResult: null,
      diff: { before: 'old', after: 'new' },
      createdAt: '2026-11-12T10:30:00Z',
      updatedAt: '2026-11-12T11:00:00Z',
    } as unknown as AnswerSkillOptimizationDetail;

    vi.spyOn(liteApi, 'listInteractiveSessions').mockResolvedValue([]);
    vi.spyOn(liteApi, 'listSkillVersions').mockResolvedValue({
      items: [version],
      nextCursor: null,
      currentVersionId: version.id,
      currentPackageVersionId: version.createdInPackageVersionId,
    });
    vi.spyOn(answerSkillOptimizationApi, 'listHistory').mockResolvedValue({
      data: [oldAnswerOptimization],
      requestId: 'request-history-1',
    });

    await act(async () =>
      root.render(
        <SkillGenerationHistoryPanel
          session={base}
          token="token"
          packageId="7"
          skillId="11"
        />,
      ),
    );
    const optimizationTab = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === '优化记录',
    );
    await act(async () => {
      optimizationTab?.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(answerSkillOptimizationApi.listHistory).toHaveBeenCalledWith(
      'token',
      7,
      11,
    );
    expect(container.textContent).toContain('回答级交互式优化');
    expect(container.textContent).not.toContain('Skill 内容变更');
    expect(container.querySelector('.skill-file-changes')).not.toBeNull();
    expect(container.textContent).toContain('优化版本 v3');
    expect(container.textContent).not.toContain('优化记录加载失败');
  });

  it('keeps only added and removed chunks in the optimization diff', () => {
    const chunks = getOptimizationDiffChunks(
      'unchanged\nremove this\n',
      'unchanged\nadd this\n',
    );
    expect(chunks).toEqual([
      { count: 1, added: false, removed: true, value: 'remove this\n' },
      { count: 1, added: true, removed: false, value: 'add this\n' },
    ]);
  });
});

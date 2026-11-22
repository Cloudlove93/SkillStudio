import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  GuidedCreationMessage,
  GuidedCreationSessionDetail,
  SkillVersionDetail,
  StructuredGuidedInput,
} from '@educlaw/shared';
import {
  FileText,
  MessageSquareText,
  PencilLine,
  Sparkles,
} from 'lucide-react';
import { diffLines } from 'diff';
import { MarkdownContent } from '../lite/lite-rendering';
import {
  liteApi,
  type InteractiveOptimizationMessage,
  type InteractiveOptimizationSession,
} from '../../api/lite-api';
import {
  answerSkillOptimizationApi,
  type AnswerSkillOptimizationDetail,
  type AnswerSkillRefinementTurn,
} from '../../api/answer-skill-optimizations';
import { getSessionName } from './SkillWorkspaceSidebar';
import { useConversationAutoScroll } from './use-conversation-auto-scroll';
import {
  formatSkillVersionSource,
  getSkillVersionSourceLabel,
  isAutomaticSkillVersionNote,
} from './skill-version-source';

type Props = {
  session: GuidedCreationSessionDetail;
  skillName?: string | null;
  token?: string;
  packageId?: string | null;
  skillId?: string | null;
  onContinueOptimize?: () => void;
};

export type SkillOptimizationRecord = {
  id: string;
  versionNumber: number;
  createdAt: string;
  source:
    | 'skill_conversation'
    | 'answer_interactive'
    | 'manual'
    | 'optimized';
  note: string;
  relationLabel: string | null;
  session: InteractiveOptimizationSession | null;
  version: SkillVersionDetail | null;
  baseVersion: SkillVersionDetail | null;
  answerOptimization: AnswerSkillOptimizationDetail | null;
};

const sourceMeta = {
  conversation: { label: '对话共创', icon: MessageSquareText },
  structured: { label: '结构视图', icon: PencilLine },
  document: { label: '文档生成', icon: FileText },
} as const;

const structuredRows: Array<[keyof StructuredGuidedInput, string]> = [
  ['name', 'Skill 名称'],
  ['audience', '服务对象'],
  ['scenario', '使用场景'],
  ['task', '核心任务'],
  ['input', '输入内容'],
  ['output', '期望输出'],
  ['boundaries', '规则与边界'],
];

export function SkillGenerationHistoryPanel({
  session,
  skillName,
  token,
  packageId,
  skillId,
  onContinueOptimize,
}: Props) {
  const messageListRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<'generation' | 'optimization'>(
    'generation',
  );
  const [optimizationLoading, setOptimizationLoading] = useState(false);
  const [optimizationError, setOptimizationError] = useState<string | null>(
    null,
  );
  const [optimizationReloadKey, setOptimizationReloadKey] = useState(0);
  const [optimizationSessions, setOptimizationSessions] = useState<
    InteractiveOptimizationSession[]
  >([]);
  const [optimizationVersions, setOptimizationVersions] = useState<
    SkillVersionDetail[]
  >([]);
  const [answerOptimizations, setAnswerOptimizations] = useState<
    AnswerSkillOptimizationDetail[]
  >([]);
  const source = session.creation_source ?? 'conversation';
  const isLegacyAsset = session.history_kind === 'legacy_asset';
  const meta = isLegacyAsset
    ? { label: '历史创建记录', icon: FileText }
    : sourceMeta[source];
  const SourceIcon = meta.icon;
  const messages = useMemo(
    () =>
      source === 'structured'
        ? session.messages.filter(
            (message) => !(message.role === 'user' && message.message_no === 1),
          )
        : session.messages,
    [session.messages, source],
  );
  useConversationAutoScroll(
    messageListRef,
    `${session.id}|${messages.length}|${messages.at(-1)?.id ?? ''}`,
  );

  useEffect(() => {
    if (activeTab !== 'optimization') return;
    if (!token || !packageId || !skillId) {
      setOptimizationSessions([]);
      setOptimizationVersions([]);
      setAnswerOptimizations([]);
      setOptimizationError(null);
      return;
    }
    let cancelled = false;
    setOptimizationLoading(true);
    setOptimizationError(null);
    void Promise.allSettled([
      liteApi.listInteractiveSessions(token, packageId),
      liteApi.listSkillVersions(token, packageId, skillId, {
        includeDiscarded: true,
        limit: 100,
      }),
      answerSkillOptimizationApi.listHistory(
        token,
        Number(packageId),
        Number(skillId),
      ),
    ]).then(([sessionResult, versionResult, answerResult]) => {
      if (cancelled) return;
      if (sessionResult.status === 'rejected') {
        setOptimizationError(
          sessionResult.reason instanceof Error
            ? sessionResult.reason.message
            : '优化记录加载失败',
        );
        setOptimizationSessions([]);
      } else {
        setOptimizationSessions(sessionResult.value);
      }
      setOptimizationVersions(
        versionResult.status === 'fulfilled' ? versionResult.value.items : [],
      );
      setAnswerOptimizations(
        answerResult.status === 'fulfilled' &&
          Array.isArray(answerResult.value.data)
          ? answerResult.value.data
          : [],
      );
      if (versionResult.status === 'rejected') {
        setOptimizationError(
          versionResult.reason instanceof Error
            ? versionResult.reason.message
            : '优化版本加载失败',
        );
      }
      if (answerResult.status === 'rejected') {
        setOptimizationError(
          answerResult.reason instanceof Error
            ? answerResult.reason.message
            : '回答级优化记录加载失败',
        );
      }
      setOptimizationLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, packageId, skillId, token, optimizationReloadKey]);

  const optimizationRecords = useMemo(
    () =>
      buildOptimizationRecords(
        optimizationSessions,
        optimizationVersions,
        skillId,
        answerOptimizations,
      ),
    [answerOptimizations, optimizationSessions, optimizationVersions, skillId],
  );

  return (
    <main className="skill-center">
      <div className="skill-generation-history skill-view-enter">
        <header className="skill-generation-history-header">
          <span className="skill-eyebrow">最近生成 Skill</span>
          <div className="skill-generation-history-title-row">
            <h1>{skillName?.trim() || getSessionName(session)}</h1>
            {onContinueOptimize ? (
              <button
                type="button"
                className="skill-generation-history-continue-button"
                onClick={onContinueOptimize}
              >
                继续优化
              </button>
            ) : null}
          </div>
          <p>
            <SourceIcon size={14} aria-hidden="true" />
            {meta.label}
            {session.completed_at ? (
              <time dateTime={session.completed_at}>
                {new Date(session.completed_at).toLocaleString('zh-CN')}
              </time>
            ) : null}
          </p>
          <nav
            className="skill-generation-history-tabs"
            role="tablist"
            aria-label="Skill 记录类型"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'generation'}
              className={activeTab === 'generation' ? 'is-active' : undefined}
              onClick={() => setActiveTab('generation')}
            >
              生成记录
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'optimization'}
              className={
                activeTab === 'optimization' ? 'is-active' : undefined
              }
              onClick={() => setActiveTab('optimization')}
            >
              优化记录
            </button>
          </nav>
        </header>

        {activeTab === 'optimization' ? (
          <OptimizationHistory
            loading={optimizationLoading}
            error={optimizationError}
            records={optimizationRecords}
            onRetry={() => setOptimizationReloadKey((value) => value + 1)}
          />
        ) : null}

        {activeTab === 'generation' && isLegacyAsset ? (
          <section className="skill-generation-conversation" aria-label="历史创建记录">
            <h2>原始会话不可用</h2>
            <p className="skill-generation-history-empty">
              这是一个真实存在的早期 Skill，但创建时尚未保存可回放的生成会话。
            </p>
          </section>
        ) : null}

        {activeTab === 'generation' && !isLegacyAsset && source === 'structured' && session.structured_fields ? (
          <section
            className="skill-generation-structured"
            aria-label="已填写的结构视图"
          >
            <h2>已填写的结构视图</h2>
            <div>
              {structuredRows.map(([key, label]) => (
                <article key={key}>
                  <strong>{label}</strong>
                  <p>{session.structured_fields?.[key] || '未填写'}</p>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {activeTab === 'generation' && !isLegacyAsset && source === 'document' ? (
          <section className="skill-generation-documents" aria-label="生成材料">
            <UploadedDocuments
              documents={session.documents}
              title="上传文档"
            />
            <div className="skill-generation-instruction">
              <h2>补充说明</h2>
              <p>
                {session.generation_instruction?.trim() || '未填写补充要求'}
              </p>
            </div>
          </section>
        ) : null}

        {activeTab === 'generation' && !isLegacyAsset && source === 'conversation' && session.documents.length ? (
          <section
            className="skill-generation-conversation-documents"
            aria-label="对话中上传的文件"
          >
            <UploadedDocuments
              documents={session.documents}
              title="对话中上传的文件"
            />
          </section>
        ) : null}

        {activeTab === 'generation' && !isLegacyAsset && source !== 'document' ? (
          <section
            className="skill-generation-conversation"
            aria-label="生成对话记录"
          >
            <h2>
              {source === 'structured' ? '填表后的对话记录' : '全部对话记录'}
            </h2>
            <div ref={messageListRef} className="skill-message-list">
              {messages.length ? (
                messages.map((message) => (
                  <HistoryMessage key={message.id} message={message} />
                ))
              ) : (
                <p className="skill-generation-history-empty">暂无对话内容</p>
              )}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}

function OptimizationHistory({
  loading,
  error,
  records,
  onRetry,
}: {
  loading: boolean;
  error: string | null;
  records: SkillOptimizationRecord[];
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <section className="skill-generation-optimization" aria-label="优化记录">
        <p className="skill-generation-history-empty">正在读取优化记录…</p>
      </section>
    );
  }
  if (error && !records.length) {
    return (
      <section className="skill-generation-optimization" aria-label="优化记录">
        <p className="skill-generation-history-empty">{error}</p>
        <button
          type="button"
          className="skill-generation-history-continue-button"
          onClick={onRetry}
        >
          重新加载
        </button>
      </section>
    );
  }
  if (!records.length) {
    return (
      <section className="skill-generation-optimization" aria-label="优化记录">
        <p className="skill-generation-history-empty">暂无优化记录</p>
      </section>
    );
  }
  return (
    <section className="skill-generation-optimization" aria-label="优化记录">
      {error ? (
        <div role="alert">
          <p className="skill-generation-history-empty">
            部分优化记录加载失败：{error}
          </p>
          <button
            type="button"
            className="skill-generation-history-continue-button"
            onClick={onRetry}
          >
            重新加载
          </button>
        </div>
      ) : null}
      <div className="skill-generation-optimization-list">
        {records.map((record) => (
          <article className="skill-generation-optimization-card" key={record.id}>
            <header>
              <div>
                <strong>优化版本 v{record.versionNumber}</strong>
                <span>{optimizationSourceLabel(record.source)}</span>
              </div>
              <time dateTime={record.createdAt}>
                {new Date(record.createdAt).toLocaleString('zh-CN')}
              </time>
            </header>
            {!record.version ||
            !isAutomaticSkillVersionNote(record.note, record.source) ? (
              <p className="skill-generation-optimization-note">
                {record.note || '未填写优化说明'}
              </p>
            ) : null}
            {record.relationLabel ? (
              <p className="skill-generation-optimization-note">
                {record.relationLabel}
              </p>
            ) : null}
            {record.session?.adoptedChanges?.some(
              (change) => change.target === 'skill',
            ) ? (
              <SkillOptimizationChanges
                changes={record.session.adoptedChanges}
              />
            ) : null}
            {!record.session && record.answerOptimization?.diff ? (
              <SkillVersionChanges
                original={record.answerOptimization.diff.before}
                modified={record.answerOptimization.diff.after}
              />
            ) : null}
            {!record.session &&
            !record.answerOptimization?.diff &&
            record.version &&
            record.baseVersion ? (
              <SkillVersionChanges
                original={record.baseVersion.skill.skillMd}
                modified={record.version.skill.skillMd}
              />
            ) : null}
            {record.session?.messages.length ? (
              <details className="skill-generation-optimization-dialogue">
                <summary>查看优化对话</summary>
                <div>
                  {record.session.messages.map((message, index) => (
                    <OptimizationMessage
                      key={`${record.id}-${message.role}-${index}`}
                      message={message}
                    />
                  ))}
                </div>
              </details>
            ) : record.answerOptimization ? (
              <AnswerOptimizationHistory detail={record.answerOptimization} />
            ) : record.source === 'manual' ? null : (
              <p className="skill-generation-optimization-no-dialogue">
                此版本没有持久化的可展示对话。
              </p>
            )}
            {record.answerOptimization?.testResult ? (
              <AnswerOptimizationTests detail={record.answerOptimization} />
            ) : (
              null
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

function optimizationSourceLabel(source: SkillOptimizationRecord['source']) {
  return getSkillVersionSourceLabel(source);
}

function OptimizationMessage({
  message,
}: {
  message: InteractiveOptimizationMessage;
}) {
  if (message.role === 'system') {
    return <p className="skill-generation-optimization-system">{message.content}</p>;
  }
  if (message.role === 'user') {
    return <div className="skill-user-message">{message.content}</div>;
  }
  return (
    <div className="skill-assistant-block">
      <div className="skill-assistant-avatar">
        <Sparkles size={14} />
      </div>
      <div className="skill-assistant-message">
        <MarkdownContent content={message.content} />
      </div>
    </div>
  );
}

function SkillVersionChanges({
  original,
  modified,
}: {
  original: string;
  modified: string;
}) {
  return (
    <details className="skill-generation-optimization-changes">
      <summary>
        <strong>Skill 内容变更</strong>
        <span>真实 Diff</span>
      </summary>
      <div>
        <article>
          <SkillOptimizationDiff original={original} modified={modified} />
        </article>
      </div>
    </details>
  );
}

function refinementAssistantText(turn: AnswerSkillRefinementTurn) {
  if (turn.assistantSummary?.trim()) return turn.assistantSummary.trim();
  if (!turn.outcome) return null;
  if (turn.outcome.kind === 'applied') return turn.outcome.assistantSummary;
  if (turn.outcome.kind === 'needs_clarification') {
    return [turn.outcome.message, turn.outcome.clarificationQuestion]
      .filter(Boolean)
      .join('\n\n');
  }
  if (turn.outcome.kind === 'not_suitable_for_shared_rule') {
    return turn.outcome.message;
  }
  return turn.outcome.userMessage;
}

function AnswerOptimizationHistory({
  detail,
}: {
  detail: AnswerSkillOptimizationDetail;
}) {
  const diagnosisSummary =
    typeof detail.diagnosis?.summary === 'string'
      ? detail.diagnosis.summary.trim()
      : '';
  const refinementHistory = Array.isArray(detail.refinementHistory)
    ? detail.refinementHistory
    : [];
  return (
    <details className="skill-generation-optimization-dialogue">
      <summary>查看优化对话</summary>
      <div>
        <details className="skill-generation-optimization-original-answer">
          <summary>查看关联的原始回答</summary>
          <MarkdownContent content={detail.originalAnswer.content} />
        </details>
        <OptimizationMessage
          message={{ role: 'user', content: detail.feedback }}
        />
        {diagnosisSummary ? (
          <OptimizationMessage
            message={{ role: 'assistant', content: diagnosisSummary }}
          />
        ) : (
          <p className="skill-generation-optimization-system">
            初始分析未保存可展示的 AI 文本。
          </p>
        )}
        {refinementHistory.map((turn) => {
          const assistantText = refinementAssistantText(turn);
          return (
            <div key={turn.id} className="skill-generation-optimization-turn">
              <OptimizationMessage
                message={{ role: 'user', content: turn.userMessage }}
              />
              {assistantText ? (
                <OptimizationMessage
                  message={{ role: 'assistant', content: assistantText }}
                />
              ) : (
                <p className="skill-generation-optimization-system">
                  该轮未保存可展示的 AI 文本（状态：{turn.status}）。
                </p>
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
}

function AnswerOptimizationTests({
  detail,
}: {
  detail: AnswerSkillOptimizationDetail;
}) {
  const result = detail.testResult;
  if (!result) return null;
  return (
    <details className="skill-generation-optimization-dialogue">
      <summary>
        查看测试结果（{result.qualityGate.passedCount}/{result.qualityGate.sampleCount}）
      </summary>
      <div className="skill-generation-optimization-tests">
        <p>{result.qualityGate.overallSummary}</p>
        {result.samples.map((sample, index) => (
          <article key={`${detail.optimizationId}-test-${index}`}>
            <header>
              <strong>测试 {index + 1}</strong>
              <span>{sample.passed ? '通过' : '未通过'} · {sample.score} 分</span>
            </header>
            <p><strong>输入：</strong>{result.question}</p>
            <details>
              <summary>查看实际输出</summary>
              <MarkdownContent content={sample.answer} />
            </details>
            {sample.unmetRequirements.length ? (
              <p><strong>未满足：</strong>{sample.unmetRequirements.join('；')}</p>
            ) : null}
            {sample.riskNotes.length ? (
              <p><strong>评价说明：</strong>{sample.riskNotes.join('；')}</p>
            ) : null}
          </article>
        ))}
        <time dateTime={result.createdAt}>
          {new Date(result.createdAt).toLocaleString('zh-CN')}
        </time>
      </div>
    </details>
  );
}

export function buildOptimizationRecords(
  sessions: InteractiveOptimizationSession[],
  versions: SkillVersionDetail[],
  skillId?: string | null,
  answerOptimizations: AnswerSkillOptimizationDetail[] = [],
): SkillOptimizationRecord[] {
  const optimizationVersions = versions.filter(
    (version) =>
      version.skillId === skillId &&
      (version.source === 'interactive' ||
        version.source === 'optimized' ||
        version.source === 'manual'),
  );
  const targetDirName = optimizationVersions[0]?.skill.dirName;
  const relevantSessions = sessions.filter((session) => {
    if (session.targetSkillDirName && targetDirName) {
      return session.targetSkillDirName === targetDirName;
    }
    if (session.targetSkillDirName) return true;
    return Boolean(
      session.versionId &&
        optimizationVersions.some(
          (version) =>
            String(version.createdInPackageVersionId) ===
            String(session.versionId),
        ),
    );
  });
  const usedSessionIds = new Set<string>();
  const records = optimizationVersions.map<SkillOptimizationRecord>((version) => {
    const answerOptimization = answerOptimizations.find(
      (candidate) =>
        candidate.finalVersionId !== null &&
        String(candidate.finalVersionId) ===
          String(version.createdInPackageVersionId),
    );
    const session = relevantSessions.find((candidate) => {
      if (answerOptimization || version.source !== 'interactive') return false;
      if (candidate.versionId) {
        return (
          String(candidate.versionId) ===
          String(version.createdInPackageVersionId)
        );
      }
      return candidate.versionNumber === version.versionNumber;
    });
    const baseVersion = version.basedOnVersionId
      ? versions.find(
          (candidate) => String(candidate.id) === String(version.basedOnVersionId),
        ) ?? null
      : null;
    const source =
      version.source === 'manual'
        ? 'manual'
        : version.source === 'optimized'
          ? 'optimized'
          : answerOptimization
            ? 'answer_interactive'
            : 'skill_conversation';
    const sourceInfo = formatSkillVersionSource(source, {
      answerInteractive: Boolean(answerOptimization),
      baseVersionNumber: baseVersion?.versionNumber,
    });
    if (session) usedSessionIds.add(session.id);
    return {
      id: `version-${version.id}`,
      versionNumber: version.versionNumber,
      createdAt: version.createdAt,
      source,
      note: version.note || session?.summary || '',
      relationLabel: sourceInfo.relationLabel,
      session: session ?? null,
      version,
      baseVersion,
      answerOptimization: answerOptimization ?? null,
    };
  });
  for (const session of relevantSessions) {
    if (usedSessionIds.has(session.id) || !session.versionNumber) continue;
    records.push({
      id: `session-${session.id}`,
      versionNumber: session.versionNumber,
      createdAt: session.updatedAt || session.createdAt,
      source: 'skill_conversation',
      note: session.summary,
      relationLabel: null,
      session,
      version: null,
      baseVersion: null,
      answerOptimization: null,
    });
  }
  return records.sort(
    (left, right) =>
      new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
  );
}

function SkillOptimizationChanges({
  changes,
}: {
  changes: InteractiveOptimizationSession['adoptedChanges'];
}) {
  const skillChanges = changes.filter((change) => change.target === 'skill');
  if (!skillChanges.length) return null;
  return (
    <details className="skill-generation-optimization-changes">
      <summary>
        <strong>Skill 内容变更</strong>
        <span>{skillChanges.length} 项</span>
      </summary>
      <div>
        {skillChanges.map((change) => {
          const kind = !change.original.trim()
            ? { key: 'added', label: '新增' }
            : !change.modified.trim()
              ? { key: 'removed', label: '删除' }
              : { key: 'changed', label: '调整' };
          return (
            <article key={change.id}>
              <header>
                <strong>{change.targetName || change.targetId || 'Skill 内容'}</strong>
                <span className={`is-${kind.key}`}>{kind.label}</span>
              </header>
              {change.reason.trim() ? <p>{change.reason}</p> : null}
              <SkillOptimizationDiff
                original={change.original}
                modified={change.modified}
              />
            </article>
          );
        })}
      </div>
    </details>
  );
}

function SkillOptimizationDiff({
  original,
  modified,
}: {
  original: string;
  modified: string;
}) {
  const changedChunks = getOptimizationDiffChunks(original, modified);
  if (!changedChunks.length) {
    return (
      <p className="skill-generation-optimization-no-diff">
        未检测到可展示的内容差异。
      </p>
    );
  }
  return (
    <div className="skill-generation-optimization-diff" aria-label="Skill 内容差异">
      {changedChunks.map((chunk, index) => {
        const type = chunk.added ? 'added' : 'removed';
        return (
          <div
            className={`skill-generation-optimization-diff-line is-${type}`}
            key={`${type}-${index}`}
          >
            <span aria-hidden="true">{type === 'added' ? '+' : '−'}</span>
            <pre>{chunk.value}</pre>
          </div>
        );
      })}
    </div>
  );
}

export function getOptimizationDiffChunks(original: string, modified: string) {
  return diffLines(original, modified).filter(
    (chunk) => chunk.added || chunk.removed,
  );
}

function UploadedDocuments({
  documents,
  title,
}: {
  documents: GuidedCreationSessionDetail['documents'];
  title: string;
}) {
  return (
    <div className="skill-generation-document-list">
      <h2>{title}</h2>
      {documents.map((document, index) => (
        <details key={`${document.name}-${index}`}>
          <summary>
            <FileText size={16} aria-hidden="true" />
            <span>{document.name}</span>
            <em>点击查看</em>
            <a
              href={`data:text/plain;charset=utf-8,${encodeURIComponent(document.content)}`}
              download={document.name}
              onClick={(event) => event.stopPropagation()}
            >
              下载
            </a>
          </summary>
          <pre>{document.content}</pre>
        </details>
      ))}
    </div>
  );
}

function HistoryMessage({ message }: { message: GuidedCreationMessage }) {
  if (message.role === 'user') {
    return <div className="skill-user-message">{message.content}</div>;
  }
  return (
    <div className="skill-assistant-block">
      <div className="skill-assistant-avatar">
        <Sparkles size={14} />
      </div>
      <div className="skill-assistant-message">
        <MarkdownContent content={message.content} />
      </div>
    </div>
  );
}

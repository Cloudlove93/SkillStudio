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
import { getSessionName } from './SkillWorkspaceSidebar';
import { useConversationAutoScroll } from './use-conversation-auto-scroll';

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
  source: 'interactive' | 'optimized';
  note: string;
  session: InteractiveOptimizationSession | null;
  version: SkillVersionDetail | null;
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
  const [optimizationSessions, setOptimizationSessions] = useState<
    InteractiveOptimizationSession[]
  >([]);
  const [optimizationVersions, setOptimizationVersions] = useState<
    SkillVersionDetail[]
  >([]);
  const source = session.creation_source ?? 'conversation';
  const meta = sourceMeta[source];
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
    ]).then(([sessionResult, versionResult]) => {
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
      setOptimizationLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, packageId, skillId, token]);

  const optimizationRecords = useMemo(
    () =>
      buildOptimizationRecords(
        optimizationSessions,
        optimizationVersions,
        skillId,
      ),
    [optimizationSessions, optimizationVersions, skillId],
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
          />
        ) : null}

        {activeTab === 'generation' && source === 'structured' && session.structured_fields ? (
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

        {activeTab === 'generation' && source === 'document' ? (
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

        {activeTab === 'generation' && source === 'conversation' && session.documents.length ? (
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

        {activeTab === 'generation' && source !== 'document' ? (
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
}: {
  loading: boolean;
  error: string | null;
  records: SkillOptimizationRecord[];
}) {
  if (loading) {
    return (
      <section className="skill-generation-optimization" aria-label="优化记录">
        <p className="skill-generation-history-empty">正在读取优化记录…</p>
      </section>
    );
  }
  if (error) {
    return (
      <section className="skill-generation-optimization" aria-label="优化记录">
        <p className="skill-generation-history-empty">{error}</p>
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
      <div className="skill-generation-optimization-list">
        {records.map((record) => (
          <article className="skill-generation-optimization-card" key={record.id}>
            <header>
              <div>
                <strong>优化版本 v{record.versionNumber}</strong>
                <span>
                  {record.source === 'optimized'
                    ? '自动优化'
                    : '交互式优化'}
                </span>
              </div>
              <time dateTime={record.createdAt}>
                {new Date(record.createdAt).toLocaleString('zh-CN')}
              </time>
            </header>
            <p className="skill-generation-optimization-note">
              {record.note || '未填写优化说明'}
            </p>
            {record.session?.adoptedChanges?.some(
              (change) => change.target === 'skill',
            ) ? (
              <SkillOptimizationChanges
                changes={record.session.adoptedChanges}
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
            ) : (
              <p className="skill-generation-optimization-no-dialogue">
                此版本没有可展示的优化对话。
              </p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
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

export function buildOptimizationRecords(
  sessions: InteractiveOptimizationSession[],
  versions: SkillVersionDetail[],
  skillId?: string | null,
): SkillOptimizationRecord[] {
  const optimizationVersions = versions.filter(
    (version) =>
      version.skillId === skillId &&
      (version.source === 'interactive' || version.source === 'optimized'),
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
    const session = relevantSessions.find((candidate) => {
      if (candidate.versionId) {
        return (
          String(candidate.versionId) ===
          String(version.createdInPackageVersionId)
        );
      }
      return candidate.versionNumber === version.versionNumber;
    });
    if (session) usedSessionIds.add(session.id);
    return {
      id: `version-${version.id}`,
      versionNumber: version.versionNumber,
      createdAt: version.createdAt,
      source: version.source === 'optimized' ? 'optimized' : 'interactive',
      note: version.note || session?.summary || '',
      session: session ?? null,
      version,
    };
  });
  for (const session of relevantSessions) {
    if (usedSessionIds.has(session.id) || !session.versionNumber) continue;
    records.push({
      id: `session-${session.id}`,
      versionNumber: session.versionNumber,
      createdAt: session.updatedAt || session.createdAt,
      source: 'interactive',
      note: session.summary,
      session,
      version: null,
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

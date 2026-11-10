import { useMemo, useRef } from 'react';
import type {
  GuidedCreationMessage,
  GuidedCreationSessionDetail,
  StructuredGuidedInput,
} from '@educlaw/shared';
import {
  FileText,
  MessageSquareText,
  PencilLine,
  Sparkles,
} from 'lucide-react';
import { MarkdownContent } from '../lite/lite-rendering';
import { getSessionName } from './SkillWorkspaceSidebar';
import { useConversationAutoScroll } from './use-conversation-auto-scroll';

type Props = {
  session: GuidedCreationSessionDetail;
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

export function SkillGenerationHistoryPanel({ session }: Props) {
  const messageListRef = useRef<HTMLDivElement>(null);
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

  return (
    <main className="skill-center">
      <div className="skill-generation-history skill-view-enter">
        <header className="skill-generation-history-header">
          <span className="skill-eyebrow">最近生成 Skill</span>
          <h1>{getSessionName(session)}</h1>
          <p>
            <SourceIcon size={14} aria-hidden="true" />
            {meta.label}
            {session.completed_at ? (
              <time dateTime={session.completed_at}>
                {new Date(session.completed_at).toLocaleString('zh-CN')}
              </time>
            ) : null}
          </p>
        </header>

        {source === 'structured' && session.structured_fields ? (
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

        {source === 'document' ? (
          <section className="skill-generation-documents" aria-label="生成材料">
            <div className="skill-generation-instruction">
              <h2>文字要求</h2>
              <p>
                {session.generation_instruction?.trim() || '未填写补充要求'}
              </p>
            </div>
            <div className="skill-generation-document-list">
              <h2>上传文档</h2>
              {session.documents.map((document, index) => (
                <details key={`${document.name}-${index}`}>
                  <summary>
                    <FileText size={16} aria-hidden="true" />
                    <span>{document.name}</span>
                    <em>点击查看</em>
                  </summary>
                  <pre>{document.content}</pre>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        {source !== 'document' ? (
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

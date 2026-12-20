import { useMemo, useState, type ReactNode } from 'react';
import type {
  GuidedCreationDocument,
  GuidedCreationSessionDetail,
  GuidedEducationDimension,
} from '@educlaw/shared';
import {
  BookOpenCheck,
  Check,
  ChevronDown,
  FileText,
  Loader2,
  Layers3,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { educationScenarios } from './education-scenarios';
import {
  shouldDisplayPendingGuidedMessage,
  type PendingGuidedMessage,
} from './guided-optimistic-message';
import { collectConversationTurns } from './conversation-turn-navigation';
import { MarkdownContent } from '../lite/lite-rendering';
import {
  GuidedAssistantMessage,
  GuidedConversationFrame,
} from './GuidedConversationFrame';

type Props = {
  session: GuidedCreationSessionDetail | null;
  pendingMessage: PendingGuidedMessage | null;
  documents: GuidedCreationDocument[];
  busy: boolean;
  phase: string | null;
  previews: Array<{ path: string; content: string }>;
  error: { code: string; message: string; retryable: boolean } | null;
  onSend: (content: string) => void;
  onConfirm: () => void;
  onSummarize: () => void;
  onRetry: () => void;
  onFiles: (files: FileList) => void;
  onRemoveDocument: (index: number) => void;
  onOpenSkill?: () => void;
  onStartChat?: () => void;
  onContinueOptimize?: () => void;
  adaptive?: {
    input: string;
    onInput: (value: string) => void;
    documents: readonly { name: string }[];
    canSend: boolean;
    canAttach: boolean;
    canSummarize: boolean;
    hasPreview?: boolean;
    inputLocked?: boolean;
    focusDimension?: GuidedEducationDimension;
    currentAssistantPrompt?: string;
    composerPlaceholder?: string;
    fileTypes: string;
    conversationTools: ReactNode;
    conversationResult?: ReactNode;
    inlineReview?: ReactNode;
    resultScrollKey?: string;
  };
};

const phaseSteps = [
  { key: 'generating', label: '生成 Skill 文件' },
  { key: 'validating', label: '检查结构与内容' },
  { key: 'saving', label: '保存 Skill v1' },
];

export function GuidedSkillCreationPanel(props: Props) {
  const [localInput, setLocalInput] = useState('');
  const [showConversation, setShowConversation] = useState(false);
  const { adaptive } = props;
  const input = adaptive?.input ?? localInput;
  const setInput = adaptive?.onInput ?? setLocalInput;
  const canSend = adaptive?.canSend ?? Boolean(input.trim());
  const isConfirmation = props.session?.status === 'ready_for_confirmation';
  const documentsLocked = adaptive
    ? !adaptive.canAttach
    : Boolean(props.session);
  const isFinalizing = Boolean(
    props.busy &&
    ['generating', 'validating', 'saving'].includes(props.phase || ''),
  );
  const showPendingMessage = shouldDisplayPendingGuidedMessage(
    props.pendingMessage,
    props.session?.id ?? null,
    props.session?.messages ?? [],
  );
  const hasConversation = Boolean(props.session || showPendingMessage);
  const conversationTurns = useMemo(
    () =>
      collectConversationTurns([
        ...(props.session?.messages ?? []),
        ...(showPendingMessage && props.pendingMessage
          ? [
              {
                id: props.pendingMessage.clientMessageId,
                role: 'user',
                content: props.pendingMessage.content,
              },
            ]
          : []),
      ]),
    [props.pendingMessage, props.session?.messages, showPendingMessage],
  );
  const latestMessage = props.session?.messages.at(-1);
  const latestAssistant = props.session?.messages
    .filter(({ role }) => role === 'assistant')
    .at(-1);
  const conversationScrollKey = [
    props.session?.id ?? 'new',
    props.session?.messages.length ?? 0,
    latestMessage?.id ?? '',
    latestMessage?.content.length ?? 0,
    latestMessage?.content.slice(-32) ?? '',
    showPendingMessage
      ? (props.pendingMessage?.clientMessageId ?? 'pending')
      : '',
    showPendingMessage ? (props.pendingMessage?.content.length ?? 0) : 0,
    props.busy ? 'busy' : 'idle',
    adaptive?.resultScrollKey ?? '',
    showConversation ? 'conversation' : 'summary',
  ].join('|');
  const isCompleted = props.session?.status === 'completed';

  const send = () => {
    const value = input.trim();
    if (!canSend || props.busy) return;
    if (!adaptive) setInput('');
    props.onSend(value);
  };

  const confirmInline =
    !adaptive && isConfirmation && !showConversation && !isFinalizing;
  const showSavedCard = isCompleted && !adaptive && !isFinalizing;

  return (
    <GuidedConversationFrame
      turns={conversationTurns}
      scrollKey={conversationScrollKey}
      sessionId={props.session?.id}
      hasConversation={hasConversation}
      busy={props.busy && !isFinalizing}
      input={input}
      onInput={setInput}
      onSend={send}
      canSend={canSend}
      inputLocked={adaptive?.inputLocked}
      placeholder={
        adaptive?.composerPlaceholder ??
        (props.session
          ? '补充你的想法，或选择上方建议…'
          : '描述你想创建的 Skill…')
      }
      documents={adaptive?.documents ?? props.documents}
      fileTypes={adaptive?.fileTypes}
      onFiles={documentsLocked ? undefined : props.onFiles}
      onRemoveDocument={documentsLocked ? undefined : props.onRemoveDocument}
      onSummarize={
        props.session &&
        !isConfirmation &&
        !isCompleted &&
        !isFinalizing &&
        (!adaptive || (adaptive.canSummarize && !adaptive.hasPreview))
          ? () => {
              setShowConversation(false);
              props.onSummarize();
            }
          : undefined
      }
      error={
        props.error && (
          <InlineError error={props.error} onRetry={props.onRetry} />
        )
      }
    >
      {!hasConversation ? (
        <div className="skill-empty-conversation">
          <div className="skill-empty-icon">
            <Sparkles size={24} aria-hidden="true" />
          </div>
          <h2>从一个教学目标开始</h2>
          <p>描述你的教学目标，我会协助梳理需求并生成可运行的 Skill。</p>
          <div className="skill-starter-section">
            <span>精选教学场景</span>
            <div className="skill-starter-chips">
              {educationScenarios.map((scenario) => {
                const ScenarioIcon =
                  scenario.tone === 'codex-orange' ? BookOpenCheck : Layers3;
                return (
                  <button
                    key={scenario.id}
                    className={`skill-starter-card is-${scenario.tone}`}
                    onClick={() => setInput(scenario.prompt)}
                  >
                    <span className="skill-starter-card-icon">
                      <ScenarioIcon size={20} aria-hidden="true" />
                    </span>
                    <span className="skill-starter-card-copy">
                      <strong>{scenario.label}</strong>
                      <small>{scenario.description}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <>
          {props.session?.messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={
                adaptive?.currentAssistantPrompt &&
                message.id === latestMessage?.id &&
                message.role === 'assistant'
                  ? { ...message, content: adaptive.currentAssistantPrompt }
                  : message
              }
              followup={
                adaptive && message.id === latestAssistant?.id
                  ? adaptive.conversationTools
                  : undefined
              }
              turnId={
                message.role === 'user'
                  ? `guided-turn-${message.id}`
                  : undefined
              }
              onOption={(option) => {
                if (!adaptive) {
                  if (!props.busy) props.onSend(option);
                } else {
                  // Adaptive answers stay editable: fill the composer first.
                  setInput(option);
                }
              }}
            />
          ))}
          {adaptive && !latestAssistant && adaptive.conversationTools}
          {adaptive?.conversationResult}
          {adaptive?.inlineReview}
          {showPendingMessage && props.pendingMessage && (
            <div
              id={`guided-turn-${props.pendingMessage.clientMessageId}`}
              className="skill-user-message is-pending"
            >
              {props.pendingMessage.content}
            </div>
          )}
          {confirmInline && (
            <section
              className="skill-chat-card is-confirm"
              aria-label="生成前确认"
            >
              <header className="skill-chat-card-head">
                <span className="skill-eyebrow">生成前确认</span>
                <h3>确认这位 Agent 的工作方式</h3>
                <p>确认后会创建 Skill v1，当前对话和草案都会继续保留。</p>
              </header>
              <div className="skill-confirm-grid">
                {props.session?.confirmation?.sections.map((section) => (
                  <section key={section.key}>
                    <span>
                      <Check size={13} />
                    </span>
                    <div>
                      <h3>{section.title}</h3>
                      <p>{section.content}</p>
                    </div>
                  </section>
                ))}
              </div>
              {props.error && (
                <InlineError error={props.error} onRetry={props.onRetry} />
              )}
              <div className="skill-chat-card-actions">
                <button
                  className="skill-secondary-button"
                  type="button"
                  onClick={() => setShowConversation(true)}
                >
                  继续修改
                </button>
                <button
                  className="skill-primary-button"
                  type="button"
                  onClick={props.onConfirm}
                  disabled={props.busy}
                >
                  {props.busy ? (
                    <Loader2 size={16} className="spin" />
                  ) : (
                    <Sparkles size={16} />
                  )}
                  确认并生成 Skill
                </button>
              </div>
            </section>
          )}
          {isFinalizing && (
            <section
              className="skill-chat-card is-generating"
              role="status"
              aria-live="polite"
            >
              <header className="skill-chat-card-head">
                <span className="skill-eyebrow">正在创建</span>
                <h3>正在把确认内容生成 Skill</h3>
                <p>生成过程中可以切换到其他会话，任务会在后台完成。</p>
              </header>
              <div className="skill-phase-list">
                {phaseSteps.map((step, index) => {
                  const activeIndex = Math.max(
                    0,
                    phaseSteps.findIndex((item) => item.key === props.phase),
                  );
                  const done = index < activeIndex;
                  const active = index === activeIndex;
                  return (
                    <div
                      key={step.key}
                      className={`skill-phase ${done ? 'is-done' : ''} ${active ? 'is-active' : ''}`}
                    >
                      <span>
                        {done ? (
                          <Check size={13} />
                        ) : active ? (
                          <Loader2 size={13} className="spin" />
                        ) : (
                          index + 1
                        )}
                      </span>
                      <strong>{step.label}</strong>
                    </div>
                  );
                })}
              </div>
              {props.previews.length > 0 && (
                <details className="skill-file-preview">
                  <summary>
                    <FileText size={15} />
                    查看生成文件
                    <ChevronDown size={14} />
                  </summary>
                  {props.previews.map((file) => (
                    <div key={file.path} className="skill-preview-file">
                      <strong>{file.path}</strong>
                      <pre>{file.content.slice(0, 2200)}</pre>
                    </div>
                  ))}
                </details>
              )}
            </section>
          )}
          {showSavedCard && (
            <section
              className="skill-chat-card is-saved"
              aria-label="已保存的 Skill"
            >
              <header className="skill-chat-card-head">
                <span className="skill-eyebrow">已保存</span>
                <h3>{props.session?.display_name || 'Skill 已生成并保存'}</h3>
                <p>
                  这个 Skill 已经生成并保存，可以打开主页查看，或直接开始对话继续使用。
                </p>
              </header>
              <div className="skill-chat-card-actions">
                {props.onOpenSkill && (
                  <button
                    className="skill-primary-button"
                    type="button"
                    onClick={props.onOpenSkill}
                  >
                    <Sparkles size={16} />
                    打开 Skill 主页
                  </button>
                )}
                {props.onStartChat && (
                  <button
                    className="skill-secondary-button"
                    type="button"
                    onClick={props.onStartChat}
                  >
                    开始对话
                  </button>
                )}
                {props.onContinueOptimize && (
                  <button
                    className="skill-secondary-button"
                    type="button"
                    onClick={props.onContinueOptimize}
                  >
                    继续优化
                  </button>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </GuidedConversationFrame>
  );
}

function MessageBubble({
  message,
  followup,
  turnId,
  onOption,
}: {
  message: GuidedCreationSessionDetail['messages'][number];
  followup?: ReactNode;
  turnId?: string;
  onOption: (option: string) => void;
}) {
  const options = useMemo(() => {
    const value = message.metadata.suggested_options;
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  }, [message.metadata]);
  if (message.role === 'user') {
    const entries = message.metadata.adaptive_materials;
    const materials = Array.isArray(entries)
      ? [
          ...new Set(
            entries.flatMap((entry) =>
              entry && typeof entry.name === 'string' ? [entry.name] : [],
            ),
          ),
        ]
      : [];
    return (
      <div id={turnId} className="skill-user-message">
        {message.content}
        {materials.length > 0 && (
          <div className="skill-message-materials">{materials.join('、')}</div>
        )}
      </div>
    );
  }
  return (
    <GuidedAssistantMessage
      followup={
        <>
          {options.length > 0 && (
            <div className="skill-option-row">
              {options.map((option) => (
                <button key={option} onClick={() => onOption(option)}>
                  {option}
                </button>
              ))}
            </div>
          )}
          {followup}
        </>
      }
    >
      <MarkdownContent content={message.content} />
    </GuidedAssistantMessage>
  );
}

function InlineError({
  error,
  onRetry,
}: {
  error: { code: string; message: string; retryable: boolean };
  onRetry: () => void;
}) {
  return (
    <div className="skill-inline-error">
      <div>
        <strong>刚才没有完成</strong>
        <span>{error.message}</span>
      </div>
      {error.retryable && (
        <button onClick={onRetry}>
          <RotateCcw size={14} />
          重试
        </button>
      )}
      <details>
        <summary>技术信息</summary>
        <code>{error.code}</code>
      </details>
    </div>
  );
}

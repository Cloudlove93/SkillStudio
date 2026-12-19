import { useMemo, useState, type ReactNode } from 'react';
import type {
  GuidedCreationDocument,
  GuidedCreationSessionDetail,
  GuidedCreationStage,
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
  deriveGuidedCreationProgress,
  GUIDED_CREATION_STEP_DEFINITIONS,
} from './guided-creation-progress';
import {
  GuidedAssistantMessage,
  GuidedConfirmationFrame,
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
    resultScrollKey?: string;
  };
};

const phaseSteps = [
  { key: 'generating', label: '生成 Skill 文件' },
  { key: 'validating', label: '检查结构与内容' },
  { key: 'saving', label: '保存 Skill v1' },
];

const guidedStageLabels: Record<GuidedCreationStage, string> = {
  positioning: '明确对象与目标',
  scenario_input: '还原使用场景',
  expected_result: '说清理想结果',
  working_method: '提炼你的做法',
  evidence_scope: '确定参考依据',
  boundaries_completion: '补充边界与完成标准',
};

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
  const guidedStage =
    props.session &&
    props.session.flow_version === 2 &&
    props.session.status === 'collecting'
      ? props.session.next_stage
      : null;
  const educationProgress =
    props.session &&
    (props.session.flow_version >= 3 || Boolean(props.session.education_draft))
      ? deriveGuidedCreationProgress(props.session, adaptive?.focusDimension)
      : null;
  const guidedStageProgress =
    guidedStage && props.session
      ? {
          completed: props.session.confirmed_stages.length,
          total: 6,
          currentLabel: guidedStageLabels[guidedStage],
        }
      : null;

  const send = () => {
    const value = input.trim();
    if (!canSend || props.busy) return;
    if (!adaptive) setInput('');
    props.onSend(value);
  };

  if (isFinalizing) {
    return (
      <main className="skill-center skill-generation-view">
        <div className="skill-generation-card skill-view-enter">
          <div className="skill-generation-symbol">
            <Sparkles size={24} />
          </div>
          <span className="skill-eyebrow">正在创建</span>
          <h1>正在把确认内容生成 Skill</h1>
          <p>生成过程中可以切换到其他草稿，任务会继续在后台完成。</p>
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
        </div>
      </main>
    );
  }

  if (isConfirmation && !adaptive && !showConversation) {
    return (
      <GuidedConfirmationFrame
        onBack={() => setShowConversation(true)}
        subtitle="确认后会创建 Skill v1，当前对话和草案都会继续保留。"
      >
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
        <div className="skill-confirm-actions">
          <button
            className="skill-secondary-button"
            onClick={() => setShowConversation(true)}
          >
            继续修改
          </button>
          <button
            className="skill-primary-button"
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
      </GuidedConfirmationFrame>
    );
  }

  return (
    <GuidedConversationFrame
      turns={conversationTurns}
      scrollKey={conversationScrollKey}
      sessionId={props.session?.id}
      hasConversation={hasConversation}
      busy={props.busy}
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
        (!adaptive || (adaptive.canSummarize && !adaptive.hasPreview))
          ? () => {
              setShowConversation(false);
              props.onSummarize();
            }
          : undefined
      }
      conversationStatus={
        !adaptive &&
        isConfirmation && (
          <div className="skill-conversation-status">
            <span>需求已经整理完成</span>
            <button
              className="skill-secondary-button"
              onClick={() => setShowConversation(false)}
            >
              查看确认页
            </button>
          </div>
        )
      }
      error={
        props.error && (
          <InlineError error={props.error} onRetry={props.onRetry} />
        )
      }
      composerLead={
        <>
          {educationProgress ? (
            <div className="skill-guided-progress" aria-label="共创进度">
              <span>共创进度</span>
              <strong>
                已完成 {educationProgress.completedStepCount}/
                {educationProgress.totalStepCount}
              </strong>
              <small>
                {educationProgress.currentStepLabel
                  ? `当前环节：${educationProgress.currentStepLabel}`
                  : educationProgress.completedStepCount ===
                      educationProgress.totalStepCount
                    ? '全部步骤已完成'
                    : adaptive
                      ? null
                      : '等待确认下一步'}
              </small>
            </div>
          ) : guidedStageProgress ? (
            <div className="skill-guided-progress" aria-label="共创进度">
              <span>共创进度</span>
              <strong>
                已完成 {guidedStageProgress.completed}/
                {guidedStageProgress.total}
              </strong>
              <small>当前：{guidedStageProgress.currentLabel}</small>
            </div>
          ) : null}
          {educationProgress && props.session && (
            <nav
              className={`skill-interview-steps${adaptive ? ' is-adaptive' : ''}`}
              aria-label="Skill 引导阶段"
            >
              {GUIDED_CREATION_STEP_DEFINITIONS.map((step, index) => {
                const progressStep = educationProgress?.steps[index];
                const completed = progressStep?.status === 'completed';
                const active = educationProgress.currentStep === step.key;
                const conflicted = progressStep?.status === 'conflicted';
                return (
                  <span
                    key={step.key}
                    className={`skill-interview-step ${completed ? 'is-complete' : ''} ${active ? 'is-active' : ''} ${conflicted ? 'is-conflicted' : ''}`}
                    aria-current={active ? 'step' : undefined}
                  >
                    <i>{completed ? <Check size={11} /> : index + 1}</i>
                    <em>{step.label}</em>
                  </span>
                );
              })}
            </nav>
          )}
        </>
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
                if (educationProgress && !adaptive) {
                  if (!props.busy) props.onSend(option);
                } else {
                  // Preserve the legacy V1/V2 option behavior: users can
                  // edit a suggested answer before sending it.
                  setInput(option);
                }
              }}
            />
          ))}
          {adaptive && !latestAssistant && adaptive.conversationTools}
          {adaptive?.conversationResult}
          {showPendingMessage && props.pendingMessage && (
            <div
              id={`guided-turn-${props.pendingMessage.clientMessageId}`}
              className="skill-user-message is-pending"
            >
              {props.pendingMessage.content}
            </div>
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

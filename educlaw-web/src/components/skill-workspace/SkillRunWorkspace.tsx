import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ArenaRunSnapshot,
  ArenaThread,
  SkillVersionDetail,
} from '@educlaw/shared';
import {
  AlertTriangle,
  ArrowUp,
  Pencil,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  WandSparkles,
} from 'lucide-react';
import { useSkillRun } from './use-skill-run';
import {
  CHAT_INPUT_MAX_LENGTH,
  inspectClientInputSafety,
} from './input-safety-check';
import type {
  AnswerOptimizationRerunRequest,
  AnswerOptimizationSelection,
} from './answer-optimization-selection';
import { ConversationTurnNavigation } from './ConversationTurnNavigation';
import { collectConversationTurns } from './conversation-turn-navigation';
import { MarkdownContent } from '../lite/lite-rendering';
import { SkillReasoningBlock } from './SkillReasoningBlock';
import { SkillThinkingToggle } from './SkillThinkingToggle';
import {
  readThinkingPreference,
  writeThinkingPreference,
} from './skill-thinking-preference';
import { useConversationAutoScroll } from './use-conversation-auto-scroll';

type Props = {
  token: string;
  packageId: string;
  version: SkillVersionDetail | undefined;
  currentPackageVersionId: string | undefined;
  purpose?: 'run' | 'test';
  showAnswerOptimization?: boolean;
  agentName?: string;
  onCompleted?: () => void;
  onRunStateChange?: (
    running: boolean,
    threadId?: string | null,
    status?: ArenaRunSnapshot['status'],
  ) => void;
  onOptimizeAnswer: (selection: AnswerOptimizationSelection) => void;
  selectedThreadId?: string | null;
  onThreadCreated?: (thread: ArenaThread) => void;
  onThreadUpdated?: (thread: ArenaThread) => void;
  rerunRequest?: AnswerOptimizationRerunRequest | null;
  onRerunHandled?: (requestId: string) => void;
};

function SkillRunActivityStatus({ label }: { label: string }) {
  return (
    <div
      className="skill-run-activity"
      role="status"
      aria-live="polite"
      data-skill-run-activity
    >
      <span>{label}</span>
      <span className="skill-run-activity-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    </div>
  );
}

const STARTER_TASKS = [
  '帮我设计一节 40 分钟的新授课教学流程与重难点突破活动',
  '针对不同基础的学生，生成三层分层练习题与评价标准',
  '帮我把这段教学反思整理为可复用的课堂观察清单',
];

export function SkillRunWorkspace({
  token,
  packageId,
  version,
  currentPackageVersionId,
  purpose = 'run',
  showAnswerOptimization = true,
  agentName,
  onCompleted,
  onRunStateChange,
  onOptimizeAnswer,
  selectedThreadId = null,
  onThreadCreated,
  onThreadUpdated,
  rerunRequest,
  onRerunHandled,
}: Props) {
  const {
    state,
    dispatch,
    historyLoading,
    sendContent,
    stop,
    clearConversation,
    canSend,
  } = useSkillRun({
    token,
    packageId,
    version,
    purpose,
    selectedThreadId,
    onCompleted,
    onRunStateChange,
    onThreadCreated,
    onThreadUpdated,
  });
  const [thinkingPreference, setThinkingPreference] = useState(() =>
    readThinkingPreference(),
  );
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const messageListRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const handledRerunRef = useRef<string | null>(null);
  const packageHeadId = Number(currentPackageVersionId);
  const canOptimize = Number.isSafeInteger(packageHeadId) && packageHeadId > 0;
  const draftSafety = useMemo(
    () => inspectClientInputSafety(state.draft),
    [state.draft],
  );
  const latestUserMessage = useMemo(
    () => [...state.messages].reverse().find((item) => item.role === 'user'),
    [state.messages],
  );
  const conversationRisk = useMemo(
    () =>
      latestUserMessage
        ? inspectClientInputSafety(latestUserMessage.content)
        : null,
    [latestUserMessage],
  );

  useEffect(() => {
    if (!state.busy) {
      setElapsedSeconds(0);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [state.busy]);

  useEffect(() => {
    if (!clearConfirmOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setClearConfirmOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearConfirmOpen]);
  const conversationTurns = useMemo(
    () =>
      collectConversationTurns(
        state.messages.map((message, index) => ({
          id: `${purpose}-${index}`,
          role: message.role,
          content: message.content,
        })),
      ),
    [purpose, state.messages],
  );
  const latestMessage = state.messages.at(-1);
  const conversationScrollKey = [
    selectedThreadId ?? 'new',
    historyLoading ? 'loading' : 'ready',
    state.messages.length,
    latestMessage?.role ?? '',
    latestMessage?.messageId ?? '',
    latestMessage?.content.length ?? 0,
    latestMessage?.content.slice(-32) ?? '',
    state.streaming.length,
    state.streaming.slice(-32),
    state.streamingReasoning.length,
    state.streamingReasoning.slice(-32),
    state.thinkingNotice ?? '',
    state.stopped ? 'stopped' : 'running',
    state.error ?? '',
  ].join('|');
  useConversationAutoScroll(
    messageListRef,
    conversationScrollKey,
    selectedThreadId ?? 'new',
  );

  const send = () => sendContent(state.draft, thinkingPreference);

  const setThinking = (enabled: boolean) => {
    setThinkingPreference(enabled);
    writeThinkingPreference(enabled);
  };

  useEffect(() => {
    if (
      !rerunRequest ||
      rerunRequest.selection.origin !== purpose ||
      rerunRequest.versionNumber !== version?.versionNumber ||
      handledRerunRef.current === rerunRequest.requestId ||
      state.busy ||
      historyLoading ||
      !version ||
      !rerunRequest.selection.question.trim()
    )
      return;
    // Effect replay must cancel admission before it marks a rerun as handled.
    let current = true;
    queueMicrotask(() => {
      if (!current || !canSend()) return;
      handledRerunRef.current = rerunRequest.requestId;
      void sendContent(rerunRequest.selection.question, thinkingPreference);
      onRerunHandled?.(rerunRequest.requestId);
    });
    return () => {
      current = false;
    };
  }, [
    canSend,
    historyLoading,
    purpose,
    rerunRequest,
    onRerunHandled,
    sendContent,
    state.busy,
    thinkingPreference,
    version,
  ]);

  return (
    <div className="skill-flat-conversation skill-run-workspace skill-view-enter">
      <div className="skill-message-scroll-region">
        <ConversationTurnNavigation
          containerRef={messageListRef}
          turns={conversationTurns}
        />
        <div ref={messageListRef} className="skill-flat-messages">
          {historyLoading ? (
            <div className="skill-flat-empty" role="status">
              <Play size={24} />
              <h2>正在加载历史对话</h2>
              <p>正在读取已保存的消息，请稍候。</p>
            </div>
          ) : state.messages.length === 0 &&
            !state.streaming &&
            !state.streamingReasoning ? (
            <div className="skill-flat-empty">
              <Play size={24} />
              <h2>
                {agentName ? `${purpose === 'test' ? '测试' : '开始使用'} ${agentName}` : purpose === 'test' ? '试一试当前 Skill' : '开始使用这个 Skill'}
              </h2>
              <p>
                {purpose === 'test'
                  ? '用真实任务检查回答是否符合你的预期。'
                  : '输入一个教学任务，看看它如何完成。'}
              </p>
              <p className="skill-boundary-hint">
                能力边界：仅围绕当前教学能力与已提供材料辅助生成，不替代医疗、法律、金融或学生心理危机等专业判断；查无依据时将如实说明。
              </p>
              <div className="skill-starter-chips" aria-label="示例任务">
                {STARTER_TASKS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    className="skill-starter-chip"
                    onClick={() => {
                      dispatch({ type: 'draft', value: sample });
                      composerRef.current?.focus();
                    }}
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            state.messages.map((message, index) =>
              message.role === 'user' ? (
                <div
                  id={`guided-turn-${purpose}-${index}`}
                  className="skill-user-message-row"
                  key={`${message.role}-${index}`}
                >
                  <div className="skill-user-message">{message.content}</div>
                  {!state.busy ? (
                    <button
                      type="button"
                      className="skill-message-edit-button"
                      title="载入输入框重新编辑"
                      aria-label="重新编辑此条消息"
                      onClick={() => {
                        dispatch({ type: 'draft', value: message.content });
                        composerRef.current?.focus();
                      }}
                    >
                      <Pencil size={12} aria-hidden="true" />
                      <span>编辑</span>
                    </button>
                  ) : null}
                </div>
              ) : (
                <div
                  className="skill-assistant-block"
                  key={`${message.role}-${index}`}
                >
                  <div className="skill-assistant-avatar">
                    <Sparkles size={14} />
                  </div>
                  <div className="skill-assistant-response">
                    {message.reasoningContent ? (
                      <SkillReasoningBlock
                        text={message.reasoningContent}
                        streaming={false}
                      />
                    ) : null}
                    <div className="skill-assistant-message">
                      <MarkdownContent content={message.content} />
                    </div>
                    <div className="skill-answer-tools">
                      {message.messageId && showAnswerOptimization ? (
                        <span>
                          由 v
                          {message.skillVersionNumber ??
                            version?.versionNumber ??
                            '-'}{' '}
                          生成
                        </span>
                      ) : null}
                      {!state.busy && index === state.messages.length - 1 ? (
                        <button
                          type="button"
                          onClick={() => {
                            const question = [...state.messages.slice(0, index)]
                              .reverse()
                              .find((item) => item.role === 'user');
                            if (question) {
                              void sendContent(
                                question.content,
                                thinkingPreference,
                              );
                            }
                          }}
                        >
                          <RotateCcw size={13} aria-hidden="true" />
                          重新生成
                        </button>
                      ) : null}
                      {message.messageId && showAnswerOptimization && (
                        <button
                          type="button"
                          disabled={!canOptimize}
                          onClick={() => {
                            const question = [...state.messages.slice(0, index)]
                              .reverse()
                              .find((item) => item.role === 'user');
                            if (
                              !message.questionMessageId ||
                              !message.threadId ||
                              !version ||
                              !canOptimize ||
                              !question
                            )
                              return;
                            onOptimizeAnswer({
                              origin: purpose,
                              packageId: Number(packageId),
                              threadId: message.threadId,
                              questionMessageId: message.questionMessageId,
                              enhancedAnswerMessageId:
                                message.enhancedAnswerMessageId!,
                              baselineAnswerMessageId:
                                message.baselineAnswerMessageId ?? null,
                              answerMessageId: message.messageId!,
                              answerSide: 'enhanced',
                              answerVersionNumber:
                                message.skillVersionNumber ??
                                version.versionNumber,
                              currentPackageVersionId: packageHeadId,
                              question: question.content,
                              answer: message.content,
                              feedback: '',
                            });
                          }}
                        >
                          <WandSparkles size={13} />
                          改进这条回答
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ),
            )
          )}
          {(state.busy || state.streaming || state.streamingReasoning) && (
            <div className="skill-assistant-block">
              <div className="skill-assistant-avatar">
                <Sparkles size={14} />
              </div>
              <div className="skill-assistant-response">
                <SkillReasoningBlock
                  text={state.streamingReasoning}
                  streaming={state.busy}
                  expandedByDefault={state.stopped}
                />
                {state.streaming ? (
                  <div className="skill-assistant-message">
                    <MarkdownContent content={state.streaming} />
                  </div>
                ) : null}
                {state.busy &&
                (!state.streamingReasoning || state.streaming) ? (
                  <SkillRunActivityStatus
                    label={
                      elapsedSeconds >= 5
                        ? `${state.streaming ? '正在生成' : '正在思考'}（已等待 ${elapsedSeconds} 秒，可随时点击停止）`
                        : state.streaming
                          ? '正在生成…'
                          : '正在思考…'
                    }
                  />
                ) : null}
              </div>
            </div>
          )}
          {conversationRisk && conversationRisk.riskLevel !== 'none' && conversationRisk.riskNotice ? (
            <div
              className={`skill-risk-banner is-${conversationRisk.riskLevel}`}
              role="status"
            >
              <AlertTriangle size={15} aria-hidden="true" />
              <span>{conversationRisk.riskNotice}</span>
            </div>
          ) : null}
          {state.thinkingNotice && state.thinkingSupported !== false ? (
            <div className="skill-thinking-notice" role="status">
              {state.thinkingNotice}
            </div>
          ) : null}
          {state.stopped ? (
            <div className="skill-thinking-notice" role="status">
              已停止生成，已收到的内容会保留在当前页面
            </div>
          ) : null}
          {state.blocked ? (
            <div className="skill-run-blocked" role="status">
              <div className="skill-run-blocked-head">
                <ShieldAlert size={16} aria-hidden="true" />
                <strong>内容安全拦截</strong>
              </div>
              <p>{state.blocked.reason}</p>
              {state.blocked.suggestion ? (
                <p className="skill-run-blocked-suggestion">
                  建议：{state.blocked.suggestion}
                </p>
              ) : null}
            </div>
          ) : null}
          {state.error && (
            <div className="skill-run-error" role="alert">
              <span>{state.error}</span>
              {state.lastFailedContent && !state.busy ? (
                <button
                  type="button"
                  className="skill-run-retry-button"
                  onClick={() =>
                    void sendContent(
                      state.lastFailedContent!,
                      thinkingPreference,
                    )
                  }
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  重试
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>
      <div className="skill-test-composer">
        {draftSafety.piiNotice ? (
          <div className="skill-input-safety-hint is-pii" role="status">
            <ShieldAlert size={14} aria-hidden="true" />
            <span>{draftSafety.piiNotice}</span>
          </div>
        ) : null}
        {draftSafety.riskNotice ? (
          <div
            className={`skill-input-safety-hint is-${draftSafety.riskLevel}`}
            role="status"
          >
            <AlertTriangle size={14} aria-hidden="true" />
            <span>{draftSafety.riskNotice}</span>
          </div>
        ) : null}
        <div className="skill-composer-input-row">
          <textarea
            ref={composerRef}
            aria-label={
              purpose === 'test'
                ? '输入测试任务'
                : agentName ? '输入教学任务' : '输入 Skill 使用任务'
            }
            maxLength={CHAT_INPUT_MAX_LENGTH}
            value={state.draft}
            onChange={(event) =>
              dispatch({ type: 'draft', value: event.target.value })
            }
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                !state.busy &&
                !historyLoading
              ) {
                event.preventDefault();
                void send();
              }
            }}
            placeholder={
              purpose === 'test'
                ? '输入测试任务…'
                : agentName ? '输入教学任务…' : '输入任务，立即使用这个 Skill…'
            }
            disabled={historyLoading}
          />
          {state.busy ? (
            <button
              type="button"
              className="skill-composer-stop"
              aria-label="停止生成"
              title="停止生成"
              onClick={() => void stop()}
            >
              <Square size={13} fill="currentColor" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              aria-label="发送任务"
              title="发送任务"
              onClick={() => void send()}
              disabled={historyLoading || !state.draft.trim() || !version}
            >
              <ArrowUp size={15} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="skill-composer-helper-row">
          <div className="skill-composer-helper-left">
            <SkillThinkingToggle
              enabled={thinkingPreference}
              disabled={state.busy}
              supported={state.thinkingSupported}
              onChange={setThinking}
            />
            {state.messages.length > 0 && !state.busy ? (
              <button
                type="button"
                className="skill-clear-chat-button"
                onClick={() => setClearConfirmOpen(true)}
                title="清空当前对话并开启新会话"
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>清空对话</span>
              </button>
            ) : null}
          </div>
          <div className="skill-composer-helper-right">
            {state.draft.length >= CHAT_INPUT_MAX_LENGTH * 0.85 ? (
              <span className="skill-composer-char-count" role="status">
                {state.draft.length}/{CHAT_INPUT_MAX_LENGTH}
              </span>
            ) : null}
            <span className="skill-composer-shortcut">
              Enter 发送 · Shift + Enter 换行
            </span>
          </div>
        </div>
        <p className="skill-composer-disclaimer">
          AI 生成内容仅供参考，请结合教学专业判断核实；输入仅用于当前教学辅助，手机号/身份证号将自动脱敏保护。
        </p>
      </div>
      {clearConfirmOpen ? (
        <div
          className="skill-dialog-backdrop"
          onClick={() => setClearConfirmOpen(false)}
        >
          <div
            className="skill-dialog-card"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="clear-chat-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="clear-chat-dialog-title">清空当前对话？</h3>
            <p>
              当前画面将重置为空白对话以便重新开始，已保存的历史会话仍可在侧栏查看。
            </p>
            <div className="skill-dialog-actions">
              <button
                type="button"
                onClick={() => setClearConfirmOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="is-destructive"
                onClick={() => {
                  setClearConfirmOpen(false);
                  clearConversation();
                }}
              >
                确认清空
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

import { useRef, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  FileText,
  Loader2,
  Paperclip,
  Sparkles,
  X,
} from 'lucide-react';
import { ConversationTurnNavigation } from './ConversationTurnNavigation';
import type { collectConversationTurns } from './conversation-turn-navigation';
import { useConversationAutoScroll } from './use-conversation-auto-scroll';

type Props = {
  turns: ReturnType<typeof collectConversationTurns>;
  scrollKey: string;
  sessionId?: string;
  hasConversation: boolean;
  busy: boolean;
  input: string;
  inputLocked?: boolean;
  placeholder: string;
  documents: readonly { name: string }[];
  onInput: (value: string) => void;
  onSend: () => void;
  canSend: boolean;
  onFiles?: (files: FileList) => void;
  onRemoveDocument?: (index: number) => void;
  onSummarize?: () => void;
  fileTypes?: string;
  conversationStatus?: ReactNode;
  composerLead?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
};

export function GuidedConversationFrame({
  turns,
  scrollKey,
  sessionId,
  hasConversation,
  busy,
  input,
  inputLocked,
  placeholder,
  documents,
  onInput,
  onSend,
  canSend,
  onFiles,
  onRemoveDocument,
  onSummarize,
  fileTypes = '.txt,.md,.docx,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  conversationStatus,
  composerLead,
  error,
  children,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  useConversationAutoScroll(messageListRef, scrollKey, sessionId);

  return (
    <main className="skill-center">
      <div
        className="skill-conversation-shell skill-view-enter"
        onDragOver={(event) => {
          if (onFiles) event.preventDefault();
        }}
        onDrop={(event) => {
          if (!onFiles) return;
          event.preventDefault();
          if (event.dataTransfer.files.length)
            onFiles(event.dataTransfer.files);
        }}
      >
        {conversationStatus}
        <div className="skill-message-scroll-region">
          <ConversationTurnNavigation
            containerRef={messageListRef}
            turns={turns}
          />
          <div
            ref={messageListRef}
            className={`skill-message-list ${hasConversation ? '' : 'is-empty'}`}
          >
            {children}
            {busy && (
              <div
                className="skill-assistant-message is-thinking"
                role="status"
                aria-label="正在整理"
              >
                <span />
                <span />
                <span />
              </div>
            )}
          </div>
        </div>
        {error}
        <div className="skill-composer-wrap">
          {composerLead}
          {documents.length > 0 && (
            <div className="skill-document-row">
              {documents.map((document, index) => (
                <span key={`${document.name}-${index}`}>
                  <FileText size={13} />
                  {document.name}
                  {onRemoveDocument && (
                    <button
                      type="button"
                      onClick={() => onRemoveDocument(index)}
                      aria-label={`移除 ${document.name}`}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
          <div className="skill-composer">
            <textarea
              aria-label="共创建议与补充说明"
              name="guided-skill-message"
              autoComplete="off"
              value={input}
              readOnly={inputLocked}
              onChange={(event) => onInput(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  if (canSend && !busy) onSend();
                }
              }}
              placeholder={placeholder}
              rows={2}
            />
            <div className="skill-composer-actions">
              <input
                ref={fileInputRef}
                name="guided-skill-materials"
                hidden
                type="file"
                multiple
                accept={fileTypes}
                onChange={(event) => {
                  if (event.target.files?.length) onFiles?.(event.target.files);
                  event.target.value = '';
                }}
              />
              {onFiles && (
                <button
                  className="skill-material-icon-button"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="添加教学材料"
                  aria-label="添加教学材料"
                >
                  <Paperclip size={16} aria-hidden="true" />
                </button>
              )}
              <span>Enter 发送 · Shift + Enter 换行</span>
              {onSummarize && (
                <button
                  type="button"
                  className="skill-summarize-button"
                  onClick={onSummarize}
                  disabled={busy}
                  title="我已经说得差不多了，先整理成方案"
                  aria-label="整理总结并确认"
                >
                  整理总结
                </button>
              )}
              <button
                type="button"
                className="skill-send-button"
                onClick={onSend}
                disabled={!canSend || busy}
                aria-label="发送共创消息"
              >
                {busy ? (
                  <Loader2 size={16} className="spin" aria-hidden="true" />
                ) : (
                  <ArrowUp size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

export function GuidedAssistantMessage({
  children,
  followup,
}: {
  children: ReactNode;
  followup?: ReactNode;
}) {
  return (
    <div className="skill-assistant-block">
      <div className="skill-assistant-avatar">
        <Sparkles size={14} aria-hidden="true" />
      </div>
      <div>
        <div className="skill-assistant-message">{children}</div>
        {followup}
      </div>
    </div>
  );
}

export function GuidedConfirmationFrame({
  onBack,
  subtitle,
  adaptiveReview = false,
  previewName,
  footer,
  children,
}: {
  onBack: () => void;
  subtitle?: string;
  adaptiveReview?: boolean;
  previewName?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const page = (
    <div className="skill-confirmation-page skill-view-enter">
      <button className="skill-text-button" type="button" onClick={onBack}>
        <ArrowLeft size={15} aria-hidden="true" />
        返回对话补充
      </button>
      <span className="skill-eyebrow">
        {previewName ? 'Skill 预览' : '生成前确认'}
      </span>
      <h1>{previewName ?? '确认这个 Skill 的工作方式'}</h1>
      {subtitle && <p className="skill-page-subtitle">{subtitle}</p>}
      {children}
    </div>
  );
  return (
    <main
      className={`skill-center skill-confirmation-view${adaptiveReview ? ' is-adaptive-review' : ''}`}
    >
      {adaptiveReview ? (
        <>
          <div
            className="adaptive-review-scroll"
            key={previewName ? 'preview' : 'checklist'}
          >
            {page}
          </div>
          {footer && (
            <footer className="adaptive-review-footer">{footer}</footer>
          )}
        </>
      ) : (
        page
      )}
    </main>
  );
}

import { useCallback, useRef, useState, type DragEvent } from 'react';
import type { GuidedCreationDocument } from '@educlaw/shared';
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  BrainCircuit,
  Waypoints,
  Files,
  Network,
  ListChecks,
  CircleHelp,
  FileText,
  FileUp,
  Plus,
  X,
} from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Popover as PopoverPrimitive,
  Slider as SliderPrimitive,
} from 'radix-ui';
import { GuidanceHint } from './GuidanceHint';
import { isGuidanceHintSuppressed } from './guidance-hint-preferences';

type SkillCreationHomeProps = {
  documents: GuidedCreationDocument[];
  busy: boolean;
  onSend: (content: string) => void;
  onFiles: (files: FileList) => void;
  onRemoveDocument: (index: number) => void;
  onOpenMultimodal: () => void;
  onOpenManual: () => void;
  onOpenDocument?: () => void;
  onOpenImport?: () => void;
  onOpenRepository: () => void;
};

const GUIDANCE_LEVELS = [
  {
    phase: '认知态',
    source: '头脑',
    method: '对话萃取',
    icon: BrainCircuit,
    description: '从对话中梳理经验与判断',
    hintTitle: '写下你的方法或经验',
    hintDescription:
      '在输入框写下你想做成 Skill 的方法或经验，再点击发送，开始对话梳理。',
    action: 'chat',
    actionLabel: '进入对话',
  },
  {
    phase: '行为态',
    source: '实践',
    method: '行为归纳',
    icon: Waypoints,
    description: '从真实操作中归纳方法',
    hintTitle: '从实录中归纳经验',
    hintDescription: '目前支持上传音频或视频实录，提炼其中的操作和教学经验。',
    action: 'multimodal',
    actionLabel: '打开实录蒸馏',
  },
  {
    phase: '文本态',
    source: '文档',
    method: '材料提炼',
    icon: Files,
    description: '从已有材料中提炼流程',
    hintTitle: '添加你的参考材料',
    hintDescription:
      '点击「＋」上传教案、笔记或其他文档，再告诉我你希望生成什么 Skill。',
    action: 'document',
    actionLabel: '打开文档生成',
  },
  {
    phase: '结构态',
    source: 'Skill',
    method: '结构搭建',
    icon: Network,
    description: '填写目标、输入输出和执行步骤',
    hintTitle: '直接搭建 Skill 结构',
    hintDescription:
      '在结构视图中填写目标、输入输出和执行步骤，逐步补全你的 Skill。',
    action: 'manual',
    actionLabel: '打开结构视图',
  },
  {
    phase: '规格态',
    source: '已有 Skill',
    method: '修改复用',
    icon: ListChecks,
    description: '从已有 Skill 调整到新需求',
    hintTitle: '从已有 Skill 开始',
    hintDescription:
      '选择仓库中的 Skill，或导入 Skill ZIP，再说明你希望调整的内容。',
    action: 'repository',
    actionLabel: '选择已有 Skill',
  },
] as const;

export function SkillCreationHome({
  documents,
  busy,
  onSend,
  onFiles,
  onRemoveDocument,
  onOpenMultimodal,
  onOpenManual,
  onOpenDocument,
  onOpenImport,
  onOpenRepository,
}: SkillCreationHomeProps) {
  const [input, setInput] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [levelIndex, setLevelIndex] = useState(0);
  const [guidanceOpen, setGuidanceOpen] = useState(false);
  const [animateGuidanceSelection, setAnimateGuidanceSelection] =
    useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const guidanceThumbRef = useRef<HTMLSpanElement>(null);
  const guidanceTriggerRef = useRef<HTMLButtonElement>(null);
  const attachmentRef = useRef<HTMLButtonElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const helpRef = useRef<HTMLButtonElement>(null);
  const hintCardRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const keyboardSelectionPending = useRef(false);
  const skipPopoverFocus = useRef(false);
  const [hintIndex, setHintIndex] = useState<number | null>(null);

  const level = GUIDANCE_LEVELS[levelIndex];

  const closeHint = useCallback((restoreFocus: boolean) => {
    setHintIndex(null);
    if (restoreFocus) returnFocusRef.current?.focus({ preventScroll: true });
  }, []);

  const selectGuidance = (index: number, manual = false) => {
    setLevelIndex(index);
    setGuidanceOpen(false);
    keyboardSelectionPending.current = false;
    if (index === 0 && !manual) {
      skipPopoverFocus.current = guidanceOpen;
      textareaRef.current?.focus({ preventScroll: true });
    }
    if (!manual && isGuidanceHintSuppressed(GUIDANCE_LEVELS[index].phase))
      return;
    returnFocusRef.current = manual
      ? helpRef.current
      : index === 0
        ? textareaRef.current
        : guidanceTriggerRef.current;
    skipPopoverFocus.current = guidanceOpen;
    setHintIndex(index);
  };

  const runLevelAction = () => {
    if (level.action === 'chat') {
      textareaRef.current?.focus();
      return;
    }
    if (level.action === 'multimodal') {
      onOpenMultimodal();
      return;
    }
    if (level.action === 'document') {
      onOpenDocument?.();
      return;
    }
    if (level.action === 'repository') {
      onOpenRepository();
      return;
    }
    onOpenManual();
  };

  const send = () => {
    const value = input.trim();
    if (!value || busy) return;
    setInput('');
    onSend(value);
  };

  const acceptFiles = (files: FileList) => {
    if (!files.length) return;
    onFiles(files);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    acceptFiles(event.dataTransfer.files);
  };

  return (
    <main className="skill-creation-home skill-view-enter">
      <div className="skill-creation-home-content">
        <h1>
          想把哪段<span>教学经验</span>，蒸馏成可复用的 Skill？
        </h1>

        <div className="skill-home-composer-zone">
          <div
            className={`skill-home-composer ${dragActive ? 'is-dragging' : ''}`}
            onDragEnter={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                setDragActive(false);
              }
            }}
            onDrop={handleDrop}
          >
            <input
              ref={fileInputRef}
              hidden
              multiple
              type="file"
              accept=".txt,.md,.docx,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(event) => {
                if (event.target.files) acceptFiles(event.target.files);
                event.target.value = '';
              }}
            />
            <button
              ref={attachmentRef}
              type="button"
              className="skill-home-attach"
              onClick={() => {
                closeHint(false);
                fileInputRef.current?.click();
              }}
              aria-label="添加教案或课例文档"
              title="添加教案或课例文档"
            >
              <Plus size={22} aria-hidden="true" />
            </button>
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              name="skill-creation-home-message"
              aria-label="描述你的教学经验"
              autoComplete="off"
              placeholder="描述你的教学经验，或直接拖入教案、课例文档……"
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  send();
                }
              }}
            />
            <button
              type="button"
              className="skill-home-send"
              onClick={send}
              disabled={busy || !input.trim()}
              aria-label="开始对话共创"
              title="开始对话共创"
            >
              <ArrowUp size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>

          {documents.length > 0 ? (
            <div className="skill-home-documents" aria-label="已添加的教学材料">
              {documents.map((document, index) => (
                <span key={`${document.name}-${index}`}>
                  <FileText size={13} aria-hidden="true" />
                  <b>{document.name}</b>
                  <button
                    type="button"
                    onClick={() => onRemoveDocument(index)}
                    aria-label={`移除 ${document.name}`}
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}

          <Popover
            open={guidanceOpen}
            onOpenChange={(open) => {
              if (!open && keyboardSelectionPending.current) {
                selectGuidance(levelIndex);
                return;
              }
              setGuidanceOpen(open);
              keyboardSelectionPending.current = false;
              if (open) {
                setAnimateGuidanceSelection(false);
                closeHint(false);
              }
            }}
          >
            <PopoverPrimitive.Anchor asChild>
              <div className="skill-home-composer-meta">
                <div className="skill-home-guidance-row">
                  <PopoverTrigger asChild>
                    <button
                      ref={guidanceTriggerRef}
                      type="button"
                      className="skill-home-guidance-trigger"
                      aria-label="选择引导方式"
                    >
                      <span>引导方式</span>
                      <span className="skill-home-guidance-trigger-value">
                        {level.phase}
                      </span>
                      <ChevronDown size={13} aria-hidden="true" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="center"
                    sideOffset={9}
                    updatePositionStrategy="always"
                    collisionPadding={16}
                    className="skill-home-guidance-popover"
                    aria-label="选择引导方式"
                    onEscapeKeyDown={() => {
                      keyboardSelectionPending.current = false;
                    }}
                    onCloseAutoFocus={(event) => {
                      if (skipPopoverFocus.current) {
                        event.preventDefault();
                        if (levelIndex === 0)
                          textareaRef.current?.focus({ preventScroll: true });
                        else
                          hintCardRef.current?.focus({ preventScroll: true });
                      }
                      skipPopoverFocus.current = false;
                    }}
                  >
                    <SliderPrimitive.Root
                      className="skill-home-guidance-card-rail"
                      data-animate={
                        animateGuidanceSelection ? 'true' : undefined
                      }
                      min={0}
                      max={GUIDANCE_LEVELS.length - 1}
                      step={1}
                      value={[levelIndex]}
                      onValueChange={(next) => {
                        setAnimateGuidanceSelection(true);
                        setLevelIndex(next[0] ?? 0);
                      }}
                      onValueCommit={(next) => {
                        if (!keyboardSelectionPending.current)
                          selectGuidance(next[0] ?? 0);
                      }}
                      onPointerDownCapture={() => {
                        keyboardSelectionPending.current = false;
                      }}
                      onKeyDownCapture={(event) => {
                        if (
                          [
                            'ArrowLeft',
                            'ArrowRight',
                            'ArrowUp',
                            'ArrowDown',
                            'Home',
                            'End',
                            'PageUp',
                            'PageDown',
                          ].includes(event.key)
                        ) {
                          keyboardSelectionPending.current = true;
                        } else if (
                          event.key === 'Enter' ||
                          event.key === ' ' ||
                          (event.key === 'Tab' &&
                            keyboardSelectionPending.current)
                        ) {
                          event.preventDefault();
                          selectGuidance(levelIndex);
                        } else if (event.key === 'Escape')
                          keyboardSelectionPending.current = false;
                      }}
                    >
                      <SliderPrimitive.Track className="skill-home-guidance-card-track" />
                      <div className="skill-home-guidance-cards">
                        {GUIDANCE_LEVELS.map((item, index) => (
                          <button
                            key={item.phase}
                            type="button"
                            tabIndex={-1}
                            className="skill-home-guidance-card"
                            data-phase={index}
                            aria-label={`${item.phase} · ${item.source} · ${item.method}`}
                            aria-pressed={index === levelIndex}
                            onPointerDown={(event) => event.stopPropagation()}
                            onClick={() => {
                              selectGuidance(index);
                            }}
                          >
                            <item.icon
                              size={30}
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                            <strong>{item.phase}</strong>
                          </button>
                        ))}
                      </div>
                      <SliderPrimitive.Thumb
                        ref={guidanceThumbRef}
                        className="skill-home-guidance-card-selection"
                        data-phase={levelIndex}
                        aria-label="引导方式"
                        aria-valuetext={`${level.phase} · ${level.method}`}
                        onClick={() => selectGuidance(levelIndex)}
                      >
                        <span className="skill-home-guidance-card-surface" />
                      </SliderPrimitive.Thumb>
                    </SliderPrimitive.Root>
                    <div className="skill-home-guidance-detail">
                      <strong>{level.method}</strong>
                      <span>{level.description}</span>
                    </div>
                  </PopoverContent>
                  <button
                    ref={actionRef}
                    type="button"
                    className="skill-home-guidance-go"
                    aria-label={level.actionLabel}
                    title={level.actionLabel}
                    onClick={() => {
                      closeHint(false);
                      setGuidanceOpen(false);
                      runLevelAction();
                    }}
                  >
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                  <button
                    ref={helpRef}
                    type="button"
                    className="skill-home-guidance-help"
                    aria-label={`查看${level.phase}方式说明`}
                    title="查看方式说明"
                    onClick={() => selectGuidance(levelIndex, true)}
                  >
                    <CircleHelp size={14} aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  className="skill-home-import-link"
                  onClick={() => {
                    closeHint(false);
                    onOpenImport?.();
                  }}
                >
                  <FileUp size={13} aria-hidden="true" />
                  导入 Skill ZIP
                </button>
              </div>
            </PopoverPrimitive.Anchor>
          </Popover>
        </div>
      </div>
      {hintIndex !== null && (
        <GuidanceHint
          key={GUIDANCE_LEVELS[hintIndex].phase}
          phase={GUIDANCE_LEVELS[hintIndex].phase}
          title={GUIDANCE_LEVELS[hintIndex].hintTitle}
          description={GUIDANCE_LEVELS[hintIndex].hintDescription}
          targetRef={
            hintIndex === 0
              ? textareaRef
              : hintIndex === 2
                ? attachmentRef
                : actionRef
          }
          cardRef={hintCardRef}
          focusTarget={hintIndex === 0}
          onClose={closeHint}
        />
      )}
    </main>
  );
}

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import type { GuidedCreationDocument } from '@educlaw/shared';
import {
  ArrowUp,
  FileText,
  FileVideo2,
  MessageCircle,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';

type SkillCreationHomeProps = {
  documents: GuidedCreationDocument[];
  busy: boolean;
  onSend: (content: string) => void;
  onFiles: (files: FileList) => void | Promise<void>;
  onRemoveDocument: (index: number) => void;
  onOpenMultimodal: () => void;
  onOpenManual: () => void;
  onOpenDocument?: (instruction: string) => void;
  onOpenImport?: () => void;
  onOpenRepository: () => void;
  selectedMethodIndex?: number;
  onSelectedMethodChange?: (index: number) => void;
};

type CreationMethod = {
  state: string;
  name: string;
  color: string;
  color2: string;
  description: string;
  placeholder: string;
  guide: {
    target: 'composer' | 'attach' | 'center';
    title: string;
    message: string;
    hint: string;
    action: string;
  };
};

const CREATION_METHODS: CreationMethod[] = [
  {
    state: '认知态 · 头脑',
    name: '对话萃取',
    color: '#7562d8',
    color2: '#9a89ed',
    description: '通过对话追问，把头脑中尚未言说的教学经验逐步萃取出来。',
    placeholder: '请直接说出您的需求，想要做一个什么场景的教育Skill',
    guide: {
      target: 'composer',
      title: '先描述一个教学场景',
      message: '请直接说出您的需求，想要做一个什么场景的教育Skill',
      hint: '点击高亮输入框即可开始描述',
      action: '我知道了',
    },
  },
  {
    state: '行为态 · 实践',
    name: '行为归纳',
    color: '#b97c28',
    color2: '#dda94f',
    description: '从真实行为证据中归纳可复用的方法。',
    placeholder: '完成一次任务后，让系统把过程归纳成可复用的 Skill',
    guide: {
      target: 'composer',
      title: '先完成任务，再归纳方法',
      message:
        '请先执行一遍您的任务，得到满意的结果之后再输入“请将上述生成过程总结归纳成一个Skill”',
      hint: '点击高亮输入框即可开始',
      action: '我知道了',
    },
  },
  {
    state: '多模态 · 文档',
    name: '材料提炼',
    color: '#208b7c',
    color2: '#50b3a2',
    description:
      '上传需要提炼的材料，结合提炼方向，提炼可复用的教学策略与步骤。',
    placeholder: '请键入您的提炼方向，或拖入需要提炼的材料……',
    guide: {
      target: 'attach',
      title: '上传材料，说明提炼方向',
      message: '请上传您需要提炼的材料，并在输入框键入您的提炼方向',
      hint: '点击高亮的 + 可直接上传',
      action: '我知道了',
    },
  },
  {
    state: '结构态 · Skill',
    name: '改编迁移',
    color: '#5c9149',
    color2: '#88b35f',
    description:
      '上传需要改编的 .zip 格式 Skill 压缩包，结合改编需求迁移到新的学科、学段或教学情境。',
    placeholder: '请键入您的改编需求，或上传 .zip 格式的 Skill 压缩包……',
    guide: {
      target: 'attach',
      title: '上传 Skill 包，说明改编需求',
      message:
        '请上传您需要改编的.zip格式的Skill压缩包，并在输入框键入您的改编需求',
      hint: '点击高亮的 + 可直接上传',
      action: '我知道了',
    },
  },
  {
    state: '规格态 · 需求',
    name: '专家编写',
    color: '#1e3a8a',
    color2: '#3b64d8',
    description: '方法已经成型时，跳过对话，直接进入结构视图编写规则与字段。',
    placeholder: '方法已经清晰？直接进入结构视图编写 Skill',
    guide: {
      target: 'center',
      title: '直接进入需求编写',
      message: '您已经非常了解想要创建的Skill内容，进入到需求编写页面',
      hint: '将前往结构视图 · 需求编写页面',
      action: '立即前往',
    },
  },
];

type GuidePosition = {
  spotlight: CSSProperties;
  card: CSSProperties;
  placement: 'above' | 'below' | 'center';
};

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
  selectedMethodIndex,
  onSelectedMethodChange,
}: SkillCreationHomeProps) {
  const [input, setInput] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [internalMethodIndex, setInternalMethodIndex] = useState(0);
  const [guideIndex, setGuideIndex] = useState<number | null>(null);
  const [guidePosition, setGuidePosition] = useState<GuidePosition | null>(
    null,
  );
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const attachmentRef = useRef<HTMLButtonElement>(null);
  const attachmentWrapRef = useRef<HTMLDivElement>(null);
  const guideCardRef = useRef<HTMLElement>(null);
  const methodButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const methodIndex = selectedMethodIndex ?? internalMethodIndex;
  const method = CREATION_METHODS[methodIndex];
  const guideMethod = guideIndex === null ? null : CREATION_METHODS[guideIndex];

  const closeGuide = useCallback(
    (restoreFocus = false) => {
      const closingIndex = guideIndex;
      setGuideIndex(null);
      if (!restoreFocus || closingIndex === null) return;
      const target = CREATION_METHODS[closingIndex]?.guide.target;
      window.requestAnimationFrame(() => {
        if (target === 'attach') attachmentRef.current?.focus();
        else if (target === 'composer') textareaRef.current?.focus();
        else methodButtonRefs.current[closingIndex]?.focus();
      });
    },
    [guideIndex],
  );

  useEffect(() => {
    if (!attachmentMenuOpen) return;
    const closeMenu = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !attachmentWrapRef.current?.contains(event.target)
      ) {
        setAttachmentMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', closeMenu);
    return () => document.removeEventListener('pointerdown', closeMenu);
  }, [attachmentMenuOpen]);

  useEffect(() => {
    if (guideIndex === null || !guideMethod) {
      setGuidePosition(null);
      return;
    }
    let frame = 0;
    const updatePosition = () => {
      if (guideMethod.guide.target === 'center') {
        setGuidePosition({ spotlight: {}, card: {}, placement: 'center' });
        return;
      }
      const target =
        guideMethod.guide.target === 'attach'
          ? attachmentRef.current
          : composerRef.current;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const cardWidth = guideCardRef.current?.offsetWidth || 382;
      const cardHeight = guideCardRef.current?.offsetHeight || 245;
      const pad = 8;
      const gap = 16;
      const maxLeft = Math.max(14, window.innerWidth - cardWidth - 14);
      const left = Math.max(
        14,
        Math.min(maxLeft, rect.left + rect.width / 2 - cardWidth / 2),
      );
      const below = rect.bottom + pad + gap;
      const above = rect.top - pad - gap - cardHeight;
      const fitsBelow = below + cardHeight <= window.innerHeight - 14;
      const top = Math.max(
        14,
        Math.min(
          Math.max(14, window.innerHeight - cardHeight - 14),
          fitsBelow ? below : above,
        ),
      );
      const arrowX = Math.max(
        24,
        Math.min(cardWidth - 24, rect.left + rect.width / 2 - left),
      );
      setGuidePosition({
        spotlight: {
          left: rect.left - pad,
          top: rect.top - pad,
          width: rect.width + pad * 2,
          height: rect.height + pad * 2,
        },
        card: {
          left,
          top,
          '--skill-create-guide-arrow-x': `${arrowX}px`,
        } as CSSProperties,
        placement: fitsBelow ? 'below' : 'above',
      });
    };
    const scheduleUpdate = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(updatePosition);
    };
    scheduleUpdate();
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('scroll', scheduleUpdate, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', scheduleUpdate, true);
    };
  }, [guideIndex, guideMethod]);

  useEffect(() => {
    if (guideIndex === null) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeGuide(true);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [closeGuide, guideIndex]);

  const selectMethod = (index: number, showGuide = true) => {
    setInternalMethodIndex(index);
    onSelectedMethodChange?.(index);
    setAttachmentMenuOpen(false);
    if (showGuide) setGuideIndex(index);
  };

  const acceptFiles = (files: FileList) => {
    if (!files.length) return;
    setAttachmentMenuOpen(false);
    void onFiles(files);
  };

  const openDocumentPicker = () => {
    setAttachmentMenuOpen(false);
    fileInputRef.current?.click();
  };

  const runAttachmentAction = () => {
    if (methodIndex === 1) return onOpenMultimodal();
    if (methodIndex === 2) return openDocumentPicker();
    if (methodIndex === 3) return onOpenImport?.();
    if (methodIndex === 4) return onOpenManual();
    setAttachmentMenuOpen((open) => !open);
  };

  const submit = () => {
    if (busy) return;
    const value = input.trim();
    if (methodIndex === 0) {
      if (value) onSend(value);
      return;
    }
    if (methodIndex === 1) return onOpenMultimodal();
    if (methodIndex === 2) {
      if (documents.length === 0) return;
      onOpenDocument?.(value);
      return;
    }
    if (methodIndex === 3) return onOpenImport?.();
    onOpenManual();
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const files = event.dataTransfer.files;
    if (!files.length) return;
    if (
      Array.from(files).some((file) =>
        /\.(mp4|mov|mkv|avi|mp3|wav|m4a|aac)$/i.test(file.name),
      )
    ) {
      onOpenMultimodal();
      return;
    }
    acceptFiles(files);
  };

  const canSubmit =
    !busy &&
    (methodIndex === 0
      ? Boolean(input.trim())
      : methodIndex === 2
        ? documents.length > 0
        : true);
  const spectrumStyle = {
    '--skill-spectrum-active': method.color,
    '--skill-spectrum-active-2': method.color2,
    '--skill-spectrum-index': methodIndex,
  } as CSSProperties;

  const guide =
    guideMethod && typeof document !== 'undefined'
      ? createPortal(
          <div
            className={`skill-create-guide-layer ${guideMethod.guide.target === 'center' ? 'is-centered' : ''}`}
            style={
              {
                '--skill-create-guide-accent': guideMethod.color,
                '--skill-create-guide-accent-2': guideMethod.color2,
              } as CSSProperties
            }
          >
            <div className="skill-create-guide-blocker" aria-hidden="true" />
            {guideMethod.guide.target !== 'center' ? (
              <button
                type="button"
                className={`skill-create-guide-spotlight ${guideMethod.guide.target === 'attach' ? 'is-circle' : ''}`}
                style={guidePosition?.spotlight}
                aria-label={`前往高亮位置：${guideMethod.name}`}
                onClick={() => {
                  closeGuide(false);
                  if (guideMethod.guide.target === 'attach')
                    runAttachmentAction();
                  else textareaRef.current?.focus();
                }}
              />
            ) : null}
            <section
              ref={guideCardRef}
              role="dialog"
              aria-modal="true"
              aria-label={guideMethod.guide.title}
              className="skill-create-guide-card"
              data-placement={guidePosition?.placement || 'below'}
              style={guidePosition?.card}
            >
              <div className="skill-create-guide-top">
                <span className="skill-create-guide-icon" aria-hidden="true">
                  <Sparkles size={18} />
                </span>
                <span className="skill-create-guide-kicker">
                  {guideMethod.name} · 操作提示
                </span>
                <button
                  type="button"
                  className="skill-create-guide-close"
                  aria-label="关闭操作提示"
                  onClick={() => closeGuide(true)}
                >
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
              <h2>{guideMethod.guide.title}</h2>
              <p>{guideMethod.guide.message}</p>
              <footer>
                <span>{guideMethod.guide.hint}</span>
                <button
                  type="button"
                  className="skill-create-guide-action"
                  onClick={() => {
                    if (guideMethod.guide.target === 'center') {
                      closeGuide(false);
                      onOpenManual();
                    } else closeGuide(true);
                  }}
                >
                  {guideMethod.guide.action}
                  {guideMethod.guide.target === 'center' ? (
                    <span aria-hidden="true">→</span>
                  ) : null}
                </button>
              </footer>
            </section>
          </div>,
          document.body,
        )
      : null;

  return (
    <main
      className="skill-creation-home skill-creation-home-v2 skill-view-enter"
      style={spectrumStyle}
    >
      <div className="skill-creation-home-content">
        <h1>
          想把哪段<span>教学经验</span>，蒸馏成可复用的 Skill？
        </h1>

        <div className="skill-home-composer-zone">
          <div
            ref={composerRef}
            className={`skill-home-composer ${dragActive ? 'is-dragging' : ''}`}
            onDragEnter={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node))
                setDragActive(false);
            }}
            onDrop={handleDrop}
          >
            <input
              ref={fileInputRef}
              hidden
              multiple
              type="file"
              accept=".txt,.md,.docx,.csv,.json,.yaml,.yml,.js,.ts,.py,.html,.css,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(event) => {
                if (event.target.files) acceptFiles(event.target.files);
                event.target.value = '';
              }}
            />
            <div ref={attachmentWrapRef} className="skill-home-attach-wrap">
              <button
                ref={attachmentRef}
                type="button"
                className="skill-home-attach"
                onClick={runAttachmentAction}
                aria-label="添加素材"
                title="添加素材"
                aria-expanded={attachmentMenuOpen}
              >
                <Plus size={22} aria-hidden="true" />
              </button>
              {attachmentMenuOpen ? (
                <div className="skill-home-attach-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={openDocumentPicker}
                  >
                    <FileText size={17} aria-hidden="true" />
                    <span>
                      <b>教案 / 课例 / 反思文档</b>
                      <small>提取方法与步骤，生成候选草案后确认</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAttachmentMenuOpen(false);
                      onOpenMultimodal();
                    }}
                  >
                    <FileVideo2 size={17} aria-hidden="true" />
                    <span>
                      <b>课堂音视频</b>
                      <small>进入实录蒸馏工作台，提炼真实行为经验</small>
                    </span>
                  </button>
                </div>
              ) : null}
            </div>
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              name="skill-creation-home-message"
              aria-label={`${method.name}输入`}
              autoComplete="off"
              placeholder={method.placeholder}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleComposerKeyDown}
            />
            <button
              type="button"
              className="skill-home-send"
              onClick={submit}
              disabled={!canSubmit}
              aria-label={`开始${method.name}`}
              title={`开始${method.name}`}
            >
              <ArrowUp size={18} strokeWidth={2.5} aria-hidden="true" />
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

          <div className="skill-home-composer-sub">
            <button
              type="button"
              className="skill-home-mode-chip"
              onClick={() => setGuideIndex(methodIndex)}
              aria-label={`查看${method.name}操作提示`}
            >
              <MessageCircle size={15} aria-hidden="true" />
              {method.name} · {methodIndex === 0 ? '默认方式' : '已选方式'}
            </button>
            <span>{method.description}</span>
          </div>
        </div>

        <section
          className="skill-home-spectrum"
          style={spectrumStyle}
          aria-label="五种 Skill 创建方式"
        >
          <div className="skill-home-spectrum-scroll">
            <div className="skill-home-spectrum-inner">
              <div className="skill-home-spectrum-axis">
                <span>隐性 · 诱导与归纳</span>
                <span>知识显性化光谱</span>
                <span>显性 · 提炼与加工</span>
              </div>
              <div className="skill-home-spectrum-control">
                <div
                  className="skill-home-spectrum-glider"
                  aria-hidden="true"
                />
                {CREATION_METHODS.map((item, index) => (
                  <button
                    key={item.name}
                    ref={(node) => {
                      methodButtonRefs.current[index] = node;
                    }}
                    type="button"
                    className={`skill-home-spectrum-option ${index === methodIndex ? 'is-active' : ''}`}
                    aria-label={`选择${item.name}`}
                    aria-pressed={index === methodIndex}
                    onClick={() => selectMethod(index)}
                  >
                    <span>{item.state}</span>
                    <b>{item.name}</b>
                  </button>
                ))}
              </div>
              <div className="skill-home-spectrum-range-row">
                <span>头脑</span>
                <input
                  type="range"
                  min={0}
                  max={CREATION_METHODS.length - 1}
                  step={1}
                  value={methodIndex}
                  aria-label="知识显性化光谱：切换 Skill 创建方式"
                  aria-valuetext={`${method.state}，${method.name}`}
                  onChange={(event) =>
                    selectMethod(Number(event.currentTarget.value), false)
                  }
                  onPointerUp={(event) =>
                    selectMethod(Number(event.currentTarget.value), true)
                  }
                  onKeyUp={(event) => {
                    if (
                      ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(
                        event.key,
                      )
                    )
                      setGuideIndex(Number(event.currentTarget.value));
                  }}
                />
                <span>需求</span>
              </div>
            </div>
          </div>
        </section>
      </div>
      {guide}
    </main>
  );
}

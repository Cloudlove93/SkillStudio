import { useRef, useState, type DragEvent } from 'react';
import type { GuidedCreationDocument } from '@educlaw/shared';
import {
  ArrowRight,
  ArrowUp,
  FileText,
  GitBranch,
  MessageCircle,
  PencilLine,
  Plus,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { CHAT_INPUT_MAX_LENGTH } from './input-safety-check';

type SkillCreationHomeProps = {
  documents: GuidedCreationDocument[];
  busy: boolean;
  onSend: (content: string) => void;
  onFiles: (files: FileList) => void;
  onRemoveDocument: (index: number) => void;
  onOpenMultimodal: () => void;
  onOpenManual: () => void;
  onOpenWorkflow: () => void;
};

const HOME_EXAMPLE_PROMPTS = [
  {
    label: '初二物理“浮力”探究课助手',
    prompt: '帮我把初二物理“浮力”探究课沉淀为可复用的教学设计助手',
  },
  {
    label: '语文作文按细则批改 Skill',
    prompt: '把语文作文批改经验做成能按评分细则给修改建议的评阅 Skill',
  },
  {
    label: '小学数学分层作业出题助手',
    prompt: '根据我的小学数学分层作业要求，生成自动出题与讲评助手',
  },
];

export function SkillCreationHome({
  documents,
  busy,
  onSend,
  onFiles,
  onRemoveDocument,
  onOpenMultimodal,
  onOpenManual,
  onOpenWorkflow,
}: SkillCreationHomeProps) {
  const [input, setInput] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
          想把哪段<span>教学经验</span>，变成一位可复用的教学 Agent？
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
              type="button"
              className="skill-home-attach"
              onClick={() => fileInputRef.current?.click()}
              aria-label="添加教案或课例文档"
              title="添加教案或课例文档"
            >
              <Plus size={22} aria-hidden="true" />
            </button>
            <textarea
              rows={1}
              value={input}
              maxLength={CHAT_INPUT_MAX_LENGTH}
              name="skill-creation-home-message"
              aria-label="描述你的教学需求"
              autoComplete="off"
              placeholder="描述你的教学需求，或直接拖入教案、课例文档……"
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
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

          <div className="skill-home-composer-meta">
            <span className="skill-home-mode-chip">
              <MessageCircle size={15} aria-hidden="true" />
              对话共创 · 默认方式
            </span>
            <small>一个对话入口，系统自动匹配提炼路径</small>
          </div>

          <div className="skill-home-examples" aria-label="试试这些教学示例">
            <span className="skill-home-examples-label">试试示例：</span>
            {HOME_EXAMPLE_PROMPTS.map((example) => (
              <button
                key={example.label}
                type="button"
                className="skill-home-example-chip"
                disabled={busy}
                title={example.prompt}
                onClick={() => setInput(example.prompt)}
              >
                <Sparkles size={12} aria-hidden="true" />
                <span>{example.label}</span>
              </button>
            ))}
          </div>

          <p className="skill-home-disclaimer">
            AI 生成内容仅供参考 · 输入仅用于教学辅助，手机号/身份证号/邮箱将自动脱敏保护
          </p>
        </div>

        <section className="skill-home-ways" aria-label="更多触发方式">
          <p className="skill-home-way-label">更多触发方式</p>
          <div className="skill-home-way-grid">
            <button type="button" className="is-video" onClick={onOpenMultimodal}>
              <span className="skill-home-way-icon is-video">
                <Video size={19} aria-hidden="true" />
              </span>
              <span className="skill-home-way-copy">
                <strong>
                  实录蒸馏 <em className="is-violet">专用工作台</em>
                </strong>
                <small>课堂音视频的证据对齐与回放核对，未确认不生成</small>
              </span>
              <ArrowRight className="skill-home-way-arrow" size={15} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="is-document"
              onClick={() => fileInputRef.current?.click()}
            >
              <span className="skill-home-way-icon is-document">
                <FileText size={19} aria-hidden="true" />
              </span>
              <span className="skill-home-way-copy">
                <strong>
                  材料提炼 <em>对话内完成</em>
                </strong>
                <small>教案、课例、反思文档拖入上方对话框即可提炼</small>
              </span>
              <ArrowRight className="skill-home-way-arrow" size={15} aria-hidden="true" />
            </button>

            <button type="button" className="is-manual" onClick={onOpenManual}>
              <span className="skill-home-way-icon is-manual">
                <PencilLine size={19} aria-hidden="true" />
              </span>
              <span className="skill-home-way-copy">
                <strong>
                  结构视图 <em>适合专家</em>
                </strong>
                <small>方法已成型时，跳过对话直接定义草案字段</small>
              </span>
              <ArrowRight className="skill-home-way-arrow" size={15} aria-hidden="true" />
            </button>

            <button type="button" className="is-workflow" onClick={onOpenWorkflow}>
              <span className="skill-home-way-icon is-workflow">
                <GitBranch size={19} aria-hidden="true" />
              </span>
              <span className="skill-home-way-copy">
                <strong>
                  工作流 <em>按需编排</em>
                </strong>
                <small>先创建流程，再按需要添加并绑定 Skill 节点</small>
              </span>
              <ArrowRight className="skill-home-way-arrow" size={15} aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  AdaptiveCreationChange,
  AdaptiveCreationSession,
} from '@educlaw/shared';
import { liteApi } from '../../api/lite-api';
import { readAdaptiveMaterial } from './adaptive-materials';
import './adaptive-creation.css';

type LoadState =
  | { status: 'loading' }
  | { status: 'legacy' }
  | { status: 'error'; message: string }
  | { status: 'ready'; canStart: boolean };

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : '创建请求失败。';

export function AdaptiveSkillCreationEntry({
  token,
  userId,
  legacy,
  onOpenRepository,
}: {
  token: string;
  userId: string;
  legacy: ReactNode;
  onOpenRepository: () => void;
}) {
  const storageKey = `educlaw:adaptive-creation:v1:${userId}`;
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [session, setSession] = useState<AdaptiveCreationSession | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [instruction, setInstruction] = useState('');
  const [materials, setMaterials] = useState<
    Awaited<ReturnType<typeof readAdaptiveMaterial>>[]
  >([]);
  const [edit, setEdit] = useState<string | null>(null);
  const [reviewPending, setReviewPending] = useState(false);
  const [busy, setBusy] = useState<'turn' | 'preview' | 'change' | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const [readingFiles, setReadingFiles] = useState(false);
  const cancellingPreview = useRef(false);

  useEffect(() => {
    let mounted = true;
    const restore = async () => {
      let id: string | null = null;
      try {
        id = localStorage.getItem(storageKey);
      } catch {
        /* Storage can be unavailable. */
      }
      const result = await Promise.allSettled([
        liteApi.adaptiveCreationCapability(token),
        id ? liteApi.adaptiveCreationSession(token, id) : Promise.resolve(null),
      ]);
      if (!mounted) return;
      const [capability, saved] = result;
      if (saved.status === 'fulfilled' && saved.value) {
        setSession(saved.value);
        setLoad({
          status: 'ready',
          canStart:
            capability.status === 'fulfilled' && capability.value.enabled,
        });
        return;
      }
      if (saved.status === 'rejected' && saved.reason?.status !== 404) {
        setLoad({ status: 'error', message: errorText(saved.reason) });
        return;
      }
      if (capability.status === 'rejected') {
        setLoad({ status: 'legacy' });
        return;
      }
      setLoad(
        capability.value.enabled
          ? { status: 'ready', canStart: true }
          : { status: 'legacy' },
      );
    };
    void restore();
    return () => {
      mounted = false;
    };
  }, [token, storageKey, refresh]);

  const recoveringPreviewId =
    busy !== 'preview' && session?.generating ? session.id : null;
  useEffect(() => {
    if (!recoveringPreviewId) return;
    let stopped = false;
    let timer: number;
    const poll = async () => {
      try {
        const next = await liteApi.adaptiveCreationSession(
          token,
          recoveringPreviewId,
        );
        if (stopped) return;
        setSession((current) =>
          current?.id === next.id && current.revision <= next.revision
            ? next
            : current,
        );
        if (!next.generating) return;
      } catch {
        /* Retry the status read while the preview is active. */
      }
      if (!stopped) timer = window.setTimeout(poll, 1000);
    };
    timer = window.setTimeout(poll, 1000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [token, recoveringPreviewId]);

  function remember(next: AdaptiveCreationSession) {
    setSession((current) =>
      current?.id === next.id && current.revision > next.revision
        ? current
        : next,
    );
    try {
      localStorage.setItem(storageKey, next.id);
    } catch {
      /* The current session remains usable. */
    }
  }

  async function apply(
    operation: () => Promise<void>,
    phase: NonNullable<typeof busy>,
  ) {
    setBusy(phase);
    setError('');
    try {
      await operation();
    } catch (failure) {
      if (phase !== 'preview' || !cancellingPreview.current)
        setError(errorText(failure));
      if (session) {
        // A conflicting update may have completed in another tab or while cancelling.
        try {
          remember(await liteApi.adaptiveCreationSession(token, session.id));
        } catch {
          /* Keep the current draft visible. */
        }
      }
    } finally {
      setBusy(null);
    }
  }

  function sendTurn() {
    void apply(async () => {
      const current = session ?? (await liteApi.startAdaptiveCreation(token));
      remember(current);
      remember(
        await liteApi.changeAdaptiveCreation(token, current.id, {
          type: 'turn',
          revision: current.revision,
          instruction,
          materials: materials.flatMap((item) => item.evidence),
        }),
      );
      setInstruction('');
      setMaterials([]);
      setReviewPending(false);
    }, 'turn');
  }

  function change(command: AdaptiveCreationChange, onSuccess?: () => void) {
    if (!session) return;
    if (command.type === 'preview') cancellingPreview.current = false;
    void apply(
      async () => {
        remember(
          await liteApi.changeAdaptiveCreation(token, session.id, command),
        );
        onSuccess?.();
      },
      command.type === 'preview' ? 'preview' : 'change',
    );
  }

  async function readFiles(files: File[]) {
    setReadingFiles(true);
    setError('');
    try {
      const results = await Promise.allSettled(files.map(readAdaptiveMaterial));
      const next = results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : [],
      );
      setMaterials((current) => [...current, ...next]);
      const failures = results
        .map((result, index) =>
          result.status === 'rejected'
            ? `${files[index].name}：${errorText(result.reason)}`
            : '',
        )
        .filter(Boolean);
      if (failures.length) setError(failures.join('。'));
    } finally {
      setReadingFiles(false);
    }
  }

  async function cancelPreview() {
    if (!session) return;
    setCancelling(true);
    cancellingPreview.current = true;
    try {
      remember(
        await liteApi.changeAdaptiveCreation(token, session.id, {
          type: 'cancelPreview',
          revision: session.revision,
        }),
      );
    } catch (failure) {
      cancellingPreview.current = false;
      setError(errorText(failure));
    } finally {
      setCancelling(false);
    }
  }

  if (load.status === 'legacy') return legacy;
  if (load.status === 'loading')
    return (
      <div className="skill-workspace-loading" role="status">
        正在打开创建工作区
      </div>
    );
  if (load.status === 'error') {
    return (
      <div className="adaptive-creation">
        <p role="alert">{load.message}</p>
        <button
          type="button"
          onClick={() => {
            setLoad({ status: 'loading' });
            setRefresh((value) => value + 1);
          }}
        >
          重试
        </button>
      </div>
    );
  }

  const pending =
    session?.candidates.filter(({ status }) => status === 'pending').length ??
    0;
  const needsReview = pending > 0 || Boolean(session?.analysisPending);
  const preview = session?.preview;
  const generating = Boolean(session?.generating || busy === 'preview');
  const locked = Boolean(busy || generating || cancelling);
  const canSend = Boolean(instruction.trim() || materials.length);
  const saved = session?.saved;

  function previewDraft() {
    if (!session) return;
    if (needsReview && !reviewPending) {
      setReviewPending(true);
      return;
    }
    change(
      {
        type: 'preview',
        revision: session.revision,
        allowPending: reviewPending,
      },
      () => {
        setEdit(null);
        setReviewPending(false);
      },
    );
  }

  return (
    <section
      className="adaptive-creation"
      aria-labelledby="adaptive-creation-title"
    >
      <header>
        <h1 id="adaptive-creation-title">创建 Skill</h1>
        {session?.goal && (
          <p className="adaptive-creation-goal">{session.goal}</p>
        )}
      </header>
      {error && (
        <p className="adaptive-creation-error" role="alert">
          {error}
        </p>
      )}
      {saved ? (
        <section className="adaptive-creation-card" aria-label="保存结果">
          <h2>已保存为正式版本</h2>
          <p>
            {preview?.name} · 版本 {saved.skillVersionId}
          </p>
          <div className="adaptive-creation-actions">
            <button
              type="button"
              className="adaptive-creation-primary"
              onClick={onOpenRepository}
            >
              打开 Skill 库
            </button>
            {load.canStart && (
              <button
                type="button"
                disabled={locked}
                onClick={() =>
                  void apply(async () => {
                    remember(await liteApi.startAdaptiveCreation(token));
                    setEdit(null);
                    setReviewPending(false);
                  }, 'change')
                }
              >
                创建另一个 Skill
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          <form
            className="adaptive-creation-card"
            onSubmit={(event) => {
              event.preventDefault();
              sendTurn();
            }}
          >
            <label htmlFor="adaptive-instruction">
              {session?.goal
                ? '补充说明或纠正做法'
                : '描述你想创建的教学 Skill'}
            </label>
            <textarea
              id="adaptive-instruction"
              rows={4}
              value={instruction}
              disabled={locked}
              placeholder={
                session?.goal
                  ? '例如：学生漏写单位时，先请学生补上。'
                  : '例如：帮我创建课堂反馈 Skill，根据评分表给学生一条改进建议。'
              }
              onChange={(event) => setInstruction(event.target.value)}
            />
            <label className="adaptive-creation-file">
              添加文字材料（Word、TXT、Markdown、CSV）
              <input
                type="file"
                multiple
                accept=".docx,.txt,.md,.csv"
                disabled={locked || readingFiles}
                onChange={(event) => {
                  const files = Array.from(event.currentTarget.files ?? []);
                  event.currentTarget.value = '';
                  if (files.length) void readFiles(files);
                }}
              />
            </label>
            {materials.length > 0 && (
              <ul className="adaptive-creation-files" aria-label="待分析材料">
                {materials.map((file, index) => (
                  <li key={index}>
                    <span>{file.name}</span>
                    <button
                      type="button"
                      disabled={locked}
                      aria-label={`移除 ${file.name}`}
                      onClick={() =>
                        setMaterials((current) =>
                          current.filter((_, i) => i !== index),
                        )
                      }
                    >
                      移除
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="adaptive-creation-actions">
              <button
                className="adaptive-creation-primary"
                type="submit"
                disabled={!canSend || locked || readingFiles}
              >
                {busy === 'turn' ? '正在分析…' : '分析这次输入'}
              </button>
            </div>
            {session?.analysisPending && (
              <>
                <p className="adaptive-creation-note" role="status">
                  {session.analysisError
                    ? `${session.analysisError} 已提交的输入仍在草稿中。`
                    : '已保存输入，尚待分析。'}
                </p>
                <div>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      change({
                        type: 'retryAnalysis',
                        revision: session.revision,
                      });
                    }}
                  >
                    重试已保存的输入
                  </button>
                </div>
              </>
            )}
            {session && session.evidence.length > 0 && (
              <details>
                <summary>已提交的说明与材料</summary>
                {session.evidence.map((source) => (
                  <details key={source.id}>
                    <summary>
                      {source.name}
                      {source.location ? ` · ${source.location}` : ''}
                    </summary>
                    <p className="adaptive-creation-goal">{source.content}</p>
                  </details>
                ))}
              </details>
            )}
          </form>
          {session?.goal && (
            <section
              className="adaptive-creation-card"
              aria-labelledby="adaptive-candidate-title"
            >
              <h2 id="adaptive-candidate-title">候选做法</h2>
              {pending > 0 && (
                <p className="adaptive-creation-note" role="status">
                  有 {pending} 条做法待你核对，采纳后用于生成。
                </p>
              )}
              {session.candidates.length === 0 && !session.analysisPending && (
                <p>
                  这次没有提取到需要采纳的做法。可以继续补充说明，也可以直接预览。
                </p>
              )}
              {session.candidates.map((item) => (
                <article className="adaptive-creation-candidate" key={item.id}>
                  <p>{item.rule}</p>
                  <blockquote>
                    {item.quote}
                    <footer>
                      {session.evidence
                        .filter(({ id }) => item.sourceId === id)
                        .map(({ name, location }) =>
                          [name, location].filter(Boolean).join(' · '),
                        )}
                    </footer>
                  </blockquote>
                  <div className="adaptive-creation-actions">
                    {item.status === 'accepted' ? (
                      <span>已采纳</span>
                    ) : (
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() =>
                          change({
                            type: 'adopt',
                            revision: session.revision,
                            candidateId: item.id,
                          })
                        }
                      >
                        采纳
                      </button>
                    )}
                    {item.status === 'deferred' ? (
                      <span>已搁置</span>
                    ) : (
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() =>
                          change({
                            type: 'defer',
                            revision: session.revision,
                            candidateId: item.id,
                          })
                        }
                      >
                        搁置
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {reviewPending && needsReview && (
                <p className="adaptive-creation-note" role="status">
                  {session.analysisPending
                    ? '有输入尚待分析。继续预览只使用已采纳的做法。'
                    : '还有候选未经采纳。继续预览只使用已采纳的做法。'}
                </p>
              )}
              <div className="adaptive-creation-actions">
                <button
                  type="button"
                  className="adaptive-creation-primary"
                  disabled={locked || edit !== null}
                  onClick={previewDraft}
                >
                  {generating
                    ? '正在生成…'
                    : reviewPending && needsReview
                      ? '继续生成预览'
                      : preview
                        ? '重新生成预览'
                        : '生成预览'}
                </button>
                {generating && (
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => void cancelPreview()}
                  >
                    停止生成
                  </button>
                )}
              </div>
            </section>
          )}
          {preview && session && (
            <section
              className="adaptive-creation-card"
              aria-labelledby="adaptive-preview-title"
            >
              <h2 id="adaptive-preview-title">Skill 预览 · {preview.name}</h2>
              {preview.stale && (
                <p className="adaptive-creation-note">
                  创建依据已更新。可保留这份手稿并重新核对，也可重新生成预览。
                </p>
              )}
              <label htmlFor="adaptive-skill-md">SKILL.md</label>
              <textarea
                id="adaptive-skill-md"
                className="adaptive-creation-manuscript"
                spellCheck={false}
                rows={14}
                value={edit ?? preview.skillMd}
                disabled={locked}
                onChange={(event) =>
                  setEdit(
                    event.target.value === preview.skillMd
                      ? null
                      : event.target.value,
                  )
                }
              />
              <div className="adaptive-creation-actions">
                <button
                  type="button"
                  disabled={locked || (!preview.stale && edit === null)}
                  onClick={() => {
                    change(
                      {
                        type: 'edit',
                        revision: session.revision,
                        skillMd: edit ?? preview.skillMd,
                      },
                      () => setEdit(null),
                    );
                  }}
                >
                  确认当前预览
                </button>
                <button
                  type="button"
                  className="adaptive-creation-primary"
                  disabled={locked || preview.stale || edit !== null}
                  onClick={() =>
                    change({
                      type: 'save',
                      revision: session.revision,
                      previewHash: preview.hash,
                    })
                  }
                >
                  保存为正式版本
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </section>
  );
}

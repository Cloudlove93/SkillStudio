import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  getAdaptiveExecutionQuestion,
  GUIDED_EDUCATION_LABELS,
} from '@educlaw/shared';
import type {
  AdaptiveArtifactList,
  AdaptiveBaseSelection,
  AdaptiveCreationChange,
  AdaptiveCreationSession,
  GuidedEducationDimension,
} from '@educlaw/shared';
import { liteApi } from '../../api/lite-api';
import { readAdaptiveMaterial } from './adaptive-materials';
import { uploadAdaptiveZipBase } from './adaptive-zip-base';
import { AdaptiveArtifactSwitcher } from './AdaptiveArtifactSwitcher';
import { AdaptiveZipBasePicker } from './AdaptiveZipBasePicker';
import {
  AdaptiveBasePicker,
  type AdaptiveRepositorySkill,
} from './AdaptiveBasePicker';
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
  repositorySkills,
  onOpenRepository,
}: {
  token: string;
  userId: string;
  legacy: ReactNode;
  repositorySkills: readonly AdaptiveRepositorySkill[];
  onOpenRepository: () => void;
}) {
  const storageKey = `educlaw:adaptive-creation:v1:${userId}`;
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [session, setSession] = useState<AdaptiveCreationSession | null>(null);
  const [artifacts, setArtifacts] = useState<AdaptiveArtifactList | null>(null);
  const [authorName, setAuthorName] = useState('');
  const [authorMarkdown, setAuthorMarkdown] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [instruction, setInstruction] = useState('');
  const [materials, setMaterials] = useState<
    Awaited<ReturnType<typeof readAdaptiveMaterial>>[]
  >([]);
  const [edit, setEdit] = useState<string | null>(null);
  const [fileDraft, setFileDraft] = useState<{
    key: string;
    values: Record<string, string>;
  }>();
  const [ruleEdit, setRuleEdit] = useState<{ id: string; text: string } | null>(
    null,
  );
  const [newRule, setNewRule] = useState('');
  const [reviewPending, setReviewPending] = useState(false);
  const [busy, setBusy] = useState<'turn' | 'preview' | 'change' | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const [readingFiles, setReadingFiles] = useState(false);
  const materialRead = useRef<AbortController | null>(null);
  const cancellingPreview = useRef(false);

  useEffect(() => () => materialRead.current?.abort(), [token]);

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

  const artifactId = session?.id;
  const artifactRevision = session?.revision;
  useEffect(() => {
    if (!artifactId) return;
    let live = true;
    void liteApi
      .adaptiveCreationArtifacts(token, artifactId)
      .then((result) => {
        if (!live) return;
        setArtifacts((current) =>
          current?.id === result.id && current.revision > result.revision
            ? current
            : result,
        );
      })
      .catch((failure: unknown) => {
        if (live) setError(errorText(failure));
      });
    return () => {
      live = false;
    };
  }, [token, artifactId, artifactRevision]);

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
        const [draft, collection] = await Promise.allSettled([
          liteApi.adaptiveCreationSession(token, session.id),
          liteApi.adaptiveCreationArtifacts(token, session.id),
        ]);
        if (draft.status === 'fulfilled') remember(draft.value);
        if (collection.status === 'fulfilled') setArtifacts(collection.value);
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

  function changeOrStart(
    command: (revision: number) => AdaptiveCreationChange,
    onSuccess?: () => void,
  ) {
    void apply(async () => {
      const current = session ?? (await liteApi.startAdaptiveCreation(token));
      remember(current);
      remember(
        await liteApi.changeAdaptiveCreation(
          token,
          current.id,
          command(current.revision),
        ),
      );
      onSuccess?.();
    }, 'change');
  }

  function selectArtifact(
    loadArtifact: () => Promise<AdaptiveCreationSession>,
  ) {
    void apply(async () => {
      remember(await loadArtifact());
      setInstruction('');
      setMaterials([]);
      setEdit(null);
      setReviewPending(false);
      setAuthorName('');
      setAuthorMarkdown('');
      setRuleEdit(null);
      setNewRule('');
    }, 'change');
  }

  function selectBase(selection: AdaptiveBaseSelection) {
    changeOrStart(
      (revision) => ({ type: 'selectBase', revision, selection }),
      () => {
        setEdit(null);
        setReviewPending(false);
      },
    );
  }

  async function uploadZipBase(file: File) {
    await apply(async () => {
      const current = session ?? (await liteApi.startAdaptiveCreation(token));
      remember(current);
      const controller = new AbortController();
      materialRead.current = controller;
      try {
        remember(
          await uploadAdaptiveZipBase(
            token,
            current.id,
            current.revision,
            file,
            controller.signal,
          ),
        );
      } finally {
        if (materialRead.current === controller) materialRead.current = null;
      }
    }, 'change');
  }

  async function readFiles(files: File[]) {
    const controller = new AbortController();
    materialRead.current = controller;
    setReadingFiles(true);
    setError('');
    try {
      const next: Awaited<ReturnType<typeof readAdaptiveMaterial>>[] = [];
      const failures: string[] = [];
      for (const file of files) {
        if (controller.signal.aborted) return;
        try {
          const upload = await readAdaptiveMaterial(
            file,
            token,
            controller.signal,
          );
          const uploadId =
            globalThis.crypto?.randomUUID?.() ??
            `${Date.now()}-${Math.random()}`;
          next.push({
            ...upload,
            evidence: upload.evidence.map((item) => ({ ...item, uploadId })),
          });
        } catch (failure) {
          if (controller.signal.aborted) return;
          failures.push(`${file.name}：${errorText(failure)}`);
        }
      }
      setMaterials((current) => [...current, ...next]);
      if (failures.length) setError(failures.join('。'));
    } finally {
      if (materialRead.current === controller) materialRead.current = null;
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
  const executionQuestion = session && getAdaptiveExecutionQuestion(session);
  const creationQuestion = session?.analysisPending
    ? null
    : (executionQuestion ?? session?.creationQuestion);
  const zipNeedsScope =
    session?.adaptation?.base.source === 'zip' &&
    !session.adaptation.paths.length;
  const preview = session?.preview;
  const pendingBundle = session?.bundleMerge;
  const unchangedBundle = Boolean(
    session?.adaptation && preview && !preview.fileChanges?.length,
  );
  const fileDraftKey = `${session?.id}:${preview?.hash}:${pendingBundle ? session?.revision : ''}`;
  const fileValues = fileDraft?.key === fileDraftKey ? fileDraft.values : {};
  const fileEdits = Object.entries(fileValues)
    .map(([path, content]) => ({
      path,
      content,
    }))
    .filter(({ path }) =>
      pendingBundle
        ? pendingBundle.conflicts.some((file) => file.path === path)
        : session?.adaptation?.paths.includes(path),
    );
  const hasEdits = edit !== null || fileEdits.length > 0;
  const generating = Boolean(session?.generating || busy === 'preview');
  const locked = Boolean(busy || generating || cancelling);
  const inputsLocked = Boolean(busy || cancelling);
  const canSend = Boolean(instruction.trim() || materials.length);
  const saved = session?.saved;

  function editFile(path: string, content: string, original?: string) {
    setFileDraft((current) => {
      const values = {
        ...(current?.key === fileDraftKey ? current.values : {}),
      };
      if (content === original) delete values[path];
      else values[path] = content;
      return { key: fileDraftKey, values };
    });
  }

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
        requestId: globalThis.crypto?.randomUUID?.(),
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
      {session?.archivedManuscripts?.map((draft) => (
        <details className="adaptive-creation-card" key={draft.hash}>
          <summary>保留的旧手稿 · {draft.name}</summary>
          <pre>{draft.skillMd}</pre>
          {draft.fileDiffs
            ?.filter(({ path }) => path !== 'SKILL.md')
            .map((diff) => (
              <details key={diff.path}>
                <summary>{diff.path}</summary>
                <pre>{diff.after}</pre>
              </details>
            ))}
        </details>
      ))}
      {session && artifacts && artifacts.id === session.workspaceId && (
        <AdaptiveArtifactSwitcher
          key={session.id}
          collection={artifacts}
          current={session}
          disabled={Boolean(
            busy ||
            cancelling ||
            readingFiles ||
            ruleEdit ||
            newRule.trim() ||
            hasEdits ||
            instruction.trim() ||
            materials.length ||
            authorMarkdown.trim(),
          )}
          onSwitch={(id) =>
            selectArtifact(() => liteApi.adaptiveCreationSession(token, id))
          }
          onAdd={(name) =>
            selectArtifact(() =>
              liteApi.addAdaptiveCreationArtifact(token, session.id, name),
            )
          }
          onShare={(share) => {
            void apply(async () => {
              setArtifacts(
                await liteApi.shareAdaptiveCreationEvidence(
                  token,
                  session.id,
                  share,
                ),
              );
            }, 'change');
          }}
        />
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
          <AdaptiveBasePicker
            key={session?.id ?? 'new'}
            token={token}
            skills={repositorySkills}
            disabled={locked || hasEdits || Boolean(authorMarkdown.trim())}
            adaptation={session?.adaptation}
            onSelect={selectBase}
            onScope={(paths, target) => {
              if (session)
                change({
                  type: 'adaptationScope',
                  revision: session.revision,
                  paths,
                  target,
                });
            }}
          />
          <AdaptiveZipBasePicker
            key={session?.id ?? 'new'}
            session={session}
            disabled={
              locked ||
              readingFiles ||
              hasEdits ||
              Boolean(authorMarkdown.trim())
            }
            onUpload={uploadZipBase}
            onSelect={(uploadId, skillId) => {
              if (session)
                change({
                  type: 'selectZipBase',
                  revision: session.revision,
                  uploadId,
                  skillId,
                });
            }}
          />
          {!session?.adaptation && !preview && (
            <details className="adaptive-creation-card">
              <summary>直接编写 Skill 手稿</summary>
              <label>
                Skill 名称
                <input
                  value={authorName}
                  disabled={locked}
                  onChange={(event) => setAuthorName(event.target.value)}
                />
              </label>
              <label>
                完整 SKILL.md
                <textarea
                  className="adaptive-creation-manuscript"
                  rows={10}
                  disabled={locked}
                  value={authorMarkdown}
                  onChange={(event) => setAuthorMarkdown(event.target.value)}
                />
              </label>
              <button
                type="button"
                disabled={
                  locked || !authorName.trim() || !authorMarkdown.trim()
                }
                onClick={() => {
                  changeOrStart(
                    (revision) => ({
                      type: 'author',
                      revision,
                      name: authorName.trim(),
                      skillMd: authorMarkdown,
                    }),
                    () => {
                      setAuthorName('');
                      setAuthorMarkdown('');
                    },
                  );
                }}
              >
                校验手稿并生成预览
              </button>
            </details>
          )}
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
            {creationQuestion && (
              <p
                id="adaptive-creation-question"
                className="adaptive-creation-note"
                role="status"
              >
                {creationQuestion.text}
              </p>
            )}
            <textarea
              id="adaptive-instruction"
              aria-describedby={
                creationQuestion ? 'adaptive-creation-question' : undefined
              }
              rows={4}
              value={instruction}
              disabled={inputsLocked}
              placeholder={
                session?.goal
                  ? '例如：学生漏写单位时，先请学生补上。'
                  : '例如：帮我创建课堂反馈 Skill，根据评分表给学生一条改进建议。'
              }
              onChange={(event) => setInstruction(event.target.value)}
            />
            {session?.educationDraft &&
              Object.keys(session.educationDraft).length > 0 && (
                <details>
                  <summary>已记录的教学要求</summary>
                  <dl>
                    {(
                      Object.entries(GUIDED_EDUCATION_LABELS) as [
                        GuidedEducationDimension,
                        string,
                      ][]
                    ).map(([dimension, label]) => (
                      <div key={dimension}>
                        <dt>{label}</dt>
                        <dd>
                          {session.educationDraft?.[dimension]?.content ??
                            '未提及'}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
            <label className="adaptive-creation-file">
              添加文字材料（PDF、Word、TXT、Markdown、CSV）
              <input
                type="file"
                multiple
                accept=".pdf,application/pdf,.docx,.txt,.md,.csv"
                disabled={inputsLocked || readingFiles}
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
                      disabled={inputsLocked}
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
                disabled={!canSend || inputsLocked || readingFiles}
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
          {session && (session.goal || session.adaptation) && (
            <section
              className="adaptive-creation-card"
              aria-labelledby="adaptive-candidate-title"
            >
              <h2 id="adaptive-candidate-title">候选做法</h2>
              <details>
                <summary>直接添加做法</summary>
                <label>
                  老师手写规则
                  <textarea
                    rows={3}
                    value={newRule}
                    disabled={inputsLocked}
                    onChange={(event) => setNewRule(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  disabled={inputsLocked || !newRule.trim()}
                  onClick={() => {
                    change(
                      {
                        type: 'addRule',
                        revision: session.revision,
                        rule: newRule,
                      },
                      () => setNewRule(''),
                    );
                  }}
                >
                  添加并采纳
                </button>
              </details>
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
              {session.candidates.map((item) => {
                const related = session.candidates.filter(({ id }) =>
                  item.conflictsWith?.includes(id),
                );
                const replaces = related.some(
                  ({ status }) => status === 'accepted',
                );
                const confirmsExecution = executionQuestion?.options?.some(
                  (option) => option.candidateId === item.id,
                );
                return (
                  <article
                    className="adaptive-creation-candidate"
                    key={item.id}
                  >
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
                    {!!related.length && (
                      <p className="adaptive-creation-note">
                        需要核对的冲突做法：
                        {related.map(({ rule }) => rule).join(' · ')}
                      </p>
                    )}
                    {ruleEdit?.id === item.id && (
                      <label>
                        编辑候选做法
                        <textarea
                          rows={3}
                          disabled={inputsLocked}
                          value={ruleEdit.text}
                          onChange={(event) =>
                            setRuleEdit({
                              id: item.id,
                              text: event.target.value,
                            })
                          }
                        />
                      </label>
                    )}
                    <div className="adaptive-creation-actions">
                      {item.status === 'accepted' && !confirmsExecution ? (
                        <span>已采纳</span>
                      ) : (
                        <button
                          type="button"
                          disabled={inputsLocked}
                          onClick={() =>
                            change({
                              type: 'adopt',
                              revision: session.revision,
                              candidateId: item.id,
                              replaceConflicts: replaces,
                            })
                          }
                        >
                          {replaces
                            ? '采纳并替换冲突做法'
                            : item.status === 'accepted'
                              ? '确认这项执行做法'
                              : '采纳'}
                        </button>
                      )}
                      {item.status === 'deferred' ? (
                        <span>已搁置</span>
                      ) : (
                        <button
                          type="button"
                          disabled={inputsLocked}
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
                      {item.status === 'rejected' && <span>已拒绝</span>}
                      {item.status === 'local_only' && <span>仅用于本题</span>}
                      <details>
                        <summary>其他决定</summary>
                        <div className="adaptive-creation-actions">
                          <button
                            type="button"
                            disabled={
                              inputsLocked || item.status === 'rejected'
                            }
                            onClick={() =>
                              change({
                                type: 'reject',
                                revision: session.revision,
                                candidateId: item.id,
                              })
                            }
                          >
                            拒绝
                          </button>
                          <button
                            type="button"
                            disabled={
                              inputsLocked || item.status === 'local_only'
                            }
                            onClick={() =>
                              change({
                                type: 'localOnly',
                                revision: session.revision,
                                candidateId: item.id,
                              })
                            }
                          >
                            仅用于本题
                          </button>
                        </div>
                      </details>
                      {ruleEdit?.id === item.id ? (
                        <>
                          <button
                            type="button"
                            disabled={inputsLocked || !ruleEdit.text.trim()}
                            onClick={() =>
                              change(
                                {
                                  type: 'editRule',
                                  revision: session.revision,
                                  candidateId: item.id,
                                  rule: ruleEdit.text,
                                },
                                () => setRuleEdit(null),
                              )
                            }
                          >
                            保存修改
                          </button>
                          <button
                            type="button"
                            disabled={inputsLocked}
                            onClick={() => setRuleEdit(null)}
                          >
                            取消修改
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={inputsLocked}
                          onClick={() =>
                            setRuleEdit({ id: item.id, text: item.rule })
                          }
                        >
                          编辑做法
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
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
                  disabled={
                    locked ||
                    hasEdits ||
                    Boolean(pendingBundle) ||
                    Boolean(zipNeedsScope)
                  }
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
              <p>
                当前依据：
                {session.authority === 'raw_draft'
                  ? '老师核对的手稿'
                  : '已确认清单'}
              </p>
              {preview.stale && (
                <p className="adaptive-creation-note">
                  创建依据已更新。可保留这份手稿并重新核对，也可重新生成预览。
                </p>
              )}
              {unchangedBundle && !pendingBundle && (
                <p className="adaptive-creation-note">
                  预览与底稿相同。修改文件后可保存为新版本。
                </p>
              )}
              {executionQuestion && (
                <p className="adaptive-creation-note" role="status">
                  回答执行问题后可保存正式版本。{executionQuestion.text}
                </p>
              )}
              {preview.fileDiffs?.map((diff) => (
                <details key={diff.path}>
                  <summary>
                    {diff.path} ·{' '}
                    {diff.operation === 'create' ? '新增' : '更新'}
                  </summary>
                  <p>{diff.reason}</p>
                  {diff.before && (
                    <>
                      <strong>改编前</strong>
                      <pre>{diff.before}</pre>
                    </>
                  )}
                  <strong>改编后</strong>
                  <pre>{diff.after}</pre>
                </details>
              ))}
              {pendingBundle ? (
                <section aria-label="核对重叠的文件改动">
                  <h3>核对重叠的文件改动</h3>
                  {pendingBundle.conflicts.map((file) => (
                    <fieldset key={file.path}>
                      <legend>{file.path}</legend>
                      <details>
                        <summary>共同底稿</summary>
                        <pre>{file.base}</pre>
                      </details>
                      <details>
                        <summary>老师手稿</summary>
                        <pre>{file.teacher}</pre>
                      </details>
                      <details>
                        <summary>清单建议</summary>
                        <pre>{file.proposed}</pre>
                      </details>
                      <div className="adaptive-creation-actions">
                        <button
                          type="button"
                          disabled={locked || !file.teacher}
                          onClick={() => editFile(file.path, file.teacher)}
                        >
                          采用老师手稿
                        </button>
                        <button
                          type="button"
                          disabled={locked || !file.proposed}
                          onClick={() => editFile(file.path, file.proposed)}
                        >
                          采用清单建议
                        </button>
                      </div>
                      <label>
                        最终采用内容
                        <textarea
                          className="adaptive-creation-manuscript"
                          rows={8}
                          disabled={locked}
                          value={fileValues[file.path] ?? ''}
                          onChange={(event) =>
                            editFile(file.path, event.target.value)
                          }
                        />
                      </label>
                    </fieldset>
                  ))}
                  <button
                    type="button"
                    className="adaptive-creation-primary"
                    disabled={
                      locked ||
                      pendingBundle.conflicts.some(
                        ({ path }) => !fileValues[path]?.trim(),
                      )
                    }
                    onClick={() =>
                      change(
                        {
                          type: 'resolveBundleMerge',
                          revision: session.revision,
                          previewHash: pendingBundle.previewHash,
                          files: fileEdits,
                        },
                        () => setFileDraft(undefined),
                      )
                    }
                  >
                    确认文件合并
                  </button>
                </section>
              ) : (
                session.adaptation?.paths
                  .filter((path) => path !== 'SKILL.md')
                  .map((path) => {
                    const original =
                      preview.fileDiffs?.find((diff) => diff.path === path)
                        ?.after ??
                      session.adaptation?.base.skill.bundle?.files.find(
                        (file) => file.path === path,
                      )?.content ??
                      '';
                    return (
                      <details key={path}>
                        <summary>编辑 {path}</summary>
                        <label>
                          {path}
                          <textarea
                            className="adaptive-creation-manuscript"
                            rows={8}
                            disabled={locked}
                            value={fileValues[path] ?? original}
                            onChange={(event) =>
                              editFile(path, event.target.value, original)
                            }
                          />
                        </label>
                      </details>
                    );
                  })
              )}
              {session.adaptation && (
                <p>
                  保存目标：
                  {session.adaptation.target === 'original-package'
                    ? '在原 Skill 中新增版本'
                    : '另存为新 Skill'}
                </p>
              )}
              <label htmlFor="adaptive-skill-md">SKILL.md</label>
              <textarea
                id="adaptive-skill-md"
                className="adaptive-creation-manuscript"
                spellCheck={false}
                rows={14}
                value={edit ?? preview.skillMd}
                disabled={
                  locked ||
                  Boolean(pendingBundle) ||
                  Boolean(
                    session.adaptation &&
                    !session.adaptation.paths.includes('SKILL.md'),
                  )
                }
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
                  disabled={
                    locked ||
                    Boolean(pendingBundle) ||
                    (!preview.stale && !hasEdits)
                  }
                  onClick={() => {
                    change(
                      {
                        type: 'edit',
                        revision: session.revision,
                        skillMd: edit ?? preview.skillMd,
                        files: fileEdits,
                        checkedHash: preview.hash,
                      },
                      () => {
                        setEdit(null);
                        setFileDraft(undefined);
                      },
                    );
                  }}
                >
                  确认当前预览
                </button>
                {session.authority === 'raw_draft' &&
                  session.mergeBase?.retainManuscript &&
                  !preview.stale &&
                  !hasEdits && (
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() =>
                        change({
                          type: 'chooseChecklist',
                          revision: session.revision,
                          previewHash: preview.hash,
                        })
                      }
                    >
                      保留手稿并按清单继续
                    </button>
                  )}
                <button
                  type="button"
                  className="adaptive-creation-primary"
                  disabled={
                    locked ||
                    preview.stale ||
                    hasEdits ||
                    unchangedBundle ||
                    Boolean(executionQuestion) ||
                    Boolean(pendingBundle)
                  }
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

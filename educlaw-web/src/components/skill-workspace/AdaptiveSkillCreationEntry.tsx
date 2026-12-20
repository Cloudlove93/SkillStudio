import { useEffect, useRef, useState } from 'react';
import { FileText, Loader2, Sparkles } from 'lucide-react';
import {
  ADAPTIVE_TEACHING_TASK_QUESTION,
  adaptiveGuidanceStyle,
  getAdaptiveExecutionQuestion,
  hasAdaptiveCreationTask,
  GUIDED_EDUCATION_LABELS,
} from '@educlaw/shared';
import type {
  AdaptiveArtifactList,
  AdaptiveBaseSelection,
  AdaptiveCreationChange,
  AdaptiveCreationSession,
  AdaptiveEvidence,
  GuidedCreationSessionDetail,
  GuidedEducationDimension,
} from '@educlaw/shared';
import { liteApi } from '../../api/lite-api';
import { SkillMarkdownContent } from '../lite/lite-rendering';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '../ui/dialog';
import {
  GuidedAssistantMessage,
  GuidedConversationFrame,
} from './GuidedConversationFrame';
import { collectConversationTurns } from './conversation-turn-navigation';
import { GuidedSkillCreationPanel } from './GuidedSkillCreationPanel';
import { createPendingGuidedMessage } from './guided-optimistic-message';
import { readAdaptiveMaterial } from './adaptive-materials';
import { uploadAdaptiveZipBase } from './adaptive-zip-base';
import { AdaptiveArtifactSwitcher } from './AdaptiveArtifactSwitcher';
import { AdaptiveZipBasePicker } from './AdaptiveZipBasePicker';
import {
  SkillCreationHome,
  type SkillCreationHomeProps,
} from './SkillCreationHome';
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
const requestId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `guided-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const materialTypes =
  '.pdf,.zip,.txt,.md,.docx,.csv,.json,.yaml,.yml,.js,.ts,.py,.html,.css';

function teacherMessages(evidence: readonly AdaptiveEvidence[]) {
  const uploads = new Set<string>();
  return evidence.flatMap(({ id, kind, name, content, uploadId }) => {
    if (kind === 'teacher') return [{ id, role: 'user', content }];
    const key = uploadId ?? name;
    if (uploads.has(key)) return [];
    uploads.add(key);
    return [{ id, role: 'user', content: `已添加材料：${name}` }];
  });
}

export function AdaptiveSkillCreationEntry({
  token,
  userId,
  home,
  repositorySkills,
  onOpenRepository,
  onOpenSavedSkill,
  onOptimizeSavedSkill,
  guided,
  onGuidedUpdate,
  summarizeGuided,
  guidedBusy,
  guidedError,
  onGuidedRetry,
}: {
  token: string;
  userId: string;
  home: SkillCreationHomeProps;
  repositorySkills: readonly AdaptiveRepositorySkill[];
  onOpenRepository: () => void;
  onOpenSavedSkill?: (saved: {
    packageId: string;
    skillVersionId: string;
  }) => void;
  onOptimizeSavedSkill?: (saved: {
    packageId: string;
    skillVersionId: string;
  }) => void;
  guided: GuidedCreationSessionDetail | null;
  onGuidedUpdate: (
    detail: GuidedCreationSessionDetail,
    visible: boolean,
  ) => void;
  summarizeGuided: () => Promise<boolean>;
  guidedBusy: boolean;
  guidedError: { code: string; message: string; retryable: boolean } | null;
  onGuidedRetry: () => void;
}) {
  const storageKey = `educlaw:adaptive-creation:v1:${userId}`;
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [session, setSession] = useState<AdaptiveCreationSession | null>(null);
  const [previousDraft, setPreviousDraft] =
    useState<AdaptiveCreationSession | null>(null);
  const [artifacts, setArtifacts] = useState<AdaptiveArtifactList | null>(null);
  const [authorName, setAuthorName] = useState('');
  const [authorMarkdown, setAuthorMarkdown] = useState('');
  const [openTool, setOpenTool] = useState<'base' | 'author' | null>(null);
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
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [busy, setBusy] = useState<'turn' | 'preview' | 'change' | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const [readingFiles, setReadingFiles] = useState(false);
  const materialRead = useRef<AbortController | null>(null);
  const cancellingPreview = useRef(false);
  const mounted = useRef(false);
  const turnRequest = useRef<{
    id: string;
    input: string;
    materials: typeof materials;
  } | null>(null);
  const guidedArtifactId = guided?.adaptive_session_id;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => () => materialRead.current?.abort(), [token]);

  useEffect(() => {
    let mounted = true;
    const restore = async () => {
      let id = guidedArtifactId ?? null;
      try {
        id ??= localStorage.getItem(storageKey);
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
        if (
          !guidedArtifactId &&
          !saved.value.guidedSessionId &&
          capability.status === 'fulfilled' &&
          capability.value.enabled
        ) {
          setPreviousDraft(saved.value);
        } else {
          setSession(saved.value);
        }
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
  }, [token, storageKey, refresh, guidedArtifactId]);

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
    if (next.guidedSessionId) return;
    try {
      localStorage.setItem(storageKey, next.id);
    } catch {
      /* The current session remains usable. */
    }
  }

  async function rememberAndRefreshGuided(next: AdaptiveCreationSession) {
    remember(next);
    const id = next.guidedSessionId;
    if (id) {
      const detail = await liteApi.getGuidedCreationDetail(token, {
        session_id: id,
      });
      onGuidedUpdate(detail, mounted.current);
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
        if (draft.status === 'fulfilled') {
          await rememberAndRefreshGuided(draft.value).catch(() => undefined);
        }
        if (collection.status === 'fulfilled') setArtifacts(collection.value);
      }
    } finally {
      setBusy(null);
    }
  }

  function sendTurn() {
    const previous = turnRequest.current;
    const activeRequest =
      previous?.input === instruction && previous.materials === materials
        ? previous
        : { id: requestId(), input: instruction, materials };
    turnRequest.current = activeRequest;
    void apply(async () => {
      const current =
        session && !session.saved
          ? session
          : await liteApi.startGuidedAdaptiveCreation(token, activeRequest.id);
      remember(current);
      await rememberAndRefreshGuided(
        await liteApi.changeAdaptiveCreation(token, current.id, {
          type: 'turn',
          revision: current.revision,
          instruction,
          clientMessageId: activeRequest.id,
          materials: materials.flatMap((item) => item.evidence),
        }),
      );
      turnRequest.current = null;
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
        await rememberAndRefreshGuided(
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
      const current =
        session ??
        (await liteApi.startGuidedAdaptiveCreation(token, requestId()));
      remember(current);
      await rememberAndRefreshGuided(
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
      await rememberAndRefreshGuided(await loadArtifact());
      setInstruction('');
      setMaterials([]);
      setEdit(null);
      setReviewPending(false);
      setAuthorName('');
      setAuthorMarkdown('');
      setRuleEdit(null);
      setNewRule('');
      setOpenTool(null);
      setConfirmationOpen(false);
    }, 'change');
  }

  function selectBase(selection: AdaptiveBaseSelection) {
    changeOrStart(
      (revision) => ({ type: 'selectBase', revision, selection }),
      () => {
        setEdit(null);
        setReviewPending(false);
        setOpenTool(null);
      },
    );
  }

  async function uploadZipBase(file: File, signal: AbortSignal) {
    await apply(async () => {
      const current =
        session && !session.saved
          ? session
          : await liteApi.startGuidedAdaptiveCreation(token, requestId());
      remember(current);
      await rememberAndRefreshGuided(
        await uploadAdaptiveZipBase(
          token,
          current.id,
          current.revision,
          file,
          signal,
        ),
      );
    }, 'change');
  }

  async function readFiles(files: File[]) {
    if (materialRead.current || busy || session?.generating) return;
    const zipFiles = files.filter(({ name }) => /\.zip$/i.test(name));
    const controller = new AbortController();
    materialRead.current = controller;
    setReadingFiles(true);
    if (!zipFiles.length) setError('');
    try {
      if (zipFiles.length === 1)
        await uploadZipBase(zipFiles[0]!, controller.signal);
      if (controller.signal.aborted) return;
      const next: Awaited<ReturnType<typeof readAdaptiveMaterial>>[] = [];
      const failures =
        zipFiles.length > 1
          ? ['请分开添加 ZIP 底稿，以便选择这次要改编的 Skill']
          : [];
      for (const file of files.filter((file) => !zipFiles.includes(file))) {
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

  const pending =
    session?.candidates.filter(({ status }) => status === 'pending').length ??
    0;
  const needsReview = pending > 0 || Boolean(session?.analysisPending);
  const executionQuestion = session && getAdaptiveExecutionQuestion(session);
  const creationQuestion = session?.analysisPending
    ? null
    : (executionQuestion ??
      (session?.creationQuestion?.impact !== 'execution_rule'
        ? session?.creationQuestion
        : null));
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
  const inputsLocked = Boolean(busy || cancelling || guidedBusy);
  const saved = session?.saved;
  const hasTask = Boolean(session && hasAdaptiveCreationTask(session));
  const ready = load.status === 'ready' && (!saved || load.canStart);
  const unselectedZip = Boolean(
    session?.zipBaseUpload &&
    (session.adaptation?.base.source !== 'zip' ||
      session.adaptation.base.uploadId !== session.zipBaseUpload.id),
  );
  const notice =
    busy === 'turn'
      ? '正在分析这次输入…'
      : readingFiles
        ? '正在读取材料…'
        : (creationQuestion?.text ??
          (unselectedZip
            ? '请选择 ZIP 中要改编的 Skill。'
            : pending
              ? `有 ${pending} 条做法待你核对，采纳后用于生成。`
              : undefined));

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

  function afterGuidedSummary(action: () => void) {
    if (!guided || guided.status === 'ready_for_confirmation') {
      action();
    } else {
      void summarizeGuided().then((summarized) => {
        if (summarized && mounted.current) action();
      });
    }
  }

  function previewDraft() {
    if (!session) return;
    if (needsReview && !reviewPending) {
      setReviewPending(true);
      return;
    }
    afterGuidedSummary(() =>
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
      ),
    );
  }

  function confirmPreviewEdits() {
    if (!session || !preview) return;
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
  }

  function savePreview() {
    if (!session || !preview) return;
    afterGuidedSummary(() =>
      change({
        type: 'save',
        revision: session.revision,
        previewHash: preview.hash,
      }),
    );
  }

  const renderCandidates = () => {
    if (!session) return null;
    const actionable = session.candidates.filter(
      (item) =>
        item.status === 'pending' ||
        executionQuestion?.options?.some(
          (option) => option.candidateId === item.id,
        ),
    );
    const handled = session.candidates.filter(
      (item) => !actionable.includes(item),
    );
    const renderCandidate = (
      item: AdaptiveCreationSession['candidates'][number],
    ) => {
      const related = session.candidates.filter(({ id }) =>
        item.conflictsWith?.includes(id),
      );
      const replaces = related.some(({ status }) => status === 'accepted');
      const confirmsExecution = executionQuestion?.options?.some(
        (option) => option.candidateId === item.id,
      );
      const source = session.evidence.find(({ id }) => item.sourceId === id);
      return (
        <article className="adaptive-creation-candidate" key={item.id}>
          <p>{item.rule}</p>
          <details className="adaptive-candidate-source">
            <summary>
              {source
                ? ['出处', source.name, source.location]
                    .filter(Boolean)
                    .join(' · ')
                : '查看出处'}
            </summary>
            <blockquote>{item.quote}</blockquote>
          </details>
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
                className="adaptive-creation-primary"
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
                  disabled={inputsLocked || item.status === 'rejected'}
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
                  disabled={inputsLocked || item.status === 'local_only'}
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
                {ruleEdit?.id !== item.id && (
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
            </details>
            {ruleEdit?.id === item.id && (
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
            )}
          </div>
        </article>
      );
    };
    return (
      <section className="adaptive-candidate-panel" aria-label="共创做法">
        {actionable.length > 0 && (
          <div className="adaptive-candidate-list">
            <h3>待你确认的做法（{actionable.length}）</h3>
            {actionable.map(renderCandidate)}
          </div>
        )}
        {handled.length > 0 && (
          <details className="adaptive-candidate-history">
            <summary>已处理的做法（{handled.length}）</summary>
            {handled.map(renderCandidate)}
          </details>
        )}
        <details className="adaptive-candidate-add">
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
                { type: 'addRule', revision: session.revision, rule: newRule },
                () => setNewRule(''),
              );
            }}
          >
            添加并采纳
          </button>
        </details>
      </section>
    );
  };

  const choosingBase =
    openTool === 'base' ||
    Boolean(
      !session?.adaptation &&
      !unselectedZip &&
      creationQuestion?.impact === 'base_version',
    );
  const authoring = openTool === 'author' && !session?.adaptation && !preview;
  const setupRequired =
    choosingBase || authoring || unselectedZip || zipNeedsScope;

  const renderSetup = (confirming: boolean) => (
    <>
      {(choosingBase ||
        (session?.adaptation && (confirming || zipNeedsScope))) && (
        <AdaptiveBasePicker
          key={session?.id ?? 'new'}
          token={token}
          skills={repositorySkills}
          expanded={choosingBase || zipNeedsScope}
          showRepositoryPicker={choosingBase}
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
      )}
      {unselectedZip && session && (
        <AdaptiveZipBasePicker
          key={session?.id ?? 'new'}
          session={session}
          disabled={
            locked || readingFiles || hasEdits || Boolean(authorMarkdown.trim())
          }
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
      )}
      {authoring && (
        <details className="adaptive-creation-card" open>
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
            disabled={locked || !authorName.trim() || !authorMarkdown.trim()}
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
                  setOpenTool(null);
                  setConfirmationOpen(true);
                },
              );
            }}
          >
            校验手稿并生成预览
          </button>
        </details>
      )}
    </>
  );

  const confirmEdits = Boolean(preview && (preview.stale || hasEdits));
  const renderReviewActions = () => {
    if (!session || saved) return null;
    return (
      <div className="adaptive-review-actions">
        {reviewPending && needsReview && (
          <p className="adaptive-creation-note" role="status">
            {session.analysisPending
              ? '有输入尚待分析。继续预览只使用已采纳的做法。'
              : '还有候选未经采纳。继续预览只使用已采纳的做法。'}
          </p>
        )}
        <div className="adaptive-review-buttons">
          {confirmationOpen && (
            <button
              className="skill-secondary-button"
              type="button"
              onClick={() => setConfirmationOpen(false)}
            >
              继续补充
            </button>
          )}
          {generating && (
            <button
              className="skill-secondary-button"
              type="button"
              disabled={cancelling}
              onClick={() => void cancelPreview()}
            >
              停止生成
            </button>
          )}
          <button
            type="button"
            className={
              !preview ||
              generating ||
              (reviewPending && needsReview && !confirmEdits)
                ? 'skill-primary-button'
                : 'skill-secondary-button'
            }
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
          {preview &&
            !generating &&
            (confirmEdits ? (
              <button
                className="skill-primary-button"
                type="button"
                disabled={locked || Boolean(pendingBundle)}
                onClick={confirmPreviewEdits}
              >
                确认当前预览
              </button>
            ) : (
              <button
                className={
                  reviewPending && needsReview
                    ? 'skill-secondary-button'
                    : 'skill-primary-button'
                }
                type="button"
                disabled={
                  locked ||
                  unchangedBundle ||
                  Boolean(executionQuestion) ||
                  Boolean(pendingBundle)
                }
                onClick={savePreview}
              >
                保存为正式版本
              </button>
            ))}
        </div>
      </div>
    );
  };

  const renderReview = (confirming: boolean) => (
    <section className="adaptive-creation" aria-label="Skill 创建进展">
      {session?.goal && !preview && !guided && (
        <p className="adaptive-creation-goal">{session.goal}</p>
      )}
      {error && (
        <p className="adaptive-creation-error" role="alert">
          {error}
        </p>
      )}
      {saved ? (
        <section className="adaptive-creation-card" aria-label="保存结果">
          <h2>已保存为正式版本</h2>
          <p>{preview?.name}</p>
          <div className="adaptive-creation-actions">
            {onOpenSavedSkill && (
              <button
                type="button"
                className="adaptive-creation-primary"
                onClick={() => onOpenSavedSkill(saved)}
              >
                打开 Skill 主页
              </button>
            )}
            {onOptimizeSavedSkill && (
              <button
                type="button"
                onClick={() => onOptimizeSavedSkill(saved)}
              >
                继续优化
              </button>
            )}
            <button type="button" onClick={onOpenRepository}>
              打开 Skill 库
            </button>
            {load.status === 'ready' && load.canStart && (
              <button
                type="button"
                disabled={locked}
                onClick={() =>
                  void apply(async () => {
                    await rememberAndRefreshGuided(
                      await liteApi.startGuidedAdaptiveCreation(
                        token,
                        requestId(),
                      ),
                    );
                    setEdit(null);
                    setReviewPending(false);
                    setConfirmationOpen(false);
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
          {(!preview || setupRequired) && renderSetup(confirming)}
          {!guided &&
            session &&
            (session.analysisPending ||
              session.evidence.length > 0 ||
              Object.keys(session.educationDraft ?? {}).length > 0) && (
              <section
                className="adaptive-creation-card"
                aria-label="已提交材料和教学要求"
              >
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
                        <p className="adaptive-creation-goal">
                          {source.content}
                        </p>
                      </details>
                    ))}
                  </details>
                )}
              </section>
            )}
          {confirming && !preview && needsReview && (
            <p className="adaptive-creation-note">
              {session?.analysisPending
                ? '还有输入待分析，可返回对话继续处理。'
                : `还有 ${pending} 条做法待确认，可返回对话查看出处并决定是否采纳。`}
            </p>
          )}
          {confirming && preview && session && (
            <section className="adaptive-preview" aria-label="Skill 预览">
              {preview.stale && (
                <p className="adaptive-creation-note">
                  {guided
                    ? '这是上次生成的内容。回到对话后，可以用最新的要求更新预览。'
                    : '创建依据已更新。可保留这份手稿并重新核对，也可重新生成预览。'}
                </p>
              )}
              {unchangedBundle && !pendingBundle && (
                <p className="adaptive-creation-note">
                  预览与底稿相同。修改文件后可保存为新版本。
                </p>
              )}
              {executionQuestion && (
                <p className="adaptive-creation-note" role="status">
                  请返回对话确认执行做法。{executionQuestion.text}
                </p>
              )}
              <details className="adaptive-preview-option">
                <summary>编辑 SKILL.md</summary>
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
              </details>
              <article className="adaptive-preview-document">
                <SkillMarkdownContent
                  content={edit ?? preview.skillMd}
                  showMetadata={false}
                  pageTitle={preview.name}
                />
              </article>
              {preview && !setupRequired && renderSetup(confirming)}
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
            </section>
          )}
        </>
      )}
      {session?.archivedManuscripts?.map((draft) => (
        <details className="adaptive-preview-option" key={draft.hash}>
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
      {(confirming || (!guided && saved)) &&
        session &&
        artifacts &&
        artifacts.id === session.workspaceId && (
          <details className="adaptive-preview-option">
            <summary>管理关联草稿</summary>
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
          </details>
        )}
    </section>
  );

  const review = renderReview(confirmationOpen);
  const canEdit = ready && !locked && !readingFiles && !guidedBusy;
  const removeMaterial = (index: number) =>
    setMaterials((current) =>
      current.filter((_, itemIndex) => itemIndex !== index),
    );
  const pendingContent =
    busy === 'turn'
      ? [
          instruction.trim(),
          ...materials.map(({ name }) => `已添加材料：${name}`),
        ]
          .filter(Boolean)
          .join('\n')
      : '';
  const canReviewPractices = hasTask || Boolean(session?.goal);
  const conversationTools = session &&
    (canReviewPractices || session.analysisPending || setupRequired) && (
      <div className="adaptive-guided-followup">
        {session.analysisPending && (
          <button
            type="button"
            className="skill-secondary-button"
            disabled={!canEdit}
            onClick={() =>
              change({ type: 'retryAnalysis', revision: session.revision })
            }
          >
            重试分析
          </button>
        )}
        {canReviewPractices && (
          <div className="adaptive-creation">{renderCandidates()}</div>
        )}
        {setupRequired && (
          <div className="adaptive-creation">{renderSetup(false)}</div>
        )}
      </div>
    );

  function renderConversationResult() {
    if (
      !guided ||
      !session ||
      session.id !== guided.adaptive_session_id ||
      !ready ||
      saved ||
      busy === 'turn' ||
      (!preview && !generating && guided.status !== 'ready_for_confirmation')
    )
      return null;

    const sections = guided.confirmation?.sections ?? [];
    const highlights = [
      'educational_goal',
      'completion_evidence',
      'teaching_strategy',
    ].flatMap((key) => sections.filter((section) => section.key === key));
    const summary = [
      ...highlights,
      ...sections.filter((section) => !highlights.includes(section)),
    ].slice(0, 3);
    const warnPending = reviewPending && needsReview;
    const needsUpdate = Boolean(preview?.stale || warnPending);
    const canGenerate =
      canEdit &&
      !hasEdits &&
      !pendingBundle &&
      !zipNeedsScope &&
      !unselectedZip &&
      !session.analysisPending;
    const message = generating
      ? '正在生成 Skill 预览…'
      : warnPending
        ? '还有候选做法待你决定。继续生成会使用已采纳的做法。'
        : pendingBundle
          ? '有重叠的文件改动需要你核对。'
          : session.analysisPending
            ? '这次补充已保存，等待分析完成。'
            : preview?.stale
              ? '共创内容已更新，可以根据这次调整更新预览。'
              : preview
                ? '可以查看全文，也可以在对话里继续修改。'
                : pending
                  ? `还有 ${pending} 条做法待你核对。可以先采纳，也可以按现有内容生成预览。`
                  : '可以继续补充，也可以生成预览。';

    return (
      <Dialog>
        <section
          className={`adaptive-conversation-result ${preview ? 'adaptive-conversation-preview' : 'adaptive-conversation-summary'}`}
          aria-label={preview ? 'Skill 草稿' : '共创要点'}
        >
          <div className="adaptive-conversation-result-header">
            <span
              className="adaptive-conversation-result-icon"
              aria-hidden="true"
            >
              {generating ? (
                <Loader2 className="spin" size={17} />
              ) : preview ? (
                <FileText size={17} />
              ) : (
                <Sparkles size={17} />
              )}
            </span>
            <div>
              <h2>{preview?.name ?? '共创要点'}</h2>
              <p role="status">{message}</p>
            </div>
          </div>
          {!preview && summary.length > 0 && (
            <dl className="adaptive-conversation-highlights">
              {summary.map(({ key, title, content }) => (
                <div key={key}>
                  <dt>{title}</dt>
                  <dd>{content}</dd>
                </div>
              ))}
            </dl>
          )}
          {!preview && session.adaptation && !setupRequired && (
            <div className="adaptive-creation adaptive-conversation-scope">
              {renderSetup(true)}
            </div>
          )}
          <div className="adaptive-conversation-result-actions">
            {generating ? (
              <button
                className="skill-secondary-button"
                type="button"
                disabled={cancelling}
                onClick={() => void cancelPreview()}
              >
                停止生成
              </button>
            ) : (
              <>
                {preview && (
                  <DialogTrigger asChild>
                    <button
                      className={
                        needsUpdate && !pendingBundle
                          ? 'skill-secondary-button'
                          : 'skill-primary-button'
                      }
                      type="button"
                    >
                      {pendingBundle
                        ? '核对文件改动'
                        : preview.stale
                          ? '查看上一次预览'
                          : '查看预览'}
                    </button>
                  </DialogTrigger>
                )}
                {(!preview || needsUpdate) && !pendingBundle && (
                  <button
                    className="skill-primary-button"
                    type="button"
                    disabled={!canGenerate}
                    onClick={previewDraft}
                  >
                    {warnPending
                      ? '继续生成预览'
                      : preview
                        ? '更新预览'
                        : '生成预览'}
                  </button>
                )}
              </>
            )}
          </div>
        </section>
        {preview && (
          <DialogContent
            className="adaptive-preview-dialog gap-0 p-0 sm:max-w-[820px]"
            showCloseButton={false}
          >
            <header className="adaptive-preview-dialog-header">
              <DialogDescription>
                {preview.stale ? '上一次预览' : 'Skill 草稿'}
              </DialogDescription>
              <DialogTitle>{preview.name}</DialogTitle>
            </header>
            <div className="adaptive-preview-dialog-body">
              {renderReview(true)}
            </div>
            <footer className="adaptive-preview-dialog-footer">
              <DialogClose asChild>
                <button className="skill-secondary-button" type="button">
                  返回对话
                </button>
              </DialogClose>
              {hasEdits && !pendingBundle ? (
                <>
                  <button
                    className="skill-text-button"
                    type="button"
                    disabled={locked || guidedBusy}
                    onClick={() => {
                      setEdit(null);
                      setFileDraft(undefined);
                    }}
                  >
                    撤销未确认的编辑
                  </button>
                  <button
                    className="skill-primary-button"
                    type="button"
                    disabled={locked || guidedBusy}
                    onClick={confirmPreviewEdits}
                  >
                    确认预览修改
                  </button>
                </>
              ) : (
                !preview.stale &&
                !pendingBundle && (
                  <button
                    className="skill-primary-button"
                    type="button"
                    disabled={
                      locked ||
                      guidedBusy ||
                      unchangedBundle ||
                      Boolean(executionQuestion)
                    }
                    onClick={savePreview}
                  >
                    保存为正式版本
                  </button>
                )
              )}
            </footer>
          </DialogContent>
        )}
      </Dialog>
    );
  }

  if (guided) {
    const activeDraft =
      session?.id === guided.adaptive_session_id ? session : null;
    const concise = adaptiveGuidanceStyle(activeDraft) === 'concise';
    const level = activeDraft?.guidanceLevel ?? 'intermediate';
    const composerPlaceholder = saved
      ? '想再改一改，或直接说下一个想创建的 Skill…'
      : activeDraft?.preview
      ? concise
        ? '补充本轮变更或约束…'
        : '说说想改哪一处，例如把反馈缩成两句…'
      : level === 'beginner'
        ? '用日常的话说说课堂情况就行，我来一步步问…'
        : level === 'expert'
          ? '直接说任务、约束和想要的方案，我按进阶口径跟进…'
          : concise
            ? '补充要求、例外或参考材料…'
            : '可以先讲一个课堂例子，或添加参考材料…';
    const lastMessage = guided.messages.at(-1);
    // Rephrase the old empty-draft status when it is still the current reply.
    const currentAssistantPrompt =
      session &&
      !hasTask &&
      !creationQuestion &&
      !session.analysisPending &&
      lastMessage?.role === 'assistant' &&
      lastMessage.content ===
        '已记录这次提供的内容。你可以继续补充，或整理需求。'
        ? ADAPTIVE_TEACHING_TASK_QUESTION
        : undefined;
    const loadError =
      load.status === 'error'
        ? {
            code: 'ADAPTIVE_DRAFT_LOAD_FAILED',
            message: load.message,
            retryable: true,
          }
        : null;
    return (
      <GuidedSkillCreationPanel
        session={guided}
        pendingMessage={
          pendingContent && turnRequest.current
            ? createPendingGuidedMessage(
                pendingContent,
                turnRequest.current.id,
                guided.id,
              )
            : null
        }
        documents={guided.documents}
        busy={locked || readingFiles || guidedBusy || load.status === 'loading'}
        phase={null}
        previews={[]}
        error={
          guidedError ??
          loadError ??
          (error
            ? {
                code: 'ADAPTIVE_CREATION_ERROR',
                message: error,
                retryable: false,
              }
            : null)
        }
        onSend={sendTurn}
        onConfirm={previewDraft}
        onSummarize={summarizeGuided}
        onRetry={() => {
          if (loadError) {
            setLoad({ status: 'loading' });
            setRefresh((value) => value + 1);
          } else onGuidedRetry();
        }}
        onFiles={(files) => void readFiles(Array.from(files))}
        onRemoveDocument={removeMaterial}
        adaptive={{
          input: instruction,
          onInput: setInstruction,
          documents: materials,
          canSend:
            canEdit &&
            !unselectedZip &&
            Boolean(instruction.trim() || materials.length),
          canAttach: canEdit,
          canSummarize:
            canEdit && !saved && hasTask && !session?.analysisPending,
          hasPreview: Boolean(preview),
          inputLocked: busy === 'turn' || load.status === 'loading',
          focusDimension:
            creationQuestion?.dimension ??
            (session && !session.analysisPending && !hasTask
              ? 'educational_goal'
              : undefined),
          currentAssistantPrompt,
          composerPlaceholder,
          fileTypes: materialTypes,
          conversationTools:
            session?.id === guided.adaptive_session_id && !saved
              ? conversationTools
              : null,
          conversationResult: renderConversationResult(),
          inlineReview:
            confirmationOpen || saved ? (
              <section
                className="skill-chat-card is-review"
                aria-label="Skill 创建进展"
              >
                {review}
                {confirmationOpen && !saved ? renderReviewActions() : null}
              </section>
            ) : null,
          resultScrollKey: `${preview?.hash ?? ''}:${preview?.stale ?? ''}:${generating}:${reviewPending}:${confirmationOpen}`,
        }}
      />
    );
  }

  const feedback =
    load.status === 'error' ? (
      <section className="adaptive-creation" aria-label="恢复创建草稿">
        <p className="adaptive-creation-error" role="alert">
          {load.message}
        </p>
        <button
          type="button"
          onClick={() => {
            setLoad({ status: 'loading' });
            setRefresh((value) => value + 1);
          }}
        >
          重试
        </button>
      </section>
    ) : load.status === 'ready' ? (
      <>
        {(session || openTool || error) && review}
        {!session && previousDraft && (
          <button
            className="skill-secondary-button"
            type="button"
            onClick={() => setSession(previousDraft)}
          >
            继续上次的自适应草稿
          </button>
        )}
      </>
    ) : null;

  const showConversation =
    load.status === 'ready' &&
    (busy === 'turn' ||
      confirmationOpen ||
      session?.evidence.length ||
      session?.adaptation ||
      session?.zipBaseUpload ||
      session?.preview ||
      saved);
  if (showConversation) {
    const messages = teacherMessages(session?.evidence ?? []);
    const guidance = session?.analysisPending
      ? '这次输入已保留。你可以重试分析，也可以继续补充。'
      : (creationQuestion?.text ??
        (unselectedZip
          ? '请先核对 ZIP 中要改编的 Skill，再说明你想怎么改。'
          : pending > 0
            ? `有 ${pending} 条做法待你核对。你可以先查看出处，再决定是否采纳。`
            : session?.goal
              ? '你可以继续补充做法、适用条件或参考材料。说得差不多了，就点「整理总结」核对。'
              : '这个 Skill 要帮谁做什么？可以先说一个它会用到的教学场景。'));
    return (
      <GuidedConversationFrame
        turns={collectConversationTurns(messages)}
        scrollKey={`${session?.id}:${session?.revision}:${busy}:${readingFiles}`}
        sessionId={session?.id}
        hasConversation
        busy={locked || readingFiles}
        input={instruction}
        inputLocked={Boolean(!ready || busy === 'turn')}
        onInput={setInstruction}
        onSend={sendTurn}
        canSend={
          canEdit &&
          !unselectedZip &&
          Boolean(instruction.trim() || materials.length)
        }
        placeholder="补充你的想法，或添加教学材料…"
        documents={materials}
        onFiles={
          canEdit ? (files) => void readFiles(Array.from(files)) : undefined
        }
        onRemoveDocument={
          canEdit
            ? (index) =>
                setMaterials((current) =>
                  current.filter((_, itemIndex) => itemIndex !== index),
                )
            : undefined
        }
        onSummarize={
          session &&
          !saved &&
          (session.goal || session.adaptation || session.preview)
            ? () => setConfirmationOpen(true)
            : undefined
        }
        conversationStatus={
          previousDraft &&
          session && (
            <div className="skill-conversation-status">
              <span>上次的自适应草稿</span>
              <button
                className="skill-secondary-button"
                type="button"
                onClick={() => {
                  setPreviousDraft(session);
                  setSession(null);
                  setOpenTool(null);
                  setInstruction('');
                  setMaterials([]);
                }}
              >
                返回创建首页
              </button>
            </div>
          )
        }
        fileTypes={materialTypes}
        error={
          error && (
            <p className="adaptive-creation-error" role="alert">
              {error}
            </p>
          )
        }
      >
        {messages.map((message) => (
          <div
            className="skill-user-message"
            id={`guided-turn-${message.id}`}
            key={message.id}
          >
            {message.content}
          </div>
        ))}
        {pendingContent && (
          <div className="skill-user-message is-pending">{pendingContent}</div>
        )}
        {saved ? (
          <GuidedAssistantMessage followup={review}>
            这个 Skill 已保存，可以在 Skill 库打开。
          </GuidedAssistantMessage>
        ) : (
          session &&
          busy !== 'turn' && (
            <GuidedAssistantMessage followup={conversationTools}>
              {guidance}
            </GuidedAssistantMessage>
          )
        )}
      </GuidedConversationFrame>
    );
  }

  return (
    <SkillCreationHome
      {...home}
      hideCreationMethods={load.status === 'loading' || load.status === 'error'}
      documents={ready ? materials : home.documents}
      busy={
        home.busy ||
        locked ||
        readingFiles ||
        load.status === 'loading' ||
        load.status === 'error'
      }
      onFiles={ready ? (files) => readFiles(Array.from(files)) : home.onFiles}
      onRemoveDocument={
        ready
          ? (index) => {
              setMaterials((current) =>
                current.filter((_, itemIndex) => itemIndex !== index),
              );
            }
          : home.onRemoveDocument
      }
      adaptive={
        ready
          ? {
              instruction,
              onChange: setInstruction,
              onSubmit: sendTurn,
              onSelectBase: !saved ? () => setOpenTool('base') : undefined,
              onAuthor:
                !saved && !session?.adaptation && !preview
                  ? () => setOpenTool('author')
                  : undefined,
              notice,
              blocked: unselectedZip,
              intro:
                '可以先说一个你想解决的教学问题。遇到需要确认的地方，我会接着问。',
            }
          : undefined
      }
      feedback={feedback}
    />
  );
}

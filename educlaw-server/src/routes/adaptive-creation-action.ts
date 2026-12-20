import { adaptiveCreationHarness } from '../harness/adaptive-creation-harness.js';
import {
  AdaptiveCreationError,
  createAdaptiveCreationService,
} from '../services/adaptive-creation-service.js';
import type { AdaptiveCreationChange, PackageSkill } from '@educlaw/shared';

const service = createAdaptiveCreationService(adaptiveCreationHarness);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invalid(): never {
  throw new AdaptiveCreationError(
    'ADAPTIVE_INVALID_REQUEST',
    '创建请求格式不正确。',
    422,
  );
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function text(value: unknown, allowEmpty = false): string {
  if (typeof value !== 'string' || (!allowEmpty && !value.trim())) invalid();
  return value;
}

function id(value: unknown) {
  const candidate = text(value);
  if (!uuid.test(candidate)) invalid();
  return candidate;
}

function clientMessageId(value: unknown) {
  const candidate = text(value);
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(candidate)) invalid();
  return candidate;
}

function revisionNumber(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    invalid();
  return value;
}

function strings(value: unknown) {
  if (!Array.isArray(value)) invalid();
  return value.map((item) => text(item));
}

function fileEdits(value: unknown) {
  if (!Array.isArray(value)) invalid();
  return value.map((item) => {
    const file = object(item);
    return { path: text(file.path), content: text(file.content) };
  });
}

function hash(value: unknown) {
  const content = text(value);
  if (!/^[a-f0-9]{64}$/.test(content)) invalid();
  return content;
}

function parseChange(input: unknown): AdaptiveCreationChange {
  const body = object(input);
  const revision = revisionNumber(body.revision);

  switch (body.type) {
    case 'turn':
      if (!Array.isArray(body.materials)) invalid();
      return {
        type: 'turn',
        revision,
        ...(body.clientMessageId === undefined
          ? {}
          : { clientMessageId: clientMessageId(body.clientMessageId) }),
        instruction: text(body.instruction, true),
        materials: body.materials.map((input) => {
          const material = object(input);
          return {
            name: text(material.name),
            content: text(material.content),
            ...(material.location === undefined
              ? {}
              : { location: text(material.location) }),
            ...(material.uploadId === undefined
              ? {}
              : { uploadId: text(material.uploadId) }),
          };
        }),
      };
    case 'adopt':
    case 'defer':
    case 'reject':
    case 'localOnly':
      if (
        body.replaceConflicts !== undefined &&
        typeof body.replaceConflicts !== 'boolean'
      )
        invalid();
      return {
        type: body.type,
        revision,
        candidateId: id(body.candidateId),
        replaceConflicts: body.replaceConflicts,
      };
    case 'editRule':
      return {
        type: 'editRule',
        revision,
        candidateId: id(body.candidateId),
        rule: text(body.rule).trim(),
      };
    case 'addRule':
      return { type: 'addRule', revision, rule: text(body.rule).trim() };
    case 'preview':
      if (typeof body.allowPending !== 'boolean') invalid();
      return {
        type: 'preview',
        revision,
        allowPending: body.allowPending,
        ...(body.requestId === undefined
          ? {}
          : { requestId: id(body.requestId) }),
      };
    case 'cancelPreview':
    case 'retryAnalysis':
      return { type: body.type, revision };
    case 'edit':
      return {
        type: 'edit',
        revision,
        skillMd: text(body.skillMd),
        ...(body.files === undefined ? {} : { files: fileEdits(body.files) }),
        ...(body.checkedHash === undefined
          ? {}
          : { checkedHash: hash(body.checkedHash) }),
      };
    case 'resolveBundleMerge':
      return {
        type: body.type,
        revision,
        previewHash: hash(body.previewHash),
        files: fileEdits(body.files),
      };
    case 'author':
      return {
        type: 'author',
        revision,
        name: text(body.name),
        skillMd: text(body.skillMd),
      };
    case 'selectBase': {
      const selection = object(body.selection);
      return {
        type: 'selectBase',
        revision,
        selection: {
          packageId: text(selection.packageId),
          skillVersionId: text(selection.skillVersionId),
        },
      };
    }
    case 'selectZipBase':
      return {
        type: body.type,
        revision,
        uploadId: id(body.uploadId),
        skillId: id(body.skillId),
      };
    case 'adaptationScope':
      if (body.target !== 'new-package' && body.target !== 'original-package')
        invalid();
      return {
        type: 'adaptationScope',
        revision,
        paths: strings(body.paths),
        target: body.target,
      };
    case 'chooseChecklist':
    case 'save':
      return { type: body.type, revision, previewHash: hash(body.previewHash) };
    default:
      return invalid();
  }
}

export function stageAdaptiveZipBase(
  userId: string,
  sessionId: string,
  revision: number,
  fileName: string,
  skills: PackageSkill[],
) {
  return service.stageZipBase(userId, sessionId, revision, fileName, skills);
}

export async function handleAdaptiveCreationAction(
  userId: string,
  input: unknown,
) {
  const request = object(input);
  const enabled = process.env.ADAPTIVE_CREATION_ENABLED === 'true';
  switch (request.type) {
    case 'capability':
      return { enabled };
    case 'start':
    case 'startGuided':
      if (!enabled) {
        throw new AdaptiveCreationError(
          'ADAPTIVE_DISABLED',
          '当前环境未开启新的 Skill 创建入口。',
          404,
        );
      }
      return request.type === 'start'
        ? service.start(userId)
        : service.startGuided(
            userId,
            request.clientMessageId === undefined
              ? undefined
              : clientMessageId(request.clientMessageId),
          );
    case 'get':
      return service.get(userId, id(request.sessionId));
    case 'listArtifacts':
      return service.listArtifacts(userId, id(request.sessionId));
    case 'addArtifact':
      return service.addArtifact(
        userId,
        id(request.sessionId),
        text(request.name).trim(),
      );
    case 'shareEvidence': {
      const share = object(request.share);
      if (!Array.isArray(share.targets) || !share.targets.length) invalid();
      return service.shareEvidence(userId, id(request.sessionId), {
        revision: revisionNumber(share.revision),
        evidenceIds: strings(share.evidenceIds),
        targets: share.targets.map((value) => {
          const target = object(value);
          return {
            artifactId: id(target.artifactId),
            revision: revisionNumber(target.revision),
          };
        }),
      });
    }
    case 'change':
      return service.change(
        userId,
        id(request.sessionId),
        parseChange(request.change),
      );
    default:
      return invalid();
  }
}

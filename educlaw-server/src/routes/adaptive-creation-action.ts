import { adaptiveCreationHarness } from '../harness/adaptive-creation-harness.js';
import {
  AdaptiveCreationError,
  createAdaptiveCreationService,
} from '../services/adaptive-creation-service.js';
import type { AdaptiveCreationChange } from '@educlaw/shared';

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

function parseChange(input: unknown): AdaptiveCreationChange {
  const body = object(input);
  const revision = body.revision;
  if (
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  )
    invalid();

  switch (body.type) {
    case 'turn':
      if (!Array.isArray(body.materials)) invalid();
      return {
        type: 'turn',
        revision,
        instruction: text(body.instruction, true),
        materials: body.materials.map((input) => {
          const material = object(input);
          return {
            name: text(material.name),
            content: text(material.content),
            ...(material.location === undefined
              ? {}
              : { location: text(material.location) }),
          };
        }),
      };
    case 'adopt':
    case 'defer':
      return { type: body.type, revision, candidateId: id(body.candidateId) };
    case 'preview':
      if (typeof body.allowPending !== 'boolean') invalid();
      return { type: 'preview', revision, allowPending: body.allowPending };
    case 'cancelPreview':
    case 'retryAnalysis':
      return { type: body.type, revision };
    case 'edit':
      return { type: 'edit', revision, skillMd: text(body.skillMd) };
    case 'save': {
      const previewHash = text(body.previewHash);
      if (!/^[a-f0-9]{64}$/.test(previewHash)) invalid();
      return { type: 'save', revision, previewHash };
    }
    default:
      return invalid();
  }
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
      if (!enabled) {
        throw new AdaptiveCreationError(
          'ADAPTIVE_DISABLED',
          '当前环境未开启新的 Skill 创建入口。',
          404,
        );
      }
      return service.start(userId);
    case 'get':
      return service.get(userId, id(request.sessionId));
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

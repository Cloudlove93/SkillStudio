import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import type { AdaptiveCreationSession, PackageSkill } from '@educlaw/shared';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import type { AuthedRequest } from '../types.js';
import {
  AdaptiveZipError,
  readAdaptiveZipSkills,
} from '../services/adaptive-zip-base.js';

const zipMediaType = 'application/zip';
const sessionUuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type StageAdaptiveZipBase = (
  userId: string,
  sessionId: string,
  revision: number,
  fileName: string,
  skills: PackageSkill[],
) => Promise<AdaptiveCreationSession>;

const stageZipBaseInDraft: StageAdaptiveZipBase = async (...args) => {
  const { stageAdaptiveZipBase } =
    await import('./adaptive-creation-action.js');
  return stageAdaptiveZipBase(...args);
};

export function createAdaptiveMaterialsRouter(
  stageZipBase: StageAdaptiveZipBase = stageZipBaseInDraft,
): express.Router {
  const router = express.Router();
  router.post(
    '/adaptive-materials/zip/:sessionId/:revision',
    requireAuth,
    (req: Request, res: Response, next: NextFunction) => {
      res.set('Cache-Control', 'no-store');
      next(
        req.is(zipMediaType)
          ? undefined
          : new AdaptiveZipError('ADAPTIVE_ZIP_TYPE', '请上传 ZIP 文件。', 415),
      );
    },
    express.raw({
      type: zipMediaType,
      limit: config.uploadLimitBytes,
      inflate: false,
    }),
    async (req: AuthedRequest, res: Response) => {
      const { sessionId, revision } = req.params;
      const fileName = req.query.name;
      if (
        typeof sessionId !== 'string' ||
        !sessionUuid.test(sessionId) ||
        typeof revision !== 'string' ||
        !/^(0|[1-9]\d*)$/.test(revision) ||
        !Number.isSafeInteger(Number(revision)) ||
        typeof fileName !== 'string' ||
        fileName.length > 255 ||
        !/\.zip$/i.test(fileName) ||
        /[/\\\p{Cc}]/u.test(fileName)
      ) {
        throw new AdaptiveZipError(
          'ADAPTIVE_ZIP_REQUEST',
          'ZIP 底稿请求格式不正确。',
        );
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        throw new AdaptiveZipError(
          'ADAPTIVE_ZIP_INVALID',
          '请上传有效的 ZIP 文件。',
        );
      }
      const skills = readAdaptiveZipSkills(req.body);
      const draft = await stageZipBase(
        req.userId!,
        sessionId,
        Number(revision),
        fileName,
        skills,
      );
      res.json(draft);
    },
    (error: unknown, _req: Request, res: Response, next: NextFunction) => {
      if (res.destroyed) return;
      if (res.headersSent) return next(error);
      if (error && typeof error === 'object' && 'type' in error) {
        if (error.type === 'entity.too.large') {
          res
            .status(413)
            .json({
              code: 'ADAPTIVE_ZIP_SIZE',
              error: 'ZIP 文件超过上传大小限制。',
            });
          return;
        }
        if (error.type === 'encoding.unsupported') {
          res
            .status(415)
            .json({ code: 'ADAPTIVE_ZIP_TYPE', error: '请上传 ZIP 文件。' });
          return;
        }
      }
      if (
        error instanceof Error &&
        'statusCode' in error &&
        typeof error.statusCode === 'number' &&
        error.statusCode >= 400 &&
        error.statusCode < 500 &&
        'code' in error &&
        typeof error.code === 'string' &&
        error.code.startsWith('ADAPTIVE_')
      ) {
        res
          .status(error.statusCode)
          .json({ code: error.code, error: error.message });
        return;
      }
      return next(error);
    },
  );
  return router;
}

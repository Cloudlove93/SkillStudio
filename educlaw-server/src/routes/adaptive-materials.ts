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
  AdaptivePdfError,
  createAdaptivePdfParser,
  type AdaptivePdfParser,
} from '../services/adaptive-pdf-parser.js';
import {
  AdaptiveZipError,
  readAdaptiveZipSkills,
} from '../services/adaptive-zip-base.js';

const maxPdfBytes = 25 * 1024 * 1024;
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
  parsePdf: AdaptivePdfParser = createAdaptivePdfParser(),
  stageZipBase: StageAdaptiveZipBase = stageZipBaseInDraft,
): express.Router {
  const router = express.Router();
  router.post(
    '/adaptive-materials/pdf',
    requireAuth,
    (req: Request, res: Response, next: NextFunction) => {
      res.set('Cache-Control', 'no-store');
      const contentType = req
        .get('Content-Type')
        ?.split(';', 1)[0]
        .trim()
        .toLowerCase();
      next(
        contentType === 'application/pdf'
          ? undefined
          : new AdaptivePdfError('type'),
      );
    },
    express.raw({
      type: 'application/pdf',
      limit: maxPdfBytes,
      inflate: false,
    }),
    async (req: Request, res: Response) => {
      const data: unknown = req.body;
      if (!Buffer.isBuffer(data) || !data.subarray(0, 1024).includes('%PDF-')) {
        throw new AdaptivePdfError('invalid');
      }

      const lease = new AbortController();
      const onClose = () => lease.abort();
      res.once('close', onClose);
      if (res.destroyed) lease.abort();
      try {
        const evidence = await parsePdf(data, lease.signal);
        if (!lease.signal.aborted) res.json({ evidence });
      } catch (error) {
        if (!lease.signal.aborted) throw error;
      } finally {
        res.off('close', onClose);
      }
    },
    (error: unknown, _req: Request, res: Response, next: NextFunction) => {
      if (res.destroyed) return;
      if (res.headersSent) return next(error);
      let failure =
        error instanceof AdaptivePdfError
          ? error
          : new AdaptivePdfError('failed');
      if (error && typeof error === 'object' && 'type' in error) {
        if (error.type === 'entity.too.large')
          failure = new AdaptivePdfError('size');
        if (error.type === 'encoding.unsupported')
          failure = new AdaptivePdfError('type');
      }
      res
        .status(failure.status)
        .json({ code: failure.code, error: failure.message });
    },
  );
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

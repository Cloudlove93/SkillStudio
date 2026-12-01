import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  AdaptivePdfError,
  createAdaptivePdfParser,
  type AdaptivePdfParser,
} from '../services/adaptive-pdf-parser.js';

const maxPdfBytes = 25 * 1024 * 1024;

export function createAdaptiveMaterialsRouter(
  parsePdf: AdaptivePdfParser = createAdaptivePdfParser(),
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
  return router;
}

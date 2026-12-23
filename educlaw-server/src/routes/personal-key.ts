import { Router } from 'express';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import type { AuthedRequest } from '../types.js';
import { savePersonalKey } from '../services/personal-key.js';
import { query } from '../services/db.js';

const router: import('express').Router = Router();
router.route('/settings/api-key').all(requireAuth)
  .get(async (req: AuthedRequest, res) => {
    const status = await query('select 1 from personal_deepseek_keys where user_id=$1', [req.userId]);
    res.set('Cache-Control', 'no-store').json({
      configured: Boolean(status.rowCount),
      serverDefaultAvailable: Boolean(config.llmApiKey.trim()),
    });
  })
  .put(async (req: AuthedRequest, res) => {
    const key = req.body?.key;
    if (typeof key !== 'string' || !/^[\x21-\x7e]{1,2048}$/.test(key.trim())) {
      res.status(400).json({ error: '请输入有效的 API Key' });
      return;
    }
    await savePersonalKey(req.userId!, key.trim());
    res.json({ configured: true });
  })
  .delete(async (req: AuthedRequest, res) => {
    await query('delete from personal_deepseek_keys where user_id=$1', [req.userId]);
    res.json({ configured: false });
  });
export default router;

import { Router } from 'express';
import { FbAccount } from '../models/index.js';
import { encrypt } from '../session/crypto.js';

export const accountsRouter = Router();

/** Danh sách account — KHÔNG trả secret. */
accountsRouter.get('/', async (_req, res) => {
  const accounts = await FbAccount.find()
    .select('-cookiesEnc -fbDtsgEnc')
    .lean();
  res.json(accounts);
});

/**
 * POST /api/accounts — onboard account cào.
 * Body: { label, cookies, fbDtsg?, userAgent?, proxy?, dailyQuota? }
 * cookies/fbDtsg được MÃ HOÁ trước khi lưu.
 */
accountsRouter.post('/', async (req, res) => {
  try {
    const { cookies, fbDtsg, ...rest } = req.body;
    if (!cookies) return res.status(400).json({ error: 'thiếu cookies' });
    const doc = await FbAccount.create({
      ...rest,
      cookiesEnc: encrypt(cookies),
      fbDtsgEnc: fbDtsg ? encrypt(fbDtsg) : null,
    });
    const safe = doc.toObject();
    delete safe.cookiesEnc;
    delete safe.fbDtsgEnc;
    res.status(201).json(safe);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/** Pause / resume account. */
accountsRouter.post('/:id/pause', async (req, res) => {
  const doc = await FbAccount.findByIdAndUpdate(req.params.id, { health: 'blocked' }, { new: true }).select('-cookiesEnc -fbDtsgEnc');
  res.json(doc);
});

accountsRouter.post('/:id/resume', async (req, res) => {
  const doc = await FbAccount.findByIdAndUpdate(
    req.params.id,
    { health: 'ok', cooldownUntil: null, lastError: null },
    { new: true }
  ).select('-cookiesEnc -fbDtsgEnc');
  res.json(doc);
});

export default accountsRouter;

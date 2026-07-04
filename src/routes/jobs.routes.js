import { Router } from 'express';
import { CrawlJob } from '../models/index.js';
import { queues } from '../queues/index.js';

export const jobsRouter = Router();

/** GET /api/jobs — log job gần đây (lọc theo kind/status). */
jobsRouter.get('/', async (req, res) => {
  const { kind, status, limit = 100 } = req.query;
  const q = {};
  if (kind) q.kind = kind;
  if (status) q.status = status;
  res.json(await CrawlJob.find(q).sort('-startedAt').limit(Math.min(Number(limit), 500)).lean());
});

/** GET /api/jobs/queues — tình trạng queue (đang chạy / chờ / lỗi / xong). */
jobsRouter.get('/queues', async (_req, res) => {
  const out = {};
  for (const [name, queue] of Object.entries(queues)) {
    out[name] = await queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed');
  }
  res.json(out);
});

export default jobsRouter;

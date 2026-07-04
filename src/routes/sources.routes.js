import { Router } from 'express';
import { SourceTarget } from '../models/index.js';
import { queues } from '../queues/index.js';

export const sourcesRouter = Router();

/** CRUD source_targets + nút trigger discover thủ công. */
sourcesRouter.get('/', async (_req, res) => {
  res.json(await SourceTarget.find().sort('-createdAt').lean());
});

sourcesRouter.post('/', async (req, res) => {
  try {
    const doc = await SourceTarget.create(req.body);
    res.status(201).json(doc);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

sourcesRouter.patch('/:id', async (req, res) => {
  const doc = await SourceTarget.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!doc) return res.status(404).json({ error: 'not found' });
  res.json(doc);
});

sourcesRouter.delete('/:id', async (req, res) => {
  await SourceTarget.findByIdAndDelete(req.params.id);
  res.status(204).end();
});

/** POST /api/sources/:id/crawl — đẩy 1 job discover ngay. */
sourcesRouter.post('/:id/crawl', async (req, res) => {
  const src = await SourceTarget.findById(req.params.id);
  if (!src) return res.status(404).json({ error: 'not found' });
  const job = await queues.discover.add('discover', { sourceTargetId: src._id.toString() });
  res.json({ enqueued: true, jobId: job.id });
});

export default sourcesRouter;

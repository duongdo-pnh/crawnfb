import { Router } from 'express';
import { RawVideo } from '../models/index.js';

export const videosRouter = Router();

/** GET /api/videos — bảng video, sort theo viralScore desc; lọc topic/status/score/ngày. */
videosRouter.get('/', async (req, res) => {
  const { topic, status, minScore, since, sort = '-viralScore', limit = 50, page = 1 } = req.query;
  const q = {};
  if (topic) q.topic = topic;
  if (status) q.status = status;
  if (minScore) q.viralScore = { $gte: Number(minScore) };
  if (since) q.crawledAt = { $gte: new Date(since) };

  const lim = Math.min(Number(limit), 200);
  const [items, total] = await Promise.all([
    RawVideo.find(q).sort(sort).skip((Number(page) - 1) * lim).limit(lim).lean(),
    RawVideo.countDocuments(q),
  ]);
  res.json({ items, total, page: Number(page), limit: lim });
});

videosRouter.get('/:videoId', async (req, res) => {
  const v = await RawVideo.findOne({ videoId: req.params.videoId }).lean();
  if (!v) return res.status(404).json({ error: 'not found' });
  res.json(v);
});

export default videosRouter;

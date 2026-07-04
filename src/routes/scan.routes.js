import { Router } from 'express';
import { scanPageBrowser } from '../services/scanBrowser.js';
import { upsertDiscovered } from '../services/dedup.js';

export const scanRouter = Router();

/**
 * POST /api/scan — quét 1 page bằng trình duyệt ngầm (Playwright): cuộn để FB tải bài + comment,
 * trả bài viết chi tiết (count + comment + UID). Không cần tạo account/source/doc_id trước.
 * Body: { cookies, page, userAgent?, maxScrolls?, save? }
 */
scanRouter.post('/', async (req, res) => {
  const { cookies, page, userAgent, maxPosts = 20, fullComments = false, maxCommentsPerPost = 200, save = true } = req.body || {};
  if (!cookies || !page) return res.status(400).json({ error: 'cần cookies và page' });

  try {
    const result = await scanPageBrowser({ cookies, page, userAgent, maxPosts, fullComments, maxCommentsPerPost });

    if (save) {
      for (const p of result.posts) {
        await upsertDiscovered({
          videoId: p.postId,
          author: { id: p.author?.uid, name: p.author?.name, url: p.author?.url },
          views: p.views,
          reactions: p.reactions,
          comments: p.comments,
          shares: p.shares,
          caption: p.caption,
          hashtags: p.hashtags,
          commentList: p.commentList,
          permalink: p.permalink,
          topic: 'scan',
          status: 'enriched',
        });
      }
    }

    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message, code: err.code || null });
  }
});

export default scanRouter;

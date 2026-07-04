import { Worker } from 'bullmq';
import { createRedisConnection } from '../db/redis.js';
import { QUEUES } from '../queues/names.js';
import { queues } from '../queues/index.js';
import { logger } from '../config/logger.js';
import { getCrawler } from '../crawlers/registry.js';
import { RawVideo, CrawlJob } from '../models/index.js';
import { patchVideo } from '../services/dedup.js';
import { classifyError } from '../session/health.js';
import * as pool from '../session/AccountPool.js';

const log = logger.child({ mod: 'w:enrich' });

/**
 * Job ENRICH: { videoId } -> lấy đầy đủ metadata + downloadUrl -> status='enriched'
 * -> enqueue SCORE. (downloadUrl hết hạn nhanh nên score+download chạy ngay sau.)
 */
export function startEnrichWorker() {
  return new Worker(
    QUEUES.ENRICH,
    async (job) => {
      const video = await RawVideo.findOne({ videoId: job.data.videoId });
      if (!video) return { skipped: true };

      const crawlJob = await CrawlJob.create({ kind: 'enrich', videoId: video.videoId });
      const lease = await pool.acquire();
      if (!lease) throw Object.assign(new Error('hết account khả dụng'), { code: 'NO_ACCOUNT' });

      try {
        const meta = await getCrawler('facebook').enrich({ videoId: video.videoId }, lease);
        await pool.jitter();

        await patchVideo(video.videoId, { ...meta, status: 'enriched' });
        await queues.score.add('score', { videoId: video.videoId });

        await pool.release(lease.account, 'ok');
        await CrawlJob.updateOne({ _id: crawlJob._id }, { status: 'done', finishedAt: new Date() });
        log.info({ videoId: video.videoId }, 'enrich done');
        return { ok: true };
      } catch (err) {
        const outcome = classifyError(err) === 'blocked' ? 'blocked' : 'transient';
        await pool.release(lease.account, outcome, err.message);
        await CrawlJob.updateOne({ _id: crawlJob._id }, { status: 'error', error: err.message, finishedAt: new Date() });
        throw err;
      }
    },
    { connection: createRedisConnection(), concurrency: 3 }
  );
}

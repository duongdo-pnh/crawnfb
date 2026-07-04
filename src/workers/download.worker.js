import { Worker } from 'bullmq';
import { createRedisConnection } from '../db/redis.js';
import { QUEUES } from '../queues/names.js';
import { logger } from '../config/logger.js';
import { RawVideo, CrawlJob } from '../models/index.js';
import { downloadToStore } from '../services/storage.js';
import { patchVideo } from '../services/dedup.js';
import { classifyError } from '../session/health.js';
import * as pool from '../session/AccountPool.js';

const log = logger.child({ mod: 'w:download' });

/**
 * Job DOWNLOAD: { videoId } -> tải file về data lake -> status='ready'.
 * downloadUrl là signed URL hết hạn nhanh: nếu lỗi DOWNLOAD_URL_EXPIRED -> ném để
 * BullMQ retry; nếu vẫn fail có thể cần re-enrich (TODO: re-enqueue enrich).
 */
export function startDownloadWorker() {
  return new Worker(
    QUEUES.DOWNLOAD,
    async (job) => {
      const video = await RawVideo.findOne({ videoId: job.data.videoId });
      if (!video) return { skipped: true };
      if (!video.downloadUrl) throw Object.assign(new Error('thiếu downloadUrl'), { code: 'NO_URL' });

      const crawlJob = await CrawlJob.create({ kind: 'download', videoId: video.videoId });
      // Tải qua proxy của 1 account để giữ nhất quán IP với phiên đã enrich.
      const lease = await pool.acquire();

      try {
        const { localPath, storageKey, fileSize } = await downloadToStore({
          videoId: video.videoId,
          url: video.downloadUrl,
          proxyAgent: lease?.agent,
        });

        await patchVideo(video.videoId, { localPath, storageKey, fileSize, status: 'ready' });
        if (lease) await pool.release(lease.account, 'ok');
        await CrawlJob.updateOne({ _id: crawlJob._id }, { status: 'done', finishedAt: new Date() });
        log.info({ videoId: video.videoId, fileSize }, 'download ready');
        return { ok: true };
      } catch (err) {
        if (lease) {
          const outcome = classifyError(err) === 'blocked' ? 'blocked' : 'transient';
          await pool.release(lease.account, outcome, err.message);
        }
        await CrawlJob.updateOne({ _id: crawlJob._id }, { status: 'error', error: err.message, finishedAt: new Date() });
        throw err;
      }
    },
    { connection: createRedisConnection(), concurrency: 3 }
  );
}

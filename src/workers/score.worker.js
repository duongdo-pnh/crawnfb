import { Worker } from 'bullmq';
import { createRedisConnection } from '../db/redis.js';
import { QUEUES } from '../queues/names.js';
import { queues } from '../queues/index.js';
import { logger } from '../config/logger.js';
import { config } from '../config/index.js';
import { RawVideo } from '../models/index.js';
import { computeViralScore, passesThreshold } from '../services/viralScore.js';

const log = logger.child({ mod: 'w:score' });

/**
 * Job SCORE (khâu cuối của giai đoạn 1): tính viralScore + cờ `passed`, set status='scored'.
 * GIỮ LẠI MỌI video đã cào để xếp hạng — KHÔNG xoá/skip post dưới ngưỡng.
 * Chỉ khi ENABLE_DOWNLOAD=true (giai đoạn remake) mới enqueue DOWNLOAD cho video đạt ngưỡng.
 */
export function startScoreWorker() {
  return new Worker(
    QUEUES.SCORE,
    async (job) => {
      const video = await RawVideo.findOne({ videoId: job.data.videoId });
      if (!video) return { skipped: true };

      const viralScore = computeViralScore(video);
      const passed = passesThreshold({ viralScore, views: video.views, publishTime: video.publishTime });

      video.viralScore = viralScore;
      video.passed = passed;
      video.status = 'scored';
      await video.save();

      if (passed && config.ENABLE_DOWNLOAD) {
        await queues.download.add('download', { videoId: video.videoId });
        log.info({ videoId: video.videoId, viralScore }, 'scored + passed -> download (remake)');
      } else {
        log.info({ videoId: video.videoId, viralScore, passed }, 'scored');
      }
      return { viralScore, passed };
    },
    { connection: createRedisConnection(), concurrency: 5 }
  );
}

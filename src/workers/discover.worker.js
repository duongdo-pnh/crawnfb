import { Worker } from 'bullmq';
import { createRedisConnection } from '../db/redis.js';
import { QUEUES } from '../queues/names.js';
import { queues } from '../queues/index.js';
import { logger } from '../config/logger.js';
import { config } from '../config/index.js';
import { getCrawler } from '../crawlers/registry.js';
import { SourceTarget, CrawlJob } from '../models/index.js';
import { upsertDiscovered, isKnown } from '../services/dedup.js';
import * as pool from '../session/AccountPool.js';

const log = logger.child({ mod: 'w:discover' });

/**
 * Job DISCOVER: { sourceTargetId } -> lấy video mới từ source -> upsert (dedup) ->
 * enqueue ENRICH cho từng video mới.
 */
export function startDiscoverWorker() {
  return new Worker(
    QUEUES.DISCOVER,
    async (job) => {
      const source = await SourceTarget.findById(job.data.sourceTargetId);
      if (!source || !source.enabled) return { skipped: true };

      const crawlJob = await CrawlJob.create({ kind: 'discover', targetId: source._id });
      const lease = await pool.acquire();
      if (!lease) throw Object.assign(new Error('hết account khả dụng'), { code: 'NO_ACCOUNT' });

      try {
        const crawler = getCrawler('facebook');
        const ctx = {
          ...lease,
          isKnown,
          maxPages: source.maxPages ?? config.CRAWL_MAX_PAGES,
          stopOnKnownId: source.stopOnKnownId ?? config.CRAWL_STOP_ON_KNOWN_ID,
          onCursor: async (cursor) => SourceTarget.updateOne({ _id: source._id }, { lastCursor: cursor }),
        };

        const items = await crawler.discover(source, ctx);
        await pool.jitter();

        let enqueued = 0;
        for (const it of items ?? []) {
          const { video, isNew } = await upsertDiscovered({
            ...it,
            sourceTargetId: source._id,
            topic: source.topic,
            firstSeenViews: it.views ?? null,
          });
          if (isNew) {
            await queues.enrich.add('enrich', { videoId: video.videoId });
            enqueued++;
          }
        }

        await SourceTarget.updateOne({ _id: source._id }, { lastCrawledAt: new Date() });
        await pool.release(lease.account, 'ok');
        await CrawlJob.updateOne({ _id: crawlJob._id }, { status: 'done', finishedAt: new Date() });
        log.info({ source: source.value, found: items?.length ?? 0, enqueued }, 'discover done');
        return { found: items?.length ?? 0, enqueued };
      } catch (err) {
        await handleError(lease, err, crawlJob);
        throw err;
      }
    },
    { connection: createRedisConnection(), concurrency: 2 }
  );
}

async function handleError(lease, err, crawlJob) {
  const { classifyError } = await import('../session/health.js');
  const outcome = classifyError(err) === 'blocked' ? 'blocked' : 'transient';
  await pool.release(lease.account, outcome, err.message);
  await CrawlJob.updateOne({ _id: crawlJob._id }, { status: 'error', error: err.message, finishedAt: new Date() });
}

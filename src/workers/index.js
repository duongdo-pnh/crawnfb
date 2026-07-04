import { connectMongo } from '../db/mongo.js';
import { logger } from '../config/logger.js';
import { config } from '../config/index.js';
import { startDiscoverWorker } from './discover.worker.js';
import { startEnrichWorker } from './enrich.worker.js';
import { startScoreWorker } from './score.worker.js';
import { startDownloadWorker } from './download.worker.js';

const log = logger.child({ mod: 'workers' });

/**
 * Tiến trình worker — chạy tách biệt với API (`npm run worker`).
 * Giai đoạn 1: discover → enrich → score. Worker download chỉ bật khi ENABLE_DOWNLOAD=true.
 */
async function main() {
  await connectMongo();
  const workers = [startDiscoverWorker(), startEnrichWorker(), startScoreWorker()];
  if (config.ENABLE_DOWNLOAD) workers.push(startDownloadWorker());
  const flow = config.ENABLE_DOWNLOAD ? 'discover → enrich → score → download' : 'discover → enrich → score';
  log.info({ count: workers.length, flow }, 'workers started');

  const shutdown = async () => {
    log.info('shutting down workers...');
    await Promise.all(workers.map((w) => w.close()));
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  log.error({ err }, 'workers crashed on boot');
  process.exit(1);
});

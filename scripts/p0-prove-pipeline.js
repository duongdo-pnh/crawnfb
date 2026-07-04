/**
 * P0 — chứng minh pipeline THÔNG (không qua BullMQ): discover → enrich → score → download
 * chạy tuần tự cho 1 page, 1 account. Dùng để xác nhận lõi crawler + storage + DB hoạt động
 * TRƯỚC khi bật queue/pool ở P1.
 *
 * Cách chạy:
 *   1) Tạo .env (xem .env.example) + chạy MongoDB.
 *   2) Onboard 1 account:  POST /api/accounts { label, cookies, userAgent, ... }
 *      (hoặc seedAccount() dưới đây).
 *   3) node scripts/p0-prove-pipeline.js "<page_id_hoặc_url>"
 *
 * Lưu ý: discover cần doc_id/variables đúng với phiên Facebook hiện tại.
 * Script vẫn in rõ từng bước để kiểm tra pipeline đã thông.
 */
import { connectMongo, disconnectMongo } from '../src/db/mongo.js';
import { config } from '../src/config/index.js';
import { logger } from '../src/config/logger.js';
import { getCrawler } from '../src/crawlers/registry.js';
import { SourceTarget } from '../src/models/index.js';
import { upsertDiscovered, isKnown, patchVideo } from '../src/services/dedup.js';
import { computeViralScore, passesThreshold } from '../src/services/viralScore.js';
import { downloadToStore } from '../src/services/storage.js';
import * as pool from '../src/session/AccountPool.js';

const log = logger.child({ mod: 'p0' });

async function main() {
  const pageValue = process.argv[2];
  if (!pageValue) {
    console.error('Dùng: node scripts/p0-prove-pipeline.js "<page_id_hoặc_url>"');
    process.exit(1);
  }

  await connectMongo();
  const source = await SourceTarget.findOneAndUpdate(
    { type: 'page', value: pageValue },
    { $setOnInsert: { type: 'page', value: pageValue, surface: 'reels', topic: 'p0' } },
    { upsert: true, new: true }
  );

  const lease = await pool.acquire();
  if (!lease) {
    log.error('Chưa có account khả dụng — onboard 1 account qua POST /api/accounts trước.');
    await disconnectMongo();
    process.exit(1);
  }

  const crawler = getCrawler('facebook');
  const ctx = { ...lease, isKnown, maxPages: 1, stopOnKnownId: false };

  log.info('① DISCOVER…');
  const items = await crawler.discover(source, ctx);
  log.info({ count: items?.length ?? 0 }, 'discover trả về');

  if (!items?.length) {
    log.warn('0 item — bình thường khi parser/doc_id chưa điền. Plumbing OK.');
    await pool.release(lease.account, 'ok');
    await disconnectMongo();
    return;
  }

  const first = items[0];
  const { video } = await upsertDiscovered({ ...first, sourceTargetId: source._id, topic: source.topic });
  log.info({ videoId: video.videoId }, '② upserted (dedup)');

  log.info('③ ENRICH…');
  const meta = await crawler.enrich({ videoId: video.videoId }, lease);
  await patchVideo(video.videoId, { ...meta, status: 'enriched' });

  log.info('④ SCORE (khâu cuối giai đoạn 1)…');
  const merged = { ...video.toObject(), ...meta };
  const viralScore = computeViralScore(merged);
  const passed = passesThreshold({ viralScore, views: merged.views, publishTime: merged.publishTime });
  await patchVideo(video.videoId, { viralScore, passed, status: 'scored' });
  log.info({ viralScore, passed, views: merged.views, reactions: merged.reactions, comments: merged.comments, shares: merged.shares }, 'SCORED ✓ — pipeline cào+đếm+rank thông!');

  // Tải video CHỈ khi bật ENABLE_DOWNLOAD (giai đoạn AI-remake) — giai đoạn 1 không tải.
  if (config.ENABLE_DOWNLOAD && passed && merged.downloadUrl) {
    log.info('⑤ DOWNLOAD (remake)…');
    const stored = await downloadToStore({ videoId: video.videoId, url: merged.downloadUrl, proxyAgent: lease.agent });
    await patchVideo(video.videoId, { ...stored, status: 'ready' });
    log.info({ ...stored }, 'downloaded ✓');
  }

  await pool.release(lease.account, 'ok');
  await disconnectMongo();
}

main().catch(async (err) => {
  log.error({ err }, 'P0 lỗi');
  await disconnectMongo();
  process.exit(1);
});

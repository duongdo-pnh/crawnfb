/**
 * Dev launcher: khởi động MongoDB IN-MEMORY (không cần cài service) + seed dữ liệu demo
 * + chạy API server. Dùng để xem dự án chạy ngay trên máy chưa có MongoDB.
 *
 *   npm run dev:up
 *
 * LƯU Ý: DB in-memory là TẠM — mất khi tắt tiến trình. Khi làm thật, cài MongoDB local
 * rồi chạy `npm run api` (đọc MONGO_URI trong .env).
 */
import { MongoMemoryServer } from 'mongodb-memory-server';

const mongod = await MongoMemoryServer.create();
process.env.MONGO_URI = mongod.getUri('fb_content_miner');
console.log('🍃 MongoDB in-memory:', process.env.MONGO_URI);

const { connectMongo } = await import('../src/db/mongo.js');
await connectMongo();
// Seed demo CHỈ khi đặt SEED_DEMO=true. Mặc định: DB trống (data thật đến từ cào).
if (process.env.SEED_DEMO === 'true') await seedDemo();
else console.log('🌱 bỏ qua seed demo (SEED_DEMO != true) — DB trống, chờ data cào thật');

await import('../src/index.js'); // API tái dùng connection mongoose hiện có
await import('../src/workers/index.js'); // worker chạy chung tiến trình (chung Mongo in-memory + Redis)

const shutdown = async () => {
  await mongod.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

/** Seed vài bản ghi demo để dashboard có dữ liệu (chỉ khi rỗng). */
async function seedDemo() {
  const { RawVideo, SourceTarget, FbAccount } = await import('../src/models/index.js');
  const { computeViralScore, passesThreshold } = await import('../src/services/viralScore.js');
  const { encrypt } = await import('../src/session/crypto.js');

  if (await RawVideo.estimatedDocumentCount()) return;

  const source = await SourceTarget.create({
    type: 'page',
    value: '100xViralReels',
    topic: 'demo',
    surface: 'reels',
    lastCrawledAt: new Date(),
  });

  await FbAccount.create({
    label: 'demo-acc-01',
    cookiesEnc: encrypt('demo-cookie-placeholder'),
    userAgent: 'Mozilla/5.0 (demo)',
    proxy: { url: 'http://demo:demo@127.0.0.1:1', label: 'demo-proxy' },
    health: 'ok',
    usedToday: 12,
    dailyQuota: 300,
    lastUsedAt: new Date(),
  });

  const samples = [
    { videoId: 'demo_1', caption: 'Mẹo bếp 10 giây 🔥', views: 1_200_000, reactions: 85_000, comments: 4_200, shares: 12_000, ageH: 6 },
    { videoId: 'demo_2', caption: 'Review máy hút bụi giá rẻ', views: 320_000, reactions: 9_800, comments: 640, shares: 410, ageH: 30 },
    { videoId: 'demo_3', caption: 'Outfit đi làm mùa hè', views: 88_000, reactions: 5_400, comments: 220, shares: 95, ageH: 12 },
    { videoId: 'demo_4', caption: 'Pha chế trà sữa tại nhà', views: 2_400_000, reactions: 210_000, comments: 9_100, shares: 41_000, ageH: 20 },
    { videoId: 'demo_5', caption: 'Mèo cute phản ứng đồ chơi', views: 540_000, reactions: 47_000, comments: 1_900, shares: 6_300, ageH: 48 },
    { videoId: 'demo_6', caption: 'Tip tiết kiệm điện', views: 15_000, reactions: 300, comments: 18, shares: 7, ageH: 72 },
  ];

  for (const s of samples) {
    const publishTime = new Date(Date.now() - s.ageH * 3600_000);
    const viralScore = computeViralScore(s);
    const passed = passesThreshold({ viralScore, views: s.views, publishTime });
    await RawVideo.create({
      videoId: s.videoId,
      platform: 'facebook',
      author: { id: '000', name: '100x Viral Reels' },
      sourceTargetId: source._id,
      views: s.views,
      reactions: s.reactions,
      comments: s.comments,
      shares: s.shares,
      caption: s.caption,
      hashtags: ['reels', 'viral'],
      publishTime,
      firstSeenViews: s.views,
      viralScore,
      passed,
      topic: 'demo',
      status: 'scored',
    });
  }
  console.log('🌱 seeded: 6 videos, 1 source, 1 account (demo)');
}

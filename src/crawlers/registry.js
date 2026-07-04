import { FacebookCrawler } from './facebook/FacebookCrawler.js';

/**
 * Registry platform -> crawler. Thêm TikTok/IG/YT sau chỉ cần đăng ký ở đây,
 * pipeline & worker không đổi.
 */
const registry = new Map();

export function registerCrawler(crawler) {
  registry.set(crawler.platform, crawler);
}

export function getCrawler(platform) {
  const c = registry.get(platform);
  if (!c) throw new Error(`Chưa có crawler cho platform: ${platform}`);
  return c;
}

// Đăng ký mặc định.
registerCrawler(new FacebookCrawler());

export default { registerCrawler, getCrawler };

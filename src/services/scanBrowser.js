import { chromium } from 'playwright';
import { parseGraphqlObjects } from '../crawlers/facebook/parser/extract.js';
import {
  extractPostsFromRoots,
  extractScriptJson,
  finalizePosts,
  extractCommentsFromRoots,
  mergeComments,
} from '../crawlers/facebook/parser/page.js';
import { normalizePageUrl } from './scan.js';
import { cookieValue } from '../session/fbAuth.js';
import { logger } from '../config/logger.js';

const log = logger.child({ mod: 'scan-browser' });

const DEFAULT_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const SCROLL_HARD_CAP = 40; // chặn cuộn vô hạn
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Mở panel bình luận (Reel: nút icon aria-label "Bình luận"; post thường cũng có nút này). */
async function openCommentPanel(cp) {
  for (const re of [/^bình luận$/i, /^comment$/i, /^bình luận:/i, /bình luận/i, /comments?/i]) {
    try {
      const btn = cp.getByRole('button', { name: re }).first();
      if (await btn.count()) {
        await btn.click({ timeout: 2500 });
        return true;
      }
    } catch {
      /* thử mẫu kế */
    }
  }
  return false;
}

/** Bấm các nút "Xem thêm bình luận / câu trả lời" trên trang permalink (best-effort). */
async function clickMoreComments(cp) {
  const RE = /xem thêm bình luận|xem thêm câu trả lời|xem .* bình luận trước|view more comments|view previous comments|more comments|previous comments/i;
  try {
    const els = await cp.getByText(RE).all();
    for (const el of els.slice(0, 6)) {
      await el.click({ timeout: 1200 }).catch(() => {});
    }
  } catch {
    /* không có nút -> bỏ qua */
  }
}

function toCookieObjects(cookieStr) {
  const out = [];
  for (const part of String(cookieStr || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (name) out.push({ name, value, domain: '.facebook.com', path: '/' });
  }
  return out;
}

/**
 * Quét bằng trình duyệt ngầm. Cuộn feed tới khi đủ `maxPosts` bài; nếu `fullComments`
 * thì vào từng bài cuộn lấy ĐỦ comment (UID + tên + nội dung).
 *
 * @param {{cookies, page, userAgent?, maxPosts?, fullComments?, maxCommentsPerPost?}} opts
 */
export async function scanPageBrowser({ cookies, page, userAgent, maxPosts = 20, fullComments = false, maxCommentsPerPost = 200 }) {
  const cUser = cookieValue(cookies, 'c_user');
  if (!cUser) throw Object.assign(new Error('Cookie thiếu c_user (chưa đăng nhập?)'), { code: 'NO_C_USER' });
  const url = normalizePageUrl(page);
  maxPosts = Math.min(Math.max(Number(maxPosts) || 20, 1), 200);

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--disable-notifications'],
  });

  try {
    const context = await browser.newContext({ userAgent: userAgent || DEFAULT_UA, locale: 'vi-VN' });
    await context.addCookies(toCookieObjects(cookies));

    // ── Cuộn feed tới khi đủ maxPosts bài ──
    const feedTexts = [];
    const pg = await context.newPage();
    pg.on('response', (r) => {
      if (r.url().includes('/api/graphql/') && r.status() === 200) r.text().then((t) => feedTexts.push(t)).catch(() => {});
    });
    await pg.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch((e) => log.warn({ e: e.message }, 'goto timeout'));
    if (/\/login|\/checkpoint/.test(pg.url())) {
      throw Object.assign(new Error('Cookie hết hạn / checkpoint (bị chuyển hướng login).'), { code: 'CHECKPOINT' });
    }

    const byId = extractPostsFromRoots(extractScriptJson(await pg.content()));
    let processed = 0;
    let stagnant = 0; // số lần cuộn liên tiếp KHÔNG ra bài mới (hết feed)
    for (let i = 0; i < SCROLL_HARD_CAP && byId.size < maxPosts; i++) {
      const before = byId.size;
      await pg.mouse.wheel(0, 6000).catch(() => {});
      await sleep(1700);
      while (processed < feedTexts.length) extractPostsFromRoots(parseGraphqlObjects(feedTexts[processed++]), byId);
      stagnant = byId.size > before ? 0 : stagnant + 1;
      if (stagnant >= 4) break; // cuộn 4 lần không thêm bài -> hết feed
    }
    await pg.close().catch(() => {});

    let posts = finalizePosts(byId).slice(0, maxPosts);

    // ── (tuỳ chọn) Vào từng bài lấy ĐỦ comment ──
    let commentPagesDone = 0;
    if (fullComments) {
      for (const p of posts) {
        if (!p.permalink) continue;
        try {
          const cTexts = [];
          const cp = await context.newPage();
          cp.on('response', (r) => {
            if (r.url().includes('/api/graphql/') && r.status() === 200) r.text().then((t) => cTexts.push(t)).catch(() => {});
          });
          await cp.goto(p.permalink, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
          await sleep(2500);
          await openCommentPanel(cp); // QUAN TRỌNG: mở panel comment (Reel: nút icon "Bình luận") trước khi cuộn
          await sleep(2500);
          mergeComments(p.commentList, extractCommentsFromRoots(extractScriptJson(await cp.content())));
          // Giới hạn cuộn vừa phải: cuộn reel quá đà sẽ trượt sang reel kế -> nhiễm comment bài khác.
          let stagnantC = 0;
          for (let s = 0; s < 16 && p.commentList.length < maxCommentsPerPost; s++) {
            const before = p.commentList.length;
            await cp.mouse.wheel(0, 2200).catch(() => {});
            await clickMoreComments(cp);
            await sleep(1200);
            mergeComments(p.commentList, extractCommentsFromRoots(cTexts.flatMap((t) => parseGraphqlObjects(t))));
            stagnantC = p.commentList.length > before ? 0 : stagnantC + 1;
            if (stagnantC >= 4) break;
          }
          p.commentList = p.commentList.slice(0, maxCommentsPerPost);
          commentPagesDone++;
          await cp.close().catch(() => {});
        } catch (e) {
          log.warn({ post: p.postId, e: e.message }, 'lấy comment bài lỗi (bỏ qua)');
        }
      }
    }

    await browser.close().catch(() => {});

    const totalComments = posts.reduce((s, p) => s + p.commentList.length, 0);
    log.info({ url, cUser, posts: posts.length, comments: totalComments, fullComments, commentPagesDone }, 'browser scan done');
    return { url, account: cUser, count: posts.length, totalComments, posts, via: 'browser' };
  } catch (err) {
    await browser.close().catch(() => {});
    throw err;
  }
}

export default { scanPageBrowser };

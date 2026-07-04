import { request, ProxyAgent } from 'undici';
import { extractPostsFromHtml } from '../crawlers/facebook/parser/page.js';
import { cookieValue } from '../session/fbAuth.js';
import { detectCheckpoint } from '../session/health.js';
import { logger } from '../config/logger.js';

const log = logger.child({ mod: 'scan' });

/**
 * QUÉT NHANH 1 page chỉ với cookie + page — giống tool cũ. KHÔNG tính điểm.
 * Lấy: count (react/comment/share/view) + comment chi tiết (UID + tên + nội dung) + tác giả.
 * Cách làm: GET HTML www bằng cookie → bóc JSON nhúng trong <script> (extractPostsFromHtml).
 *
 * Lưu ý: 1 lần GET chỉ có lô post ĐẦU + vài comment xem trước. Muốn nhiều post/comment hơn
 * cần phân trang GraphQL (doc_id) — bước sau.
 */

/** Chuẩn hoá input page → URL. Nhận id số, username, hoặc URL đầy đủ. */
export function normalizePageUrl(input) {
  const v = String(input || '').trim();
  if (!v) throw Object.assign(new Error('thiếu page'), { code: 'NO_PAGE' });
  if (/^https?:\/\//i.test(v)) return v;
  if (/^\d+$/.test(v)) return `https://www.facebook.com/${v}`;
  return `https://www.facebook.com/${v.replace(/^\/+/, '')}`;
}

const DEFAULT_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

export async function scanPage({ cookies, page, userAgent, proxyUrl }) {
  const cUser = cookieValue(cookies, 'c_user');
  if (!cUser) throw Object.assign(new Error('Cookie thiếu c_user (chưa đăng nhập?)'), { code: 'NO_C_USER' });

  const url = normalizePageUrl(page);
  const agent = proxyUrl ? new ProxyAgent(proxyUrl) : undefined;

  const res = await request(url, {
    method: 'GET',
    dispatcher: agent,
    // FB trả 400 nếu thiếu header trình duyệt — gửi đủ sec-ch-ua/sec-fetch để được phục vụ trang đầy đủ.
    headers: {
      cookie: cookies,
      'user-agent': userAgent || DEFAULT_UA,
      'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'accept-language': 'vi-VN,vi;q=0.9,en;q=0.8',
      'sec-ch-ua': '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
      'sec-ch-ua-mobile': '?0',
      'sec-ch-ua-platform': '"macOS"',
      'sec-fetch-dest': 'document',
      'sec-fetch-mode': 'navigate',
      'sec-fetch-site': 'none',
      'sec-fetch-user': '?1',
      'upgrade-insecure-requests': '1',
    },
    maxRedirections: 0,
  });

  // Checkpoint đáng tin nhất = bị REDIRECT tới login/checkpoint.
  // KHÔNG quét body chung chung: trang feed www (vài MB) chứa chữ "checkpoint" trong JS → báo nhầm.
  const finalUrl = res.headers.location || '';
  if (res.statusCode >= 300 && res.statusCode < 400 && detectCheckpoint({ finalUrl })) {
    throw Object.assign(new Error('Cookie hết hạn / checkpoint (bị chuyển hướng login).'), { code: 'CHECKPOINT' });
  }

  const html = await res.body.text();
  const posts = extractPostsFromHtml(html);

  // Chỉ khi KHÔNG bóc được bài mới phân biệt: login-wall (cookie hỏng) vs trang không có post.
  if (posts.length === 0 && isLoginWall(html)) {
    throw Object.assign(new Error('Cookie không hợp lệ — trang trả về màn hình đăng nhập.'), { code: 'CHECKPOINT' });
  }

  const totalComments = posts.reduce((s, p) => s + p.commentList.length, 0);
  log.info({ url, cUser, posts: posts.length, comments: totalComments }, 'scan done');
  return { url, account: cUser, count: posts.length, totalComments, posts };
}

/** Trang trả về có phải màn hình đăng nhập không (cookie hỏng). Xét phần đầu HTML. */
function isLoginWall(html) {
  const head = String(html).slice(0, 6000);
  return /name="pass"|id="loginbutton"|login_form|Đăng nhập vào Facebook|Log in to Facebook|Log into Facebook/i.test(head);
}

export default { scanPage, normalizePageUrl };

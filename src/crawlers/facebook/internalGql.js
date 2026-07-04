import { request } from 'undici';
import { logger } from '../../config/logger.js';
import { detectCheckpoint } from '../../session/health.js';
import { refreshFbDtsg, cookieValue } from '../../session/fbAuth.js';
import { parseFeed, parseVideoNode } from './parser/index.js';
import { docIdFor, buildVariables, setCursor } from './parser/docIds.js';

const log = logger.child({ mod: 'fb-internalGql' });
const GQL_ENDPOINT = 'https://www.facebook.com/api/graphql/';

/**
 * Internal GraphQL qua phiên đăng nhập hợp lệ.
 * Cần doc_id tươi (account.docIds hoặc DEFAULTS trong docIds.js)
 * và shape variables đúng với doc_id đang dùng.
 */

/** Gọi 1 request GraphQL. Tự refresh fb_dtsg nếu thiếu. Phát hiện checkpoint -> ném code CHECKPOINT. */
async function callGraphql({ docId, friendlyName, variables, ctx }) {
  if (!ctx.fbDtsg) {
    const { fbDtsg } = await refreshFbDtsg({ cookies: ctx.cookies, agent: ctx.agent, userAgent: ctx.account?.userAgent });
    ctx.fbDtsg = fbDtsg;
  }
  const userId = cookieValue(ctx.cookies, 'c_user') || '';

  const body = new URLSearchParams({
    av: userId,
    __user: userId,
    __a: '1',
    fb_dtsg: ctx.fbDtsg ?? '',
    doc_id: docId,
    fb_api_req_friendly_name: friendlyName ?? '',
    variables: JSON.stringify(variables ?? {}),
    server_timestamps: 'true',
  });

  const res = await request(GQL_ENDPOINT, {
    method: 'POST',
    dispatcher: ctx.agent,
    headers: {
      cookie: ctx.cookies ?? '',
      'user-agent': ctx.account?.userAgent ?? 'Mozilla/5.0',
      'content-type': 'application/x-www-form-urlencoded',
      'x-fb-friendly-name': friendlyName ?? '',
      origin: 'https://www.facebook.com',
      referer: 'https://www.facebook.com/',
    },
    body: body.toString(),
    maxRedirections: 0,
  });

  const finalUrl = res.headers.location || '';
  if (res.statusCode >= 300 && res.statusCode < 400 && detectCheckpoint({ finalUrl })) {
    throw Object.assign(new Error('checkpoint/login redirect'), { code: 'CHECKPOINT', finalUrl });
  }
  const text = await res.body.text();
  if (detectCheckpoint({ body: text })) {
    throw Object.assign(new Error('checkpoint trong body'), { code: 'CHECKPOINT', body: text.slice(0, 500) });
  }
  if (res.statusCode !== 200) {
    throw Object.assign(new Error(`graphql HTTP ${res.statusCode}`), { statusCode: res.statusCode });
  }
  return text;
}

/**
 * DISCOVER: lấy video mới từ page/creator. Incremental + bounded:
 * dừng khi gặp videoId đã biết (ctx.isKnown) hoặc vượt maxPages.
 */
export async function discover(source, ctx) {
  const surface = source.surface || 'reels';
  const docId = docIdFor(ctx.account, surface);
  if (!docId) {
    log.warn({ surface }, 'thiếu doc_id — cần harvester/extension bơm vào account.docIds (xem docIds.js)');
    return [];
  }

  const out = [];
  const seen = new Set();
  let variables = buildVariables(source, source.lastCursor || null);
  const maxPages = ctx.maxPages ?? 10;
  let consecutiveEmpty = 0;

  for (let page = 0; page < maxPages; page++) {
    const text = await callGraphql({ docId, friendlyName: surface, variables, ctx });
    const { items, endCursor, hasNext } = parseFeed(text, source.value);

    let added = 0;
    for (const it of items) {
      if (!it.videoId || seen.has(it.videoId)) continue;
      if (ctx.stopOnKnownId && ctx.isKnown && (await ctx.isKnown(it.videoId))) {
        log.info({ videoId: it.videoId }, 'gặp video đã biết -> dừng (incremental)');
        return out;
      }
      seen.add(it.videoId);
      out.push(it);
      added++;
    }

    consecutiveEmpty = added === 0 ? consecutiveEmpty + 1 : 0;
    if (consecutiveEmpty >= 3) break; // hết tail thật sau nhiều trang rỗng
    if (!hasNext || !endCursor) break;

    setCursor(variables, endCursor);
    if (ctx.onCursor) await ctx.onCursor(endCursor); // worker lưu lastCursor để resume
  }

  log.info({ source: source.value, total: out.length }, 'discover xong');
  return out;
}

/**
 * ENRICH: metadata đầy đủ + downloadUrl. downloadUrl là signed URL HẾT HẠN NHANH
 * -> worker download NGAY sau enrich.
 */
export async function enrich(video, ctx) {
  const docId = docIdFor(ctx.account, 'videoNode');
  if (!docId) {
    // Nhiều trường hợp feed đã kèm đủ metadata + downloadUrl -> enrich có thể no-op.
    log.warn('thiếu doc_id videoNode — dựa vào metadata đã có từ discover');
    return {};
  }
  const text = await callGraphql({
    docId,
    friendlyName: 'CometVideoRootQuery',
    variables: { videoID: video.videoId, id: video.videoId },
    ctx,
  });
  return parseVideoNode(text);
}

export default { discover, enrich };

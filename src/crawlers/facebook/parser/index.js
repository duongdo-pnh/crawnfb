import { logger } from '../../../config/logger.js';
import {
  parseGraphqlObjects,
  iterJsonDicts,
  textFromEntity,
  metricFromDict,
  metricFromRegion,
  extractCreationTimeFromRegion,
  extractContentUrl,
  extractConnectionPageInfo,
  extractDownloadUrl,
  extractHashtags,
  decodeJsonString,
} from './extract.js';

const log = logger.child({ mod: 'fb-parser' });

/**
 * Parser response GraphQL Facebook.
 * Nguyên tắc: gặp schema lạ -> onSchemaDrift() (log cảnh báo) + skip, KHÔNG crash pipeline.
 */

const METRIC_KEYS = {
  reactions: ['reaction_count', 'reaction_count_reduced', 'total_reaction_count', 'like_count', 'reactors'],
  comments: ['comment_count', 'comment_count_reduced', 'comments', 'total_comment_count'],
  shares: ['share_count', 'share_count_reduced', 'shares'],
  views: ['play_count', 'play_count_reduced', 'view_count', 'video_view_count', 'video_view_count_reduced', 'video_play_count'],
};

const CREATION_KEYS = ['creation_time', 'creationTime', 'publish_time', 'publishTime', 'created_time', 'createdTime', 'publishedAt'];

/** Trích actor (tác giả) từ node. */
function actorFromObj(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const id = String(obj.id || obj.uid || obj.__id || '');
  let name = obj.name || obj.short_name || obj.display_name || '';
  if (name && typeof name === 'object') name = textFromEntity(name);
  name = String(name || '');
  const url = obj.url || obj.profile_url || obj.profile_uri || '';
  if (!id || !name) return null;
  return { id, name, url: url || `https://www.facebook.com/profile.php?id=${id}` };
}

/** Tìm tác giả tốt nhất trong cây (owner/owning_profile/author/actor). */
function findAuthor(roots) {
  for (const root of roots) {
    for (const obj of iterJsonDicts(root)) {
      for (const key of ['owner', 'owning_profile', 'author', 'actor', 'video_owner', 'creation_actor']) {
        const a = actorFromObj(obj[key]);
        if (a) return a;
      }
    }
  }
  return {};
}

/**
 * @returns {{ items: Array, endCursor: string|null, hasNext: boolean }}
 * item: { videoId, views, reactions, comments, shares, caption, hashtags, publishTime, downloadUrl, permalink, author }
 */
export function parseFeed(responseText, pageUrl = 'https://www.facebook.com') {
  const roots = parseGraphqlObjects(responseText);
  const content = new Map();

  const ensure = (id, type, region = '') => {
    if (!content.has(id)) {
      content.set(id, {
        videoId: id,
        type,
        caption: '',
        permalink: extractContentUrl(region, type, id, pageUrl),
        publishTimeTs: extractCreationTimeFromRegion(region),
        reactions: metricFromRegion(region, METRIC_KEYS.reactions) || 0,
        comments: metricFromRegion(region, METRIC_KEYS.comments) || 0,
        shares: metricFromRegion(region, METRIC_KEYS.shares) || 0,
        views: metricFromRegion(region, METRIC_KEYS.views),
        downloadUrl: null,
      });
    }
    return content.get(id);
  };

  // ── Pha 1: duyệt JSON object (chính xác nhất) ──
  for (const root of roots) {
    for (const obj of iterJsonDicts(root)) {
      let id = String(obj.post_id || obj.video_id || obj.videoID || '');
      let type = obj.__typename === 'Reel' || obj.__typename === 'Video' || obj.video_id || obj.videoID ? 'Reel' : 'Post';
      if (!id) {
        const url = obj.url || obj.wwwURL || '';
        const m = typeof url === 'string' && url.match(/\/(?:reel|watch)\/(\d+)/);
        if (m) {
          id = m[1];
          type = 'Reel';
        }
      }
      if (!id) continue;

      const item = ensure(id, type);
      const message = textFromEntity(obj.message) || textFromEntity(obj.title) || '';
      if (message.length > item.caption.length) item.caption = message;

      const url = obj.url || obj.wwwURL || '';
      if (typeof url === 'string' && url.includes(id)) item.permalink = url.replace(/\\\//g, '/');

      for (const key of CREATION_KEYS) {
        if (typeof obj[key] === 'number') {
          item.publishTimeTs = item.publishTimeTs || obj[key];
          break;
        }
      }
      for (const [field, keys] of Object.entries(METRIC_KEYS)) {
        const v = metricFromDict(obj, keys);
        if (v != null) item[field] = field === 'views' ? Math.max(item[field] ?? 0, v) : Math.max(item[field] || 0, v);
      }
      const dl = extractDownloadUrl(obj);
      if (dl) item.downloadUrl = dl;
    }
  }

  // ── Pha 2: fallback regex trên text thô (bắt video JSON walk bỏ sót) ──
  const text = String(responseText);
  const patterns = [
    ['Post', /"post_id"\s*:\s*"(\d{6,})"/g],
    ['Reel', /\\?\/reel\\?\/(\d{6,})\\?\//g],
    ['Reel', /"(?:video_id|videoID)"\s*:\s*"(\d{6,})"/g],
  ];
  for (const [type, pattern] of patterns) {
    for (const match of text.matchAll(pattern)) {
      const id = match[1];
      const lineStart = text.lastIndexOf('\n', match.index);
      const start = lineStart !== -1 ? lineStart + 1 : Math.max(0, match.index - 1000);
      const endNl = text.indexOf('\n', match.index + match[0].length);
      const end = endNl !== -1 ? endNl : match.index + 6000;
      const region = text.slice(start, end);
      const item = ensure(id, type, region);
      for (const cpat of [
        /"message"\s*:\s*\{"text"\s*:\s*"((?:[^"\\]|\\.)*)"/,
        /"text"\s*:\s*"((?:[^"\\]|\\.){10,})"/,
        /"title"\s*:\s*\{"text"\s*:\s*"((?:[^"\\]|\\.)*)"/,
        /"description"\s*:\s*\{"text"\s*:\s*"((?:[^"\\]|\\.)*)"/,
      ]) {
        const cm = region.match(cpat);
        if (cm) {
          const cand = decodeJsonString(cm[1]);
          if (cand.length > item.caption.length) item.caption = cand;
          break;
        }
      }
      for (const [field, keys] of Object.entries(METRIC_KEYS)) {
        const v = metricFromRegion(region, keys);
        if (v != null) item[field] = field === 'views' ? Math.max(item[field] ?? 0, v) : Math.max(item[field] || 0, v);
      }
      item.publishTimeTs = item.publishTimeTs || extractCreationTimeFromRegion(region);
    }
  }

  const author = findAuthor(roots);
  const items = [...content.values()].map((it) => normalize(it, author));

  if (items.length === 0) onSchemaDrift('parseFeed: 0 item — kiểm tra doc_id/variables hoặc schema đã đổi', responseText);

  const { endCursor, hasNext } = extractConnectionPageInfo(responseText, roots);
  return { items, endCursor, hasNext };
}

/** Enrich 1 video node -> metadata đầy đủ + downloadUrl. */
export function parseVideoNode(responseText) {
  const { items } = parseFeed(responseText);
  if (items.length === 0) {
    onSchemaDrift('parseVideoNode: không trích được video node', responseText);
    return { views: null, reactions: 0, comments: 0, shares: 0, caption: '', hashtags: [], publishTime: null, durationSec: null, downloadUrl: null, author: {} };
  }
  // Node giàu dữ liệu nhất (có downloadUrl/nhiều metric) thường là item đầu hoặc views lớn nhất.
  const best = items.slice().sort((a, b) => (b.downloadUrl ? 1 : 0) - (a.downloadUrl ? 1 : 0) || (b.views ?? 0) - (a.views ?? 0))[0];

  // durationSec từ text thô (length_in_second / playable_duration_in_ms).
  let durationSec = null;
  const dm = String(responseText).match(/"(?:length_in_second|playable_duration_in_second)"\s*:\s*(\d+)/);
  const dms = String(responseText).match(/"playable_duration_in_ms"\s*:\s*(\d+)/);
  if (dm) durationSec = parseInt(dm[1], 10);
  else if (dms) durationSec = Math.round(parseInt(dms[1], 10) / 1000);

  return {
    views: best.views ?? null,
    reactions: best.reactions || 0,
    comments: best.comments || 0,
    shares: best.shares || 0,
    caption: best.caption || '',
    hashtags: extractHashtags(best.caption || ''),
    publishTime: best.publishTimeTs ? new Date(best.publishTimeTs * 1000) : null,
    durationSec,
    downloadUrl: best.downloadUrl || null,
    author: best.author || {},
  };
}

/** Chuẩn hoá item feed -> shape dùng ở pipeline. */
function normalize(it, author) {
  return {
    videoId: it.videoId,
    views: it.views ?? null,
    reactions: it.reactions || 0,
    comments: it.comments || 0,
    shares: it.shares || 0,
    caption: it.caption || '',
    hashtags: extractHashtags(it.caption || ''),
    publishTime: it.publishTimeTs ? new Date(it.publishTimeTs * 1000) : null,
    downloadUrl: it.downloadUrl || null,
    permalink: it.permalink || null,
    author: author || {},
  };
}

function onSchemaDrift(reason, sample) {
  log.warn({ reason, sample: String(sample).slice(0, 300) }, 'FB SCHEMA DRIFT — cần cập nhật parser/doc_id');
}

export { parseGraphqlObjects } from './extract.js';
export default { parseFeed, parseVideoNode };

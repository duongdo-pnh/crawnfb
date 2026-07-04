import { updateGraphqlVariableKeys } from './extract.js';

/**
 * Registry doc_id + builder variables. doc_id của FB ĐỔI LIÊN TỤC -> không hardcode làm
 * nguồn chân lý. Thứ tự ưu tiên:
 *   1) account.docIds (extension/harvester bơm vào — tươi nhất)
 *   2) scanDocIdsFromText() quét từ JS bundle / HTML
 *   3) DEFAULTS (fallback tay khi gãy)
 */
const DEFAULTS = {
  reels: '',
  videos: '',
  feed: '',
  videoNode: '',
};

/** Tên friendly query ứng viên cho mỗi surface (giúp scanner tìm đúng doc_id). */
export const SURFACE_QUERY_NAMES = {
  reels: ['CometPageReelsTabContentRootQuery', 'ProfileCometVideosTabRefetchQuery', 'CometProfileReelsRootQuery'],
  videos: ['CometPageVideoHubRootQuery', 'ProfileCometVideosTabRootQuery'],
  feed: ['ProfileCometTimelineFeedQuery', 'CometModernPageFeedPaginationQuery', 'TimelineFeedQuery'],
  videoNode: ['CometVideoHomeFeedVideoNodeQuery', 'CometVideoRootQuery'],
};

/**
 * Chuỗi con để NHẬN DIỆN 1 query bắt được (qua x-fb-friendly-name / post body) có phải feed không.
 * Dùng cho harvester quan sát traffic thật.
 */
export const FEED_QUERY_HINTS = [
  'TimelineFeed', 'PagePosts', 'CometFeed', 'FeedPagination', 'ProfileComet',
  'PageComet', 'CometModernPage', 'CometTimeline', 'ProfileTimeline', 'PageTimeline',
  'VideoFeed', 'FeedUnit', 'PinnedPost', 'ProfileRoot',
];

/** Một query bắt được có phải feed query không (để harvester chọn đúng doc_id). */
export function isFeedQuery(friendlyNameOrBody = '') {
  return FEED_QUERY_HINTS.some((h) => String(friendlyNameOrBody).includes(h));
}

export function docIdFor(account, surface) {
  const fromAccount = account?.docIds?.get?.(surface) ?? account?.docIds?.[surface];
  return fromAccount || DEFAULTS[surface] || '';
}

/**
 * Quét doc_id của các query name trong text (JS bundle hoặc HTML).
 *   A: "QueryName" ... "id":"NUMBER"
 *   B: "id":"NUMBER","name":"QueryName"
 *   C: exports = { ... "id":"NUMBER" ... "QueryName" } (cả 2 chiều)
 * @returns {Record<string, string>} { queryName: docId }
 */
export function scanDocIdsFromText(text, queryNames) {
  const found = {};
  const src = String(text || '');
  for (const qname of queryNames) {
    const q = qname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [
      new RegExp(`"${q}[^"]*"[\\s\\S]{0,400}"id"\\s*:\\s*"(\\d{8,})"`),
      new RegExp(`"id"\\s*:\\s*"(\\d{8,})"\\s*,\\s*"name"\\s*:\\s*"${q}`),
      new RegExp(`exports\\s*=\\s*\\{[^{}]{0,300}"id"\\s*:\\s*"(\\d{8,})"[^{}]{0,200}"${q}`),
      new RegExp(`exports\\s*=\\s*\\{[^{}]{0,200}"${q}[^{}]{0,200}"id"\\s*:\\s*"(\\d{8,})"`),
    ];
    for (const pat of patterns) {
      const m = src.match(pat);
      if (m) {
        found[qname] = m[1];
        break;
      }
    }
  }
  return found;
}

/**
 * Build `variables` cho query feed. Cấu trúc tuỳ doc_id -> tách riêng để dễ cập nhật.
 * TODO(team): khớp đúng shape variables của doc_id đang dùng (id, count, cursor).
 */
export function buildVariables(source, cursor) {
  return {
    id: source.value,
    count: 8,
    cursor: cursor || null,
    scale: 1,
  };
}

/** Đặt cursor vào variables (xử lý cả key 'cursor' lẫn 'after'). */
export function setCursor(variables, cursor) {
  const updated = updateGraphqlVariableKeys(variables, ['cursor', 'after'], cursor);
  if (!updated) variables.cursor = cursor;
  return variables;
}

export default { docIdFor, scanDocIdsFromText, buildVariables, setCursor, SURFACE_QUERY_NAMES, FEED_QUERY_HINTS, isFeedQuery };

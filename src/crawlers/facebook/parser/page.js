import { iterJsonDicts, textFromEntity, metricFromDict, extractHashtags } from './extract.js';
import { logger } from '../../../config/logger.js';

const log = logger.child({ mod: 'fb-page-parser' });

/**
 * Bóc bài viết CHI TIẾT từ HTML www.facebook.com (server-render).
 * Khác parser GraphQL (line-JSON): trang www nhúng dữ liệu trong <script type="application/json">.
 * Lấy: count (react/comment/share/view) + comment chi tiết (UID + tên + nội dung) + tác giả.
 *
 * Duyệt JSON theo TỪNG story → count không bị lẫn giữa các bài (khác hẳn cách regex cũ).
 */

const SCRIPT_RE = /<script type="application\/json"[^>]*>(.*?)<\/script>/gs;

const KEYS = {
  reactions: ['reaction_count', 'i18n_reaction_count', 'reaction_count_reduced', 'reactors'],
  comments: ['comment_count', 'total_comment_count', 'i18n_comment_count', 'comments'],
  shares: ['share_count', 'i18n_share_count', 'reshare_count', 'share_count_reduced'],
  views: ['play_count', 'video_view_count', 'feedback_video_view_count', 'view_count'],
};

/** Parse mọi block <script type="application/json"> thành object. */
export function extractScriptJson(html) {
  const out = [];
  for (const m of String(html).matchAll(SCRIPT_RE)) {
    try {
      out.push(JSON.parse(m[1]));
    } catch {
      /* block không phải JSON hợp lệ -> bỏ */
    }
  }
  return out;
}

/** Actor → {uid, name, url}. */
function actor(a) {
  if (!a || typeof a !== 'object') return null;
  const uid = String(a.id || a.uid || '');
  const name = typeof a.name === 'string' ? a.name : textFromEntity(a.name);
  if (!uid && !name) return null;
  return { uid, name: name || '', url: a.url || (uid ? `https://www.facebook.com/${uid}` : null) };
}

/** Bóc comment (UID + tên + nội dung) trong cây con của 1 story. */
function collectComments(node) {
  const seen = new Set();
  const out = [];
  for (const o of iterJsonDicts(node)) {
    // node comment: có body{text} + author + id/legacy_fbid
    const hasBody = o.body && (typeof o.body.text === 'string');
    if (!hasBody || !(o.author || o.actor)) continue;
    const id = String(o.id || o.legacy_fbid || '');
    const au = actor(o.author || o.actor);
    if (!au || !au.uid) continue;
    const key = id || `${au.uid}:${o.body.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      commentId: id,
      uid: au.uid,
      name: au.name,
      text: o.body.text,
      time: typeof o.created_time === 'number' ? o.created_time : null,
    });
  }
  return out;
}

/** Caption tốt nhất trong story (object message dài nhất). */
function findCaption(node) {
  let best = '';
  for (const o of iterJsonDicts(node)) {
    if (o.message && (typeof o.message === 'string' || o.message.text != null)) {
      const t = textFromEntity(o.message);
      if (t.length > best.length) best = t;
    }
  }
  return best;
}

/** Tác giả story: actors[0] hoặc trong comet_sections. */
function findAuthor(node) {
  if (Array.isArray(node.actors) && node.actors[0]) {
    const a = actor(node.actors[0]);
    if (a) return a;
  }
  for (const o of iterJsonDicts(node)) {
    for (const k of ['owner', 'owning_profile', 'actor', 'author']) {
      const a = actor(o[k]);
      if (a) return a;
    }
  }
  return {};
}

/**
 * Bóc post từ danh sách object JSON đã parse (dùng chung cho HTML lẫn response GraphQL).
 * @param {object[]} roots
 * @param {Map} [byId] tích luỹ qua nhiều lần gọi (để gộp khi cuộn nhiều trang)
 * @returns {Map<string, post>}
 */
export function extractPostsFromRoots(roots, byId = new Map()) {
  for (const root of roots) {
    for (const o of iterJsonDicts(root)) {
      const postId = String(o.post_id || '');
      if (!postId) continue;
      const isStory = o.__typename === 'Story' || 'feedback' in o || 'comet_sections' in o;
      if (!isStory) continue;

      const commentList = collectComments(o);
      const post = {
        postId,
        permalink: o.permalink_url || o.wwwURL || null,
        author: findAuthor(o),
        caption: findCaption(o),
        reactions: metricFromDict(o, KEYS.reactions) || 0,
        comments: metricFromDict(o, KEYS.comments) || commentList.length,
        shares: metricFromDict(o, KEYS.shares) || 0,
        views: metricFromDict(o, KEYS.views),
        commentList,
      };

      const prev = byId.get(postId);
      if (!prev) {
        byId.set(postId, post);
      } else {
        // Gộp: giữ bản giàu dữ liệu hơn (caption dài hơn, count lớn hơn, gộp comment).
        prev.caption = post.caption.length > prev.caption.length ? post.caption : prev.caption;
        prev.reactions = Math.max(prev.reactions, post.reactions);
        prev.comments = Math.max(prev.comments, post.comments);
        prev.shares = Math.max(prev.shares, post.shares);
        prev.views = Math.max(prev.views ?? 0, post.views ?? 0) || null;
        prev.permalink = prev.permalink || post.permalink;
        mergeComments(prev.commentList, post.commentList);
      }
    }
  }
  return byId;
}

/** Bóc TẤT CẢ comment (UID+tên+nội dung) từ danh sách object JSON (response comment pagination). */
export function extractCommentsFromRoots(roots) {
  const seen = new Set();
  const out = [];
  for (const root of roots) {
    for (const c of collectComments(root)) {
      const k = c.commentId || `${c.uid}:${c.text}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(c);
    }
  }
  return out;
}

/** Gộp comment theo commentId/uid+text, tránh trùng. */
export function mergeComments(into, more) {
  const seen = new Set(into.map((c) => c.commentId || `${c.uid}:${c.text}`));
  for (const c of more) {
    const k = c.commentId || `${c.uid}:${c.text}`;
    if (!seen.has(k)) {
      seen.add(k);
      into.push(c);
    }
  }
}

/** Hoàn thiện post (thêm hashtags) từ map. */
export function finalizePosts(byId) {
  return [...byId.values()].map((p) => ({ ...p, hashtags: extractHashtags(p.caption) }));
}

/** Bóc post từ HTML www (server-render). */
export function extractPostsFromHtml(html) {
  const posts = finalizePosts(extractPostsFromRoots(extractScriptJson(html)));
  if (posts.length === 0) log.warn('extractPostsFromHtml: 0 story — trang có thể đổi cấu trúc');
  return posts;
}

export default { extractPostsFromHtml, extractPostsFromRoots, finalizePosts, extractScriptJson, extractCommentsFromRoots, mergeComments };

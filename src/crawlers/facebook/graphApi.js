import { request } from 'undici';
import { logger } from '../../config/logger.js';

const log = logger.child({ mod: 'fb-graphApi' });
const GRAPH = 'https://graph.facebook.com/v20.0';

/**
 * NGUỒN A — Graph API chính thống. CHỈ cho page MÌNH quản lý.
 * Endpoint: /{page_id}/video_reels, /{page_id}/videos, /{video_id}
 *   fields: title, description, views, length, created_time, permalink_url, source
 *
 * TODO(team — Module Crawler A): hoàn thiện paging bằng cursor (after/paging.next),
 * đi ngược toàn bộ post của page nhà (case duy nhất "lấy tất cả" khả thi & hợp lệ).
 * Cần page access token (ctx.pageAccessToken).
 */
export async function discover(source, ctx) {
  const token = ctx?.pageAccessToken;
  if (!token) throw new Error('graphApi.discover: thiếu pageAccessToken');

  const url = `${GRAPH}/${encodeURIComponent(source.value)}/video_reels` +
    `?fields=id,title,description,views,length,created_time,permalink_url&limit=25&access_token=${token}`;

  const res = await request(url, { dispatcher: ctx?.agent });
  const json = await res.body.json();
  if (json.error) throw Object.assign(new Error(json.error.message), { statusCode: res.statusCode });

  return (json.data ?? []).map((v) => ({
    videoId: v.id,
    views: v.views ?? null,
    caption: v.description ?? v.title ?? '',
    publishTime: v.created_time ? new Date(v.created_time) : null,
    durationSec: v.length ?? null,
    permalink: v.permalink_url ?? null,
  }));
}

export async function enrich(video, ctx) {
  const token = ctx?.pageAccessToken;
  const url = `${GRAPH}/${video.videoId}` +
    `?fields=title,description,views,length,created_time,permalink_url,source&access_token=${token}`;
  const res = await request(url, { dispatcher: ctx?.agent });
  const v = await res.body.json();
  if (v.error) throw Object.assign(new Error(v.error.message), { statusCode: res.statusCode });

  // TODO: lấy insight (reactions/comments/shares) qua /{video_id}/insights hoặc /likes,/comments summary.
  return {
    views: v.views ?? null,
    reactions: 0,
    comments: 0,
    shares: 0,
    caption: v.description ?? v.title ?? '',
    hashtags: extractHashtags(v.description ?? ''),
    publishTime: v.created_time ? new Date(v.created_time) : null,
    durationSec: v.length ?? null,
    downloadUrl: v.source ?? null,
  };
}

function extractHashtags(text = '') {
  return [...String(text).matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]);
}

export default { discover, enrich };

/**
 * Bộ công cụ parse response GraphQL của Facebook.
 * Thuần hàm, không side-effect, dễ test và chịu schema drift.
 */

/** Tách response FB (nhiều JSON object nối nhau / có prefix for(;;);) thành mảng object. */
export function parseGraphqlObjects(responseText) {
  const objects = [];
  for (let line of String(responseText ?? '').split('\n')) {
    line = line.trim();
    for (const prefix of ['for (;;);', 'for(;;);']) {
      if (line.startsWith(prefix)) {
        line = line.slice(prefix.length).trim();
        break;
      }
    }
    if (!line.startsWith('{')) continue;
    try {
      objects.push(JSON.parse(line));
    } catch {
      /* bỏ dòng không parse được để parser không làm sập pipeline */
    }
  }
  if (objects.length === 0) {
    try {
      objects.push(JSON.parse(String(responseText)));
    } catch {
      /* không phải JSON hợp lệ */
    }
  }
  return objects;
}

/** Generator: duyệt mọi dict (object) lồng nhau. */
export function* iterJsonDicts(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    yield value;
    for (const child of Object.values(value)) yield* iterJsonDicts(child);
  } else if (Array.isArray(value)) {
    for (const child of value) yield* iterJsonDicts(child);
  }
}

/** Generator: duyệt mọi dict kèm path (mảng key). */
export function* iterJsonDictsWithPath(value, path = []) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    yield [path, value];
    for (const [key, child] of Object.entries(value)) yield* iterJsonDictsWithPath(child, [...path, String(key)]);
  } else if (Array.isArray(value)) {
    for (let idx = 0; idx < value.length; idx++) yield* iterJsonDictsWithPath(value[idx], [...path, String(idx)]);
  }
}

/** Lấy text từ entity FB (text_with_entities, rich_message, body_renderer...). */
export function textFromEntity(value) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (typeof value.text === 'string') return value.text;
    for (const key of ['body_renderer', 'body', 'message', 'text_with_entities']) {
      const text = textFromEntity(value[key]);
      if (text) return text;
    }
    if (Array.isArray(value.rich_message)) {
      return value.rich_message.map(textFromEntity).filter(Boolean).join('\n');
    }
  }
  if (Array.isArray(value)) return value.map(textFromEntity).filter(Boolean).join('\n');
  return '';
}

/** "1,2K" / "3 triệu" / 12345 -> int. Port compact_number_to_int. */
export function compactNumberToInt(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Math.trunc(value);
  let text = String(value).trim().toLowerCase().replace(/,/g, '.');
  text = text.replace(/\s+/g, '');
  const m = text.match(/(\d+(?:\.\d+)?)([kmb]|nghìn|tr|triệu)?/);
  if (!m) return null;
  const number = parseFloat(m[1]);
  const suffix = m[2] || '';
  let mult = 1;
  if (suffix === 'k' || suffix === 'nghìn') mult = 1_000;
  else if (suffix === 'm' || suffix === 'tr' || suffix === 'triệu') mult = 1_000_000;
  else if (suffix === 'b') mult = 1_000_000_000;
  return Math.trunc(number * mult);
}

/** Lấy metric lớn nhất theo danh sách key (hỗ trợ {count|total_count|value|text}). */
export function metricFromDict(obj, keys) {
  let best = null;
  for (const item of iterJsonDicts(obj)) {
    for (const key of keys) {
      if (!(key in item)) continue;
      const value = item[key];
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const nk of ['count', 'total_count', 'value', 'text']) {
          const parsed = compactNumberToInt(value[nk]);
          if (parsed != null) best = Math.max(best ?? 0, parsed);
        }
      } else {
        const parsed = compactNumberToInt(value);
        if (parsed != null) best = Math.max(best ?? 0, parsed);
      }
    }
  }
  return best;
}

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Lấy metric từ một đoạn text thô (regex). Port metric_from_region. */
export function metricFromRegion(region, keys) {
  let best = null;
  for (const key of keys) {
    const esc = escapeRe(key);
    const patterns = [
      new RegExp(`"${esc}"\\s*:\\s*\\{[^{}]{0,120}"(?:count|total_count|value|text)"\\s*:\\s*"?([^",}]+)"?`, 'gs'),
      new RegExp(`"${esc}"\\s*:\\s*"?([^",}]+)"?`, 'gs'),
    ];
    for (const pat of patterns) {
      for (const m of region.matchAll(pat)) {
        const parsed = compactNumberToInt(m[1]);
        if (parsed != null) best = Math.max(best ?? 0, parsed);
      }
    }
  }
  return best;
}

/** Unix timestamp (giây) từ một region. Port extract_creation_time_from_region. */
export function extractCreationTimeFromRegion(region) {
  for (const pat of [
    /"creation_time"\s*:\s*(\d+)/,
    /"creationTime"\s*:\s*(\d+)/,
    /"publish_time"\s*:\s*(\d+)/,
    /"publishTime"\s*:\s*(\d+)/,
    /"created_time"\s*:\s*(\d+)/,
    /"createdTime"\s*:\s*(\d+)/,
    /"publishedAt"\s*:\s*(\d+)/,
  ]) {
    const m = region.match(pat);
    if (m) return parseInt(m[1], 10);
  }
  return null;
}

/** URL nội dung. Port extract_content_url. */
export function extractContentUrl(region, contentType, contentId, fallbackBase = 'https://www.facebook.com') {
  for (const pat of [
    /"url"\s*:\s*"((?:https?:)?\\?\/\\?\/www\.facebook\.com\\?\/[^"]+?)"/,
    /"wwwURL"\s*:\s*"((?:https?:)?\\?\/\\?\/www\.facebook\.com\\?\/[^"]+?)"/,
  ]) {
    const m = region.match(pat);
    if (m && m[1].includes(contentId)) {
      let url = m[1].replace(/\\\//g, '/');
      if (url.startsWith('//')) url = 'https:' + url;
      return url;
    }
  }
  if (contentType === 'Reel') return `https://www.facebook.com/reel/${contentId}/`;
  return `${fallbackBase.replace(/\/$/, '')}/posts/${contentId}`;
}

/** URL tải video (signed, hết hạn nhanh). browser_native_hd_url > hd > sd > playable_url. */
export function extractDownloadUrl(obj) {
  const KEYS = ['browser_native_hd_url', 'browser_native_sd_url', 'playable_url_quality_hd', 'playable_url'];
  for (const item of iterJsonDicts(obj)) {
    for (const key of KEYS) {
      const v = item[key];
      if (typeof v === 'string' && v.startsWith('http')) return v.replace(/\\\//g, '/');
    }
  }
  return null;
}

/**
 * (end_cursor, hasNext) cho connection phù hợp nhất. Port rút gọn extract_connection_page_info:
 * ưu tiên page_info có nhiều edges + có cursor; fallback regex lấy match cuối.
 */
export function extractConnectionPageInfo(responseText, roots = null) {
  const candidates = [];
  const objs = roots ?? parseGraphqlObjects(responseText);
  for (const root of objs) {
    for (const [, obj] of iterJsonDictsWithPath(root)) {
      const pageInfo = obj.page_info;
      if (!pageInfo || typeof pageInfo !== 'object') continue;
      const cursor = pageInfo.end_cursor || pageInfo.cursor || pageInfo.after || '';
      const hasNext = pageInfo.has_next_page;
      const edgeCount = Array.isArray(obj.edges) ? obj.edges.length : 0;
      let score = Math.min(edgeCount, 50);
      if (cursor) score += 10;
      if (hasNext === true) score += 5;
      candidates.push({ score, cursor, hasNext });
    }
  }
  if (candidates.length) {
    candidates.sort((a, b) => b.score - a.score);
    return { endCursor: candidates[0].cursor || null, hasNext: candidates[0].hasNext ?? false };
  }
  const cursors = [...String(responseText).matchAll(/"end_cursor"\s*:\s*"([^"]+)"/g)];
  const nexts = [...String(responseText).matchAll(/"has_next_page"\s*:\s*(true|false)/g)];
  return {
    endCursor: cursors.length ? cursors[cursors.length - 1][1] : null,
    hasNext: nexts.length ? nexts[nexts.length - 1][1] === 'true' : false,
  };
}

/** Cập nhật đệ quy các key trong variables (vd cursor/after). Port update_graphql_variable_keys. */
export function updateGraphqlVariableKeys(variables, keys, value) {
  if (!variables || typeof variables !== 'object') return false;
  const keySet = new Set(keys);
  let updated = false;
  const walk = (node) => {
    if (node && typeof node === 'object' && !Array.isArray(node)) {
      for (const key of Object.keys(node)) {
        if (keySet.has(key)) {
          node[key] = value;
          updated = true;
        } else walk(node[key]);
      }
    } else if (Array.isArray(node)) node.forEach(walk);
  };
  walk(variables);
  return updated;
}

/** Giải mã chuỗi JSON bị escape (\\uXXXX, \\n, \\/) từ regex fallback. */
export function decodeJsonString(raw) {
  if (raw == null) return '';
  try {
    return JSON.parse(`"${String(raw).replace(/"/g, '\\"')}"`);
  } catch {
    return String(raw).replace(/\\\//g, '/');
  }
}

/** Tách hashtag từ caption. */
export function extractHashtags(text = '') {
  return [...String(text).matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]);
}

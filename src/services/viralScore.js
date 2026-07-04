import { config } from '../config/index.js';

/**
 * Viral Score chuẩn hoá (KHÔNG cộng thô — views gấp ~1000x like sẽ nuốt trọng số).
 *
 *   engRate    = (reactions + 2*comments + 3*shares) / max(views, 1)
 *   viralScore = engRate * log10(max(views, 10))
 *
 * Trọng số reaction/comment/share lấy từ env (VIRAL_W_*).
 */
export function computeViralScore({ views, reactions = 0, comments = 0, shares = 0 }) {
  // FB hay ẩn view của Reels -> fallback: coi như không đủ dữ liệu, score = 0.
  // (Không bịa view; để score thấp và dựa vào luật burst/re-scan sau.)
  if (views == null || views <= 0) return 0;

  const weighted =
    config.VIRAL_W_REACTION * reactions +
    config.VIRAL_W_COMMENT * comments +
    config.VIRAL_W_SHARE * shares;

  const engRate = weighted / Math.max(views, 1);
  const score = engRate * Math.log10(Math.max(views, 10));
  return Number(score.toFixed(6));
}

/**
 * Quyết định có đưa vào hàng chờ download không.
 * Đạt nếu: viralScore >= ngưỡng HOẶC views > VIEW_BURST trong 24h đầu kể từ publishTime.
 */
export function passesThreshold({ viralScore, views, publishTime }) {
  if (viralScore >= config.VIRAL_SCORE_THRESHOLD) return true;

  if (views != null && views > config.VIEW_BURST_THRESHOLD && publishTime) {
    const ageMs = Date.now() - new Date(publishTime).getTime();
    if (ageMs <= 24 * 60 * 60 * 1000) return true;
  }
  return false;
}

export default { computeViralScore, passesThreshold };

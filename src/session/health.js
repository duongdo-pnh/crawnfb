import { config } from '../config/index.js';

/**
 * State machine sức khoẻ account + phát hiện checkpoint/challenge.
 * ok -> dùng được | cooldown -> tạm nghỉ (lỗi tạm) | blocked -> checkpoint/captcha (cần người xử lý).
 */
const CHECKPOINT_SIGNALS = ['/checkpoint', '/login', '/login.php', 'next=', 'captcha'];

/** Phát hiện response là checkpoint/challenge dựa trên URL cuối + body. */
export function detectCheckpoint({ finalUrl = '', body = '' } = {}) {
  const url = String(finalUrl).toLowerCase();
  if (CHECKPOINT_SIGNALS.some((s) => url.includes(s))) return true;
  // Một số challenge trả 200 nhưng body chứa marker — bổ sung khi port parser.
  if (/checkpoint|please re-?enter your password|confirm your identity/i.test(body)) return true;
  return false;
}

/** Phân loại lỗi: tạm thời (retry/cooldown) vs account bị chặn (pause account). */
export function classifyError(err) {
  if (err?.code === 'CHECKPOINT' || detectCheckpoint({ finalUrl: err?.finalUrl, body: err?.body })) {
    return 'blocked';
  }
  // Network/5xx/timeout -> tạm thời.
  if (['ETIMEDOUT', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'DOWNLOAD_URL_EXPIRED'].includes(err?.code)) {
    return 'transient';
  }
  if (err?.statusCode >= 500) return 'transient';
  return 'transient';
}

/** Cập nhật doc trạng thái account theo phân loại lỗi (mutate, caller tự .save()). */
export function applyOutcome(account, outcome) {
  if (outcome === 'blocked') {
    account.health = 'blocked';
    account.cooldownUntil = null;
  } else if (outcome === 'transient') {
    account.health = 'cooldown';
    account.cooldownUntil = new Date(Date.now() + config.ACCOUNT_COOLDOWN_MS);
  } else if (outcome === 'ok') {
    if (account.health === 'cooldown' && account.cooldownUntil && account.cooldownUntil <= new Date()) {
      account.health = 'ok';
      account.cooldownUntil = null;
    }
  }
  return account;
}

export default { detectCheckpoint, classifyError, applyOutcome };

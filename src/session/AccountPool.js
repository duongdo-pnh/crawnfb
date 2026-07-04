import { FbAccount } from '../models/FbAccount.js';
import { config } from '../config/index.js';
import { logger } from '../config/logger.js';
import { decrypt } from './crypto.js';
import { agentForAccount } from './ProxyManager.js';
import { applyOutcome } from './health.js';

const log = logger.child({ mod: 'pool' });

/**
 * Quản lý pool account cào: chọn account khoẻ + còn quota, áp jitter, ghi nhận kết quả.
 *
 * acquire(): chọn 1 account dùng được (atomic increment usedToday để tránh race giữa worker).
 *            Trả về { account, cookies, fbDtsg, agent } hoặc null nếu hết account.
 * release(): cập nhật health/cooldown sau khi dùng.
 * jitter():  delay ngẫu nhiên mô phỏng người thật.
 */
export async function acquire() {
  await resetQuotaIfNeeded();

  // Chọn account ok, chưa vượt quota, ưu tiên ít dùng gần đây nhất.
  const now = new Date();
  const account = await FbAccount.findOneAndUpdate(
    {
      health: 'ok',
      $expr: { $lt: ['$usedToday', { $ifNull: ['$dailyQuota', config.ACCOUNT_DAILY_QUOTA] }] },
    },
    { $inc: { usedToday: 1 }, $set: { lastUsedAt: now } },
    { sort: { lastUsedAt: 1 }, new: true }
  );

  if (!account) {
    log.warn('không còn account khả dụng (hết quota hoặc đều cooldown/blocked)');
    return null;
  }

  return {
    account,
    cookies: decrypt(account.cookiesEnc),
    fbDtsg: decrypt(account.fbDtsgEnc),
    agent: agentForAccount(account),
  };
}

export async function release(account, outcome, errorMsg = null) {
  applyOutcome(account, outcome);
  if (errorMsg) account.lastError = errorMsg;
  await account.save();
  if (outcome !== 'ok') log.warn({ account: account.label, outcome, errorMsg }, 'account outcome');
}

export function jitterMs() {
  const { REQUEST_JITTER_MIN_MS: lo, REQUEST_JITTER_MAX_MS: hi } = config;
  return Math.floor(lo + Math.random() * Math.max(0, hi - lo));
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function jitter() {
  await sleep(jitterMs());
}

async function resetQuotaIfNeeded() {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  await FbAccount.updateMany(
    { $or: [{ quotaResetAt: { $lt: startOfDay } }, { quotaResetAt: null }] },
    { $set: { usedToday: 0, quotaResetAt: new Date() } }
  );
}

export default { acquire, release, jitter, jitterMs, sleep };

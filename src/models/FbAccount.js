import mongoose from 'mongoose';

/**
 * Identity dùng để CÀO (không phải user của hệ thống).
 * cookies + fb_dtsg được lưu MÃ HOÁ (AES-256-GCM) qua session/crypto.js.
 * Ràng buộc an toàn: 1 account = 1 proxy cố định.
 */
const FbAccountSchema = new mongoose.Schema(
  {
    label: { type: String, required: true },

    // Bí mật — lưu chuỗi đã mã hoá, KHÔNG để plaintext.
    cookiesEnc: { type: String, required: true }, // c_user, xs, datr, ...
    fbDtsgEnc: { type: String, default: null }, // CSRF token, rotate -> refresh định kỳ
    userAgent: { type: String, default: null }, // phải khớp với phiên đã capture

    // Proxy residential gán riêng cho account này.
    proxy: {
      url: { type: String, default: null }, // http://user:pass@host:port
      label: { type: String, default: null },
    },

    // Recipe doc_id đang dùng được cho account này (extension/harvester bơm vào).
    docIds: { type: Map, of: String, default: {} }, // { reelsFeed, pageVideos, ... }

    // Hạn mức & nhịp độ.
    dailyQuota: { type: Number, default: null }, // null -> dùng ACCOUNT_DAILY_QUOTA
    usedToday: { type: Number, default: 0 },
    quotaResetAt: { type: Date, default: null },

    // Sức khoẻ: ok -> dùng được; cooldown -> tạm nghỉ; blocked -> checkpoint/captcha.
    health: { type: String, enum: ['ok', 'cooldown', 'blocked'], default: 'ok', index: true },
    cooldownUntil: { type: Date, default: null },
    lastError: { type: String, default: null },
    lastUsedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const FbAccount = mongoose.model('FbAccount', FbAccountSchema);
export default FbAccount;

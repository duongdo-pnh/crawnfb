import mongoose from 'mongoose';

/**
 * Video đã cào. Vòng đời status:
 *   discovered -> enriched -> (score) -> ready | skipped
 *   ready = đã tải về data lake, sẵn sàng cho giai đoạn AI remake.
 * Idempotent: upsert theo videoId (unique).
 */
const RawVideoSchema = new mongoose.Schema(
  {
    videoId: { type: String, required: true, unique: true },
    platform: { type: String, default: 'facebook', index: true },

    author: {
      id: { type: String, default: null },
      name: { type: String, default: null },
      url: { type: String, default: null },
    },
    sourceTargetId: { type: mongoose.Schema.Types.ObjectId, ref: 'SourceTarget', index: true },

    // Metric (thời điểm cào). FB có thể ẩn views -> để null, viralScore phải fallback.
    views: { type: Number, default: null },
    reactions: { type: Number, default: 0 },
    comments: { type: Number, default: 0 },
    shares: { type: Number, default: 0 },

    caption: { type: String, default: '' },
    hashtags: { type: [String], default: [] },
    permalink: { type: String, default: null },

    // Chi tiết comment (UID + tên + nội dung) — như tool gốc.
    commentList: {
      type: [
        {
          commentId: String,
          uid: String,
          name: String,
          text: String,
          time: Number,
          _id: false,
        },
      ],
      default: [],
    },

    publishTime: { type: Date, default: null },
    durationSec: { type: Number, default: null },

    downloadUrl: { type: String, default: null }, // chỉ lưu để dành cho giai đoạn remake (nếu cần tải)
    viralScore: { type: Number, default: null, index: true },
    passed: { type: Boolean, default: null }, // đạt ngưỡng viral? (cờ highlight, không xoá data)
    topic: { type: String, default: null },

    firstSeenViews: { type: Number, default: null }, // phục vụ luật "100k view/24h"

    // Giai đoạn 1 kết thúc ở 'scored'. downloaded/ready chỉ dùng khi ENABLE_DOWNLOAD=true.
    status: {
      type: String,
      enum: ['discovered', 'enriched', 'scored', 'downloaded', 'ready', 'skipped'],
      default: 'discovered',
      index: true,
    },

    // Kho data lake.
    localPath: { type: String, default: null }, // khi STORAGE_DRIVER=local
    storageKey: { type: String, default: null }, // khi STORAGE_DRIVER=s3
    fileSize: { type: Number, default: null },

    crawledAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Index theo plan: viralScore desc để xếp hạng nhanh.
RawVideoSchema.index({ viralScore: -1 });
RawVideoSchema.index({ topic: 1, status: 1 });

export const RawVideo = mongoose.model('RawVideo', RawVideoSchema);
export default RawVideo;

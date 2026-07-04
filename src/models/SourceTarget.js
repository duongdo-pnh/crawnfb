import mongoose from 'mongoose';

/**
 * Nguồn theo dõi để cào. type=page là đáng tin nhất; hashtag/keyword là best-effort.
 */
const SourceTargetSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['page', 'hashtag', 'keyword'], required: true },
    value: { type: String, required: true }, // page id/url, hoặc hashtag/keyword
    topic: { type: String, default: null }, // gán chủ đề để lọc/route về sau
    enabled: { type: Boolean, default: true, index: true },

    // Crawl bounds — override mặc định env theo từng nguồn.
    surface: { type: String, enum: ['reels', 'videos', 'feed'], default: 'reels' },
    maxPages: { type: Number, default: null }, // null -> CRAWL_MAX_PAGES
    sinceDate: { type: Date, default: null }, // chỉ lấy video mới hơn mốc này
    stopOnKnownId: { type: Boolean, default: null }, // null -> CRAWL_STOP_ON_KNOWN_ID

    lastCrawledAt: { type: Date, default: null },
    lastCursor: { type: String, default: null }, // hỗ trợ resume pagination
  },
  { timestamps: true }
);

SourceTargetSchema.index({ type: 1, value: 1 }, { unique: true });

export const SourceTarget = mongoose.model('SourceTarget', SourceTargetSchema);
export default SourceTarget;

import mongoose from 'mongoose';

/**
 * Log mỗi job pipeline (đối chiếu với BullMQ để debug/monitor trên dashboard).
 */
const CrawlJobSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['discover', 'enrich', 'score', 'download', 'rescan'], required: true },
    targetId: { type: mongoose.Schema.Types.ObjectId, ref: 'SourceTarget', default: null },
    videoId: { type: String, default: null },
    accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'FbAccount', default: null },

    status: { type: String, enum: ['running', 'done', 'error'], default: 'running', index: true },
    error: { type: String, default: null },
    startedAt: { type: Date, default: Date.now },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const CrawlJob = mongoose.model('CrawlJob', CrawlJobSchema);
export default CrawlJob;

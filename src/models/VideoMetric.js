import mongoose from 'mongoose';

/**
 * Time-series metric cho mỗi video — phục vụ luật "views > 100k trong 24h đầu".
 * Mỗi lần re-scan ghi 1 điểm. Pipeline one-shot KHÔNG đo được tốc độ tăng view,
 * nên cần job re-scan định kỳ ghi vào đây.
 */
const VideoMetricSchema = new mongoose.Schema(
  {
    videoId: { type: String, required: true, index: true },
    views: { type: Number, default: null },
    reactions: { type: Number, default: 0 },
    comments: { type: Number, default: 0 },
    shares: { type: Number, default: 0 },
    sampledAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

VideoMetricSchema.index({ videoId: 1, sampledAt: -1 });

export const VideoMetric = mongoose.model('VideoMetric', VideoMetricSchema);
export default VideoMetric;

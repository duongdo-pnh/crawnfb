import 'dotenv/config';
import { z } from 'zod';

/**
 * Cấu hình tập trung — đọc & validate env MỘT lần khi khởi động.
 * Mọi module khác `import { config } from '../config/index.js'`, KHÔNG đọc process.env trực tiếp.
 */
const bool = (def) =>
  z
    .string()
    .optional()
    .transform((v) => (v == null ? def : v === 'true' || v === '1'));

const num = (def) =>
  z
    .string()
    .optional()
    .transform((v) => (v == null || v === '' ? def : Number(v)))
    .pipe(z.number());

const schema = z.object({
  PORT: num(4000),
  LOG_LEVEL: z.string().default('info'),
  NODE_ENV: z.string().default('development'),

  MONGO_URI: z.string().min(1, 'MONGO_URI bắt buộc'),
  REDIS_URL: z.string().min(1, 'REDIS_URL bắt buộc'),

  COOKIE_ENC_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'COOKIE_ENC_KEY phải là 32 byte hex (64 ký tự)'),

  VIRAL_SCORE_THRESHOLD: num(0.15),
  VIEW_BURST_THRESHOLD: num(100000),
  VIRAL_W_REACTION: num(1),
  VIRAL_W_COMMENT: num(2),
  VIRAL_W_SHARE: num(3),

  ACCOUNT_DAILY_QUOTA: num(300),
  REQUEST_JITTER_MIN_MS: num(1500),
  REQUEST_JITTER_MAX_MS: num(5000),
  ACCOUNT_COOLDOWN_MS: num(3600000),
  CHECKPOINT_PAUSE: bool(true),

  CRAWL_MAX_PAGES: num(10),
  CRAWL_STOP_ON_KNOWN_ID: bool(true),

  // Tải video về kho — TẮT mặc định. Giai đoạn 1 chỉ cào post + đếm count + rank.
  // Bật khi sang giai đoạn AI-remake (cần file video).
  ENABLE_DOWNLOAD: bool(false),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./data/videos'),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: bool(true),

  FFPROBE_PATH: z.string().default('ffprobe'),
  FFMPEG_PATH: z.string().default('ffmpeg'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Fail fast: thiếu cấu hình thì dừng ngay, đừng chạy nửa vời.
  console.error('❌ Cấu hình env không hợp lệ:\n', z.prettifyError?.(parsed.error) ?? parsed.error.issues);
  process.exit(1);
}

export const config = Object.freeze(parsed.data);
export default config;

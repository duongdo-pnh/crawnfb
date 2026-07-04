import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { request } from 'undici';
import { config } from '../config/index.js';
import { logger } from '../config/logger.js';

const log = logger.child({ mod: 'storage' });

/**
 * Data lake. Driver chọn qua env (local | s3/MinIO).
 * downloadToStore(): tải signed URL của FB về kho. URL FB hết hạn nhanh -> gọi NGAY sau enrich.
 *
 * Trả về { localPath?, storageKey?, fileSize }.
 */
export async function downloadToStore({ videoId, url, proxyAgent }) {
  if (!url) throw new Error('storage.downloadToStore: thiếu url');
  const key = `facebook/${videoId}.mp4`;

  const res = await request(url, {
    method: 'GET',
    dispatcher: proxyAgent, // đi qua proxy của account để giữ nhất quán IP
    headers: { 'user-agent': 'Mozilla/5.0' },
    maxRedirections: 5,
  });

  if (res.statusCode >= 400) {
    // Lỗi phổ biến nhất: URL đã hết hạn -> caller nên re-enrich rồi thử lại.
    throw Object.assign(new Error(`download HTTP ${res.statusCode} (URL có thể đã hết hạn)`), {
      code: 'DOWNLOAD_URL_EXPIRED',
      statusCode: res.statusCode,
    });
  }

  if (config.STORAGE_DRIVER === 's3') {
    return saveToS3(key, res.body);
  }
  return saveToLocal(key, res.body);
}

async function saveToLocal(key, body) {
  const dest = path.resolve(config.STORAGE_LOCAL_DIR, key);
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  await pipeline(body, fs.createWriteStream(dest));
  const { size } = await fs.promises.stat(dest);
  log.info({ dest, size }, 'saved local');
  return { localPath: dest, storageKey: null, fileSize: size };
}

let _s3;
function s3() {
  if (_s3) return _s3;
  _s3 = new S3Client({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    forcePathStyle: config.S3_FORCE_PATH_STYLE,
    credentials: { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY },
  });
  return _s3;
}

async function saveToS3(key, body) {
  // Buffer toàn bộ (đơn giản cho giai đoạn 1; chuyển sang multipart upload nếu file lớn).
  const chunks = [];
  for await (const c of Readable.from(body)) chunks.push(c);
  const buf = Buffer.concat(chunks);
  await s3().send(
    new PutObjectCommand({ Bucket: config.S3_BUCKET, Key: key, Body: buf, ContentType: 'video/mp4' })
  );
  log.info({ key, size: buf.length }, 'saved s3');
  return { localPath: null, storageKey: key, fileSize: buf.length };
}

export default { downloadToStore };

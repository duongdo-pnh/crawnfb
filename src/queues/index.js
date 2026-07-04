import { Queue } from 'bullmq';
import { createRedisConnection } from '../db/redis.js';
import { QUEUES } from './names.js';

/**
 * Khởi tạo các Queue (phía producer). Worker dùng connection riêng (xem workers/).
 * Default job options: retry + backoff cho lỗi mạng (worker phân biệt lỗi tạm vs block).
 */
const defaultJobOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: { age: 86400, count: 1000 },
  removeOnFail: { age: 604800 },
};

const connection = createRedisConnection();

export const queues = {
  discover: new Queue(QUEUES.DISCOVER, { connection, defaultJobOptions }),
  enrich: new Queue(QUEUES.ENRICH, { connection, defaultJobOptions }),
  score: new Queue(QUEUES.SCORE, { connection, defaultJobOptions }),
  download: new Queue(QUEUES.DOWNLOAD, { connection, defaultJobOptions }),
  rescan: new Queue(QUEUES.RESCAN, { connection, defaultJobOptions }),
};

export default queues;

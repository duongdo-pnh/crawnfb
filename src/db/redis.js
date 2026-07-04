import IORedis from 'ioredis';
import { config } from '../config/index.js';

/**
 * BullMQ yêu cầu `maxRetriesPerRequest: null`. Tạo connection mới cho mỗi
 * Queue/Worker (BullMQ không cho dùng chung 1 connection cho cả hai).
 */
export function createRedisConnection() {
  return new IORedis(config.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });
}

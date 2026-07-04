import pino from 'pino';
import { config } from './index.js';

/**
 * Logger dùng chung. `logger.child({ mod: 'enrich' })` để gắn ngữ cảnh module.
 */
export const logger = pino({
  level: config.LOG_LEVEL,
  transport:
    config.NODE_ENV === 'development'
      ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss' } }
      : undefined,
});

export default logger;

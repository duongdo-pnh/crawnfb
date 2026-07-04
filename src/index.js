import express from 'express';
import { config } from './config/index.js';
import { logger } from './config/logger.js';
import { connectMongo } from './db/mongo.js';
import { apiRouter } from './routes/index.js';

const log = logger.child({ mod: 'api' });

/**
 * API server (dashboard backend). Worker chạy tiến trình riêng: `npm run worker`.
 */
async function main() {
  await connectMongo();

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRouter);

  // Error handler cuối.
  app.use((err, _req, res, _next) => {
    log.error({ err }, 'unhandled route error');
    res.status(500).json({ error: 'internal error' });
  });

  app.listen(config.PORT, () => log.info(`API listening on :${config.PORT}`));
}

main().catch((err) => {
  log.error({ err }, 'API crashed on boot');
  process.exit(1);
});

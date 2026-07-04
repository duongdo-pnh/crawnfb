import { Router } from 'express';
import { videosRouter } from './videos.routes.js';
import { sourcesRouter } from './sources.routes.js';
import { accountsRouter } from './accounts.routes.js';
import { jobsRouter } from './jobs.routes.js';
import { scanRouter } from './scan.routes.js';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => res.json({ ok: true }));
apiRouter.use('/scan', scanRouter);
apiRouter.use('/videos', videosRouter);
apiRouter.use('/sources', sourcesRouter);
apiRouter.use('/accounts', accountsRouter);
apiRouter.use('/jobs', jobsRouter);

export default apiRouter;

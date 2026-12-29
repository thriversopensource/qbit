import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './configs/env.js';
import { serveClient } from './middlewares/client.middleware.js';
import { errorHandler, notFound } from './middlewares/error.middleware.js';
import { apiRouter } from './router/index.js';

export function createApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        // Older Safari does not count a WebSocket to the same site as 'self'.
        directives: { connectSrc: ["'self'", env.APP_URL.replace(/^http/, 'ws')] },
      },
    }),
  );
  app.use(express.json({ limit: '256kb' }));
  app.use('/api', apiRouter);
  app.use('/api', notFound);
  if (env.CLIENT_DIR) app.use(serveClient(env.CLIENT_DIR));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

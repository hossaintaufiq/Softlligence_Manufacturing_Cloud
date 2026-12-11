import express, { type ErrorRequestHandler } from 'express';
import { originGuard } from './auth/guard';
import { HttpError } from './core/errors';
import { authRoutes } from './routes/auth';
import { platformRoutes } from './routes/platform';
import { workspaceRoutes } from './routes/workspace';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // The Next.js apps proxy /api from the same machine.
  app.set('trust proxy', 'loopback');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(originGuard);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'healthy', uptime: Math.round(process.uptime()) });
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/workspace', workspaceRoutes);
  app.use('/api/platform', platformRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'No such endpoint.' });
  });

  const onError: ErrorRequestHandler = (err, req, res, _next) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, fields: err.fields });
      return;
    }
    if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
      res.status(err.status).json({ error: 'The request body could not be read.' });
      return;
    }
    console.error(`${req.method} ${req.originalUrl}`, err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  };
  app.use(onError);

  return app;
}

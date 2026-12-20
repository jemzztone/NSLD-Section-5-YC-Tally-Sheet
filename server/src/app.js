import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { query } from './db/pool.js';
import { loadSession } from './middleware/auth.js';
import { errorHandler, notFoundHandler, HttpError } from './middleware/errors.js';
import authRoutes from './routes/auth.js';
import competitionRoutes from './routes/competitions.js';
import teamRoutes from './routes/teams.js';
import manualTallyRoutes from './routes/manualTally.js';
import facilitatorRoutes from './routes/facilitators.js';
import judgeRoutes from './routes/judge.js';
import publicRoutes from './routes/public.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  // CSRF defence: state-changing requests must be JSON (cannot be sent cross-site by plain forms)
  // and, when an Origin header is present, it must match the Host.
  api.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (origin) {
      try {
        if (new URL(origin).host !== req.get('host')) return next(new HttpError(403, 'Cross-origin request rejected'));
      } catch {
        return next(new HttpError(403, 'Cross-origin request rejected'));
      }
    }
    if (req.method !== 'DELETE' && !req.is('application/json') && req.headers['content-length'] !== '0') {
      return next(new HttpError(415, 'Requests must use application/json'));
    }
    next();
  });

  api.get('/health', async (req, res) => {
    try {
      await query('SELECT 1');
      res.json({ status: 'ok', database: 'ok', time: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: 'error', database: 'unreachable' });
    }
  });

  api.use(loadSession);
  api.use('/auth', authRoutes);
  api.use('/competitions', competitionRoutes);
  api.use('/teams', teamRoutes);
  api.use('/manual-tally', manualTallyRoutes);
  api.use('/facilitators', facilitatorRoutes);
  api.use('/judge', judgeRoutes);
  api.use('/public', publicRoutes);
  api.use(notFoundHandler);

  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

export default createApp;

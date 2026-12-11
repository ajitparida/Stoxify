import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { createRateLimiter } from './lib/apiSecurity.ts';
import { createMarketRouter } from './routes/marketRoutes.ts';
import { createPortfolioRouter } from './routes/portfolioRoutes.ts';
import { createMutualFundRouter } from './routes/mutualFundRoutes.ts';
import { createAlgoRouter } from './routes/algoRoutes.ts';
import { createBacktestRouter } from './routes/backtestRoutes.ts';
import { createOrderBlockRouter } from './routes/orderBlockRoutes.ts';
import { createAlertsRouter } from './routes/alertsRoutes.ts';
import type { RawBodyRequest } from './routes/routeUtils.ts';

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);

  const generalApiLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 120,
    keyPrefix: 'api',
  });
  const aiRouteLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
    keyPrefix: 'ai',
    keyByUser: true,
  });
  const whatsappDispatchLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 15,
    keyPrefix: 'wa',
    keyByUser: true,
  });

  app.use(
    express.json({
      limit: '4.5mb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    })
  );

  // Return structured JSON on oversized uploads (413) or malformed JSON (400)
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const e = err as { type?: string; status?: number; statusCode?: number };
    if (e?.type === 'entity.too.large' || e?.status === 413 || e?.statusCode === 413) {
      res.status(413).json({
        error:
          'Upload payload exceeds the 4.5 MB server limit. Try uploading fewer screenshots at a time (images are auto-compressed) or use Zerodha Kite / Coin CSV upload.',
        code: 'PAYLOAD_TOO_LARGE',
      });
      return;
    }
    if (e?.type === 'entity.parse.failed' || e?.status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  app.use('/api', generalApiLimiter);

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  const routeMiddlewares = { aiRouteLimiter, whatsappDispatchLimiter };

  app.use(createMarketRouter());
  app.use(createPortfolioRouter(routeMiddlewares));
  app.use(createMutualFundRouter(routeMiddlewares));
  app.use(createAlgoRouter(routeMiddlewares));
  app.use(createBacktestRouter());
  app.use(createOrderBlockRouter());
  app.use(createAlertsRouter(routeMiddlewares));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  return app;
}

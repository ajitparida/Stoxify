import { Router } from 'express';
import { setPublicEdgeCache } from '../lib/apiSecurity.ts';
import { getOrderBlockChart, scanOrderBlocks } from '../orderBlockService.ts';
import type { ObTimeframe } from '../../src/types/market.ts';
import { formatRouteError } from './routeUtils.ts';

const VALID_OB_TIMEFRAMES = new Set<ObTimeframe>(['5m', '15m', '1h', '1d']);

export function createOrderBlockRouter(): Router {
  const router = Router();

  router.post('/api/order-blocks/scan', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        timeframe?: ObTimeframe;
        portfolioSymbols?: string[];
        watchlistSymbols?: string[];
        forceRefresh?: boolean;
      };
      const timeframe: ObTimeframe =
        body.timeframe && VALID_OB_TIMEFRAMES.has(body.timeframe) ? body.timeframe : '15m';
      const portfolioSymbols = Array.isArray(body.portfolioSymbols)
        ? body.portfolioSymbols.filter((s): s is string => typeof s === 'string').slice(0, 60)
        : [];
      const watchlistSymbols = Array.isArray(body.watchlistSymbols)
        ? body.watchlistSymbols.filter((s): s is string => typeof s === 'string').slice(0, 40)
        : [];
      const result = await scanOrderBlocks({
        timeframe,
        portfolioSymbols,
        watchlistSymbols,
        forceRefresh: Boolean(body.forceRefresh),
      });
      res.json(result);
    } catch (error) {
      console.error('Order block scan endpoint error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to scan NSE F&O Order Blocks.'),
      });
    }
  });

  router.get('/api/order-blocks/chart/:symbol', async (req, res) => {
    try {
      const symbol = decodeURIComponent(req.params.symbol || '').trim();
      if (!symbol) {
        res.status(400).json({ error: 'A valid NSE/BSE symbol is required.' });
        return;
      }
      const rawTf = String(req.query.timeframe ?? '15m') as ObTimeframe;
      const timeframe: ObTimeframe = VALID_OB_TIMEFRAMES.has(rawTf) ? rawTf : '15m';
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const chart = await getOrderBlockChart(symbol, timeframe, forceRefresh);
      if (!chart) {
        res.status(404).json({ error: `Unable to load Order Block chart data for ${symbol}.` });
        return;
      }
      if (!forceRefresh) {
        setPublicEdgeCache(res, timeframe === '1d' ? 300 : 120, 300);
      } else {
        res.setHeader('Cache-Control', 'no-store');
      }
      res.json(chart);
    } catch (error) {
      console.error('Order block chart endpoint error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to load Order Block SMC chart.'),
      });
    }
  });

  return router;
}

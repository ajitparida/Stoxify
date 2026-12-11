import { Router } from 'express';
import { requireFirebaseAuth } from '../lib/apiSecurity.ts';
import {
  compileAlgoStrategyFromPrompt,
  evaluateLivePaperStrategies,
  runHistoricalBacktest,
} from '../algoEngineService.ts';
import type {
  AlgoOrderRecord,
  AlgoStrategyDraft,
  AlgoStrategyRecord,
} from '../../src/types/market.ts';
import { formatRouteError, type ApiRouteMiddlewares } from './routeUtils.ts';

export function createAlgoRouter(middlewares: ApiRouteMiddlewares): Router {
  const router = Router();
  const { aiRouteLimiter } = middlewares;

  router.post('/api/algo/compile', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
    try {
      const body = req.body as { prompt?: string };
      const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
      if (prompt.length < 6) {
        res.status(400).json({
          error:
            'Describe your trading rules in plain English (e.g. RSI, moving averages, stop-loss, and target).',
        });
        return;
      }

      const compiled = await compileAlgoStrategyFromPrompt(prompt);
      res.json(compiled);
    } catch (error) {
      console.error('Algo compile endpoint error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to compile algorithmic strategy rules.'),
      });
    }
  });

  router.post('/api/algo/backtest', async (req, res) => {
    try {
      const body = req.body as { strategy?: AlgoStrategyDraft };
      if (!body?.strategy || !Array.isArray(body.strategy.symbols) || body.strategy.symbols.length === 0) {
        res.status(400).json({
          error: 'Strategy parameters and at least one target NSE/BSE symbol are required.',
        });
        return;
      }

      const result = await runHistoricalBacktest(body.strategy);
      res.json(result);
    } catch (error) {
      console.error('Algo backtest endpoint error:', error);
      const message = error instanceof Error ? error.message : 'Failed to run historical backtest.';
      res.status(400).json({ error: message });
    }
  });

  router.post('/api/algo/paper-evaluate', async (req, res) => {
    try {
      const body = req.body as {
        strategies?: AlgoStrategyRecord[];
        orders?: AlgoOrderRecord[];
      };
      const strategies = Array.isArray(body?.strategies) ? body.strategies.slice(0, 50) : [];
      const orders = Array.isArray(body?.orders) ? body.orders.slice(0, 500) : [];

      if (strategies.length === 0) {
        res.json({
          newOrders: [],
          strategyStatusUpdates: [],
          openPositions: [],
          strategyTelemetry: [],
          evaluatedAt: new Date().toISOString(),
        });
        return;
      }

      const evaluation = await evaluateLivePaperStrategies(strategies, orders);
      res.json(evaluation);
    } catch (error) {
      console.error('Algo paper-evaluate endpoint error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to evaluate live paper-trading strategies.'),
      });
    }
  });

  return router;
}

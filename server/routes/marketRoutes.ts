import { Router } from 'express';
import {
  optionalFirebaseAuth,
  setPublicEdgeCache,
  type AuthenticatedRequest,
} from '../lib/apiSecurity.ts';
import { getChart, getQuotes, searchIndianStocks } from '../marketService.ts';
import {
  getEnrichedResearchSignals,
  getEnrichedScreenerUniverse,
  getPatternDiscoveryHub,
} from '../confidenceEngineService.ts';
import { analyzeSingleSymbolOutlook } from '../portfolioAnalyzer.ts';
import { getAiStrategyBaskets } from '../capitalRotationService.ts';
import type { ChartRange } from '../../src/types/market.ts';
import { formatRouteError } from './routeUtils.ts';

const VALID_RANGES = new Set<ChartRange>(['1d', '5d', '1mo', '6mo', '1y', '3y', '5y', 'max']);

export function createMarketRouter(): Router {
  const router = Router();

  router.get('/api/market/quotes', async (req, res) => {
    try {
      const raw = String(req.query.symbols ?? '');
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const symbols = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 250);

      if (symbols.length === 0) {
        res.json({ quotes: {} });
        return;
      }

      const quotes = await getQuotes(symbols, forceRefresh);
      if (!forceRefresh) {
        setPublicEdgeCache(res, 20, 40);
      } else {
        res.setHeader('Cache-Control', 'no-store');
      }
      res.json({ quotes, fetchedAt: new Date().toISOString() });
    } catch (error) {
      console.error('Quotes endpoint error:', error);
      res.status(500).json({ error: 'Failed to fetch market quotes.' });
    }
  });

  router.get('/api/market/chart/:symbol', async (req, res) => {
    try {
      const symbol = decodeURIComponent(req.params.symbol || '');
      const requestedRange = String(req.query.range ?? '6mo') as ChartRange;
      const range: ChartRange = VALID_RANGES.has(requestedRange) ? requestedRange : '6mo';

      const data = await getChart(symbol, range);
      if (!data) {
        res.status(404).json({ error: `No chart data found for ${symbol}` });
        return;
      }
      setPublicEdgeCache(res, range === '1d' ? 60 : 180, 300);
      res.json(data);
    } catch (error) {
      console.error('Chart endpoint error:', error);
      res.status(500).json({ error: 'Failed to fetch chart history.' });
    }
  });

  router.get('/api/market/search', async (req, res) => {
    try {
      const q = String(req.query.q ?? '');
      const results = await searchIndianStocks(q);
      setPublicEdgeCache(res, 300, 600);
      res.json({ results });
    } catch (error) {
      console.error('Search endpoint error:', error);
      res.status(500).json({ error: 'Failed to search Indian equities.' });
    }
  });

  router.get('/api/market/screener', async (_req, res) => {
    try {
      const stocks = await getEnrichedScreenerUniverse();
      setPublicEdgeCache(res, 600, 600);
      res.json({ stocks, fetchedAt: new Date().toISOString() });
    } catch (error) {
      console.error('Screener endpoint error:', error);
      res.status(500).json({ error: 'Failed to load screener data.' });
    }
  });

  router.get('/api/market/patterns', async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const data = await getPatternDiscoveryHub(forceRefresh);
      if (!forceRefresh) {
        setPublicEdgeCache(res, 600, 1200);
      } else {
        res.setHeader('Cache-Control', 'no-store');
      }
      res.json(data);
    } catch (error) {
      console.error('Patterns discovery endpoint error:', error);
      res.status(500).json({ error: 'Failed to compute pattern discovery & walk-forward stats.' });
    }
  });

  router.get('/api/market/signals', async (_req, res) => {
    try {
      const signals = await getEnrichedResearchSignals();
      setPublicEdgeCache(res, 600, 600);
      res.json({ signals, fetchedAt: new Date().toISOString() });
    } catch (error) {
      console.error('Signals endpoint error:', error);
      res.status(500).json({ error: 'Failed to load research signals.' });
    }
  });

  router.get('/api/market/ai-outlook/:symbol', optionalFirebaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const symbol = decodeURIComponent(req.params.symbol || '').trim();
      if (!symbol) {
        res.status(400).json({ error: 'A valid market symbol is required.' });
        return;
      }

      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const isSignedIn = Boolean(req.firebaseUser);
      const outlook = await analyzeSingleSymbolOutlook(symbol, {
        forceRefresh: isSignedIn && forceRefresh,
        skipAi: !isSignedIn,
      });
      res.setHeader(
        'Cache-Control',
        isSignedIn
          ? 'private, no-store'
          : 'public, max-age=0, s-maxage=300, stale-while-revalidate=600'
      );
      res.json(outlook);
    } catch (error) {
      console.error('Symbol AI outlook endpoint error:', error);
      const message =
        error instanceof Error ? error.message : 'Failed to generate AI outlook for symbol.';
      const status = /no live market quote available/i.test(message) ? 404 : 500;
      res.status(status).json({
        error: status === 404 ? message : formatRouteError(error, message),
      });
    }
  });

  router.get('/api/strategies', async (_req, res) => {
    try {
      const data = await getAiStrategyBaskets();
      setPublicEdgeCache(res, 600, 1200);
      res.json(data);
    } catch (error) {
      console.error('AI strategies endpoint error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to load AI stock strategies.'),
      });
    }
  });

  return router;
}

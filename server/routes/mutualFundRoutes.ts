import { Router } from 'express';
import { requireFirebaseAuth, setPublicEdgeCache } from '../lib/apiSecurity.ts';
import { analyzeMutualFundPortfolio, searchMutualFunds } from '../mutualFundService.ts';
import {
  generateMfSwitchAdvice,
  parseMutualFundImport,
  type MfImportFileInput,
} from '../mutualFundAiService.ts';
import { parseMutualFundCsv } from '../csvParser.ts';
import { getDynamicMfSipBaskets, simulateCustomMfSipBasket } from '../mfBasketService.ts';
import type {
  AnalyzedMutualFund,
  MfBasketSimulateRequest,
  MutualFundHoldingRecord,
  MutualFundSummaryMetrics,
} from '../../src/types/market.ts';
import { formatRouteError, type ApiRouteMiddlewares } from './routeUtils.ts';

export function createMutualFundRouter(middlewares: ApiRouteMiddlewares): Router {
  const router = Router();
  const { aiRouteLimiter } = middlewares;

  router.get('/api/mf/search', async (req, res) => {
    try {
      const q = String(req.query.q ?? '');
      const results = await searchMutualFunds(q);
      setPublicEdgeCache(res, 300, 600);
      res.json({ results });
    } catch (error) {
      console.error('MF search endpoint error:', error);
      res.status(500).json({ error: 'Failed to search AMFI mutual fund schemes.' });
    }
  });

  router.post('/api/mf/analyze', async (req, res) => {
    try {
      const body = req.body as {
        holdings?: MutualFundHoldingRecord[];
        taxSlabPct?: number;
        ltcgExemptionRemaining?: number;
      };
      const holdings = Array.isArray(body?.holdings) ? body.holdings.slice(0, 250) : [];
      const result = await analyzeMutualFundPortfolio({
        holdings,
        taxSlabPct: typeof body?.taxSlabPct === 'number' ? body.taxSlabPct : 30,
        ltcgExemptionRemaining:
          typeof body?.ltcgExemptionRemaining === 'number'
            ? body.ltcgExemptionRemaining
            : 125000,
      });
      res.json(result);
    } catch (error) {
      console.error('MF analyze endpoint error:', error);
      const message =
        error instanceof Error ? error.message : 'Failed to analyze mutual fund holdings.';
      res.status(500).json({ error: message });
    }
  });

  router.post('/api/mf/parse-import', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
    try {
      const body = req.body as { files?: MfImportFileInput[]; rawText?: string };
      const files = Array.isArray(body?.files) ? body.files.slice(0, 15) : [];
      const rawText = typeof body?.rawText === 'string' ? body.rawText.trim() : '';

      if (files.length === 0 && rawText.length < 15) {
        res.status(400).json({
          error: 'Upload up to 15 screenshots or a CAS PDF, or paste your CAS summary text.',
        });
        return;
      }

      const validFiles = files.filter((f) => typeof f.data === 'string' && f.data.length > 20);
      const parsed = await parseMutualFundImport({ files: validFiles, rawText });
      res.json(parsed);
    } catch (error) {
      console.error('MF parse-import endpoint error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to parse mutual fund statement.'),
      });
    }
  });

  router.post('/api/mf/parse-csv', async (req, res) => {
    try {
      const body = req.body as { csvText?: string; fileName?: string };
      const csvText = typeof body?.csvText === 'string' ? body.csvText : '';
      if (csvText.trim().length < 10) {
        res.status(400).json({
          error: 'Please upload a valid Zerodha Coin / Kite Mutual Fund CSV file.',
        });
        return;
      }

      const parsed = await parseMutualFundCsv(csvText, body?.fileName);
      res.json(parsed);
    } catch (error) {
      console.error('MF CSV parse error:', error);
      const message =
        error instanceof Error ? error.message : 'Failed to parse mutual fund CSV file.';
      res.status(400).json({ error: message });
    }
  });

  router.post('/api/mf/ai-switch-advice', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
    try {
      const body = req.body as {
        funds?: AnalyzedMutualFund[];
        summary?: MutualFundSummaryMetrics;
      };
      const funds = Array.isArray(body?.funds) ? body.funds.slice(0, 250) : [];
      if (funds.length === 0 || !body?.summary) {
        res.status(400).json({ error: 'Analyzed mutual fund data is required.' });
        return;
      }

      const advice = await generateMfSwitchAdvice({
        funds,
        summary: body.summary,
      });
      res.json(advice);
    } catch (error) {
      console.error('MF AI switch advice error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to generate AI switch strategy.'),
      });
    }
  });

  router.get('/api/mf/baskets', async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const data = await getDynamicMfSipBaskets(forceRefresh);
      if (!forceRefresh) {
        setPublicEdgeCache(res, 600, 1200);
      } else {
        res.setHeader('Cache-Control', 'no-store');
      }
      res.json(data);
    } catch (error) {
      console.error('MF dynamic baskets endpoint error:', error);
      const message =
        error instanceof Error ? error.message : 'Failed to compute dynamic mutual fund SIP baskets.';
      res.status(500).json({ error: message });
    }
  });

  router.post('/api/mf/baskets/simulate', async (req, res) => {
    try {
      const body = (req.body ?? {}) as MfBasketSimulateRequest;
      if (!Array.isArray(body.sleeves) || body.sleeves.length === 0) {
        res.status(400).json({ error: 'Provide at least one mutual fund sleeve to simulate.' });
        return;
      }
      const result = await simulateCustomMfSipBasket(body);
      res.json(result);
    } catch (error) {
      console.error('MF basket simulate endpoint error:', error);
      const message =
        error instanceof Error ? error.message : 'Failed to simulate custom mutual fund basket.';
      res.status(400).json({ error: message });
    }
  });

  return router;
}

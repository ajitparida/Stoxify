import { Router } from 'express';
import { requireFirebaseAuth } from '../lib/apiSecurity.ts';
import { parsePortfolioScreenshots, type ScreenshotInput } from '../screenshotParser.ts';
import { parseStockPortfolioCsv } from '../csvParser.ts';
import { analyzePortfolioHoldings, type HoldingAnalysisInput } from '../portfolioAnalyzer.ts';
import { generateCapitalRotation } from '../capitalRotationService.ts';
import { formatRouteError, type ApiRouteMiddlewares } from './routeUtils.ts';

export function createPortfolioRouter(middlewares: ApiRouteMiddlewares): Router {
  const router = Router();
  const { aiRouteLimiter } = middlewares;

  router.post('/api/portfolio/parse-screenshot', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
    try {
      const body = req.body as { images?: ScreenshotInput[] };
      const images = Array.isArray(body?.images) ? body.images : [];
      if (images.length === 0 || images.length > 15) {
        res.status(400).json({ error: 'Please upload between 1 and 15 portfolio screenshots.' });
        return;
      }

      const validImages = images.filter(
        (img) => typeof img.data === 'string' && img.data.length > 20
      );
      if (validImages.length === 0) {
        res.status(400).json({ error: 'Uploaded screenshot payload is invalid.' });
        return;
      }

      const parsed = await parsePortfolioScreenshots(validImages);
      res.json(parsed);
    } catch (error) {
      console.error('Screenshot parse error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to parse portfolio screenshot.'),
      });
    }
  });

  router.post('/api/portfolio/parse-csv', async (req, res) => {
    try {
      const body = req.body as { csvText?: string; fileName?: string };
      const csvText = typeof body?.csvText === 'string' ? body.csvText : '';
      if (csvText.trim().length < 10) {
        res.status(400).json({ error: 'Please upload a valid Zerodha Kite or broker CSV file.' });
        return;
      }

      const parsed = await parseStockPortfolioCsv(csvText, body?.fileName);
      res.json(parsed);
    } catch (error) {
      console.error('Stock CSV parse error:', error);
      const message =
        error instanceof Error ? error.message : 'Failed to parse equity CSV file.';
      res.status(400).json({ error: message });
    }
  });

  router.post('/api/portfolio/analyze', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
    try {
      const body = req.body as {
        holdings?: HoldingAnalysisInput[];
        totalPortfolioValue?: number;
        skipPortfolioSummary?: boolean;
      };
      const holdings = Array.isArray(body?.holdings) ? body.holdings.slice(0, 250) : [];
      if (holdings.length === 0) {
        res.status(400).json({ error: 'At least one holding is required for AI analysis.' });
        return;
      }

      const analysis = await analyzePortfolioHoldings(holdings, {
        totalPortfolioValue:
          typeof body?.totalPortfolioValue === 'number' ? body.totalPortfolioValue : undefined,
        skipPortfolioSummary: Boolean(body?.skipPortfolioSummary),
      });
      res.json(analysis);
    } catch (error) {
      console.error('Portfolio AI analysis error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to evaluate portfolio holdings.'),
      });
    }
  });

  router.post('/api/portfolio/rotation', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
    try {
      const body = req.body as { holdings?: HoldingAnalysisInput[] };
      const holdings = Array.isArray(body?.holdings) ? body.holdings.slice(0, 250) : [];
      if (holdings.length === 0) {
        res.status(400).json({
          error: 'At least one equity holding is required to scan Smart Capital Rotation.',
        });
        return;
      }

      const rotation = await generateCapitalRotation(holdings);
      res.json(rotation);
    } catch (error) {
      console.error('Capital rotation endpoint error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to compute Smart Capital Rotation.'),
      });
    }
  });

  return router;
}

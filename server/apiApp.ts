import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import {
  createRateLimiter,
  optionalFirebaseAuth,
  requireFirebaseAuth,
  setPublicEdgeCache,
  type AuthenticatedRequest,
} from './lib/apiSecurity.ts';
import {
  getChart,
  getQuotes,
  searchIndianStocks,
} from './marketService.ts';
import {
  getEnrichedResearchSignals,
  getEnrichedScreenerUniverse,
  getPatternDiscoveryHub,
} from './confidenceEngineService.ts';
import { parsePortfolioScreenshots, type ScreenshotInput } from './screenshotParser.ts';
import {
  analyzePortfolioHoldings,
  analyzeSingleSymbolOutlook,
  type HoldingAnalysisInput,
} from './portfolioAnalyzer.ts';
import {
  analyzeMutualFundPortfolio,
  searchMutualFunds,
} from './mutualFundService.ts';
import {
  generateMfSwitchAdvice,
  parseMutualFundImport,
  type MfImportFileInput,
} from './mutualFundAiService.ts';
import { parseMutualFundCsv, parseStockPortfolioCsv } from './csvParser.ts';
import { getDynamicMfSipBaskets, simulateCustomMfSipBasket } from './mfBasketService.ts';
import {
  generateCapitalRotation,
  getAiStrategyBaskets,
} from './capitalRotationService.ts';
import {
  compileAlgoStrategyFromPrompt,
  evaluateLivePaperStrategies,
  runHistoricalBacktest,
} from './algoEngineService.ts';
import {
  ensureBaselineBacktest,
  getLiveCalibrationForSymbol,
  run10YearBacktest,
  runDeterministicValidationSuite,
} from './historicalBacktestService.ts';
import { getOrderBlockChart, scanOrderBlocks } from './orderBlockService.ts';
import {
  analyzeUploadedFilingPdf,
  getCorporateAlertsFeed,
  summarizeCorporateAlertWithAi,
} from './corporateAlertsService.ts';
import {
  dispatchWhatsAppAlert,
  getWhatsAppConfigStatus,
  processIncomingWhatsAppWebhook,
  verifyMetaWebhookSignature,
  verifyWhatsAppWebhookChallenge,
} from './whatsappCloudService.ts';
import type {
  AlgoOrderRecord,
  AlgoStrategyDraft,
  AlgoStrategyRecord,
  AnalyzedMutualFund,
  BacktestRunRequest,
  ChartRange,
  CorporateAlertCategory,
  CorporateAlertItem,
  MfBasketSimulateRequest,
  MutualFundHoldingRecord,
  MutualFundSummaryMetrics,
  ObTimeframe,
} from '../src/types/market.ts';

interface RawBodyRequest extends AuthenticatedRequest {
  rawBody?: Buffer;
}

const VALID_ALERT_CATEGORIES = new Set<CorporateAlertCategory>([
  'EARNINGS',
  'DIVIDEND',
  'SPLIT',
  'BONUS',
  'BUYBACK',
]);

const VALID_RANGES = new Set<ChartRange>(['1d', '5d', '1mo', '6mo', '1y', '3y', '5y', 'max']);
const VALID_OB_TIMEFRAMES = new Set<ObTimeframe>(['5m', '15m', '1h', '1d']);

function formatRouteError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (/429|RESOURCE_EXHAUSTED|quota|rate[-_\s]?limit|retryDelay/i.test(raw)) {
    return 'Gemini free-tier daily quota (20 requests/day) reached. Use Zerodha Kite / Coin CSV upload (uses 0 AI quota), or add a billing-enabled Gemini API key in Settings > Secrets.';
  }
  return raw || fallback;
}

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

  app.get('/api/market/quotes', async (req, res) => {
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

  app.get('/api/market/chart/:symbol', async (req, res) => {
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

  app.get('/api/market/search', async (req, res) => {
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

  app.get('/api/market/screener', async (_req, res) => {
    try {
      const stocks = await getEnrichedScreenerUniverse();
      setPublicEdgeCache(res, 600, 600);
      res.json({ stocks, fetchedAt: new Date().toISOString() });
    } catch (error) {
      console.error('Screener endpoint error:', error);
      res.status(500).json({ error: 'Failed to load screener data.' });
    }
  });

  app.get('/api/market/patterns', async (req, res) => {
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

  app.get('/api/market/signals', async (_req, res) => {
    try {
      const signals = await getEnrichedResearchSignals();
      setPublicEdgeCache(res, 600, 600);
      res.json({ signals, fetchedAt: new Date().toISOString() });
    } catch (error) {
      console.error('Signals endpoint error:', error);
      res.status(500).json({ error: 'Failed to load research signals.' });
    }
  });

  app.get('/api/market/ai-outlook/:symbol', optionalFirebaseAuth, async (req: AuthenticatedRequest, res) => {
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
      res.setHeader('Cache-Control', isSignedIn ? 'private, no-store' : 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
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

  app.get('/api/strategies', async (_req, res) => {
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

  app.post('/api/algo/compile', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
    try {
      const body = req.body as { prompt?: string };
      const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
      if (prompt.length < 6) {
        res.status(400).json({
          error: 'Describe your trading rules in plain English (e.g. RSI, moving averages, stop-loss, and target).',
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

  app.post('/api/algo/backtest', async (req, res) => {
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

  app.post('/api/algo/paper-evaluate', async (req, res) => {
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

  app.post('/api/portfolio/parse-screenshot', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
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

  app.post('/api/portfolio/parse-csv', async (req, res) => {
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

  app.post('/api/portfolio/analyze', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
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

  app.post('/api/portfolio/rotation', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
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

  app.get('/api/mf/search', async (req, res) => {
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

  app.post('/api/mf/analyze', async (req, res) => {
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

  app.post('/api/mf/parse-import', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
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

  app.post('/api/mf/parse-csv', async (req, res) => {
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

  app.post('/api/mf/ai-switch-advice', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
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

  app.get('/api/mf/baskets', async (req, res) => {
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

  app.post('/api/mf/baskets/simulate', async (req, res) => {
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

  app.post('/api/backtest/run', async (req, res) => {
    try {
      const body = (req.body ?? {}) as BacktestRunRequest;
      const validUniverse = new Set(['portfolio_plus_flagship', 'flagship', 'portfolio_only']);
      const validFreq = new Set(['monthly', 'biweekly', 'weekly']);
      const payload: BacktestRunRequest = {
        universeMode:
          body.universeMode && validUniverse.has(body.universeMode)
            ? body.universeMode
            : 'portfolio_plus_flagship',
        portfolioSymbols: Array.isArray(body.portfolioSymbols)
          ? body.portfolioSymbols.map((s) => String(s)).slice(0, 30)
          : [],
        customSymbols: Array.isArray(body.customSymbols)
          ? body.customSymbols.map((s) => String(s)).slice(0, 30)
          : [],
        costBps:
          typeof body.costBps === 'number' && Number.isFinite(body.costBps)
            ? Math.max(0, Math.min(100, body.costBps))
            : 15,
        samplingFrequency:
          body.samplingFrequency && validFreq.has(body.samplingFrequency)
            ? body.samplingFrequency
            : 'monthly',
        maxConcurrentPositions:
          typeof body.maxConcurrentPositions === 'number' &&
          Number.isFinite(body.maxConcurrentPositions)
            ? Math.max(3, Math.min(20, Math.round(body.maxConcurrentPositions)))
            : 10,
      };
      const result = await run10YearBacktest(payload);
      res.json(result);
    } catch (error) {
      console.error('10Y backtest run endpoint error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to run 10-year historical backtest.'),
      });
    }
  });

  app.get('/api/backtest/baseline', async (_req, res) => {
    try {
      const result = await ensureBaselineBacktest();
      if (!result) {
        res.status(503).json({ error: 'Unable to compute flagship 10-year baseline backtest.' });
        return;
      }
      setPublicEdgeCache(res, 86400, 86400);
      res.json(result);
    } catch (error) {
      console.error('10Y baseline endpoint error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to load baseline 10-year backtest.'),
      });
    }
  });

  app.get('/api/backtest/calibration/:symbol', async (req, res) => {
    try {
      const symbol = decodeURIComponent(req.params.symbol || '').trim();
      if (!symbol) {
        res.status(400).json({ error: 'A valid stock symbol is required.' });
        return;
      }
      const rawConf = Number(req.query.confidence ?? 65);
      const calibration = await getLiveCalibrationForSymbol({
        symbol,
        rawConfidence: Number.isFinite(rawConf) ? rawConf : 65,
        waitMs: 12_000,
      });
      setPublicEdgeCache(res, 3600, 3600);
      res.json({ calibration });
    } catch (error) {
      console.error('Calibration lookup error:', error);
      res.status(500).json({ error: 'Failed to retrieve historical calibration.' });
    }
  });

  app.get('/api/backtest/self-test', (_req, res) => {
    const report = runDeterministicValidationSuite();
    setPublicEdgeCache(res, 3600, 3600);
    res.json(report);
  });

  app.post('/api/order-blocks/scan', async (req, res) => {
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

  app.get('/api/order-blocks/chart/:symbol', async (req, res) => {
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

  // ── Corporate Alerts (Tijori-Style Filings, Earnings & Corporate Actions) ──
  app.post('/api/alerts/feed', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        portfolioSymbols?: string[];
        watchlistSymbols?: string[];
        customSymbols?: string[];
        mutedSymbols?: string[];
        categories?: CorporateAlertCategory[];
        forceRefresh?: boolean;
      };
      const cleanList = (arr: unknown, max: number) =>
        Array.isArray(arr)
          ? arr.filter((s): s is string => typeof s === 'string').slice(0, max)
          : [];
      const categories = Array.isArray(body.categories)
        ? body.categories.filter(
            (c): c is CorporateAlertCategory =>
              typeof c === 'string' && VALID_ALERT_CATEGORIES.has(c as CorporateAlertCategory)
          )
        : undefined;

      const feed = await getCorporateAlertsFeed({
        portfolioSymbols: cleanList(body.portfolioSymbols, 80),
        watchlistSymbols: cleanList(body.watchlistSymbols, 60),
        customSymbols: cleanList(body.customSymbols, 50),
        mutedSymbols: cleanList(body.mutedSymbols, 50),
        categories,
        forceRefresh: Boolean(body.forceRefresh),
      });
      res.json(feed);
    } catch (error) {
      console.error('Corporate alerts feed error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Failed to fetch live corporate alerts.'),
      });
    }
  });

  app.post('/api/alerts/summarize', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { alert?: CorporateAlertItem };
      if (!body.alert || typeof body.alert.id !== 'string' || typeof body.alert.ticker !== 'string') {
        res.status(400).json({ error: 'A valid corporate alert payload is required.' });
        return;
      }
      const result = await summarizeCorporateAlertWithAi(body.alert);
      res.json(result);
    } catch (error) {
      console.error('Corporate alert summarize error:', error);
      res.status(500).json({
        error: formatRouteError(error, 'Unable to summarize corporate filing.'),
      });
    }
  });

  app.post('/api/alerts/analyze-pdf', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        fileName?: string;
        base64Data?: string;
        mimeType?: string;
        hintSymbol?: string;
      };
      if (!body.base64Data || typeof body.base64Data !== 'string') {
        res.status(400).json({ error: 'Please upload a valid exchange filing PDF or text file.' });
        return;
      }
      const result = await analyzeUploadedFilingPdf({
        fileName: typeof body.fileName === 'string' ? body.fileName.slice(0, 140) : 'exchange-filing.pdf',
        base64Data: body.base64Data,
        mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'application/pdf',
        hintSymbol: typeof body.hintSymbol === 'string' ? body.hintSymbol.slice(0, 32) : undefined,
      });
      res.json(result);
    } catch (error) {
      console.error('Filing PDF analyze error:', error);
      res.status(400).json({
        error: formatRouteError(error, 'Unable to parse uploaded filing PDF.'),
      });
    }
  });

  // ── WhatsApp Cloud API Status, Dispatch & Verified Meta Webhooks ──
  app.get('/api/alerts/whatsapp/status', (req, res) => {
    const envBase = (process.env.APP_URL || '').trim();
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000').split(',')[0].trim();
    const baseUrl =
      envBase && envBase !== 'MY_APP_URL' && /^https?:\/\//i.test(envBase)
        ? envBase
        : `${proto}://${host}`;
    res.setHeader('Cache-Control', 'no-store');
    res.json(getWhatsAppConfigStatus(baseUrl));
  });

  app.post('/api/alerts/whatsapp/send', requireFirebaseAuth, whatsappDispatchLimiter, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        phone?: string;
        alert?: CorporateAlertItem | null;
        isTest?: boolean;
        deliveryMode?: 'text' | 'template';
        templateName?: string;
        useBeginnerCopy?: boolean;
      };
      const result = await dispatchWhatsAppAlert({
        phone: typeof body.phone === 'string' ? body.phone : '',
        alert: body.alert ?? null,
        isTest: Boolean(body.isTest),
        deliveryMode: body.deliveryMode === 'template' ? 'template' : 'text',
        templateName: typeof body.templateName === 'string' ? body.templateName : 'hello_world',
        useBeginnerCopy: Boolean(body.useBeginnerCopy),
      });
      res.status(result.ok ? 200 : 400).json(result);
    } catch (error) {
      console.error('WhatsApp dispatch error:', error);
      res.status(500).json({
        ok: false,
        messageId: null,
        status: 'FAILED',
        formattedPreview: '',
        error: 'Failed to dispatch WhatsApp Cloud API alert.',
      });
    }
  });

  app.get('/api/webhooks/whatsapp', (req, res) => {
    const mode = String(req.query['hub.mode'] ?? '');
    const token = String(req.query['hub.verify_token'] ?? '');
    const challenge = String(req.query['hub.challenge'] ?? '');
    const check = verifyWhatsAppWebhookChallenge({ mode, token, challenge });
    if (!check.valid) {
      res.status(check.statusCode).send(check.error || 'Forbidden');
      return;
    }
    res.status(200).type('text/plain').send(check.challenge);
  });

  app.post('/api/webhooks/whatsapp', (req, res) => {
    const rawReq = req as RawBodyRequest;
    const signature =
      typeof req.headers['x-hub-signature-256'] === 'string'
        ? req.headers['x-hub-signature-256']
        : undefined;
    const check = verifyMetaWebhookSignature(rawReq.rawBody, signature);
    if (!check.valid) {
      res.status(check.statusCode).json({ error: check.error || 'Invalid webhook signature.' });
      return;
    }
    const processed = processIncomingWhatsAppWebhook(req.body);
    res.status(200).json({ received: true, processed });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  return app;
}

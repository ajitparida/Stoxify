import { Router } from 'express';
import { requireFirebaseAuth } from '../lib/apiSecurity.ts';
import {
  analyzeUploadedFilingPdf,
  getCorporateAlertsFeed,
  summarizeCorporateAlertWithAi,
} from '../corporateAlertsService.ts';
import {
  dispatchWhatsAppAlert,
  getWhatsAppConfigStatus,
  processIncomingWhatsAppWebhook,
  verifyMetaWebhookSignature,
  verifyWhatsAppWebhookChallenge,
} from '../whatsappCloudService.ts';
import type { CorporateAlertCategory, CorporateAlertItem } from '../../src/types/market.ts';
import {
  formatRouteError,
  type ApiRouteMiddlewares,
  type RawBodyRequest,
} from './routeUtils.ts';

const VALID_ALERT_CATEGORIES = new Set<CorporateAlertCategory>([
  'EARNINGS',
  'DIVIDEND',
  'SPLIT',
  'BONUS',
  'BUYBACK',
]);

export function createAlertsRouter(middlewares: ApiRouteMiddlewares): Router {
  const router = Router();
  const { aiRouteLimiter, whatsappDispatchLimiter } = middlewares;

  router.post('/api/alerts/feed', async (req, res) => {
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

  router.post('/api/alerts/summarize', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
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

  router.post('/api/alerts/analyze-pdf', requireFirebaseAuth, aiRouteLimiter, async (req, res) => {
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

  router.get('/api/alerts/whatsapp/status', (req, res) => {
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

  router.post('/api/alerts/whatsapp/send', requireFirebaseAuth, whatsappDispatchLimiter, async (req, res) => {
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

  router.get('/api/webhooks/whatsapp', (req, res) => {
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

  router.post('/api/webhooks/whatsapp', (req, res) => {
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

  return router;
}

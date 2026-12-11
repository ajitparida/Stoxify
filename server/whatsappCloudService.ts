import crypto from 'crypto';
import type {
  CorporateAlertItem,
  WhatsAppConfigStatusResponse,
  WhatsAppDispatchResult,
  WhatsAppWebhookEventLog,
} from '../src/types/market.ts';

const MAX_EVENT_LOGS = 30;
const recentEvents: WhatsAppWebhookEventLog[] = [];

function getGraphVersion(): string {
  const raw = (process.env.WHATSAPP_GRAPH_VERSION || 'v21.0').trim();
  return /^v\d+\.\d+$/.test(raw) ? raw : 'v21.0';
}

function getWhatsAppEnv() {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const appSecret = (process.env.WHATSAPP_APP_SECRET || '').trim();
  const verifyToken = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();
  return {
    accessToken,
    phoneNumberId,
    appSecret,
    verifyToken,
    graphVersion: getGraphVersion(),
  };
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `+${digits.slice(0, 2)}••••${digits.slice(-4)}`;
}

export function normalizeWhatsAppPhone(input: string): string | null {
  const digits = (input || '').replace(/[^\d]/g, '');
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return digits;
}

function pushEventLog(event: Omit<WhatsAppWebhookEventLog, 'id' | 'timestamp'>): void {
  recentEvents.unshift({
    ...event,
    id: `wa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  });
  if (recentEvents.length > MAX_EVENT_LOGS) {
    recentEvents.length = MAX_EVENT_LOGS;
  }
}

export function getWhatsAppConfigStatus(baseUrl: string): WhatsAppConfigStatusResponse {
  const env = getWhatsAppEnv();
  const missingEnvVars: string[] = [];
  if (!env.accessToken) missingEnvVars.push('WHATSAPP_ACCESS_TOKEN');
  if (!env.phoneNumberId) missingEnvVars.push('WHATSAPP_PHONE_NUMBER_ID');
  if (!env.verifyToken) missingEnvVars.push('WHATSAPP_WEBHOOK_VERIFY_TOKEN');
  if (!env.appSecret) missingEnvVars.push('WHATSAPP_APP_SECRET');

  const cleanBase = baseUrl.replace(/\/+$/, '');
  return {
    configured: Boolean(env.accessToken && env.phoneNumberId),
    webhookVerifyConfigured: Boolean(env.verifyToken),
    signatureVerificationEnabled: Boolean(env.appSecret),
    missingEnvVars,
    webhookUrl: `${cleanBase}/api/webhooks/whatsapp`,
    graphApiVersion: env.graphVersion,
    recentEvents: [...recentEvents],
  };
}

function timingSafeStringMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyWhatsAppWebhookChallenge(params: {
  mode: string;
  token: string;
  challenge: string;
}): { valid: boolean; statusCode: number; challenge?: string; error?: string } {
  const env = getWhatsAppEnv();
  if (!env.verifyToken) {
    return {
      valid: false,
      statusCode: 503,
      error: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured in server secrets.',
    };
  }
  if (params.mode !== 'subscribe' || !params.challenge) {
    return { valid: false, statusCode: 400, error: 'Invalid Meta webhook handshake parameters.' };
  }
  if (!timingSafeStringMatch(params.token || '', env.verifyToken)) {
    return { valid: false, statusCode: 403, error: 'Webhook verification token mismatch.' };
  }
  pushEventLog({
    type: 'STATUS',
    recipientOrSender: 'Meta Webhook',
    status: 'VERIFIED',
    messageId: null,
    summary: 'WhatsApp Cloud API webhook handshake verified successfully.',
  });
  return { valid: true, statusCode: 200, challenge: params.challenge };
}

export function verifyMetaWebhookSignature(rawBody: Buffer | undefined, signatureHeader: string | undefined): {
  valid: boolean;
  statusCode: number;
  error?: string;
} {
  const env = getWhatsAppEnv();
  if (!env.appSecret) {
    return {
      valid: false,
      statusCode: 503,
      error: 'WHATSAPP_APP_SECRET must be configured before accepting incoming webhooks.',
    };
  }
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return {
      valid: false,
      statusCode: 401,
      error: 'Missing or malformed X-Hub-Signature-256 header.',
    };
  }
  const providedHex = signatureHeader.slice('sha256='.length).trim();
  if (!/^[a-f0-9]{64}$/i.test(providedHex)) {
    return {
      valid: false,
      statusCode: 401,
      error: 'Invalid HMAC signature format.',
    };
  }
  const expectedHex = crypto
    .createHmac('sha256', env.appSecret)
    .update(rawBody)
    .digest('hex');

  const bufProvided = Buffer.from(providedHex, 'hex');
  const bufExpected = Buffer.from(expectedHex, 'hex');
  if (bufProvided.length !== bufExpected.length || !crypto.timingSafeEqual(bufProvided, bufExpected)) {
    return {
      valid: false,
      statusCode: 403,
      error: 'Webhook HMAC signature verification failed.',
    };
  }
  return { valid: true, statusCode: 200 };
}

export function processIncomingWhatsAppWebhook(payload: unknown): number {
  if (!payload || typeof payload !== 'object') return 0;
  const root = payload as {
    object?: string;
    entry?: Array<{
      changes?: Array<{
        field?: string;
        value?: {
          statuses?: Array<{
            id?: string;
            status?: string;
            recipient_id?: string;
            errors?: Array<{ title?: string; message?: string }>;
          }>;
          messages?: Array<{
            id?: string;
            from?: string;
            type?: string;
            text?: { body?: string };
          }>;
        };
      }>;
    }>;
  };

  if (root.object !== 'whatsapp_business_account' || !Array.isArray(root.entry)) {
    return 0;
  }

  let processedCount = 0;
  for (const entry of root.entry.slice(0, 10)) {
    if (!Array.isArray(entry.changes)) continue;
    for (const change of entry.changes.slice(0, 20)) {
      const value = change.value;
      if (!value) continue;

      if (Array.isArray(value.statuses)) {
        for (const st of value.statuses.slice(0, 20)) {
          const statusLabel = String(st.status || 'updated').toUpperCase();
          const errDetail = st.errors?.[0]?.title || st.errors?.[0]?.message || '';
          pushEventLog({
            type: 'STATUS',
            recipientOrSender: maskPhoneNumber(String(st.recipient_id || '')),
            status: statusLabel,
            messageId: st.id ? String(st.id).slice(0, 80) : null,
            summary: errDetail
              ? `Delivery ${statusLabel}: ${errDetail.slice(0, 120)}`
              : `Meta webhook confirmed message status: ${statusLabel}`,
          });
          processedCount += 1;
        }
      }

      if (Array.isArray(value.messages)) {
        for (const msg of value.messages.slice(0, 10)) {
          const bodyPreview = (msg.text?.body || `[${msg.type || 'message'}]`).slice(0, 100);
          pushEventLog({
            type: 'INBOUND_MESSAGE',
            recipientOrSender: maskPhoneNumber(String(msg.from || '')),
            status: 'RECEIVED',
            messageId: msg.id ? String(msg.id).slice(0, 80) : null,
            summary: `Inbound reply received: "${bodyPreview}"`,
          });
          processedCount += 1;
        }
      }
    }
  }
  return processedCount;
}

function fmtCrore(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr`;
}

function fmtSignedPct(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '';
  return ` (${val >= 0 ? '+' : ''}${val.toFixed(1)}% YoY)`;
}

export function formatAlertForWhatsApp(alert: CorporateAlertItem, useBeginnerCopy = false): string {
  const categoryTitle: Record<CorporateAlertItem['category'], string> = {
    EARNINGS: 'Quarterly Earnings Brief',
    DIVIDEND: 'Dividend Alert',
    SPLIT: 'Stock Split Alert',
    BONUS: 'Bonus Issue Alert',
    BUYBACK: 'Share Buyback Alert',
  };

  const impactTag =
    alert.impact === 'POSITIVE'
      ? 'Positive Signal'
      : alert.impact === 'NEGATIVE'
      ? 'Watch / Caution'
      : 'Neutral Update';

  const lines: string[] = [
    `*Stoxify Corporate Alert · ${alert.ticker}*`,
    `${alert.companyName} — ${categoryTitle[alert.category]} (${impactTag})`,
    '',
    `*${alert.headline}*`,
  ];

  if (alert.earningsMetrics) {
    const em = alert.earningsMetrics;
    lines.push('');
    lines.push(`*Key Financials (${em.periodLabel}):*`);
    if (em.revenueCr !== null) {
      lines.push(`• Revenue: ${fmtCrore(em.revenueCr)}${fmtSignedPct(em.revenueYoYPct)}`);
    }
    if (em.ebitdaCr !== null || em.ebitdaMarginPct !== null) {
      const marginTxt = em.ebitdaMarginPct !== null ? ` · Margin ${em.ebitdaMarginPct.toFixed(1)}%` : '';
      lines.push(`• EBITDA: ${fmtCrore(em.ebitdaCr)}${marginTxt}`);
    }
    if (em.patCr !== null) {
      lines.push(`• Net Profit (PAT): ${fmtCrore(em.patCr)}${fmtSignedPct(em.patYoYPct)}`);
    }
    if (em.eps !== null) {
      lines.push(`• EPS: ₹${em.eps.toFixed(2)}`);
    }
  }

  if (alert.actionMetrics) {
    const am = alert.actionMetrics;
    lines.push('');
    lines.push(`*Corporate Action Details:*`);
    lines.push(`• Action: ${am.actionLabel} — ${am.amountOrRatio}`);
    if (am.exDate) lines.push(`• Ex-Date: ${am.exDate}`);
    if (am.recordDate) lines.push(`• Record Date: ${am.recordDate}`);
    if (am.yieldPct !== null) lines.push(`• Est. Dividend Yield: ${am.yieldPct.toFixed(2)}%`);
  }

  lines.push('');
  lines.push(useBeginnerCopy ? alert.beginnerSummary : alert.proSummary);

  if (alert.highlights.length > 0) {
    lines.push('');
    for (const h of alert.highlights.slice(0, 3)) {
      lines.push(`• ${h}`);
    }
  }

  if (alert.filingUrl) {
    lines.push('');
    lines.push(`Original Exchange Filing: ${alert.filingUrl}`);
  }

  return lines.join('\n').slice(0, 3800);
}

export async function dispatchWhatsAppAlert(params: {
  phone: string;
  alert?: CorporateAlertItem | null;
  isTest?: boolean;
  deliveryMode?: 'text' | 'template';
  templateName?: string;
  useBeginnerCopy?: boolean;
}): Promise<WhatsAppDispatchResult> {
  const normalizedPhone = normalizeWhatsAppPhone(params.phone);
  if (!normalizedPhone) {
    return {
      ok: false,
      messageId: null,
      status: 'FAILED',
      formattedPreview: '',
      error: 'Enter a valid WhatsApp phone number with country code (e.g., 919876543210).',
    };
  }

  const formattedPreview = params.alert
    ? formatAlertForWhatsApp(params.alert, Boolean(params.useBeginnerCopy))
    : [
        '*Stoxify Corporate Alerts — Test Connection*',
        'Your WhatsApp Cloud API integration is active.',
        '',
        'You will receive concise 20-second summaries for:',
        '• Quarterly Earnings (Revenue, EBITDA, PAT)',
        '• Dividends, Stock Splits, Bonus Issues & Buybacks',
      ].join('\n');

  const env = getWhatsAppEnv();
  if (!env.accessToken || !env.phoneNumberId) {
    pushEventLog({
      type: 'OUTBOUND_DISPATCH',
      recipientOrSender: maskPhoneNumber(normalizedPhone),
      status: 'PREVIEW_ONLY',
      messageId: null,
      summary: 'Formatted WhatsApp preview generated (add Meta secrets in Settings > Secrets for live send).',
    });
    return {
      ok: true,
      messageId: null,
      status: 'DRY_RUN_PREVIEW',
      formattedPreview,
    };
  }

  const endpoint = `https://graph.facebook.com/${env.graphVersion}/${encodeURIComponent(
    env.phoneNumberId
  )}/messages`;

  const mode = params.deliveryMode === 'template' ? 'template' : 'text';
  const cleanTemplateName = (params.templateName || 'hello_world')
    .trim()
    .replace(/[^a-z0-9_]/gi, '_')
    .slice(0, 64);

  const requestBody =
    mode === 'template'
      ? {
          messaging_product: 'whatsapp',
          to: normalizedPhone,
          type: 'template',
          template: {
            name: cleanTemplateName || 'hello_world',
            language: { code: 'en_US' },
          },
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: normalizedPhone,
          type: 'text',
          text: {
            preview_url: Boolean(params.alert?.filingUrl),
            body: formattedPreview,
          },
        };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const data = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string; error_user_msg?: string; code?: number };
    };

    if (!res.ok) {
      const errMsg =
        data.error?.error_user_msg ||
        data.error?.message ||
        `Meta WhatsApp Cloud API returned HTTP ${res.status}.`;
      pushEventLog({
        type: 'OUTBOUND_DISPATCH',
        recipientOrSender: maskPhoneNumber(normalizedPhone),
        status: 'FAILED',
        messageId: null,
        summary: errMsg.slice(0, 140),
      });
      return {
        ok: false,
        messageId: null,
        status: 'FAILED',
        formattedPreview,
        error: errMsg,
      };
    }

    const messageId = data.messages?.[0]?.id ? String(data.messages[0].id) : null;
    pushEventLog({
      type: 'OUTBOUND_DISPATCH',
      recipientOrSender: maskPhoneNumber(normalizedPhone),
      status: 'SENT',
      messageId,
      summary: params.alert
        ? `Sent ${params.alert.ticker} ${params.alert.category} alert via ${mode} API.`
        : `Sent WhatsApp Cloud API test alert via ${mode} API.`,
    });

    return {
      ok: true,
      messageId,
      status: 'SENT',
      formattedPreview,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Failed to connect to Meta WhatsApp Cloud API.';
    pushEventLog({
      type: 'OUTBOUND_DISPATCH',
      recipientOrSender: maskPhoneNumber(normalizedPhone),
      status: 'FAILED',
      messageId: null,
      summary: errMsg.slice(0, 140),
    });
    return {
      ok: false,
      messageId: null,
      status: 'FAILED',
      formattedPreview,
      error: errMsg,
    };
  }
}

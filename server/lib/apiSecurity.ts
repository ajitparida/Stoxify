import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified?: boolean;
}

export interface AuthenticatedRequest extends Request {
  firebaseUser?: VerifiedFirebaseUser;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiresAt = 0;
let cachedProjectId: string | null = null;

function resolveFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;

  const envId = (process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '').trim();
  if (envId) {
    cachedProjectId = envId;
    return cachedProjectId;
  }

  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId && typeof parsed.projectId === 'string') {
      cachedProjectId = parsed.projectId.trim();
      return cachedProjectId;
    }
  } catch {
    // fallback empty
  }
  return '';
}

function base64UrlDecodeToBuffer(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCertsExpiresAt > now) {
    return cachedCerts;
  }

  const res = await fetch(GOOGLE_CERTS_URL, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) {
    if (cachedCerts) return cachedCerts;
    throw new Error(`Failed to fetch Firebase public keys (HTTP ${res.status})`);
  }

  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  cachedCerts = certs;
  cachedCertsExpiresAt = now + ttlMs;
  return certs;
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser | null> {
  if (!token || token.length > 8192) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const projectId = resolveFirebaseProjectId();
  if (!projectId) return null;

  try {
    const header = JSON.parse(base64UrlDecodeToBuffer(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecodeToBuffer(parts[1]).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      auth_time?: number;
      email?: string;
      email_verified?: boolean;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
      return null;
    }
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) return null;

    let certs = await fetchGooglePublicCerts(false);
    let cert = certs[header.kid];
    if (!cert) {
      certs = await fetchGooglePublicCerts(true);
      cert = certs[header.kid];
    }
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sigBuf = base64UrlDecodeToBuffer(parts[2]);
    const valid = verifier.verify(cert, sigBuf);
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: Boolean(payload.email_verified),
    };
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(401).json({
      error: 'Please sign in with Google to run AI analysis, document imports, or WhatsApp alerts.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  const user = await verifyFirebaseIdToken(token);
  if (!user) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(401).json({
      error: 'Your sign-in session expired or could not be verified. Please sign in again.',
      code: 'AUTH_INVALID',
    });
    return;
  }

  req.firebaseUser = user;
  res.setHeader('Cache-Control', 'private, no-store');
  next();
}

export async function optionalFirebaseAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (token) {
    const user = await verifyFirebaseIdToken(token);
    if (user) {
      req.firebaseUser = user;
    }
  }
  next();
}

interface RateBucket {
  timestamps: number[];
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  keyByUser?: boolean;
}) {
  const buckets = new Map<string, RateBucket>();
  const MAX_TRACKED_KEYS = 5000;

  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const rawIp = req.ip || req.socket.remoteAddress || 'unknown';
    const identity =
      options.keyByUser && req.firebaseUser?.uid ? `uid:${req.firebaseUser.uid}` : `ip:${rawIp}`;
    const key = `${options.keyPrefix}:${identity}`;

    if (buckets.size > MAX_TRACKED_KEYS) {
      for (const [k, bucket] of buckets) {
        if (bucket.timestamps.length === 0 || bucket.timestamps[bucket.timestamps.length - 1] < cutoff) {
          buckets.delete(k);
        }
      }
    }

    const bucket = buckets.get(key) ?? { timestamps: [] };
    const active = bucket.timestamps.filter((t) => t > cutoff);

    if (active.length >= options.maxRequests) {
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: `Too many requests. Please wait ${retryAfterSec}s and try again.`,
        code: 'RATE_LIMITED',
      });
      return;
    }

    active.push(now);
    bucket.timestamps = active;
    buckets.set(key, bucket);

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - active.length)));
    next();
  };
}

export function setPublicEdgeCache(res: Response, sMaxAgeSec: number, staleWhileRevalidateSec: number): void {
  res.setHeader(
    'Cache-Control',
    `public, max-age=0, s-maxage=${sMaxAgeSec}, stale-while-revalidate=${staleWhileRevalidateSec}`
  );
}

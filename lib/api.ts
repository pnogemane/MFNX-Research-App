import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { resolveServerSecret } from '../config/secrets.local';

export function ok<T>(res: Response, data: T, status = 200): void {
  res.status(status).json({
    ok: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export function fail(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): void {
  res.status(status).json({
    ok: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
    timestamp: new Date().toISOString(),
  });
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim().length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function sanitizeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : 'An unexpected error occurred.';
  return raw
    .replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, '[REDACTED_URI]')
    .replace(/postgres(ql)?:\/\/[^\s]+/gi, '[REDACTED_URI]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]')
    .replace(/sk-[a-zA-Z0-9_-]+/g, '[REDACTED_OPENAI_KEY]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/([?&](?:api-key|apikey|key|token)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g, '[REDACTED_JWT]')
    .replace(/\[[0-9,\s]{40,}\]/g, '[REDACTED_KEY_BYTES]');
}

export function pseudonymizeWallet(walletAddress: string | null | undefined): string | null {
  if (!walletAddress) return null;
  const hash = crypto.createHash('sha256').update(walletAddress).digest('hex').slice(0, 12);
  return `w_${hash}`;
}

export function verifyAdminApiKey(req: Request): { authorized: boolean; reason?: string } {
  const configured = resolveServerSecret('ADMIN_API_KEY');
  if (!configured) {
    return {
      authorized: false,
      reason: 'ADMIN_API_KEY is not configured on the server.',
    };
  }

  const headerKey =
    (typeof req.headers['x-admin-api-key'] === 'string' ? req.headers['x-admin-api-key'] : '') ||
    (typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : '');

  const provided = headerKey.trim();
  if (!provided) {
    return { authorized: false, reason: 'Missing admin authorization header.' };
  }

  const expectedHash = crypto.createHash('sha256').update(configured).digest();
  const providedHash = crypto.createHash('sha256').update(provided).digest();
  if (!crypto.timingSafeEqual(expectedHash, providedHash)) {
    return { authorized: false, reason: 'Invalid ADMIN_API_KEY.' };
  }

  return { authorized: true };
}

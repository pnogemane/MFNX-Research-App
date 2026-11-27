import type { NextFunction, Request, Response } from 'express';
import { endSpan, startSpan } from './telemetry';
import type { ApiRouteMetricSummary, ExecutionLevel } from './types';

export type FailureDomain =
  | 'auth'
  | 'validation'
  | 'database'
  | 'rpc'
  | 'openai'
  | 'bridge'
  | 'swap'
  | 'rate_limit'
  | 'timeout'
  | 'other';

interface RouteSample {
  route: string;
  statusCode: number;
  latencyMs: number;
  failureDomain: FailureDomain | null;
  timestampMs: number;
}

const MAX_SAMPLES = 5000;

const ROUTE_TARGETS_MS: Record<string, number> = {
  '/api/health': 500,
  '/api/network': 1500,
  '/api/resolver/decide': 3000,
  '/api/transactions': 5000,
  '/api/rewards/claim': 5000,
  '/api/bridge/quote': 3000,
  '/api/bridge/swap': 10000,
  '/api/session': 2000,
  '/api/rewards': 2500,
  '/api/bridge/start': 4000,
  '/api/bridge/status': 2500,
  '/api/config': 1000,
  '/api/metrics': 3500,
  '/api/networks': 2000,
  '/api/cross-chain': 2500,
  '/api/research': 3000,
  '/api/mfnx': 2500,
  '/api/bi/export': 5000,
  '/api/admin': 3000,
  '/api/gemini/research': 10000,
};

const TRACKED_ROUTES = [
  '/api/session',
  '/api/network',
  '/api/resolver/decide',
  '/api/transactions',
  '/api/rewards/claim',
  '/api/rewards',
  '/api/bridge/quote',
  '/api/bridge/start',
  '/api/bridge/status',
  '/api/bridge/swap',
  '/api/config',
  '/api/health',
  '/api/metrics',
  '/api/networks',
  '/api/cross-chain',
  '/api/research',
  '/api/mfnx',
  '/api/bi/export',
  '/api/admin',
  '/api/gemini/research',
];

const globalForPerf = globalThis as unknown as {
  __mfnxRouteSamples?: RouteSample[];
};

function getSamples(): RouteSample[] {
  if (!globalForPerf.__mfnxRouteSamples) {
    globalForPerf.__mfnxRouteSamples = [];
  }
  return globalForPerf.__mfnxRouteSamples;
}

export function normalizeApiRoute(rawPath: string): string {
  const clean = rawPath.split('?')[0];
  if (clean.startsWith('/api/admin')) return '/api/admin';
  if (clean.startsWith('/api/networks/')) return '/api/networks';
  if (clean.startsWith('/api/cross-chain/')) return '/api/cross-chain';
  if (clean.startsWith('/api/research/')) return '/api/research';
  if (clean.startsWith('/api/mfnx/')) return '/api/mfnx';
  if (clean.startsWith('/api/bi/')) return '/api/bi/export';
  return clean;
}

function classifyFailure(statusCode: number, errorCode?: string): FailureDomain | null {
  if (statusCode < 400) return null;
  const code = (errorCode || '').toUpperCase();
  if (statusCode === 429 || code.includes('RATE_LIMITED')) return 'rate_limit';
  if (statusCode === 401 || statusCode === 403 || code.includes('UNAUTHORIZED')) return 'auth';
  if (statusCode === 400 || code.includes('INVALID')) return 'validation';
  if (statusCode === 408 || statusCode === 504 || code.includes('TIMEOUT')) return 'timeout';
  if (code.includes('XANO')) return 'database';
  if (code.includes('RPC')) return 'rpc';
  if (code.includes('OPENAI') || code.includes('RESOLVER') || code.includes('GEMINI')) return 'openai';
  if (code.includes('BRIDGE')) return 'bridge';
  if (code.includes('SWAP')) return 'swap';
  return 'other';
}

function calcPercentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return Math.round(sorted[idx]);
}

export function recordRouteExecution(sample: RouteSample): void {
  const list = getSamples();
  list.unshift(sample);
  if (list.length > MAX_SAMPLES) {
    list.length = MAX_SAMPLES;
  }
}

export function apiInstrumentationMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api')) {
    next();
    return;
  }

  const route = normalizeApiRoute(req.path);
  const walletHint =
    (typeof req.body?.walletAddress === 'string' && req.body.walletAddress) ||
    (typeof req.query?.walletAddress === 'string' && req.query.walletAddress) ||
    null;

  const span = startSpan({
    operationName: `${req.method} ${route}`,
    serviceName: 'mfnx-api',
    endpoint: route,
    walletAddress: walletHint,
    requestId: typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : undefined,
    correlationId:
      typeof req.headers['x-correlation-id'] === 'string' ? req.headers['x-correlation-id'] : undefined,
  });

  let capturedErrorCode: string | undefined;
  let capturedErrorMsg: string | undefined;
  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (body && typeof body === 'object' && 'ok' in body && (body as { ok?: boolean }).ok === false) {
      const errObj = (body as { error?: { code?: string; message?: string } }).error;
      capturedErrorCode = errObj?.code;
      capturedErrorMsg = errObj?.message;
    }
    return origJson(body);
  }) as Response['json'];

  res.on('finish', () => {
    const latencyMs = Math.max(1, Date.now() - span.startTimeMs);
    const statusCode = res.statusCode;
    const failureDomain = classifyFailure(statusCode, capturedErrorCode);

    recordRouteExecution({
      route,
      statusCode,
      latencyMs,
      failureDomain,
      timestampMs: Date.now(),
    });

    const spanStatus =
      failureDomain === 'timeout'
        ? 'timeout'
        : statusCode >= 500
          ? 'error'
          : statusCode >= 400
            ? 'warning'
            : 'success';

    void endSpan(span, {
      status: spanStatus,
      httpStatusCode: statusCode,
      errorCode: capturedErrorCode ?? null,
      errorMessage: capturedErrorMsg ?? null,
      rateLimitStatus: statusCode === 429 ? 'limited' : 'ok',
    });
  });

  next();
}

export function getApiPerformanceMetrics(windowMs: number): ApiRouteMetricSummary[] {
  const now = Date.now();
  const since = now - windowMs;
  const windowMinutes = Math.max(1, windowMs / 60_000);
  const allSamples = getSamples().filter((s) => s.timestampMs >= since);

  const routes = Array.from(new Set([...TRACKED_ROUTES, ...allSamples.map((s) => s.route)]));
  const nowIso = new Date().toISOString();

  return routes.map((route) => {
    const samples = allSamples.filter((s) => s.route === route);
    const total = samples.length;
    const successful = samples.filter((s) => s.statusCode < 400).length;
    const failed = total - successful;

    const statusCodeCounts: Record<string, number> = {};
    for (const s of samples) {
      const key = String(s.statusCode);
      statusCodeCounts[key] = (statusCodeCounts[key] || 0) + 1;
    }

    const sortedLatencies = samples.map((s) => s.latencyMs).sort((a, b) => a - b);
    const avgLatencyMs = total
      ? Math.round(sortedLatencies.reduce((sum, v) => sum + v, 0) / total)
      : 0;
    const p50 = calcPercentile(sortedLatencies, 50);
    const p90 = calcPercentile(sortedLatencies, 90);
    const p95 = calcPercentile(sortedLatencies, 95);
    const p99 = calcPercentile(sortedLatencies, 99);

    const countDomain = (d: FailureDomain) => samples.filter((s) => s.failureDomain === d).length;
    const errorRate = total ? Number((failed / total).toFixed(4)) : 0;
    const timeoutRate = total ? Number((countDomain('timeout') / total).toFixed(4)) : 0;
    const targetLatencyMs = ROUTE_TARGETS_MS[route] ?? 3000;

    let executionLevel: ExecutionLevel = 'optimal';
    if (total > 0) {
      if (avgLatencyMs > targetLatencyMs * 2 || errorRate > 0.25) {
        executionLevel = 'critical';
      } else if (avgLatencyMs > targetLatencyMs || errorRate > 0.05) {
        executionLevel = 'degraded';
      }
    }

    return {
      route,
      totalRequests: total,
      successfulRequests: successful,
      failedRequests: failed,
      statusCodeCounts,
      avgLatencyMs,
      p50LatencyMs: p50,
      p90LatencyMs: p90,
      p95LatencyMs: p95,
      p99LatencyMs: p99,
      requestsPerMinute: Number((total / windowMinutes).toFixed(2)),
      errorRate,
      timeoutRate,
      rateLimitedRequests: countDomain('rate_limit'),
      authFailures: countDomain('auth'),
      validationFailures: countDomain('validation'),
      databaseFailures: countDomain('database'),
      rpcFailures: countDomain('rpc'),
      openaiFailures: countDomain('openai'),
      bridgeFailures: countDomain('bridge'),
      swapFailures: countDomain('swap'),
      targetLatencyMs,
      executionLevel,
      lastUpdated: nowIso,
    };
  });
}

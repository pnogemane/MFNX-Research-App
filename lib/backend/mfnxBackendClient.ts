import crypto from 'node:crypto';
import type { z } from 'zod';
import { resolveServerSecret } from '../../config/secrets.local';
import {
  buildXanoEndpointPath,
  buildXanoUrl,
  XANO_BASE_URL,
  type XanoEndpointKey,
} from '../../config/xanoConfig';
import { sanitizeError } from '../api';
import { recordEndpointCall } from '../observability/endpointTracker';

export interface XanoRequestOptions<T> {
  endpoint: XanoEndpointKey;
  method?: 'GET' | 'POST';
  pathParams?: Record<string, string | number>;
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  timeoutMs?: number;
  maxGetRetries?: number;
  schema?: z.ZodType<T>;
  requestId?: string;
  correlationId?: string;
}

export interface XanoResult<T = Record<string, unknown>> {
  ok: boolean;
  configured: boolean;
  statusCode: number | null;
  latencyMs: number;
  endpointPath: string;
  requestId: string;
  correlationId: string;
  data: T | null;
  error: string | null;
  errorCode: string | null;
  circuitBreakerState: 'closed' | 'half_open' | 'open';
}

interface XanoEndpointTelemetrySample {
  endpoint: string;
  method: string;
  statusCode: number | null;
  latencyMs: number;
  ok: boolean;
  timestampMs: number;
}

const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_OPEN_COOLDOWN_MS = 30_000;
const MAX_XANO_SAMPLES = 1000;

const globalForXano = globalThis as unknown as {
  __xanoState?: {
    consecutiveFailures: number;
    openedAtMs: number | null;
    samples: XanoEndpointTelemetrySample[];
  };
};

function getXanoState() {
  if (!globalForXano.__xanoState) {
    globalForXano.__xanoState = {
      consecutiveFailures: 0,
      openedAtMs: null,
      samples: [],
    };
  }
  return globalForXano.__xanoState;
}

function getCircuitState(): 'closed' | 'half_open' | 'open' {
  const state = getXanoState();
  if (state.openedAtMs === null) return 'closed';
  if (Date.now() - state.openedAtMs >= CIRCUIT_OPEN_COOLDOWN_MS) {
    return 'half_open';
  }
  return 'open';
}

function recordXanoOutcome(
  endpointPath: string,
  method: string,
  statusCode: number | null,
  latencyMs: number,
  ok: boolean,
  retryCount: number,
  rateLimitRemaining: number | null,
  rateLimitResetAt: string | null,
  errorMessage: string | null,
  errorCode: string | null,
): void {
  const state = getXanoState();
  if (ok) {
    state.consecutiveFailures = 0;
    state.openedAtMs = null;
  } else if (statusCode === null || statusCode >= 500) {
    state.consecutiveFailures += 1;
    if (state.consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
      state.openedAtMs = Date.now();
    }
  }

  state.samples.unshift({
    endpoint: endpointPath,
    method,
    statusCode,
    latencyMs,
    ok,
    timestampMs: Date.now(),
  });
  if (state.samples.length > MAX_XANO_SAMPLES) {
    state.samples.length = MAX_XANO_SAMPLES;
  }

  let host = 'x8ki-letl-twmt.n7.xano.io';
  try {
    host = new URL(XANO_BASE_URL).host;
  } catch {
    // default
  }

  recordEndpointCall({
    dependencyKey: 'xano_backend',
    providerName: 'Xano MFNX Backend API',
    endpointHost: host,
    method,
    path: endpointPath,
    status: errorCode === 'XANO_TIMEOUT' ? 'timeout' : ok ? 'success' : 'error',
    expectedStatusCodes: [200, 201],
    actualStatusCode: statusCode,
    latencyMs,
    timeoutThresholdMs: 12_000,
    retryCount,
    rateLimitRemaining,
    rateLimitResetAt,
    errorMessage,
    errorCode,
  });
}

function calcPercentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return Math.round(sorted[idx]);
}

export function getXanoTelemetrySummary() {
  const state = getXanoState();
  const samples = state.samples;
  const total = samples.length;
  const successes = samples.filter((s) => s.ok).length;
  const latencies = samples.map((s) => s.latencyMs).sort((a, b) => a - b);

  const statusDistribution: Record<string, number> = {};
  const byEndpoint = new Map<string, XanoEndpointTelemetrySample[]>();

  for (const s of samples) {
    const codeKey = s.statusCode !== null ? String(s.statusCode) : 'ERR';
    statusDistribution[codeKey] = (statusDistribution[codeKey] || 0) + 1;
    const arr = byEndpoint.get(s.endpoint) ?? [];
    arr.push(s);
    byEndpoint.set(s.endpoint, arr);
  }

  const endpointBreakdown = Array.from(byEndpoint.entries()).map(([endpoint, list]) => {
    const epLat = list.map((x) => x.latencyMs).sort((a, b) => a - b);
    const epOk = list.filter((x) => x.ok).length;
    return {
      endpoint,
      totalCalls: list.length,
      successRate: Number((epOk / list.length).toFixed(4)),
      errorRate: Number(((list.length - epOk) / list.length).toFixed(4)),
      p50LatencyMs: calcPercentile(epLat, 50),
      p90LatencyMs: calcPercentile(epLat, 90),
      p95LatencyMs: calcPercentile(epLat, 95),
      p99LatencyMs: calcPercentile(epLat, 99),
      lastStatusCode: list[0]?.statusCode ?? null,
    };
  });

  return {
    baseUrl: XANO_BASE_URL,
    apiKeyConfigured: Boolean(resolveServerSecret('XANO_API_KEY')),
    circuitBreakerState: getCircuitState(),
    consecutiveFailures: state.consecutiveFailures,
    totalCalls: total,
    successRate: total > 0 ? Number((successes / total).toFixed(4)) : null,
    errorRate: total > 0 ? Number(((total - successes) / total).toFixed(4)) : null,
    p50LatencyMs: latencies.length ? calcPercentile(latencies, 50) : null,
    p90LatencyMs: latencies.length ? calcPercentile(latencies, 90) : null,
    p95LatencyMs: latencies.length ? calcPercentile(latencies, 95) : null,
    p99LatencyMs: latencies.length ? calcPercentile(latencies, 99) : null,
    statusDistribution,
    endpointBreakdown,
  };
}

export async function callXano<T = Record<string, unknown>>(
  options: XanoRequestOptions<T>,
): Promise<XanoResult<T>> {
  const method = options.method ?? 'GET';
  const requestId = options.requestId || crypto.randomBytes(8).toString('hex');
  const correlationId = options.correlationId || crypto.randomBytes(8).toString('hex');
  const endpointPath = buildXanoEndpointPath(options.endpoint, options.pathParams);
  const fullUrl = buildXanoUrl(options.endpoint, {
    pathParams: options.pathParams,
    query: options.query,
  });
  const apiKey = resolveServerSecret('XANO_API_KEY');
  const timeoutMs = options.timeoutMs ?? 12_000;
  // Retry only idempotent GET calls
  const maxAttempts = method === 'GET' ? Math.max(1, (options.maxGetRetries ?? 2) + 1) : 1;

  const circuitState = getCircuitState();
  if (circuitState === 'open') {
    return {
      ok: false,
      configured: Boolean(apiKey),
      statusCode: 503,
      latencyMs: 0,
      endpointPath,
      requestId,
      correlationId,
      data: null,
      error: 'Xano circuit breaker is open due to consecutive upstream errors.',
      errorCode: 'XANO_CIRCUIT_OPEN',
      circuitBreakerState: 'open',
    };
  }

  let lastError: string | null = null;
  let lastErrorCode: string | null = null;
  let lastStatusCode: number | null = null;
  let lastLatencyMs = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const startedAt = Date.now();
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'X-Request-Id': requestId,
        'X-Correlation-Id': correlationId,
      };
      if (apiKey) {
        headers.MFNX_API_KEY = apiKey;
      }
      if (method === 'POST') {
        headers['Content-Type'] = 'application/json';
      }

      const resp = await fetch(fullUrl, {
        method,
        headers,
        body: method === 'POST' && options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });

      lastLatencyMs = Math.max(1, Date.now() - startedAt);
      lastStatusCode = resp.status;

      const rateRemRaw = resp.headers.get('x-ratelimit-remaining');
      const rateRem =
        rateRemRaw !== null && Number.isFinite(Number(rateRemRaw)) ? Number(rateRemRaw) : null;
      const rateReset = resp.headers.get('x-ratelimit-reset');

      const rawText = await resp.text();
      let parsedJson: unknown = null;
      if (rawText.trim().length > 0) {
        try {
          parsedJson = JSON.parse(rawText);
        } catch {
          parsedJson = { raw: rawText };
        }
      }

      if (!resp.ok) {
        const msgFromBody =
          parsedJson &&
          typeof parsedJson === 'object' &&
          'message' in parsedJson &&
          typeof (parsedJson as { message?: unknown }).message === 'string'
            ? (parsedJson as { message: string }).message
            : `Xano returned HTTP ${resp.status}`;
        lastError = sanitizeError(msgFromBody);
        lastErrorCode =
          resp.status === 401 || resp.status === 403
            ? apiKey
              ? 'XANO_UNAUTHORIZED'
              : 'XANO_API_KEY_NOT_CONFIGURED'
            : `XANO_HTTP_${resp.status}`;

        recordXanoOutcome(
          endpointPath,
          method,
          resp.status,
          lastLatencyMs,
          false,
          attempt - 1,
          rateRem,
          rateReset,
          lastError,
          lastErrorCode,
        );

        // Retry idempotent GET on 5xx only
        if (method === 'GET' && resp.status >= 500 && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 200 * attempt));
          continue;
        }

        return {
          ok: false,
          configured: Boolean(apiKey),
          statusCode: resp.status,
          latencyMs: lastLatencyMs,
          endpointPath,
          requestId,
          correlationId,
          data: null,
          error: lastError,
          errorCode: lastErrorCode,
          circuitBreakerState: getCircuitState(),
        };
      }

      if (options.schema) {
        const validated = options.schema.safeParse(parsedJson);
        if (!validated.success) {
          lastError = `Xano response validation failed: ${validated.error.issues[0]?.message || 'schema mismatch'}`;
          lastErrorCode = 'XANO_SCHEMA_ERROR';
          recordXanoOutcome(
            endpointPath,
            method,
            resp.status,
            lastLatencyMs,
            false,
            attempt - 1,
            rateRem,
            rateReset,
            lastError,
            lastErrorCode,
          );
          return {
            ok: false,
            configured: Boolean(apiKey),
            statusCode: resp.status,
            latencyMs: lastLatencyMs,
            endpointPath,
            requestId,
            correlationId,
            data: null,
            error: lastError,
            errorCode: lastErrorCode,
            circuitBreakerState: getCircuitState(),
          };
        }
        recordXanoOutcome(
          endpointPath,
          method,
          resp.status,
          lastLatencyMs,
          true,
          attempt - 1,
          rateRem,
          rateReset,
          null,
          null,
        );
        return {
          ok: true,
          configured: Boolean(apiKey),
          statusCode: resp.status,
          latencyMs: lastLatencyMs,
          endpointPath,
          requestId,
          correlationId,
          data: validated.data,
          error: null,
          errorCode: null,
          circuitBreakerState: getCircuitState(),
        };
      }

      recordXanoOutcome(
        endpointPath,
        method,
        resp.status,
        lastLatencyMs,
        true,
        attempt - 1,
        rateRem,
        rateReset,
        null,
        null,
      );

      return {
        ok: true,
        configured: Boolean(apiKey),
        statusCode: resp.status,
        latencyMs: lastLatencyMs,
        endpointPath,
        requestId,
        correlationId,
        data: (parsedJson ?? {}) as T,
        error: null,
        errorCode: null,
        circuitBreakerState: getCircuitState(),
      };
    } catch (err) {
      lastLatencyMs = Math.max(1, Date.now() - startedAt);
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      lastError = sanitizeError(err);
      lastErrorCode = isTimeout ? 'XANO_TIMEOUT' : 'XANO_NETWORK_ERROR';
      lastStatusCode = isTimeout ? 504 : 503;

      recordXanoOutcome(
        endpointPath,
        method,
        lastStatusCode,
        lastLatencyMs,
        false,
        attempt - 1,
        null,
        null,
        lastError,
        lastErrorCode,
      );

      if (method === 'GET' && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 200 * attempt));
        continue;
      }
    }
  }

  return {
    ok: false,
    configured: Boolean(apiKey),
    statusCode: lastStatusCode,
    latencyMs: lastLatencyMs,
    endpointPath,
    requestId,
    correlationId,
    data: null,
    error: lastError || 'Xano backend request failed.',
    errorCode: lastErrorCode || 'XANO_UNAVAILABLE',
    circuitBreakerState: getCircuitState(),
  };
}

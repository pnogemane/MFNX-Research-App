import crypto from 'node:crypto';
import { pseudonymizeWallet, sanitizeError } from '../api';
import type { ActiveSpan, SpanStatus } from './types';

export interface TelemetrySpanRecord {
  spanId: string;
  traceId: string;
  parentSpanId: string | null;
  operationName: string;
  serviceName: string;
  environment: string;
  startTime: Date;
  endTime: Date;
  durationMs: number;
  status: SpanStatus;
  httpStatusCode: number | null;
  providerUsed: string | null;
  endpoint: string | null;
  walletHash: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
  rateLimitStatus: string | null;
  requestId: string;
  correlationId: string;
}

const MAX_IN_MEMORY_SPANS = 2000;

const globalForTelemetry = globalThis as unknown as {
  __mfnxTelemetryBuffer?: TelemetrySpanRecord[];
};

function getBuffer(): TelemetrySpanRecord[] {
  if (!globalForTelemetry.__mfnxTelemetryBuffer) {
    globalForTelemetry.__mfnxTelemetryBuffer = [];
  }
  return globalForTelemetry.__mfnxTelemetryBuffer;
}

function randomHex(bytes: number): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function startSpan(params: {
  operationName: string;
  serviceName?: string;
  parentSpanId?: string | null;
  traceId?: string;
  requestId?: string;
  correlationId?: string;
  providerUsed?: string | null;
  endpoint?: string | null;
  walletAddress?: string | null;
  retryCount?: number;
  rateLimitStatus?: string | null;
}): ActiveSpan {
  const now = new Date();
  return {
    traceId: params.traceId || randomHex(16),
    spanId: randomHex(8),
    parentSpanId: params.parentSpanId ?? null,
    operationName: params.operationName,
    serviceName: params.serviceName || 'mfnx-traffic-relief',
    environment: 'private_research',
    startTimeMs: Date.now(),
    startTime: now,
    requestId: params.requestId || randomHex(8),
    correlationId: params.correlationId || randomHex(8),
    providerUsed: params.providerUsed ?? null,
    endpoint: params.endpoint ?? null,
    walletHash: pseudonymizeWallet(params.walletAddress),
    retryCount: params.retryCount ?? 0,
    rateLimitStatus: params.rateLimitStatus ?? null,
  };
}

export async function endSpan(
  span: ActiveSpan,
  outcome: {
    status: SpanStatus;
    httpStatusCode?: number | null;
    providerUsed?: string | null;
    endpoint?: string | null;
    errorCode?: string | null;
    errorMessage?: string | null;
    retryCount?: number;
    rateLimitStatus?: string | null;
  },
): Promise<TelemetrySpanRecord> {
  const endTime = new Date();
  const durationMs = Math.max(1, Date.now() - span.startTimeMs);

  const record: TelemetrySpanRecord = {
    spanId: span.spanId,
    traceId: span.traceId,
    parentSpanId: span.parentSpanId,
    operationName: span.operationName,
    serviceName: span.serviceName,
    environment: span.environment,
    startTime: span.startTime,
    endTime,
    durationMs,
    status: outcome.status,
    httpStatusCode: outcome.httpStatusCode ?? null,
    providerUsed: outcome.providerUsed ?? span.providerUsed,
    endpoint: outcome.endpoint ?? span.endpoint,
    walletHash: span.walletHash,
    errorCode: outcome.errorCode ?? null,
    errorMessage: outcome.errorMessage ? sanitizeError(outcome.errorMessage) : null,
    retryCount: outcome.retryCount ?? span.retryCount,
    rateLimitStatus: outcome.rateLimitStatus ?? span.rateLimitStatus,
    requestId: span.requestId,
    correlationId: span.correlationId,
  };

  const buffer = getBuffer();
  buffer.unshift(record);
  if (buffer.length > MAX_IN_MEMORY_SPANS) {
    buffer.length = MAX_IN_MEMORY_SPANS;
  }

  return record;
}

export function getInMemoryTelemetrySpans(since?: Date, limit = 100): TelemetrySpanRecord[] {
  const buf = getBuffer();
  const filtered = since ? buf.filter((s) => s.startTime >= since) : buf;
  return filtered.slice(0, limit);
}

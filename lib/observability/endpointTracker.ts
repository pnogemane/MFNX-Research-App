import { XANO_BASE_URL } from '../../config/xanoConfig';
import { sanitizeError } from '../api';
import { getSolanaRpcUrl, isGeminiConfigured, isXanoApiKeyConfigured } from '../config';
import type {
  CircuitBreakerState,
  DependencyHealth,
  EndpointCallRecord,
  EndpointHealthSummary,
  ExecutionLevel,
} from './types';

const MAX_CALLS_PER_DEPENDENCY = 500;

interface DependencyRegistryMeta {
  key: string;
  providerName: string;
  expectedPerformanceMs: number;
  timeoutThresholdMs: number;
  expectedStatusCodes: number[];
}

const DEPENDENCY_SPECS: DependencyRegistryMeta[] = [
  {
    key: 'xano_backend',
    providerName: 'Xano MFNX Backend API',
    expectedPerformanceMs: 900,
    timeoutThresholdMs: 12000,
    expectedStatusCodes: [200, 201],
  },
  {
    key: 'solana_rpc',
    providerName: 'Solana RPC',
    expectedPerformanceMs: 900,
    timeoutThresholdMs: 15000,
    expectedStatusCodes: [200],
  },
  {
    key: 'helius_rpc',
    providerName: 'Helius RPC',
    expectedPerformanceMs: 600,
    timeoutThresholdMs: 15000,
    expectedStatusCodes: [200],
  },
  {
    key: 'gemini_api',
    providerName: 'Gemini Research API (@google/genai)',
    expectedPerformanceMs: 3000,
    timeoutThresholdMs: 25000,
    expectedStatusCodes: [200],
  },
  {
    key: 'solscan',
    providerName: 'Solscan Explorer',
    expectedPerformanceMs: 1000,
    timeoutThresholdMs: 5000,
    expectedStatusCodes: [200],
  },
];

const globalForEndpoints = globalThis as unknown as {
  __mfnxEndpointCalls?: Map<string, EndpointCallRecord[]>;
};

function getCallMap(): Map<string, EndpointCallRecord[]> {
  if (!globalForEndpoints.__mfnxEndpointCalls) {
    globalForEndpoints.__mfnxEndpointCalls = new Map();
  }
  return globalForEndpoints.__mfnxEndpointCalls;
}

function calcPercentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return Math.round(sorted[idx]);
}

function safeHost(rawUrl: string | null | undefined, fallback: string): string {
  if (!rawUrl) return fallback;
  try {
    return new URL(rawUrl).host;
  } catch {
    return fallback;
  }
}

export function recordEndpointCall(call: Omit<EndpointCallRecord, 'timestamp'>): void {
  const map = getCallMap();
  const list = map.get(call.dependencyKey) ?? [];
  list.unshift({
    ...call,
    errorMessage: call.errorMessage ? sanitizeError(call.errorMessage) : null,
    timestamp: new Date().toISOString(),
  });
  if (list.length > MAX_CALLS_PER_DEPENDENCY) {
    list.length = MAX_CALLS_PER_DEPENDENCY;
  }
  map.set(call.dependencyKey, list);
}

export function getConnectivityMatrix(): EndpointHealthSummary[] {
  const map = getCallMap();
  const rpcUrl = getSolanaRpcUrl();
  const isHelius = rpcUrl.toLowerCase().includes('helius');
  const nowMs = Date.now();

  return DEPENDENCY_SPECS.map((spec) => {
    let configured = false;
    let defaultHost = 'Not configured';

    if (spec.key === 'xano_backend') {
      configured = true;
      defaultHost = safeHost(XANO_BASE_URL, 'x8ki-letl-twmt.n7.xano.io');
    } else if (spec.key === 'solana_rpc') {
      configured = true;
      defaultHost = safeHost(rpcUrl, 'api.devnet.solana.com');
    } else if (spec.key === 'helius_rpc') {
      configured = isHelius;
      defaultHost = isHelius ? safeHost(rpcUrl, 'mainnet.helius-rpc.com') : 'Not configured';
    } else if (spec.key === 'gemini_api') {
      configured = isGeminiConfigured();
      defaultHost = configured ? 'generativelanguage.googleapis.com' : 'Not configured';
    } else if (spec.key === 'solscan') {
      configured = true;
      defaultHost = 'solscan.io';
    }

    const calls = map.get(spec.key) ?? [];
    const calls1h = calls.filter((c) => nowMs - new Date(c.timestamp).getTime() <= 3_600_000);
    const calls24h = calls.filter((c) => nowMs - new Date(c.timestamp).getTime() <= 86_400_000);
    const calls7d = calls.filter((c) => nowMs - new Date(c.timestamp).getTime() <= 7 * 86_400_000);

    const rateOf = (arr: EndpointCallRecord[]) =>
      arr.length > 0
        ? Number((arr.filter((c) => c.status === 'success').length / arr.length).toFixed(4))
        : null;

    const latencies = calls.map((c) => c.latencyMs).sort((a, b) => a - b);
    const avgLatencyMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((s, v) => s + v, 0) / latencies.length)
        : null;

    const latest = calls[0] ?? null;
    const lastSuccess = calls.find((c) => c.status === 'success') ?? null;
    const lastFailure = calls.find((c) => c.status !== 'success') ?? null;
    const recentFailures = calls.slice(0, 5).filter((c) => c.status !== 'success').length;
    const successRate1h = rateOf(calls1h);
    const errorRate =
      calls.length > 0
        ? Number((calls.filter((c) => c.status !== 'success').length / calls.length).toFixed(4))
        : null;

    let circuitBreakerState: CircuitBreakerState = 'closed';
    if (recentFailures >= 5) {
      circuitBreakerState = 'open';
    } else if (recentFailures >= 2) {
      circuitBreakerState = 'half_open';
    }

    let dependencyHealth: DependencyHealth = 'healthy';
    if (!configured) {
      dependencyHealth = 'unavailable';
    } else if (circuitBreakerState === 'open' || (latest && latest.status !== 'success' && recentFailures >= 2)) {
      dependencyHealth = 'unavailable';
    } else if (
      (avgLatencyMs !== null && avgLatencyMs > spec.expectedPerformanceMs * 1.5) ||
      (errorRate !== null && errorRate > 0.1)
    ) {
      dependencyHealth = 'degraded';
    }

    let executionLevel: ExecutionLevel = 'optimal';
    if (!configured || dependencyHealth === 'unavailable') {
      executionLevel = 'critical';
    } else if (avgLatencyMs !== null && avgLatencyMs > spec.expectedPerformanceMs * 2) {
      executionLevel = 'critical';
    } else if (
      (avgLatencyMs !== null && avgLatencyMs > spec.expectedPerformanceMs) ||
      dependencyHealth === 'degraded'
    ) {
      executionLevel = 'degraded';
    }

    let actionRequired = 'None';
    if (!configured) {
      actionRequired =
        spec.key === 'helius_rpc'
          ? 'Optional: configure Helius SOLANA_RPC_URL in server secrets'
          : `Configure ${spec.providerName} credentials in server environment`;
    } else if (spec.key === 'xano_backend' && !isXanoApiKeyConfigured()) {
      actionRequired = 'Set XANO_API_KEY in /config/secrets.local.ts or environment';
    } else if (dependencyHealth === 'unavailable') {
      actionRequired = latest?.errorMessage || `Inspect ${spec.providerName} connectivity`;
    } else if (dependencyHealth === 'degraded') {
      actionRequired = `Elevated latency or error rate on ${spec.providerName}`;
    }

    return {
      dependencyKey: spec.key,
      providerName: spec.providerName,
      configured,
      endpointHost: latest?.endpointHost || defaultHost,
      lastMethod: latest?.method ?? null,
      lastPath: latest?.path ?? null,
      lastStatus: latest?.status ?? null,
      expectedStatusCodes: spec.expectedStatusCodes,
      lastStatusCode: latest?.actualStatusCode ?? null,
      avgLatencyMs,
      timeoutThresholdMs: spec.timeoutThresholdMs,
      retryCountTotal: calls.reduce((s, c) => s + c.retryCount, 0),
      circuitBreakerState,
      rateLimitRemaining: latest?.rateLimitRemaining ?? null,
      rateLimitResetAt: latest?.rateLimitResetAt ?? null,
      successRate1h,
      successRate24h: rateOf(calls24h),
      successRate7d: rateOf(calls7d),
      errorRate,
      p50LatencyMs: latencies.length ? calcPercentile(latencies, 50) : null,
      p90LatencyMs: latencies.length ? calcPercentile(latencies, 90) : null,
      p95LatencyMs: latencies.length ? calcPercentile(latencies, 95) : null,
      p99LatencyMs: latencies.length ? calcPercentile(latencies, 99) : null,
      lastSuccessfulCall: lastSuccess?.timestamp ?? null,
      lastFailedCall: lastFailure?.timestamp ?? null,
      lastErrorMessage: lastFailure?.errorMessage ?? null,
      lastErrorCode: lastFailure?.errorCode ?? null,
      dependencyHealth,
      expectedPerformanceMs: spec.expectedPerformanceMs,
      executionLevel,
      actionRequired,
    };
  });
}

export type SpanStatus = 'success' | 'warning' | 'error' | 'timeout';
export type DependencyHealth = 'healthy' | 'degraded' | 'unavailable';
export type CircuitBreakerState = 'closed' | 'half_open' | 'open';
export type ExecutionLevel = 'optimal' | 'degraded' | 'critical';
export type AlertSeverity = 'info' | 'warning' | 'critical';
export type TimeRangeWindow = '1h' | '24h' | '7d' | '30d';

export interface ActiveSpan {
  traceId: string;
  spanId: string;
  parentSpanId: string | null;
  operationName: string;
  serviceName: string;
  environment: string;
  startTimeMs: number;
  startTime: Date;
  requestId: string;
  correlationId: string;
  providerUsed: string | null;
  endpoint: string | null;
  walletHash: string | null;
  retryCount: number;
  rateLimitStatus: string | null;
}

export interface EndpointCallRecord {
  dependencyKey: string;
  providerName: string;
  endpointHost: string;
  method: string;
  path: string;
  status: SpanStatus;
  expectedStatusCodes: number[];
  actualStatusCode: number | null;
  latencyMs: number;
  timeoutThresholdMs: number;
  retryCount: number;
  rateLimitRemaining: number | null;
  rateLimitResetAt: string | null;
  errorMessage: string | null;
  errorCode: string | null;
  timestamp: string;
}

export interface EndpointHealthSummary {
  dependencyKey: string;
  providerName: string;
  configured: boolean;
  endpointHost: string;
  lastMethod: string | null;
  lastPath: string | null;
  lastStatus: SpanStatus | null;
  expectedStatusCodes: number[];
  lastStatusCode: number | null;
  avgLatencyMs: number | null;
  timeoutThresholdMs: number;
  retryCountTotal: number;
  circuitBreakerState: CircuitBreakerState;
  rateLimitRemaining: number | null;
  rateLimitResetAt: string | null;
  successRate1h: number | null;
  successRate24h: number | null;
  successRate7d: number | null;
  errorRate: number | null;
  p50LatencyMs: number | null;
  p90LatencyMs: number | null;
  p95LatencyMs: number | null;
  p99LatencyMs: number | null;
  lastSuccessfulCall: string | null;
  lastFailedCall: string | null;
  lastErrorMessage: string | null;
  lastErrorCode: string | null;
  dependencyHealth: DependencyHealth;
  expectedPerformanceMs: number;
  executionLevel: ExecutionLevel;
  actionRequired: string;
}

export interface ApiRouteMetricSummary {
  route: string;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  statusCodeCounts: Record<string, number>;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p90LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  requestsPerMinute: number;
  errorRate: number;
  timeoutRate: number;
  rateLimitedRequests: number;
  authFailures: number;
  validationFailures: number;
  databaseFailures: number;
  rpcFailures: number;
  openaiFailures: number;
  bridgeFailures: number;
  swapFailures: number;
  targetLatencyMs: number;
  executionLevel: ExecutionLevel;
  lastUpdated: string;
}

export interface AlertItem {
  id: string;
  ruleId: string;
  title: string;
  severity: AlertSeverity;
  message: string;
  source: string;
  metricValue: number | string | null;
  threshold: number | string | null;
  triggeredAt: string;
  actionRequired: string;
}

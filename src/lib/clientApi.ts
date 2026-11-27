import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
} from '@solana/web3.js';
import type {
  ApiRouteMetricSummary,
  EndpointHealthSummary,
  TimeRangeWindow,
} from '../../lib/observability/types';
import type { ResolverDecision } from '../../lib/resolvers/types';
import type {
  BridgeConversionDoc,
  CrossChainReadinessPayload,
  NetworkExpansionProfile,
  PublicConfigResponse,
  RewardDoc,
  TransactionDoc,
  UrgencyTier,
} from '../../lib/types';

export interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
  timestamp: string;
}

export interface HealthResponse {
  status: 'healthy' | 'degraded';
  environment: string;
  activeBackendProvider: 'xano';
  xano: {
    baseUrl: string;
    apiKeyConfigured: boolean;
    reachable: boolean;
    statusCode: number | null;
    latencyMs: number;
    circuitBreakerState: 'closed' | 'half_open' | 'open';
    error: string | null;
    remotePayload: Record<string, unknown> | null;
    telemetry: {
      baseUrl: string;
      apiKeyConfigured: boolean;
      circuitBreakerState: string;
      consecutiveFailures: number;
      totalCalls: number;
      successRate: number | null;
      errorRate: number | null;
      p50LatencyMs: number | null;
      p90LatencyMs: number | null;
      p95LatencyMs: number | null;
      p99LatencyMs: number | null;
      statusDistribution: Record<string, number>;
      endpointBreakdown: Array<{
        endpoint: string;
        totalCalls: number;
        successRate: number;
        errorRate: number;
        p50LatencyMs: number;
        p90LatencyMs: number;
        p95LatencyMs: number;
        p99LatencyMs: number;
        lastStatusCode: number | null;
      }>;
    };
  };
  solanaRpc: {
    connected: boolean;
    latencyMs: number | null;
    slot: number | null;
    cluster: string;
    message: string;
  };
  gemini: {
    configured: boolean;
    model: string;
  };
  maintenanceMode: boolean;
  rewardsEnabled: boolean;
  sparkConversionEnabled: boolean;
  checkedAt: string;
}

export interface MetricsDashboardResponse {
  range: TimeRangeWindow;
  generatedAt: string;
  cluster: PublicConfigResponse['cluster'];
  config: PublicConfigResponse;
  systemHealth: {
    overallStatus: 'healthy' | 'degraded';
    activeBackendProvider: 'xano';
    xanoBaseUrl: string;
    xanoReachable: boolean;
    xanoApiKeyConfigured: boolean;
    xanoTelemetry: HealthResponse['xano']['telemetry'];
    solanaRpcHealthy: boolean;
    solanaSlot: number | null;
    geminiConfigured: boolean;
    maintenanceMode: boolean;
    remoteHealth: Record<string, unknown> | null;
  };
  connectivity: EndpointHealthSummary[];
  apiPerformance: ApiRouteMetricSummary[];
  solanaNetwork: {
    snapshot: {
      rpcLatencyMs: number;
      recentTransactionsPerSecond: number;
      recentPriorityFeeMicroLamports: number[];
      blockhashAgeSeconds: number;
      confirmedTransactionRate: number;
      failedTransactionRate: number;
      congestionLevel: 'low' | 'moderate' | 'high' | 'extreme';
    };
    slot: number;
    blockHeight: number | null;
    blockTime: number | null;
    blockhash: string;
    performanceSamples: Array<{
      slot: number;
      numTransactions: number;
      numNonVoteTransactions: number;
      samplePeriodSecs: number;
      tps: number;
    }>;
    priorityFeePercentiles: {
      p25: number;
      p50: number;
      p75: number;
      p90: number;
      p99: number;
      avg: number;
      max: number;
    };
    rpcHealthy: boolean;
  } | null;
  xanoMetrics: Record<string, unknown> | null;
  mfnxMarket: Record<string, unknown> | null;
  mfnxLiquidity: Record<string, unknown> | null;
  mfnxHolders: Record<string, unknown> | null;
  mfnxJourney: Record<string, unknown> | null;
  networks: NetworkExpansionProfile[];
  crossChain: {
    readiness: CrossChainReadinessPayload['crossChainReadiness'];
    routes: Record<string, unknown> | null;
    bridges: Record<string, unknown> | null;
    liquidity: Record<string, unknown> | null;
    canonicalAssets: Record<string, unknown> | null;
    dex: Record<string, unknown> | null;
    wallets: Record<string, unknown> | null;
    deploymentPlans: Record<string, unknown> | null;
  };
  networkResearch: {
    spark: Record<string, unknown> | null;
    reports: Record<string, unknown> | null;
  };
  uniswapResearch: {
    id: 'uniswap';
    displayName: string;
    classification: string;
    isBlockchain: false;
    classificationNote: string;
    supportedCanonicalChains: string[];
    supportedChains: Array<{ chainId: string; displayName: string; evmChainId: number | null }>;
    officialWebsite: string;
    researchScope: string[];
    xanoConnected: boolean;
    livePoolConfigured: boolean;
    pools: unknown[];
    statusMessage: string;
    xanoData: Record<string, unknown> | null;
  };
  tokenPocketResearch: {
    id: 'tokenpocket';
    displayName: string;
    classification: string;
    isBlockchain: false;
    classificationNote: string;
    supportedCanonicalChains: string[];
    supportedChains: Array<{ chainId: string; displayName: string; architecture: string }>;
    officialWebsite: string;
    researchScope: string[];
    activeSigningPolicy: string;
    xanoConnected: boolean;
    walletIntegrationEnabled: boolean;
    statusMessage: string;
    xanoData: Record<string, unknown> | null;
  };
  telemetrySpans: Array<{
    spanId: string;
    traceId: string;
    operationName: string;
    endpoint: string | null;
    status: string;
    httpStatusCode: number | null;
    durationMs: number;
    errorCode: string | null;
    startTime: string;
  }>;
  disclaimers: PublicConfigResponse['disclaimers'];
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const json = (await res.json()) as ApiEnvelope<T>;
  if (!res.ok || !json.ok || json.data === undefined) {
    throw new Error(json.error?.message || `Request failed (${res.status})`);
  }
  return json.data;
}

export function solscanTxUrl(
  signature: string,
  cluster: PublicConfigResponse['cluster'] = 'devnet',
): string {
  const base = `https://solscan.io/tx/${encodeURIComponent(signature)}`;
  if (cluster === 'mainnet-beta') return base;
  if (cluster === 'testnet') return `${base}?cluster=testnet`;
  return `${base}?cluster=devnet`;
}

export function solanaExplorerTxUrl(
  signature: string,
  cluster: PublicConfigResponse['cluster'] = 'devnet',
): string {
  const base = `https://explorer.solana.com/tx/${encodeURIComponent(signature)}`;
  if (cluster === 'mainnet-beta') return base;
  if (cluster === 'testnet') return `${base}?cluster=testnet`;
  return `${base}?cluster=devnet`;
}

export function solscanAddressUrl(
  address: string,
  cluster: PublicConfigResponse['cluster'] = 'devnet',
): string {
  const base = `https://solscan.io/account/${encodeURIComponent(address)}`;
  if (cluster === 'mainnet-beta') return base;
  if (cluster === 'testnet') return `${base}?cluster=testnet`;
  return `${base}?cluster=devnet`;
}

export function truncateAddress(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

export async function buildClientExpeditedTransaction(
  connection: Connection,
  payer: PublicKey,
  parameters: ResolverDecision['parameters'],
) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: payer,
    recentBlockhash: blockhash,
  });

  tx.add(
    ComputeBudgetProgram.setComputeUnitLimit({
      units: parameters.computeUnitLimit,
    }),
  );
  tx.add(
    ComputeBudgetProgram.setComputeUnitPrice({
      microLamports: parameters.priorityFeeMicroLamports,
    }),
  );
  tx.add(
    SystemProgram.transfer({
      fromPubkey: payer,
      toPubkey: payer,
      lamports: 0,
    }),
  );

  return { transaction: tx, blockhash, lastValidBlockHeight };
}

export const clientApi = {
  getConfig: () => apiFetch<PublicConfigResponse>('/api/config'),

  getHealth: () => apiFetch<HealthResponse>('/api/health'),

  getMetrics: (range: TimeRangeWindow = '24h') =>
    apiFetch<MetricsDashboardResponse>(`/api/metrics?range=${encodeURIComponent(range)}`),

  getNetwork: () =>
    apiFetch<{
      snapshot?: {
        rpcLatencyMs: number;
        recentTransactionsPerSecond: number;
        recentPriorityFeeMicroLamports: number[];
        blockhashAgeSeconds: number;
        confirmedTransactionRate: number;
        failedTransactionRate: number;
        congestionLevel: 'low' | 'moderate' | 'high' | 'extreme';
      };
      slot?: number;
      blockHeight?: number | null;
      blockTime?: number | null;
      blockhash?: string;
      performanceSamples?: Array<{
        slot: number;
        numTransactions: number;
        numNonVoteTransactions: number;
        samplePeriodSecs: number;
        tps: number;
      }>;
      priorityFeePercentiles?: {
        p25: number;
        p50: number;
        p75: number;
        p90: number;
        p99: number;
        avg: number;
        max: number;
      };
      rpcHealthy: boolean;
      rpcError?: string;
      xanoStatus?: string;
    }>('/api/network'),

  postSession: (walletAddress: string) =>
    apiFetch<{
      walletAddress: string;
      walletLabel: string;
      xanoConnected: boolean;
      xanoError: string | null;
      user: Record<string, unknown> | null;
      balances: {
        solBalance: number | null;
        mfnxBalance: number | null;
        mfnxAtaExists: boolean;
        mfnxMint: string | null;
        rpcReachable: boolean;
      };
      transactions: TransactionDoc[];
      rewards: RewardDoc[];
      bridgeConversions: BridgeConversionDoc[];
    }>('/api/session', {
      method: 'POST',
      body: JSON.stringify({ walletAddress }),
    }),

  decideResolver: (urgency: UrgencyTier, walletAddress?: string) =>
    apiFetch<{
      decisionId: string | null;
      decision: ResolverDecision;
      fallbackUsed: boolean;
      fallbackNotice: string | null;
      networkSnapshot: Record<string, unknown>;
      source: string;
      xanoError?: string | null;
      disclaimer: string;
    }>('/api/resolver/decide', {
      method: 'POST',
      body: JSON.stringify({ urgency, walletAddress }),
    }),

  submitTransaction: (payload: {
    signature: string;
    walletAddress: string;
    urgencyTier: UrgencyTier;
    resolverDecisionId: string | null;
    confirmationTimeMs: number;
  }) =>
    apiFetch<Record<string, unknown>>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTransactions: (walletAddress: string) =>
    apiFetch<{ transactions: TransactionDoc[]; xanoConnected: boolean; message?: string }>(
      `/api/transactions?walletAddress=${encodeURIComponent(walletAddress)}`,
    ),

  claimReward: (walletAddress: string, transactionSignature: string) =>
    apiFetch<Record<string, unknown>>('/api/rewards/claim', {
      method: 'POST',
      body: JSON.stringify({ walletAddress, transactionSignature }),
    }),

  getRewards: (walletAddress?: string) =>
    apiFetch<Record<string, unknown>>(
      `/api/rewards${walletAddress ? `?walletAddress=${encodeURIComponent(walletAddress)}` : ''}`,
    ),

  bridgeQuote: (payload: {
    sparkAmount: number;
    destinationSolanaWallet: string;
    bittensorWallet?: string;
  }) =>
    apiFetch<Record<string, unknown>>('/api/bridge/quote', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bridgeStart: (payload: {
    sparkAmount: number;
    destinationSolanaWallet: string;
    userBittensorWallet: string;
    explicitApproval: true;
    slippageBps: number;
  }) =>
    apiFetch<Record<string, unknown>>('/api/bridge/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bridgeStatus: (conversionId: string) =>
    apiFetch<Record<string, unknown>>(
      `/api/bridge/status?conversionId=${encodeURIComponent(conversionId)}`,
    ),

  bridgeSwap: (payload: {
    conversionId: string;
    userSolanaWallet: string;
    explicitApproval: true;
    signedSwapTransactionBase64?: string;
  }) =>
    apiFetch<Record<string, unknown>>('/api/bridge/swap', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCrossChainReadiness: (chainId?: string) =>
    apiFetch<CrossChainReadinessPayload & { xanoConnected: boolean; xanoError: string | null }>(
      `/api/cross-chain/readiness${chainId ? `?chainId=${encodeURIComponent(chainId)}` : ''}`,
    ),

  runResearch: (payload: { scope?: string; chainId?: string; notes?: string }) =>
    apiFetch<Record<string, unknown>>('/api/research/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  askGeminiResearch: (prompt: string) =>
    apiFetch<{
      configured: boolean;
      model: string;
      answer: string;
      toolsCalled: Array<{ name: string; args: Record<string, unknown> }>;
      disclaimer: string;
    }>('/api/gemini/research', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),

  adminMaintenance: (adminApiKey: string, maintenanceMode: boolean, reason?: string) =>
    apiFetch<Record<string, unknown>>('/api/admin/maintenance', {
      method: 'POST',
      headers: { 'X-Admin-Api-Key': adminApiKey },
      body: JSON.stringify({ maintenanceMode, reason }),
    }),

  getAdminDatabaseStatus: () => apiFetch<Record<string, unknown>>('/api/admin/database'),

  exportBiData: (adminApiKey: string, entity: string, format: 'json' | 'csv') =>
    apiFetch<unknown>(
      `/api/bi/export?entity=${encodeURIComponent(entity)}&format=${encodeURIComponent(format)}`,
      {
        headers: adminApiKey ? { 'X-Admin-Api-Key': adminApiKey } : {},
      },
    ),
};

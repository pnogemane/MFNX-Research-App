import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { APP_CONFIG } from './config/appConfig';
import { NON_BLOCKCHAIN_PROTOCOLS, type CanonicalChainId } from './config/networkRegistry';
import { WALLET_CONFIG } from './config/walletConfig';
import { XANO_BASE_URL } from './config/xanoConfig';
import { runGeminiResearchQuery } from './lib/ai/geminiResearchAgent';
import { fail, getClientIp, ok, sanitizeError, verifyAdminApiKey } from './lib/api';
import { callXano, getXanoTelemetrySummary } from './lib/backend/mfnxBackendClient';
import {
  buildBasePublicConfig,
  getAppUrl,
  getSolanaRpcUrl,
  isGeminiConfigured,
  isXanoApiKeyConfigured,
} from './lib/config';
import { getConnectivityMatrix } from './lib/observability/endpointTracker';
import {
  apiInstrumentationMiddleware,
  getApiPerformanceMetrics,
} from './lib/observability/performanceService';
import { getInMemoryTelemetrySpans } from './lib/observability/telemetry';
import type { TimeRangeWindow } from './lib/observability/types';
import { checkRateLimit } from './lib/rateLimit';
import { buildCrossChainReadinessAssessment } from './lib/research/crossChainReadiness';
import {
  buildMergedNetworkProfiles,
  buildTokenPocketResearchProfile,
  buildUniswapResearchProfile,
  mergeSingleNetworkProfile,
} from './lib/research/networkProfiles';
import { validateBaseParameters } from './lib/resolvers/strategies';
import type { ResolverDecision } from './lib/resolvers/types';
import { getNetworkSnapshot, getSolanaConnection, getWalletLiveBalances } from './lib/solana';
import {
  bridgeQuoteRequestSchema,
  bridgeStartRequestSchema,
  bridgeSwapRequestSchema,
  chainIdParamSchema,
  claimRewardSchema,
  createTransactionRequestSchema,
  geminiResearchQuerySchema,
  maintenanceToggleSchema,
  researchRunRequestSchema,
  resolverDecideRequestSchema,
  sessionRequestSchema,
  solanaPublicKeySchema,
  timeRangeSchema,
} from './lib/validation';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function rangeToMs(range: TimeRangeWindow): number {
  switch (range) {
    case '1h':
      return 3_600_000;
    case '7d':
      return 7 * 86_400_000;
    case '30d':
      return 30 * 86_400_000;
    case '24h':
    default:
      return 86_400_000;
  }
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeResolverDecision(raw: unknown): ResolverDecision | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  const obj =
    root.decision && typeof root.decision === 'object'
      ? (root.decision as Record<string, unknown>)
      : root;

  const paramsRaw =
    obj.parameters && typeof obj.parameters === 'object'
      ? (obj.parameters as Record<string, unknown>)
      : obj;

  const computeUnitLimit = asFiniteNumber(
    paramsRaw.computeUnitLimit ?? paramsRaw.compute_unit_limit,
  );
  const priorityFeeMicroLamports = asFiniteNumber(
    paramsRaw.priorityFeeMicroLamports ?? paramsRaw.priority_fee_micro_lamports,
  );
  if (computeUnitLimit === null || priorityFeeMicroLamports === null) {
    return null;
  }

  const rawRetryPolicy = paramsRaw.retryPolicy ?? paramsRaw.retry_policy;
  const retryPolicy: ResolverDecision['parameters']['retryPolicy'] =
    rawRetryPolicy === 'none' || rawRetryPolicy === 'single' || rawRetryPolicy === 'adaptive'
      ? rawRetryPolicy
      : 'single';

  const parameters: ResolverDecision['parameters'] = {
    computeUnitLimit,
    priorityFeeMicroLamports,
    retryPolicy,
    maxRetries: asFiniteNumber(paramsRaw.maxRetries ?? paramsRaw.max_retries) ?? 1,
    backoffMs: asFiniteNumber(paramsRaw.backoffMs ?? paramsRaw.backoff_ms) ?? 750,
    batchingRecommended: Boolean(
      paramsRaw.batchingRecommended ?? paramsRaw.batching_recommended ?? false,
    ),
  };

  if (!validateBaseParameters(parameters)) {
    return null;
  }

  const strategyId =
    typeof obj.strategyId === 'string' && obj.strategyId.trim()
      ? obj.strategyId.trim()
      : typeof obj.strategy_id === 'string' && obj.strategy_id.trim()
        ? obj.strategy_id.trim()
        : 'xano-strategy';

  const strategyName =
    typeof obj.strategyName === 'string' && obj.strategyName.trim()
      ? obj.strategyName.trim()
      : typeof obj.strategy_name === 'string' && obj.strategy_name.trim()
        ? obj.strategy_name.trim()
        : strategyId;

  const confidenceRaw = asFiniteNumber(obj.confidence);
  const confidence =
    confidenceRaw !== null ? Math.min(1, Math.max(0, confidenceRaw)) : 0.75;

  const reasoningSummary =
    typeof obj.reasoningSummary === 'string' && obj.reasoningSummary.trim()
      ? obj.reasoningSummary.trim()
      : typeof obj.reasoning_summary === 'string' && obj.reasoning_summary.trim()
        ? obj.reasoning_summary.trim()
        : 'Strategy parameters validated from Xano /resolver/decide.';

  const risks = Array.isArray(obj.risks)
    ? obj.risks.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    : [];

  const fallbackUsed = Boolean(obj.fallbackUsed ?? obj.fallback_used);

  return {
    strategyId,
    strategyName,
    confidence,
    reasoningSummary,
    parameters,
    risks,
    fallbackUsed,
  };
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const origin = req.headers.origin;
    const allowedOrigin = getAppUrl();
    if (
      origin &&
      (origin === allowedOrigin || origin.endsWith('.run.app') || origin.startsWith('http://localhost'))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Admin-Api-Key');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '256kb' }));
  app.use(apiInstrumentationMiddleware);

  // ------------------------------------------------------------------
  // GET /api/config
  // ------------------------------------------------------------------
  app.get('/api/config', async (_req: Request, res: Response) => {
    try {
      const xanoRes = await callXano<Record<string, unknown>>({
        endpoint: 'config',
        method: 'GET',
      });
      const publicConfig = buildBasePublicConfig(xanoRes.ok ? xanoRes.data : null);
      ok(res, publicConfig);
    } catch (err) {
      fail(res, 500, 'CONFIG_ERROR', sanitizeError(err));
    }
  });

  // ------------------------------------------------------------------
  // GET /api/health
  // ------------------------------------------------------------------
  app.get('/api/health', async (_req: Request, res: Response) => {
    const [xanoHealth, xanoConfig] = await Promise.all([
      callXano<Record<string, unknown>>({ endpoint: 'health', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'config', method: 'GET' }),
    ]);

    const connection = getSolanaConnection();
    let rpcConnected = false;
    let rpcLatencyMs: number | null = null;
    let slot: number | null = null;
    let rpcMessage = 'Connected to Solana RPC.';
    try {
      const start = Date.now();
      const rawSlot = await connection.getSlot('confirmed');
      slot = Number(rawSlot);
      rpcLatencyMs = Date.now() - start;
      rpcConnected = true;
    } catch (err) {
      rpcMessage = sanitizeError(err);
    }

    const publicCfg = buildBasePublicConfig(xanoConfig.ok ? xanoConfig.data : null);
    const xanoTelemetry = getXanoTelemetrySummary();

    ok(res, {
      status: xanoHealth.ok && rpcConnected ? 'healthy' : 'degraded',
      environment: APP_CONFIG.environment,
      activeBackendProvider: 'xano',
      xano: {
        baseUrl: XANO_BASE_URL,
        apiKeyConfigured: isXanoApiKeyConfigured(),
        reachable: xanoHealth.ok,
        statusCode: xanoHealth.statusCode,
        latencyMs: xanoHealth.latencyMs,
        circuitBreakerState: xanoHealth.circuitBreakerState,
        error: xanoHealth.error,
        remotePayload: xanoHealth.data,
        telemetry: xanoTelemetry,
      },
      solanaRpc: {
        connected: rpcConnected,
        latencyMs: rpcLatencyMs,
        slot,
        cluster: publicCfg.cluster,
        message: rpcMessage,
      },
      gemini: {
        configured: isGeminiConfigured(),
        model: 'gemini-4-hydrogen',
      },
      maintenanceMode: publicCfg.maintenanceMode,
      rewardsEnabled: publicCfg.rewardsEnabled,
      sparkConversionEnabled: publicCfg.sparkConversionEnabled,
      checkedAt: new Date().toISOString(),
    });
  });

  // ------------------------------------------------------------------
  // GET /api/network
  // ------------------------------------------------------------------
  app.get('/api/network', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`network:${ip}`, 60, 60_000);
    if (!rl.allowed) {
      fail(res, 429, 'RATE_LIMITED', 'Too many network telemetry requests.', {
        retryAfterSeconds: rl.retryAfterSeconds,
      });
      return;
    }

    const xanoNet = await callXano<Record<string, unknown>>({
      endpoint: 'network',
      method: 'GET',
    });

    try {
      const rpcTelemetry = await getNetworkSnapshot(
        getSolanaConnection(),
        'standard',
        WALLET_CONFIG.defaultWalletAddress,
      );
      ok(res, {
        ...rpcTelemetry,
        xanoNetwork: xanoNet.ok ? xanoNet.data : null,
        xanoStatus: xanoNet.ok ? 'connected' : xanoNet.error,
      });
    } catch (err) {
      if (xanoNet.ok && xanoNet.data) {
        ok(res, {
          xanoNetwork: xanoNet.data,
          xanoStatus: 'connected',
          rpcHealthy: false,
          rpcError: sanitizeError(err),
        });
        return;
      }
      fail(res, 503, 'RPC_UNAVAILABLE', sanitizeError(err));
    }
  });

  // ------------------------------------------------------------------
  // POST /api/session
  // ------------------------------------------------------------------
  app.post('/api/session', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const parsed = sessionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, 'INVALID_INPUT', parsed.error.issues[0]?.message || 'Invalid wallet address.');
      return;
    }

    const { walletAddress } = parsed.data;
    if (walletAddress !== WALLET_CONFIG.defaultWalletAddress) {
      fail(
        res,
        403,
        'PRIVATE_RESEARCH_WALLET_MISMATCH',
        `This private research environment only allows session access for ${WALLET_CONFIG.defaultWalletAddress}.`,
      );
      return;
    }

    const rl = checkRateLimit(`session:${ip}:${walletAddress}`, 40, 60_000);
    if (!rl.allowed) {
      fail(res, 429, 'RATE_LIMITED', 'Rate limit exceeded for session requests.');
      return;
    }

    const [xanoSession, xanoConfig] = await Promise.all([
      callXano<Record<string, unknown>>({
        endpoint: 'session',
        method: 'POST',
        body: { walletAddress },
      }),
      callXano<Record<string, unknown>>({
        endpoint: 'config',
        method: 'GET',
      }),
    ]);

    const cfg = buildBasePublicConfig(xanoConfig.ok ? xanoConfig.data : null);
    const liveBalances = await getWalletLiveBalances(
      getSolanaConnection(),
      walletAddress,
      cfg.mfnxMint,
    );

    const remoteData = xanoSession.data ?? {};
    const remoteTx = Array.isArray((remoteData as { transactions?: unknown[] }).transactions)
      ? (remoteData as { transactions: unknown[] }).transactions
      : [];
    const remoteRewards = Array.isArray((remoteData as { rewards?: unknown[] }).rewards)
      ? (remoteData as { rewards: unknown[] }).rewards
      : [];
    const remoteBridge = Array.isArray((remoteData as { bridgeConversions?: unknown[] }).bridgeConversions)
      ? (remoteData as { bridgeConversions: unknown[] }).bridgeConversions
      : [];

    ok(res, {
      walletAddress,
      walletLabel: WALLET_CONFIG.defaultWalletLabel,
      xanoConnected: xanoSession.ok,
      xanoError: xanoSession.error,
      user: (remoteData as { user?: unknown }).user ?? null,
      balances: {
        solBalance: liveBalances.solBalance,
        mfnxBalance: liveBalances.mfnxBalance,
        mfnxAtaExists: liveBalances.mfnxAtaExists,
        mfnxMint: cfg.mfnxMint,
        rpcReachable: liveBalances.rpcReachable,
      },
      transactions: remoteTx,
      rewards: remoteRewards,
      bridgeConversions: remoteBridge,
    });
  });

  // ------------------------------------------------------------------
  // POST /api/resolver/decide
  // ------------------------------------------------------------------
  app.post('/api/resolver/decide', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const parsed = resolverDecideRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, 'INVALID_INPUT', parsed.error.issues[0]?.message || 'Invalid resolver request.');
      return;
    }

    const urgency = parsed.data.urgency;
    const walletAddress = parsed.data.walletAddress || WALLET_CONFIG.defaultWalletAddress;
    const rl = checkRateLimit(`resolver:${ip}:${walletAddress}`, 30, 60_000);
    if (!rl.allowed) {
      fail(res, 429, 'RATE_LIMITED', 'Resolver rate limit exceeded.');
      return;
    }

    let snapshot: Record<string, unknown> = {};
    try {
      const net = await getNetworkSnapshot(getSolanaConnection(), urgency, walletAddress);
      snapshot = net.snapshot as unknown as Record<string, unknown>;
    } catch {
      snapshot = { userUrgency: urgency, walletAddress, rpcHealthy: false };
    }

    const xanoRes = await callXano<Record<string, unknown>>({
      endpoint: 'resolverDecide',
      method: 'POST',
      body: { urgency, walletAddress, networkSnapshot: snapshot },
    });

    if (xanoRes.ok && xanoRes.data) {
      const payload = xanoRes.data;
      const normalizedDecision = normalizeResolverDecision(payload);
      if (normalizedDecision) {
        ok(res, {
          decisionId:
            typeof payload.decisionId === 'string'
              ? payload.decisionId
              : typeof payload.id === 'string'
                ? payload.id
                : null,
          decision: normalizedDecision,
          fallbackUsed: normalizedDecision.fallbackUsed,
          fallbackNotice: normalizedDecision.fallbackUsed ? 'Safe-mode fallback used.' : null,
          networkSnapshot: snapshot,
          source: 'xano',
          disclaimer:
            'Resolver decisions are informational decision support only and do not guarantee transaction inclusion.',
        });
        return;
      }
    }

    // Safe-mode deterministic fallback when Xano resolver endpoint is unconfigured, empty, or unavailable
    const safePriorityFee = urgency === 'urgent' ? 25_000 : urgency === 'fast' ? 5_000 : 1_000;
    const fallbackReason =
      xanoRes.error ||
      (xanoRes.ok ? 'unconfigured or returned incomplete parameters' : 'unavailable');
    ok(res, {
      decisionId: null,
      decision: {
        strategyId: 'safe-mode',
        strategyName: 'Safe Mode Strategy',
        confidence: 0.5,
        reasoningSummary: `Safe-mode fallback used because Xano /resolver/decide is ${fallbackReason}. Bounded compute unit limit and conservative priority fee applied.`,
        parameters: {
          computeUnitLimit: 100_000,
          priorityFeeMicroLamports: safePriorityFee,
          retryPolicy: 'single',
          maxRetries: 1,
          backoffMs: 750,
          batchingRecommended: false,
        },
        risks: [
          'Xano resolver service did not return a validated AI decision; operating in bounded Safe Mode.',
        ],
        fallbackUsed: true,
      },
      fallbackUsed: true,
      fallbackNotice: 'Safe-mode fallback used.',
      networkSnapshot: snapshot,
      source: 'safe_mode_fallback',
      xanoError: xanoRes.error,
      disclaimer:
        'Resolver decisions are informational decision support only and do not guarantee transaction inclusion.',
    });
  });

  // ------------------------------------------------------------------
  // POST & GET /api/transactions
  // ------------------------------------------------------------------
  app.post('/api/transactions', async (req: Request, res: Response) => {
    const parsed = createTransactionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, 'INVALID_INPUT', parsed.error.issues[0]?.message || 'Invalid transaction submission.');
      return;
    }

    if (parsed.data.walletAddress !== WALLET_CONFIG.defaultWalletAddress) {
      fail(
        res,
        403,
        'PRIVATE_RESEARCH_WALLET_MISMATCH',
        'Transactions are restricted to the configured private research wallet.',
      );
      return;
    }

    const xanoRes = await callXano<Record<string, unknown>>({
      endpoint: 'transactions',
      method: 'POST',
      body: parsed.data,
    });

    if (!xanoRes.ok) {
      fail(
        res,
        xanoRes.statusCode || 502,
        xanoRes.errorCode || 'XANO_TRANSACTION_ERROR',
        xanoRes.error || 'Xano transaction verification failed.',
      );
      return;
    }

    ok(res, xanoRes.data);
  });

  app.get('/api/transactions', async (req: Request, res: Response) => {
    const walletRaw =
      typeof req.query.walletAddress === 'string'
        ? req.query.walletAddress.trim()
        : WALLET_CONFIG.defaultWalletAddress;
    const parsedWallet = solanaPublicKeySchema.safeParse(walletRaw);
    if (!parsedWallet.success) {
      fail(res, 400, 'INVALID_WALLET', 'Provide a valid Solana walletAddress query parameter.');
      return;
    }

    const xanoRes = await callXano<Record<string, unknown>>({
      endpoint: 'transactions',
      method: 'GET',
      query: { walletAddress: parsedWallet.data },
    });

    if (!xanoRes.ok) {
      ok(res, {
        transactions: [],
        xanoConnected: false,
        message: xanoRes.error || 'Not configured or insufficient data.',
      });
      return;
    }

    const list = Array.isArray(xanoRes.data)
      ? xanoRes.data
      : Array.isArray((xanoRes.data as { transactions?: unknown[] })?.transactions)
        ? (xanoRes.data as { transactions: unknown[] }).transactions
        : [];
    ok(res, { transactions: list, xanoConnected: true });
  });

  // ------------------------------------------------------------------
  // POST /api/rewards/claim & GET /api/rewards
  // ------------------------------------------------------------------
  app.post('/api/rewards/claim', async (req: Request, res: Response) => {
    const parsed = claimRewardSchema.safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, 'INVALID_INPUT', parsed.error.issues[0]?.message || 'Invalid reward claim payload.');
      return;
    }

    const xanoRes = await callXano<Record<string, unknown>>({
      endpoint: 'rewardsClaim',
      method: 'POST',
      body: parsed.data,
    });

    if (!xanoRes.ok) {
      fail(
        res,
        xanoRes.statusCode || 502,
        xanoRes.errorCode || 'XANO_REWARD_CLAIM_ERROR',
        xanoRes.error || 'Reward claim failed on Xano backend.',
      );
      return;
    }

    ok(res, xanoRes.data);
  });

  app.get('/api/rewards', async (req: Request, res: Response) => {
    const walletAddress =
      typeof req.query.walletAddress === 'string'
        ? req.query.walletAddress.trim()
        : WALLET_CONFIG.defaultWalletAddress;
    const xanoRes = await callXano<Record<string, unknown>>({
      endpoint: 'rewards',
      method: 'GET',
      query: { walletAddress },
    });
    if (!xanoRes.ok) {
      ok(res, {
        configured: false,
        rewards: [],
        message: xanoRes.error || 'Not configured or insufficient data.',
      });
      return;
    }
    ok(res, { configured: true, ...(xanoRes.data ?? {}) });
  });

  // ------------------------------------------------------------------
  // Bridge routes -> Xano
  // ------------------------------------------------------------------
  app.post('/api/bridge/quote', async (req: Request, res: Response) => {
    const parsed = bridgeQuoteRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, 'INVALID_INPUT', parsed.error.issues[0]?.message || 'Invalid bridge quote request.');
      return;
    }
    const xanoRes = await callXano({ endpoint: 'bridgeQuote', method: 'POST', body: parsed.data });
    if (!xanoRes.ok) {
      fail(res, xanoRes.statusCode || 503, xanoRes.errorCode || 'BRIDGE_UNAVAILABLE', xanoRes.error || 'Bridge quote unavailable.');
      return;
    }
    ok(res, xanoRes.data);
  });

  app.post('/api/bridge/start', async (req: Request, res: Response) => {
    const parsed = bridgeStartRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, 'INVALID_INPUT', parsed.error.issues[0]?.message || 'Invalid bridge start request.');
      return;
    }
    const xanoRes = await callXano({ endpoint: 'bridgeStart', method: 'POST', body: parsed.data });
    if (!xanoRes.ok) {
      fail(res, xanoRes.statusCode || 503, xanoRes.errorCode || 'BRIDGE_START_ERROR', xanoRes.error || 'Bridge start failed.');
      return;
    }
    ok(res, xanoRes.data);
  });

  app.get('/api/bridge/status', async (req: Request, res: Response) => {
    const conversionId = typeof req.query.conversionId === 'string' ? req.query.conversionId : '';
    const bridgeTransactionId =
      typeof req.query.bridgeTransactionId === 'string' ? req.query.bridgeTransactionId : '';
    const xanoRes = await callXano({
      endpoint: 'bridgeStatus',
      method: 'GET',
      query: { conversionId, bridgeTransactionId },
    });
    if (!xanoRes.ok) {
      fail(res, xanoRes.statusCode || 503, xanoRes.errorCode || 'BRIDGE_STATUS_ERROR', xanoRes.error || 'Bridge status unavailable.');
      return;
    }
    ok(res, xanoRes.data);
  });

  app.post('/api/bridge/swap', async (req: Request, res: Response) => {
    const parsed = bridgeSwapRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, 'INVALID_INPUT', parsed.error.issues[0]?.message || 'Invalid swap request.');
      return;
    }
    const xanoRes = await callXano({ endpoint: 'bridgeSwap', method: 'POST', body: parsed.data });
    if (!xanoRes.ok) {
      fail(res, xanoRes.statusCode || 503, xanoRes.errorCode || 'BRIDGE_SWAP_ERROR', xanoRes.error || 'Swap failed.');
      return;
    }
    ok(res, xanoRes.data);
  });

  // ------------------------------------------------------------------
  // MFNX Market, Liquidity, Holders, Journey -> Xano
  // ------------------------------------------------------------------
  app.get('/api/mfnx/market', async (_req: Request, res: Response) => {
    const xanoRes = await callXano({ endpoint: 'mfnxMarket', method: 'GET' });
    ok(res, {
      available: xanoRes.ok,
      disclaimer: APP_CONFIG.disclaimers.investment,
      data: xanoRes.ok ? xanoRes.data : null,
      message: xanoRes.ok ? null : xanoRes.error || 'Not configured or insufficient data.',
    });
  });

  app.get('/api/mfnx/liquidity', async (_req: Request, res: Response) => {
    const xanoRes = await callXano({ endpoint: 'mfnxLiquidity', method: 'GET' });
    ok(res, {
      available: xanoRes.ok,
      disclaimer: APP_CONFIG.disclaimers.investment,
      data: xanoRes.ok ? xanoRes.data : null,
      message: xanoRes.ok ? null : xanoRes.error || 'Not configured or insufficient data.',
    });
  });

  app.get('/api/mfnx/holders', async (_req: Request, res: Response) => {
    const xanoRes = await callXano({ endpoint: 'mfnxHolders', method: 'GET' });
    ok(res, {
      available: xanoRes.ok,
      disclaimer: APP_CONFIG.disclaimers.investment,
      data: xanoRes.ok ? xanoRes.data : null,
      message: xanoRes.ok ? null : xanoRes.error || 'Not configured or insufficient data.',
    });
  });

  app.get('/api/mfnx/journey', async (_req: Request, res: Response) => {
    const xanoRes = await callXano({ endpoint: 'mfnxJourney', method: 'GET' });
    ok(res, {
      available: xanoRes.ok,
      nativeStatusNote:
        'MFNX is currently a Solana-native asset. No verified cross-chain deployment has been configured.',
      data: xanoRes.ok ? xanoRes.data : null,
      message: xanoRes.ok ? null : xanoRes.error || 'Not configured or insufficient data.',
    });
  });

  // ------------------------------------------------------------------
  // Canonical Networks & Cross-Chain Research -> Xano + NetworkRegistry
  // ------------------------------------------------------------------
  app.get('/api/networks', async (_req: Request, res: Response) => {
    const xanoRes = await callXano({ endpoint: 'networks', method: 'GET' });
    ok(res, {
      xanoConnected: xanoRes.ok,
      networks: buildMergedNetworkProfiles(xanoRes.ok ? xanoRes.data : null),
      nonBlockchainProtocols: NON_BLOCKCHAIN_PROTOCOLS,
      disclaimer: APP_CONFIG.disclaimers.crossChain,
    });
  });

  app.get('/api/networks/:chainId', async (req: Request, res: Response) => {
    const parsedChain = chainIdParamSchema.safeParse(String(req.params.chainId || '').toLowerCase());
    if (!parsedChain.success) {
      fail(res, 400, 'INVALID_CHAIN_ID', 'Unsupported canonical chainId.');
      return;
    }
    const chainId = parsedChain.data as CanonicalChainId;
    const xanoRes = await callXano<Record<string, unknown>>({
      endpoint: 'networkByChain',
      method: 'GET',
      pathParams: { chainId },
    });
    ok(res, {
      profile: mergeSingleNetworkProfile(chainId, xanoRes.ok ? xanoRes.data : null),
      xanoConnected: xanoRes.ok,
      disclaimer: APP_CONFIG.disclaimers.crossChain,
    });
  });

  app.get('/api/cross-chain/readiness', async (req: Request, res: Response) => {
    const rawChain = typeof req.query.chainId === 'string' ? req.query.chainId.toLowerCase() : undefined;
    const parsedChain = rawChain ? chainIdParamSchema.safeParse(rawChain) : null;
    const chainId = parsedChain?.success ? (parsedChain.data as CanonicalChainId) : undefined;

    const xanoRes = await callXano<Record<string, unknown>>({
      endpoint: 'crossChainReadiness',
      method: 'GET',
      query: chainId ? { chainId } : undefined,
    });

    const assessment = buildCrossChainReadinessAssessment({
      xanoPayload: xanoRes.ok ? xanoRes.data : null,
      chainId,
    });

    ok(res, {
      ...assessment,
      xanoConnected: xanoRes.ok,
      xanoError: xanoRes.error,
    });
  });

  app.get('/api/cross-chain/:section', async (req: Request, res: Response) => {
    const sectionMap: Record<string, Parameters<typeof callXano>[0]['endpoint']> = {
      routes: 'crossChainRoutes',
      bridges: 'crossChainBridges',
      liquidity: 'crossChainLiquidity',
      'canonical-assets': 'crossChainCanonicalAssets',
      dex: 'crossChainDex',
      wallets: 'crossChainWallets',
      'deployment-plans': 'crossChainDeploymentPlans',
    };
    const key = sectionMap[String(req.params.section || '')];
    if (!key) {
      fail(res, 404, 'UNKNOWN_CROSS_CHAIN_SECTION', 'Unknown cross-chain research section.');
      return;
    }
    const xanoRes = await callXano({ endpoint: key, method: 'GET' });
    ok(res, {
      available: xanoRes.ok,
      data: xanoRes.ok ? xanoRes.data : null,
      message: xanoRes.ok ? null : xanoRes.error || 'Not configured or insufficient data.',
      disclaimer: APP_CONFIG.disclaimers.crossChain,
    });
  });

  // ------------------------------------------------------------------
  // Research Endpoints (Networks, SPARK, Reports, Cross-Chain, Uniswap, TokenPocket)
  // ------------------------------------------------------------------
  app.get('/api/research/uniswap', async (_req: Request, res: Response) => {
    const xanoRes = await callXano<Record<string, unknown>>({
      endpoint: 'researchUniswap',
      method: 'GET',
    });
    ok(res, buildUniswapResearchProfile(xanoRes.ok ? xanoRes.data : null));
  });

  app.get('/api/research/tokenpocket', async (_req: Request, res: Response) => {
    const xanoRes = await callXano<Record<string, unknown>>({
      endpoint: 'researchTokenPocket',
      method: 'GET',
    });
    ok(res, buildTokenPocketResearchProfile(xanoRes.ok ? xanoRes.data : null));
  });

  app.get('/api/research/networks', async (_req: Request, res: Response) => {
    const xanoRes = await callXano({ endpoint: 'researchNetworks', method: 'GET' });
    ok(res, {
      available: xanoRes.ok,
      data: xanoRes.ok ? xanoRes.data : null,
      profiles: buildMergedNetworkProfiles(xanoRes.ok ? xanoRes.data : null),
      message: xanoRes.ok ? null : xanoRes.error || 'Not configured or insufficient data.',
    });
  });

  app.get('/api/research/spark', async (_req: Request, res: Response) => {
    const xanoRes = await callXano({ endpoint: 'researchSpark', method: 'GET' });
    ok(res, {
      available: xanoRes.ok,
      data: xanoRes.ok ? xanoRes.data : null,
      message: xanoRes.ok ? null : xanoRes.error || 'Not configured or insufficient data.',
    });
  });

  app.get('/api/research/reports', async (_req: Request, res: Response) => {
    const xanoRes = await callXano({ endpoint: 'researchReports', method: 'GET' });
    ok(res, {
      available: xanoRes.ok,
      data: xanoRes.ok ? xanoRes.data : null,
      message: xanoRes.ok ? null : xanoRes.error || 'Not configured or insufficient data.',
    });
  });

  app.get('/api/research/cross-chain', async (_req: Request, res: Response) => {
    const xanoRes = await callXano({ endpoint: 'researchCrossChain', method: 'GET' });
    ok(res, {
      available: xanoRes.ok,
      data: xanoRes.ok ? xanoRes.data : null,
      message: xanoRes.ok ? null : xanoRes.error || 'Not configured or insufficient data.',
    });
  });

  app.post('/api/research/run', async (req: Request, res: Response) => {
    const parsed = researchRunRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      fail(res, 400, 'INVALID_INPUT', parsed.error.issues[0]?.message || 'Invalid research run request.');
      return;
    }
    const xanoRes = await callXano({
      endpoint: 'researchRun',
      method: 'POST',
      body: parsed.data,
    });
    if (!xanoRes.ok) {
      fail(
        res,
        xanoRes.statusCode || 502,
        xanoRes.errorCode || 'RESEARCH_RUN_ERROR',
        xanoRes.error || 'Failed to trigger Xano research run.',
      );
      return;
    }
    ok(res, xanoRes.data);
  });

  // ------------------------------------------------------------------
  // GET /api/metrics (Feeds the 24-Tab Dark-Mode Research Dashboard)
  // ------------------------------------------------------------------
  app.get('/api/metrics', async (req: Request, res: Response) => {
    const parsedRange = timeRangeSchema.safeParse(req.query.range);
    const range: TimeRangeWindow = parsedRange.success ? parsedRange.data : '24h';
    const windowMs = rangeToMs(range);
    const since = new Date(Date.now() - windowMs);

    const [
      xanoHealth,
      xanoMetrics,
      xanoConfig,
      xanoMarket,
      xanoLiquidity,
      xanoHolders,
      xanoJourney,
      xanoNetworks,
      xanoSparkResearch,
      xanoReports,
      xanoCrossChainReadiness,
      xanoCrossChainRoutes,
      xanoCrossChainBridges,
      xanoCrossChainLiquidity,
      xanoCrossChainAssets,
      xanoCrossChainDex,
      xanoCrossChainWallets,
      xanoDeploymentPlans,
      xanoUniswap,
      xanoTokenPocket,
    ] = await Promise.all([
      callXano<Record<string, unknown>>({ endpoint: 'health', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'metrics', method: 'GET', query: { range } }),
      callXano<Record<string, unknown>>({ endpoint: 'config', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'mfnxMarket', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'mfnxLiquidity', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'mfnxHolders', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'mfnxJourney', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'networks', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'researchSpark', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'researchReports', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'crossChainReadiness', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'crossChainRoutes', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'crossChainBridges', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'crossChainLiquidity', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'crossChainCanonicalAssets', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'crossChainDex', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'crossChainWallets', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'crossChainDeploymentPlans', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'researchUniswap', method: 'GET' }),
      callXano<Record<string, unknown>>({ endpoint: 'researchTokenPocket', method: 'GET' }),
    ]);

    let solanaTelemetry = null;
    try {
      solanaTelemetry = await getNetworkSnapshot(
        getSolanaConnection(),
        'standard',
        WALLET_CONFIG.defaultWalletAddress,
      );
    } catch {
      solanaTelemetry = null;
    }

    const publicCfg = buildBasePublicConfig(xanoConfig.ok ? xanoConfig.data : null);
    const connectivity = getConnectivityMatrix();
    const apiPerformance = getApiPerformanceMetrics(windowMs);
    const xanoTelemetry = getXanoTelemetrySummary();
    const recentSpans = getInMemoryTelemetrySpans(since, 100);
    const readiness = buildCrossChainReadinessAssessment({
      xanoPayload: xanoCrossChainReadiness.ok ? xanoCrossChainReadiness.data : null,
    });
    const mergedNetworks = buildMergedNetworkProfiles(xanoNetworks.ok ? xanoNetworks.data : null);
    const uniswapProfile = buildUniswapResearchProfile(xanoUniswap.ok ? xanoUniswap.data : null);
    const tokenPocketProfile = buildTokenPocketResearchProfile(
      xanoTokenPocket.ok ? xanoTokenPocket.data : null,
    );

    ok(res, {
      range,
      generatedAt: new Date().toISOString(),
      cluster: publicCfg.cluster,
      config: publicCfg,
      systemHealth: {
        overallStatus: xanoHealth.ok && solanaTelemetry?.rpcHealthy ? 'healthy' : 'degraded',
        activeBackendProvider: 'xano',
        xanoBaseUrl: XANO_BASE_URL,
        xanoReachable: xanoHealth.ok,
        xanoApiKeyConfigured: isXanoApiKeyConfigured(),
        xanoTelemetry,
        solanaRpcHealthy: Boolean(solanaTelemetry?.rpcHealthy),
        solanaSlot: solanaTelemetry?.slot ?? null,
        geminiConfigured: isGeminiConfigured(),
        maintenanceMode: publicCfg.maintenanceMode,
        remoteHealth: xanoHealth.data,
      },
      connectivity,
      apiPerformance,
      solanaNetwork: solanaTelemetry,
      xanoMetrics: xanoMetrics.ok ? xanoMetrics.data : null,
      mfnxMarket: xanoMarket.ok ? xanoMarket.data : null,
      mfnxLiquidity: xanoLiquidity.ok ? xanoLiquidity.data : null,
      mfnxHolders: xanoHolders.ok ? xanoHolders.data : null,
      mfnxJourney: xanoJourney.ok
        ? xanoJourney.data
        : {
            nativeChain: 'solana',
            crossChainDeploymentsCount: 0,
            message:
              'MFNX is currently a Solana-native asset. No verified cross-chain deployment has been configured.',
          },
      networks: mergedNetworks,
      crossChain: {
        readiness: readiness.crossChainReadiness,
        routes: xanoCrossChainRoutes.ok ? xanoCrossChainRoutes.data : null,
        bridges: xanoCrossChainBridges.ok ? xanoCrossChainBridges.data : null,
        liquidity: xanoCrossChainLiquidity.ok ? xanoCrossChainLiquidity.data : null,
        canonicalAssets: xanoCrossChainAssets.ok ? xanoCrossChainAssets.data : null,
        dex: xanoCrossChainDex.ok ? xanoCrossChainDex.data : null,
        wallets: xanoCrossChainWallets.ok ? xanoCrossChainWallets.data : null,
        deploymentPlans: xanoDeploymentPlans.ok ? xanoDeploymentPlans.data : null,
      },
      networkResearch: {
        spark: xanoSparkResearch.ok ? xanoSparkResearch.data : null,
        reports: xanoReports.ok ? xanoReports.data : null,
      },
      uniswapResearch: uniswapProfile,
      tokenPocketResearch: tokenPocketProfile,
      telemetrySpans: recentSpans,
      disclaimers: APP_CONFIG.disclaimers,
    });
  });

  // ------------------------------------------------------------------
  // GET /api/bi/export -> Xano /bi/export
  // ------------------------------------------------------------------
  app.get('/api/bi/export', async (req: Request, res: Response) => {
    const adminAuth = verifyAdminApiKey(req);
    if (!adminAuth.authorized && req.headers['x-admin-api-key']) {
      fail(res, 401, 'UNAUTHORIZED', adminAuth.reason || 'Invalid ADMIN_API_KEY.');
      return;
    }

    const format = req.query.format === 'csv' ? 'csv' : 'json';
    const entity = typeof req.query.entity === 'string' ? req.query.entity : 'transactions';
    const xanoRes = await callXano({
      endpoint: 'biExport',
      method: 'GET',
      query: {
        entity,
        format,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
      },
    });

    if (!xanoRes.ok) {
      fail(
        res,
        xanoRes.statusCode || 503,
        xanoRes.errorCode || 'BI_EXPORT_ERROR',
        xanoRes.error || 'BI export unavailable on Xano backend.',
      );
      return;
    }

    ok(res, xanoRes.data);
  });

  // ------------------------------------------------------------------
  // Admin Maintenance & Database Diagnostics -> Xano
  // ------------------------------------------------------------------
  app.post('/api/admin/maintenance', async (req: Request, res: Response) => {
    const auth = verifyAdminApiKey(req);
    if (!auth.authorized) {
      fail(res, 401, 'UNAUTHORIZED', auth.reason || 'Invalid ADMIN_API_KEY.');
      return;
    }
    const parsed = maintenanceToggleSchema.safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, 'INVALID_INPUT', parsed.error.issues[0]?.message || 'Invalid maintenance payload.');
      return;
    }
    const xanoRes = await callXano({
      endpoint: 'adminMaintenance',
      method: 'POST',
      body: parsed.data,
    });
    if (!xanoRes.ok) {
      fail(
        res,
        xanoRes.statusCode || 502,
        xanoRes.errorCode || 'MAINTENANCE_ERROR',
        xanoRes.error || 'Failed to update maintenance state on Xano.',
      );
      return;
    }
    ok(res, xanoRes.data);
  });

  app.get('/api/admin/database', async (_req: Request, res: Response) => {
    const xanoRes = await callXano({ endpoint: 'adminDatabase', method: 'GET' });
    ok(res, {
      activeBackendProvider: 'xano',
      xanoBaseUrl: XANO_BASE_URL,
      xanoConnected: xanoRes.ok,
      data: xanoRes.ok ? xanoRes.data : null,
      message: xanoRes.ok
        ? 'Xano backend manages persistence.'
        : xanoRes.error || 'Xano admin database status unavailable.',
    });
  });

  // ------------------------------------------------------------------
  // POST /api/gemini/research (14 Read/Decision Tools Only)
  // ------------------------------------------------------------------
  app.post('/api/gemini/research', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`gemini:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      fail(res, 429, 'RATE_LIMITED', 'Gemini research query rate limit exceeded.');
      return;
    }

    const parsed = geminiResearchQuerySchema.safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, 'INVALID_INPUT', parsed.error.issues[0]?.message || 'Invalid research prompt.');
      return;
    }

    const result = await runGeminiResearchQuery(parsed.data.prompt);
    ok(res, result);
  });

  // ------------------------------------------------------------------
  // Vite Dev Middleware or Static Production Build
  // ------------------------------------------------------------------
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api')) {
        fail(res, 404, 'NOT_FOUND', 'API route not found.');
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[MFNX Traffic Relief] Private Research Platform running on http://0.0.0.0:${PORT} (backend=xano)`,
    );
  });
}

createApp().catch((err) => {
  console.error('[MFNX Traffic Relief] Fatal startup error:', sanitizeError(err));
  process.exit(1);
});

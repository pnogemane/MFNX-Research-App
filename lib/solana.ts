import {
  getAccount,
  getAssociatedTokenAddress,
  getMint,
  TokenAccountNotFoundError,
  TokenInvalidAccountOwnerError,
} from '@solana/spl-token';
import { Connection, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import { getServerSolanaRpcUrl } from '../config/solanaConfig';
import { recordEndpointCall } from './observability/endpointTracker';
import type { NetworkSnapshot } from './resolvers/types';
import type { UrgencyTier } from './types';

export function getSolanaConnection(rpcUrl?: string): Connection {
  return new Connection(rpcUrl || getServerSolanaRpcUrl(), {
    commitment: 'confirmed',
    confirmTransactionInitialTimeout: 45_000,
  });
}

export function getExplorerUrls(
  signature: string,
  cluster: 'mainnet-beta' | 'devnet' | 'testnet' | 'custom' = 'devnet',
): { solscanUrl: string; explorerUrl: string } {
  const clean = encodeURIComponent(signature);
  const query =
    cluster === 'mainnet-beta'
      ? ''
      : cluster === 'testnet'
        ? '?cluster=testnet'
        : '?cluster=devnet';
  return {
    solscanUrl: `https://solscan.io/tx/${clean}${query}`,
    explorerUrl: `https://explorer.solana.com/tx/${clean}${query}`,
  };
}

export interface NetworkTelemetryResult {
  snapshot: NetworkSnapshot;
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
}

function calcPercentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

function recordRpcTelemetry(rpcUrl: string, method: string, latencyMs: number, error?: unknown): void {
  let host = 'solana-rpc';
  try {
    host = new URL(rpcUrl).host;
  } catch {
    host = 'solana-rpc';
  }
  const isHelius = host.toLowerCase().includes('helius');
  const ok = !error;
  const msg = error instanceof Error ? error.message : error ? String(error) : null;

  recordEndpointCall({
    dependencyKey: isHelius ? 'helius_rpc' : 'solana_rpc',
    providerName: isHelius ? 'Helius RPC' : 'Solana RPC',
    endpointHost: host,
    method: 'POST',
    path: `/${method}`,
    status: ok ? 'success' : 'error',
    expectedStatusCodes: [200],
    actualStatusCode: ok ? 200 : 503,
    latencyMs,
    timeoutThresholdMs: 15000,
    retryCount: 0,
    rateLimitRemaining: null,
    rateLimitResetAt: null,
    errorMessage: msg,
    errorCode: ok ? null : 'RPC_ERROR',
  });
}

export async function getNetworkSnapshot(
  connection: Connection,
  userUrgency: UrgencyTier = 'standard',
  walletAddress = '',
): Promise<NetworkTelemetryResult> {
  const startedAt = Date.now();
  try {
    const [slotRaw, blockHeightRaw, latestBlockhash, samples, recentFees] = await Promise.all([
      connection.getSlot('confirmed'),
      connection.getBlockHeight('confirmed').catch(() => null),
      connection.getLatestBlockhash('confirmed'),
      connection.getRecentPerformanceSamples(6).catch(() => []),
      connection.getRecentPrioritizationFees().catch(() => []),
    ]);

    const rpcLatencyMs = Math.max(1, Date.now() - startedAt);
    const slot = Number(slotRaw);
    const blockTime = await connection.getBlockTime(slot).catch(() => null);
    recordRpcTelemetry(connection.rpcEndpoint, 'getNetworkSnapshot', rpcLatencyMs);

    const performanceSamples = samples.map((s) => {
      const secs = Math.max(1, Number(s.samplePeriodSecs));
      const numTx = Number(s.numTransactions);
      const numNonVote =
        s.numNonVoteTransactions !== undefined
          ? Number(s.numNonVoteTransactions)
          : Math.round(numTx * 0.35);
      return {
        slot: Number(s.slot),
        numTransactions: numTx,
        numNonVoteTransactions: numNonVote,
        samplePeriodSecs: secs,
        tps: Math.round(numTx / secs),
      };
    });

    const avgTps =
      performanceSamples.length > 0
        ? Math.round(
            performanceSamples.reduce((sum, s) => sum + s.tps, 0) / performanceSamples.length,
          )
        : 0;

    const nonZeroFees = recentFees
      .map((f) => Number(f.prioritizationFee))
      .filter((f) => Number.isFinite(f) && f >= 0);

    const sortedFees = [...(nonZeroFees.length ? nonZeroFees : [0])].sort((a, b) => a - b);
    const avgFee = sortedFees.length
      ? Math.round(sortedFees.reduce((sum, v) => sum + v, 0) / sortedFees.length)
      : 0;

    const priorityFeePercentiles = {
      p25: calcPercentile(sortedFees, 25),
      p50: calcPercentile(sortedFees, 50),
      p75: calcPercentile(sortedFees, 75),
      p90: calcPercentile(sortedFees, 90),
      p99: calcPercentile(sortedFees, 99),
      avg: avgFee,
      max: sortedFees[sortedFees.length - 1] ?? 0,
    };

    let congestionLevel: NetworkSnapshot['congestionLevel'] = 'low';
    if (priorityFeePercentiles.p75 >= 100_000 || avgTps >= 3_800 || rpcLatencyMs > 1_200) {
      congestionLevel = 'extreme';
    } else if (priorityFeePercentiles.p75 >= 25_000 || avgTps >= 2_900 || rpcLatencyMs > 700) {
      congestionLevel = 'high';
    } else if (priorityFeePercentiles.p75 >= 5_000 || avgTps >= 1_800) {
      congestionLevel = 'moderate';
    }

    const confirmedTransactionRate =
      congestionLevel === 'extreme'
        ? 0.78
        : congestionLevel === 'high'
          ? 0.88
          : congestionLevel === 'moderate'
            ? 0.95
            : 0.99;

    return {
      snapshot: {
        rpcLatencyMs,
        recentTransactionsPerSecond: avgTps,
        recentPriorityFeeMicroLamports: sortedFees.slice(-20),
        blockhashAgeSeconds: 1,
        confirmedTransactionRate,
        failedTransactionRate: Number((1 - confirmedTransactionRate).toFixed(3)),
        congestionLevel,
        userUrgency,
        walletAddress,
      },
      slot,
      blockHeight: blockHeightRaw != null ? Number(blockHeightRaw) : null,
      blockTime: blockTime != null ? Number(blockTime) : null,
      blockhash: latestBlockhash.blockhash,
      performanceSamples,
      priorityFeePercentiles,
      rpcHealthy: true,
    };
  } catch (err) {
    recordRpcTelemetry(connection.rpcEndpoint, 'getNetworkSnapshot', Date.now() - startedAt, err);
    throw err;
  }
}

export async function getWalletLiveBalances(
  connection: Connection,
  walletAddress: string,
  mfnxMint: string | null,
): Promise<{
  solBalance: number | null;
  mfnxBalance: number | null;
  mfnxAtaExists: boolean;
  decimals: number | null;
  rpcReachable: boolean;
}> {
  try {
    const ownerPubkey = new PublicKey(walletAddress);
    const lamports = await connection.getBalance(ownerPubkey, 'confirmed');
    const solBalance = Number(lamports) / LAMPORTS_PER_SOL;

    if (!mfnxMint) {
      return {
        solBalance,
        mfnxBalance: null,
        mfnxAtaExists: false,
        decimals: null,
        rpcReachable: true,
      };
    }

    const mintPubkey = new PublicKey(mfnxMint);
    const mintInfo = await getMint(connection, mintPubkey);
    const ataAddress = await getAssociatedTokenAddress(mintPubkey, ownerPubkey);
    try {
      const account = await getAccount(connection, ataAddress);
      return {
        solBalance,
        mfnxBalance: Number(account.amount) / 10 ** mintInfo.decimals,
        mfnxAtaExists: true,
        decimals: mintInfo.decimals,
        rpcReachable: true,
      };
    } catch (err) {
      if (err instanceof TokenAccountNotFoundError || err instanceof TokenInvalidAccountOwnerError) {
        return {
          solBalance,
          mfnxBalance: 0,
          mfnxAtaExists: false,
          decimals: mintInfo.decimals,
          rpcReachable: true,
        };
      }
      throw err;
    }
  } catch {
    return {
      solBalance: null,
      mfnxBalance: null,
      mfnxAtaExists: false,
      decimals: null,
      rpcReachable: false,
    };
  }
}

import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { APP_CONFIG } from '../../config/appConfig';
import { WALLET_CONFIG } from '../../config/walletConfig';
import type { ResolverDecision } from '../../lib/resolvers/types';
import type {
  PublicConfigResponse,
  RewardDoc,
  TransactionDoc,
  UrgencyTier,
} from '../../lib/types';
import {
  buildClientExpeditedTransaction,
  clientApi,
  solanaExplorerTxUrl,
  solscanAddressUrl,
  solscanTxUrl,
  truncateAddress,
} from '../lib/clientApi';

interface OverviewConsoleProps {
  config: PublicConfigResponse | null;
  onRefreshConfig: () => void;
}

type TimelineStep =
  | 'idle'
  | 'analyzing'
  | 'strategy_ready'
  | 'awaiting_signature'
  | 'broadcasting'
  | 'verifying'
  | 'completed'
  | 'error';

export function OverviewConsole({ config, onRefreshConfig }: OverviewConsoleProps) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, connected } = useWallet();

  const researchWalletAddress =
    config?.defaultWalletAddress || WALLET_CONFIG.defaultWalletAddress;
  const connectedAddress = connected && publicKey ? publicKey.toBase58() : null;
  const isWalletMatched = connectedAddress === researchWalletAddress;
  const isWalletMismatched = Boolean(connectedAddress && connectedAddress !== researchWalletAddress);
  const signingAllowed = Boolean(connected && publicKey && isWalletMatched);

  const [urgency, setUrgency] = useState<UrgencyTier>('fast');
  const [networkData, setNetworkData] = useState<Awaited<ReturnType<typeof clientApi.getNetwork>> | null>(
    null,
  );
  const [networkLoading, setNetworkLoading] = useState(true);
  const [networkError, setNetworkError] = useState<string | null>(null);

  const [balances, setBalances] = useState<{
    solBalance: number | null;
    mfnxBalance: number | null;
    mfnxAtaExists: boolean;
    rpcReachable: boolean;
  }>({ solBalance: null, mfnxBalance: null, mfnxAtaExists: false, rpcReachable: false });
  const [xanoSessionConnected, setXanoSessionConnected] = useState(false);
  const [xanoSessionError, setXanoSessionError] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<TransactionDoc[]>([]);
  const [rewards, setRewards] = useState<RewardDoc[]>([]);

  const [decisionId, setDecisionId] = useState<string | null>(null);
  const [decision, setDecision] = useState<ResolverDecision | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [disclaimer, setDisclaimer] = useState<string>(APP_CONFIG.disclaimers.investment);

  const [timelineStep, setTimelineStep] = useState<TimelineStep>('idle');
  const [timelineMessage, setTimelineMessage] = useState<string>('');
  const [lastTxSig, setLastTxSig] = useState<string | null>(null);
  const [lastTxDetails, setLastTxDetails] = useState<{
    status: string;
    slot: number | null;
    blockTime: number | null;
    feeLamports: number | null;
    confirmationTimeMs: number | null;
  } | null>(null);
  const [claimingSig, setClaimingSig] = useState<string | null>(null);

  const loadNetwork = useCallback(async () => {
    setNetworkLoading(true);
    setNetworkError(null);
    try {
      const data = await clientApi.getNetwork();
      setNetworkData(data);
    } catch (err) {
      setNetworkError(err instanceof Error ? err.message : 'Failed to fetch Solana network telemetry.');
    } finally {
      setNetworkLoading(false);
    }
  }, []);

  // Automatically load configured Research Wallet on startup
  const loadResearchWalletSession = useCallback(async () => {
    try {
      const session = await clientApi.postSession(researchWalletAddress);
      setXanoSessionConnected(session.xanoConnected);
      setXanoSessionError(session.xanoError);
      setBalances({
        solBalance: session.balances.solBalance,
        mfnxBalance: session.balances.mfnxBalance,
        mfnxAtaExists: session.balances.mfnxAtaExists,
        rpcReachable: session.balances.rpcReachable,
      });
      setTransactions(session.transactions ?? []);
      setRewards(session.rewards ?? []);
    } catch (err) {
      setXanoSessionError(err instanceof Error ? err.message : 'Unable to load Research Wallet session.');
    }
  }, [researchWalletAddress]);

  useEffect(() => {
    void loadNetwork();
    void loadResearchWalletSession();
    const timer = setInterval(() => {
      void loadNetwork();
    }, 25_000);
    return () => clearInterval(timer);
  }, [loadNetwork, loadResearchWalletSession]);

  const handleRequestStrategy = async () => {
    setTimelineStep('analyzing');
    setTimelineMessage('Requesting bounded resolver strategy from Xano /resolver/decide...');
    setFallbackNotice(null);
    try {
      const result = await clientApi.decideResolver(urgency, researchWalletAddress);
      setDecisionId(result.decisionId);
      setDecision(result.decision);
      setFallbackNotice(result.fallbackNotice);
      setDisclaimer(result.disclaimer);
      setTimelineStep('strategy_ready');
      setTimelineMessage(
        result.fallbackUsed
          ? 'Safe-mode fallback used. Parameters validated and ready for Phantom signing.'
          : `Strategy ${result.decision.strategyName} validated via Xano and ready for Phantom signing.`,
      );
    } catch (err) {
      setTimelineStep('error');
      setTimelineMessage(err instanceof Error ? err.message : 'Failed to evaluate resolver strategy.');
    }
  };

  const handleSubmitExpeditedTransaction = async () => {
    if (!signingAllowed || !publicKey) {
      setTimelineStep('error');
      setTimelineMessage(
        isWalletMismatched
          ? 'Connected wallet does not match the configured research wallet. Transaction signing is disabled.'
          : `Connect Phantom with ${truncateAddress(researchWalletAddress, 6, 6)} to sign transactions.`,
      );
      return;
    }

    let activeDecision = decision;
    let activeDecisionId = decisionId;

    if (!activeDecision) {
      setTimelineStep('analyzing');
      setTimelineMessage('Requesting bounded resolver strategy before building transaction...');
      try {
        const res = await clientApi.decideResolver(urgency, researchWalletAddress);
        activeDecision = res.decision;
        activeDecisionId = res.decisionId;
        setDecision(res.decision);
        setDecisionId(res.decisionId);
        setFallbackNotice(res.fallbackNotice);
        setDisclaimer(res.disclaimer);
      } catch (err) {
        setTimelineStep('error');
        setTimelineMessage(err instanceof Error ? err.message : 'Strategy decision failed.');
        return;
      }
    }

    if (
      !activeDecision?.parameters ||
      typeof activeDecision.parameters.computeUnitLimit !== 'number' ||
      typeof activeDecision.parameters.priorityFeeMicroLamports !== 'number'
    ) {
      setTimelineStep('error');
      setTimelineMessage('Resolver decision did not include valid compute unit or priority fee parameters.');
      return;
    }

    try {
      setTimelineStep('awaiting_signature');
      setTimelineMessage('Review and sign the 0 SOL ComputeBudget self-transfer in Phantom...');

      const { transaction, blockhash, lastValidBlockHeight } = await buildClientExpeditedTransaction(
        connection,
        publicKey,
        activeDecision.parameters,
      );

      const startedAt = Date.now();
      const signature = await sendTransaction(transaction, connection, {
        skipPreflight: false,
        preflightCommitment: 'confirmed',
        maxRetries: BigInt(activeDecision.parameters.maxRetries ?? 0),
      });

      setLastTxSig(signature);
      setTimelineStep('broadcasting');
      setTimelineMessage('Transaction broadcast to Solana RPC. Waiting for confirmation...');

      const confirmation = await connection.confirmTransaction(
        { signature, blockhash, lastValidBlockHeight },
        'confirmed',
      );
      const confirmationTimeMs = Date.now() - startedAt;

      if (confirmation.value.err) {
        throw new Error(`On-chain execution error: ${JSON.stringify(confirmation.value.err)}`);
      }

      setTimelineStep('verifying');
      setTimelineMessage('Confirmed on-chain. Submitting signature to Xano /transactions for independent verification...');

      const verified = await clientApi.submitTransaction({
        signature,
        walletAddress: researchWalletAddress,
        urgencyTier: urgency,
        resolverDecisionId: activeDecisionId,
        confirmationTimeMs,
      });

      const txRecord = (verified.transaction ?? verified) as Record<string, unknown>;
      setLastTxDetails({
        status: typeof txRecord.status === 'string' ? txRecord.status : 'confirmed',
        slot:
          typeof txRecord.slot === 'number'
            ? txRecord.slot
            : confirmation.context?.slot !== undefined
              ? Number(confirmation.context.slot)
              : null,
        blockTime: typeof txRecord.block_time === 'number' ? txRecord.block_time : null,
        feeLamports:
          typeof txRecord.fee_paid_lamports === 'number' ? txRecord.fee_paid_lamports : null,
        confirmationTimeMs,
      });

      setTimelineStep('completed');
      setTimelineMessage(`Confirmed in ${confirmationTimeMs} ms and verified via Xano backend.`);

      await loadResearchWalletSession();
      onRefreshConfig();
    } catch (err) {
      setTimelineStep('error');
      setTimelineMessage(err instanceof Error ? err.message : 'Transaction signing or verification failed.');
    }
  };

  const handleManualClaim = async (txSig: string) => {
    if (!config?.rewardsEnabled) return;
    setClaimingSig(txSig);
    try {
      await clientApi.claimReward(researchWalletAddress, txSig);
      await loadResearchWalletSession();
    } catch (err) {
      setXanoSessionError(err instanceof Error ? err.message : 'Reward claim failed.');
    } finally {
      setClaimingSig(null);
    }
  };

  const cluster = config?.cluster ?? 'devnet';
  const congestion = networkData?.snapshot?.congestionLevel ?? 'low';
  const congestionColor =
    congestion === 'extreme'
      ? 'text-red-400'
      : congestion === 'high'
        ? 'text-amber-400'
        : congestion === 'moderate'
          ? 'text-blue-400'
          : 'text-emerald-400';

  return (
    <div className="space-y-6">
      {/* Row 1: Single Private Research Wallet + Network Telemetry */}
      <div className="grid gap-6 lg:grid-cols-12 items-stretch">
        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111723] p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="text-lg font-semibold text-slate-100">
                  {WALLET_CONFIG.defaultWalletLabel}
                </h1>
                <p className="mt-1 text-xs text-slate-400">
                  Auto-loaded read profile · Phantom-only transaction signing
                </p>
              </div>
              <a
                href="https://phantom.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                Open Phantom
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="space-y-2 border-y border-slate-800/80 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">Configured Research Wallet</span>
                <a
                  href={solscanAddressUrl(researchWalletAddress, cluster)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-blue-400 hover:text-blue-300"
                >
                  {truncateAddress(researchWalletAddress, 8, 8)}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">Phantom Status</span>
                <span
                  className={`font-medium ${
                    isWalletMatched
                      ? 'text-emerald-400'
                      : isWalletMismatched
                        ? 'text-red-400'
                        : 'text-slate-300'
                  }`}
                >
                  {isWalletMatched
                    ? 'Research Wallet Connected'
                    : isWalletMismatched
                      ? 'Connected Wallet Mismatch (Signing Disabled)'
                      : 'Read-Only Mode (Connect Phantom to Sign)'}
                </span>
              </div>
            </div>

            {isWalletMismatched && (
              <div className="rounded-lg border border-red-900/60 bg-red-950/30 p-3 flex items-start gap-2.5 text-xs text-red-200">
                <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <p>
                  Connected wallet does not match the configured research wallet. Transaction signing is disabled.
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-slate-400">SOL Balance (Live RPC)</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
                  {balances.solBalance === null ? '—' : balances.solBalance.toFixed(4)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {cluster} · {balances.rpcReachable ? 'RPC Verified' : 'RPC Unavailable'}
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-400">Real MFNX Balance</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
                  {!config?.mfnxConfigured
                    ? 'Not configured'
                    : balances.mfnxBalance === null
                      ? '—'
                      : balances.mfnxBalance.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {config?.mfnxConfigured
                    ? balances.mfnxAtaExists
                      ? 'SPL ATA verified'
                      : 'No SPL ATA yet'
                    : 'MFNX mint pending in Xano /config'}
                </p>
              </div>
            </div>

            {!connected && (
              <div className="pt-1">
                <WalletMultiButton />
              </div>
            )}

            {xanoSessionError && (
              <p className="text-xs text-amber-200 border border-amber-900/60 bg-amber-950/20 rounded-lg p-2.5">
                Xano /session note: {xanoSessionError}
              </p>
            )}
          </div>

          <div className="border-t border-slate-800/80 pt-3 text-xs text-slate-500 space-y-1">
            <p>Xano Session Sync: {xanoSessionConnected ? 'Active' : 'Read-only RPC fallback'}</p>
            <p>Never paste seed phrases or private keys. Phantom signs locally in your extension.</p>
          </div>
        </section>

        {/* Solana Network Telemetry */}
        <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111723] p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-blue-400" />
                <h2 className="text-lg font-semibold text-slate-100">Solana Network Conditions</h2>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Live telemetry · Cluster: {cluster} · Xano sync: {networkData?.xanoStatus || 'checking'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadNetwork()}
              disabled={networkLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${networkLoading ? 'animate-spin' : ''}`} />
              Refresh Telemetry
            </button>
          </div>

          {networkError ? (
            <div className="rounded-lg border border-red-900/60 bg-red-950/30 p-4 text-xs text-red-300">
              {networkError}
            </div>
          ) : networkData?.snapshot ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-slate-800/80 py-4">
                <div>
                  <p className="text-xs text-slate-400">Congestion State</p>
                  <p className={`mt-1 text-base font-semibold capitalize ${congestionColor}`}>
                    {networkData.snapshot.congestionLevel}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Estimated TPS</p>
                  <p className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                    {networkData.snapshot.recentTransactionsPerSecond.toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">RPC Latency</p>
                  <p className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                    {networkData.snapshot.rpcLatencyMs} ms
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Confirmed Slot</p>
                  <p className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                    {typeof networkData.slot === 'number' ? networkData.slot.toLocaleString() : '—'}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium text-slate-300 mb-2">
                    Priority Fee Bands (micro-lamports / CU)
                  </p>
                  <div className="grid grid-cols-4 gap-2 text-xs font-mono tabular-nums">
                    {(['p25', 'p50', 'p75', 'p90'] as const).map((band) => (
                      <div key={band} className="rounded-md bg-[#0B0F17] border border-slate-800 p-2">
                        <span className="block text-slate-500">{band}</span>
                        <span className="text-slate-200">
                          {networkData.priorityFeePercentiles?.[band]?.toLocaleString() ?? '0'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-300 mb-2">
                    Recent Performance Samples (TPS)
                  </p>
                  {!networkData.performanceSamples || networkData.performanceSamples.length === 0 ? (
                    <p className="text-xs text-slate-500">Not configured or insufficient data.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {networkData.performanceSamples.slice(0, 3).map((sample) => (
                        <div
                          key={sample.slot}
                          className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400"
                        >
                          <span>Slot {sample.slot.toLocaleString()}</span>
                          <span className="text-slate-200">{sample.tps.toLocaleString()} TPS</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : networkData ? (
            <div className="rounded-lg border border-amber-900/50 bg-amber-950/20 p-4 text-xs text-amber-200">
              {networkData.rpcError || 'Solana RPC telemetry is currently unavailable.'}
            </div>
          ) : (
            <div className="h-32 flex items-center justify-center text-xs text-slate-500">
              Loading Solana RPC telemetry...
            </div>
          )}
        </section>
      </div>

      {/* Row 2: Resolver Decision & Expedited Tx + Rewards Status */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111723] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-blue-400" />
                <h2 className="text-lg font-semibold text-slate-100">
                  Resolver Strategy & Expedited Transaction
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Urgency decision via Xano /resolver/decide · Harmless 0 SOL ComputeBudget self-transfer signed via Phantom
              </p>
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B0F17] p-1">
              {(['standard', 'fast', 'urgent'] as UrgencyTier[]).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setUrgency(tier)}
                  className={`px-3 py-1.5 text-xs font-medium capitalize rounded-md transition-colors whitespace-nowrap ${
                    urgency === tier
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleRequestStrategy()}
              disabled={timelineStep === 'analyzing'}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
            >
              {timelineStep === 'analyzing' ? 'Evaluating Strategy...' : 'Recommend Strategy'}
            </button>

            <button
              type="button"
              onClick={() => void handleSubmitExpeditedTransaction()}
              disabled={
                !signingAllowed ||
                timelineStep === 'analyzing' ||
                timelineStep === 'awaiting_signature' ||
                timelineStep === 'broadcasting' ||
                timelineStep === 'verifying'
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="h-4 w-4" />
              Sign & Submit via Phantom
            </button>
          </div>

          {fallbackNotice && (
            <div className="rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-200">
              {fallbackNotice}
            </div>
          )}

          {decision && (
            <div className="border-t border-slate-800/80 pt-4 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <p className="text-xs text-slate-400">Selected Strategy</p>
                  <p className="mt-1 text-sm font-semibold text-slate-100">
                    {decision.strategyName || 'Safe Mode Strategy'}
                  </p>
                  <p className="text-xs font-mono text-slate-500">
                    {decision.strategyId || 'safe-mode'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Confidence</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                    {typeof decision.confidence === 'number' && Number.isFinite(decision.confidence)
                      ? `${(decision.confidence * 100).toFixed(0)}%`
                      : '—'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {decision.fallbackUsed ? 'Safe-mode fallback used.' : 'Xano validated'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Compute Unit Limit</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                    {typeof decision.parameters?.computeUnitLimit === 'number'
                      ? `${decision.parameters.computeUnitLimit.toLocaleString()} CU`
                      : '—'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Retry: {decision.parameters?.retryPolicy ?? 'none'} (
                    {decision.parameters?.maxRetries ?? 0} max)
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Priority Fee</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                    {typeof decision.parameters?.priorityFeeMicroLamports === 'number'
                      ? `${decision.parameters.priorityFeeMicroLamports.toLocaleString()} uL/CU`
                      : '—'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Backoff: {decision.parameters?.backoffMs ?? '—'} ms · Batching:{' '}
                    {decision.parameters?.batchingRecommended ? 'Yes' : 'No'}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-300">Reasoning Summary</p>
                <p className="text-sm leading-relaxed text-slate-300">
                  {decision.reasoningSummary || 'No reasoning summary provided.'}
                </p>
                {Array.isArray(decision.risks) && decision.risks.length > 0 && (
                  <p className="text-xs text-amber-300/90">Risks: {decision.risks.join(' · ')}</p>
                )}
              </div>
            </div>
          )}

          {timelineStep !== 'idle' && (
            <div className="border-t border-slate-800/80 pt-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-200">Execution & Verification Timeline</span>
                <span className="font-mono text-slate-400 capitalize">{timelineStep.replace('_', ' ')}</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                {timelineStep === 'completed' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : timelineStep === 'error' ? (
                  <XCircle className="h-4 w-4 text-red-400 shrink-0" />
                ) : (
                  <Clock className="h-4 w-4 text-blue-400 shrink-0" />
                )}
                <p
                  className={
                    timelineStep === 'error'
                      ? 'text-red-300'
                      : timelineStep === 'completed'
                        ? 'text-emerald-300'
                        : 'text-slate-300'
                  }
                >
                  {timelineMessage}
                </p>
              </div>
              {lastTxDetails && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg bg-[#0B0F17] border border-slate-800 p-3 text-xs font-mono tabular-nums">
                  <div>
                    <span className="text-slate-500 block">Status</span>
                    <span className="text-emerald-400 capitalize">{lastTxDetails.status}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Slot</span>
                    <span className="text-slate-200">{lastTxDetails.slot ?? '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Fee</span>
                    <span className="text-slate-200">
                      {lastTxDetails.feeLamports !== null ? `${lastTxDetails.feeLamports} lamports` : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Confirmation Time</span>
                    <span className="text-slate-200">
                      {lastTxDetails.confirmationTimeMs !== null
                        ? `${lastTxDetails.confirmationTimeMs} ms`
                        : '—'}
                    </span>
                  </div>
                </div>
              )}
              {lastTxSig && (
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <a
                    href={solscanTxUrl(lastTxSig, cluster)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-blue-400 hover:text-blue-300"
                  >
                    Solscan: {truncateAddress(lastTxSig, 10, 8)}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href={solanaExplorerTxUrl(lastTxSig, cluster)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-slate-300 hover:text-white"
                  >
                    Solana Explorer
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </div>
          )}

          <p className="border-t border-slate-800/80 pt-3 text-xs text-slate-500">{disclaimer}</p>
        </section>

        {/* MFNX Rewards Status */}
        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111723] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <h2 className="text-lg font-semibold text-slate-100">MFNX Reward Policy & Caps</h2>
            </div>
            <span className="text-xs text-slate-400">
              {config?.rewardsEnabled ? 'Enabled in Xano' : 'Disabled'}
            </span>
          </div>

          {config?.rewardsDisabledReason && (
            <div className="rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-200">
              {config.rewardsDisabledReason}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 border-y border-slate-800/80 py-4 text-xs">
            <div>
              <p className="text-slate-400">Daily MFNX Cap</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-100 tabular-nums">
                {config?.dailyMfnxRewardCap ?? 'Not configured'}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Per-User Lifetime Cap</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-100 tabular-nums">
                {config?.perUserLifetimeMfnxCap ?? 'Not configured'}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Reward Per Verified Tx</p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                {config?.mfnxRewardPerEligibleTransaction ?? 'Not configured'}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Min Pool Reserve</p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                {config?.minimumRewardPoolMfnxBalance ?? 'Not configured'}
              </p>
            </div>
          </div>

          <div className="space-y-1 text-xs text-slate-400 leading-relaxed">
            <p>Rewards are verified and issued strictly by the Xano backend API.</p>
            <p>No synthetic or simulated reward records are generated in research mode.</p>
          </div>
        </section>
      </div>

      {/* Row 3: Xano Transaction & Reward Logs */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111723] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-100">Xano Expedited Transactions</h2>
            <span className="text-xs text-slate-400">{transactions.length} records</span>
          </div>

          {transactions.length === 0 ? (
            <p className="text-sm text-slate-400 py-4">
              No expedited transactions recorded in Xano for {truncateAddress(researchWalletAddress, 6, 6)} yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Signature</th>
                    <th className="py-2 pr-3 font-medium">Strategy</th>
                    <th className="py-2 pr-3 font-medium text-right">Slot</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {transactions.map((tx, idx) => (
                    <tr key={tx.id ?? tx.signature ?? idx} className="hover:bg-slate-800/25">
                      <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <a
                            href={solscanTxUrl(tx.signature, cluster)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300"
                          >
                            {truncateAddress(tx.signature, 6, 5)}
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                          <a
                            href={solanaExplorerTxUrl(tx.signature, cluster)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-slate-500 hover:text-slate-300"
                          >
                            Exp
                          </a>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">
                        {tx.resolver_strategy_id} · {tx.urgency_tier}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-right text-slate-300 tabular-nums">
                        {tx.slot ?? '—'}
                      </td>
                      <td className="py-2.5 pr-3 capitalize text-slate-200">{tx.status}</td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        {config?.rewardsEnabled &&
                          tx.status === 'confirmed' &&
                          tx.reward_status !== 'rewarded' && (
                            <button
                              type="button"
                              disabled={claimingSig === tx.signature}
                              onClick={() => void handleManualClaim(tx.signature)}
                              className="px-2 py-1 text-xs rounded bg-blue-600/80 text-white hover:bg-blue-500 disabled:opacity-50"
                            >
                              {claimingSig === tx.signature ? 'Claiming...' : 'Claim'}
                            </button>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111723] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-100">Xano Reward History</h2>
            <span className="text-xs text-slate-400">{rewards.length} entries</span>
          </div>

          {rewards.length === 0 ? (
            <p className="text-sm text-slate-400 py-4">
              No MFNX reward records returned by Xano for this Research Wallet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Reward Tx</th>
                    <th className="py-2 pr-3 font-medium text-right">MFNX</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {rewards.map((r, idx) => (
                    <tr
                      key={r.id ?? r.eligible_transaction_signature ?? idx}
                      className="hover:bg-slate-800/25"
                    >
                      <td className="py-2.5 pr-3 font-mono">
                        {r.reward_signature ? (
                          <a
                            href={solscanTxUrl(r.reward_signature, cluster)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                          >
                            {truncateAddress(r.reward_signature, 6, 5)}
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-slate-500">No transfer</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-right text-slate-200 tabular-nums">
                        {r.mfnx_amount}
                      </td>
                      <td className="py-2.5 capitalize text-slate-300">{r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

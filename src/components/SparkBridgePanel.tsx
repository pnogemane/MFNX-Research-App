import { useWallet } from '@solana/wallet-adapter-react';
import { ArrowRightLeft, ExternalLink, RefreshCw, Shield } from 'lucide-react';
import { useState } from 'react';
import { WALLET_CONFIG } from '../../config/walletConfig';
import type { PublicConfigResponse } from '../../lib/types';
import { clientApi, truncateAddress } from '../lib/clientApi';

interface SparkBridgePanelProps {
  config: PublicConfigResponse | null;
}

export function SparkBridgePanel({ config }: SparkBridgePanelProps) {
  const { publicKey, connected } = useWallet();
  const researchWalletAddress =
    config?.defaultWalletAddress || WALLET_CONFIG.defaultWalletAddress;
  const walletMatched = connected && publicKey?.toBase58() === researchWalletAddress;

  const [bittensorWallet, setBittensorWallet] = useState('');
  const [sparkAmount, setSparkAmount] = useState('');
  const [slippageBps, setSlippageBps] = useState(50);
  const [explicitApproval, setExplicitApproval] = useState(false);

  const [quote, setQuote] = useState<Record<string, unknown> | null>(null);
  const [conversionStatus, setConversionStatus] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const sparkEnabled = Boolean(config?.sparkConversionEnabled);

  const handleRequestQuote = async () => {
    const amt = Number(sparkAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMessage('Enter a positive SPARK amount.');
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await clientApi.bridgeQuote({
        sparkAmount: amt,
        destinationSolanaWallet: researchWalletAddress,
        bittensorWallet: bittensorWallet.trim() || undefined,
      });
      setQuote(res);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to fetch Xano bridge quote.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartBridge = async () => {
    if (!explicitApproval) {
      setErrorMessage('Confirm non-custodial explicit approval before starting.');
      return;
    }
    if (bittensorWallet.trim().length < 16) {
      setErrorMessage('Enter a valid Bittensor/Vanta public wallet address.');
      return;
    }
    const amt = Number(sparkAmount);
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await clientApi.bridgeStart({
        sparkAmount: amt,
        destinationSolanaWallet: researchWalletAddress,
        userBittensorWallet: bittensorWallet.trim(),
        explicitApproval: true,
        slippageBps,
      });
      setConversionStatus(res);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to prepare bridge on Xano.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshStatus = async () => {
    const id =
      typeof conversionStatus?.conversionId === 'string' ? conversionStatus.conversionId : '';
    if (!id) return;
    setBusy(true);
    try {
      const res = await clientApi.bridgeStatus(id);
      setConversionStatus(res);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to refresh Xano bridge status.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-[#111723] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-400" />
              <h1 className="text-lg font-semibold text-slate-100">
                Non-Custodial SPARK-to-MFNX Research Bridge
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Orchestrated via Xano /bridge/* · Restricted to Research Wallet{' '}
              <span className="font-mono">{truncateAddress(researchWalletAddress, 6, 6)}</span>
            </p>
          </div>
          <a
            href="https://phantom.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
          >
            Open Phantom
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </section>

      {!sparkEnabled ? (
        <section className="rounded-xl border border-amber-900/50 bg-[#111723] p-6 space-y-3">
          <div className="flex items-center gap-2 text-amber-300">
            <ArrowRightLeft className="h-4 w-4" />
            <h2 className="text-base font-semibold">SPARK Conversion Disabled</h2>
          </div>
          <p className="text-sm text-slate-300">
            {config?.sparkDisabledReason ||
              'SPARK-to-MFNX conversion is disabled until Xano backend verifies a non-custodial bridge and liquidity route.'}
          </p>
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111723] p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-100">1. Request Xano Bridge Quote</h2>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Bittensor / Vanta Public Address
                </label>
                <input
                  type="text"
                  value={bittensorWallet}
                  onChange={(e) => setBittensorWallet(e.target.value)}
                  placeholder="5..."
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">SPARK Amount</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={sparkAmount}
                    onChange={(e) => setSparkAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Slippage (bps)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={500}
                    value={slippageBps}
                    onChange={(e) => setSlippageBps(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRequestQuote()}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
              >
                {busy ? 'Querying Xano /bridge/quote...' : 'Get Bridge Quote'}
              </button>

              {quote && (
                <div className="space-y-3 border-t border-slate-800 pt-3">
                  <pre className="max-h-48 overflow-auto rounded-lg border border-slate-800 bg-[#0B0F17] p-3 font-mono text-xs text-slate-300">
                    {JSON.stringify(quote, null, 2)}
                  </pre>
                  <label className="flex items-start gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={explicitApproval}
                      onChange={(e) => setExplicitApproval(e.target.checked)}
                      className="mt-0.5 rounded border-slate-600"
                    />
                    <span>
                      I explicitly approve non-custodial bridge preparation and will sign directly in my own wallets.
                    </span>
                  </label>
                  <button
                    type="button"
                    disabled={busy || !explicitApproval || !walletMatched}
                    onClick={() => void handleStartBridge()}
                    className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    Prepare Bridge in Xano
                  </button>
                </div>
              )}

              {errorMessage && (
                <p className="rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-300">
                  {errorMessage}
                </p>
              )}
            </div>
          </section>

          <section className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111723] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-100">2. Conversion Status</h2>
              {conversionStatus && (
                <button
                  type="button"
                  onClick={() => void handleRefreshStatus()}
                  disabled={busy}
                  className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              )}
            </div>
            {conversionStatus ? (
              <pre className="max-h-80 overflow-auto rounded-lg border border-slate-800 bg-[#0B0F17] p-3 font-mono text-xs text-slate-300">
                {JSON.stringify(conversionStatus, null, 2)}
              </pre>
            ) : (
              <p className="text-sm text-slate-400">
                No active conversion prepared yet.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

import { ArrowUpRight, Layers, ShieldAlert, ShieldCheck } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { READINESS_LEVEL_LABELS } from '../../config/networkRegistry';
import type { NetworkExpansionProfile } from '../../lib/types';
import type { MetricsDashboardResponse } from '../lib/clientApi';

export interface DrilldownPayload {
  title: string;
  subtitle: string;
  fields: Array<{ label: string; value: string }>;
  externalUrl?: string | null;
}

const MFNX_MARKET_METRIC_KEYS = [
  { key: 'priceUsd', label: 'MFNX Price (USD)' },
  { key: 'priceChange24h', label: '24h Price Change (%)' },
  { key: 'priceChange7d', label: '7d Price Change (%)' },
  { key: 'priceChange30d', label: '30d Price Change (%)' },
  { key: 'volume24hUsd', label: '24h Trading Volume' },
  { key: 'liquidityDepthUsd', label: 'Liquidity Depth' },
  { key: 'marketCapUsd', label: 'Market Capitalization' },
  { key: 'fdvUsd', label: 'Fully Diluted Valuation' },
  { key: 'holderCount', label: 'Holder Count' },
  { key: 'newHolders24h', label: 'New Holders (24h)' },
  { key: 'holderConcentration', label: 'Holder Concentration' },
  { key: 'top10HolderConcentration', label: 'Top-10 Concentration (%)' },
  { key: 'circulatingSupply', label: 'Circulating Supply' },
  { key: 'totalSupply', label: 'Total Supply' },
  { key: 'tokenVelocity', label: 'Token Velocity' },
  { key: 'txCount24h', label: 'Transaction Count' },
  { key: 'activeWallets24h', label: 'Active Wallets' },
  { key: 'buySellPressureRatio', label: 'Buy vs Sell Pressure' },
  { key: 'lpDepthUsd', label: 'LP Depth' },
  { key: 'lpVolatility', label: 'LP Volatility' },
  { key: 'rewardIssuanceRatio', label: 'Reward Issuance Ratio' },
  { key: 'rewardsIssuedVsPool', label: 'Rewards vs Pool Remaining' },
  { key: 'rewardPoolRunway', label: 'Reward Pool Runway' },
  { key: 'costPerExpeditedTx', label: 'Cost / Expedited Tx' },
] as const;

function renderGenericXanoSection(
  title: string,
  subtitle: string,
  payload: Record<string, unknown> | null,
  disclaimer: string,
) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-slate-100">{title}</h2>
        <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
      </div>
      {!payload ? (
        <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-5 text-sm text-slate-400">
          Not configured or insufficient data.
        </div>
      ) : (
        <pre className="max-h-[420px] overflow-auto rounded-lg border border-slate-800 bg-[#0B0F17] p-4 font-mono text-xs text-slate-300">
          {JSON.stringify(payload, null, 2)}
        </pre>
      )}
      <p className="text-xs text-slate-500">{disclaimer}</p>
    </div>
  );
}

export function CrossChainTabsContent({
  tabId,
  data,
  onDrilldown,
  onRunResearch,
  researchRunning,
}: {
  tabId: string;
  data: MetricsDashboardResponse;
  onDrilldown: (item: DrilldownPayload) => void;
  onRunResearch: () => void;
  researchRunning: boolean;
}) {
  if (tabId === 'mfnx_market_reflection') {
    const market = data.mfnxMarket || {};
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              MFNX Market Reflection (24 Telemetry Indicators)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Sourced exclusively from Xano /mfnx/market, /mfnx/liquidity, and /mfnx/holders.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            {data.mfnxMarket ? 'Xano Connected' : 'Not configured or insufficient data.'}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {MFNX_MARKET_METRIC_KEYS.map((item) => {
            const rawVal =
              market[item.key] ??
              data.mfnxLiquidity?.[item.key] ??
              data.mfnxHolders?.[item.key] ??
              null;
            return (
              <div
                key={item.key}
                className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5 space-y-1"
              >
                <p className="text-xs text-slate-400">{item.label}</p>
                <p className="font-mono text-sm font-semibold text-slate-100 tabular-nums">
                  {rawVal === null || rawVal === undefined
                    ? 'Not configured or insufficient data.'
                    : String(rawVal)}
                </p>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-amber-200/80 border-t border-slate-800/80 pt-3">
          {APP_CONFIG.disclaimers.investment}
        </p>
      </div>
    );
  }

  if (tabId === 'mfnx_journey') {
    const journey = data.mfnxJourney;
    const crossChainCount =
      typeof journey?.crossChainDeploymentsCount === 'number'
        ? journey.crossChainDeploymentsCount
        : 0;
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">MFNX Asset Journey</h2>
          <p className="mt-1 text-xs text-slate-400">
            Origin chain verification and cross-chain deployment provenance from Xano /mfnx/journey.
          </p>
        </div>

        {crossChainCount === 0 && (
          <div className="rounded-lg border border-blue-900/60 bg-blue-950/20 p-4 text-sm text-blue-200">
            MFNX is currently a Solana-native asset. No verified cross-chain deployment has been configured.
          </div>
        )}

        <pre className="max-h-96 overflow-auto rounded-lg border border-slate-800 bg-[#0B0F17] p-4 font-mono text-xs text-slate-300">
          {JSON.stringify(journey, null, 2)}
        </pre>

        <p className="text-xs text-slate-500">{APP_CONFIG.disclaimers.crossChain}</p>
      </div>
    );
  }

  if (tabId === 'multi_network_expansion') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Multi-Network Expansion Profiles (11 Canonical Blockchains)
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Click any chain row to inspect architecture, EVM chain ID, verified bridges, and blockers.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2 pr-3 font-medium">Blockchain</th>
                <th className="py-2 pr-3 font-medium">Architecture</th>
                <th className="py-2 pr-3 font-medium text-right">Chain ID</th>
                <th className="py-2 pr-3 font-medium">Readiness</th>
                <th className="py-2 pr-3 font-medium text-right">Score</th>
                <th className="py-2 pr-3 font-medium">Uniswap</th>
                <th className="py-2 font-medium">TokenPocket</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {data.networks.map((n: NetworkExpansionProfile) => (
                <tr
                  key={n.chainId}
                  onClick={() =>
                    onDrilldown({
                      title: `${n.displayName} (${n.chainId})`,
                      subtitle: `${n.architecture} · ${n.tokenStandard}`,
                      fields: [
                        { label: 'Canonical Chain ID', value: n.chainId },
                        { label: 'EVM Chain ID', value: n.evmChainId !== null ? String(n.evmChainId) : 'N/A' },
                        { label: 'Native Gas Token', value: n.nativeGasToken },
                        { label: 'Readiness Level', value: READINESS_LEVEL_LABELS[n.readinessLevel] },
                        { label: 'Readiness Score', value: `${n.readinessScore} / 100` },
                        {
                          label: 'Deployment Configured',
                          value: n.deploymentConfigured ? 'Yes' : 'No',
                        },
                        { label: 'Finality Note', value: n.typicalFinalityNote },
                        { label: 'Research Focus', value: n.researchFocus },
                        {
                          label: 'Blockers',
                          value: n.blockers.length > 0 ? n.blockers.join(' | ') : 'None',
                        },
                      ],
                      externalUrl: n.explorerBaseUrl,
                    })
                  }
                  className="cursor-pointer hover:bg-slate-800/35"
                >
                  <td className="py-2.5 pr-3 font-medium text-slate-100">
                    {n.displayName}{' '}
                    {n.isMfnxHomeChain && (
                      <span className="ml-1 font-mono text-[11px] text-emerald-400">(Home)</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-300">{n.architecture}</td>
                  <td className="py-2.5 pr-3 font-mono text-right text-slate-300 tabular-nums">
                    {n.evmChainId ?? '—'}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-200">
                    {READINESS_LEVEL_LABELS[n.readinessLevel]}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-right text-slate-200 tabular-nums">
                    {n.readinessScore}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-300">
                    {n.uniswapSupported ? 'EVM DEX Supported' : 'No'}
                  </td>
                  <td className="py-2.5 text-slate-300">
                    {n.tokenPocketSupported ? 'Wallet Supported' : 'No'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">{APP_CONFIG.disclaimers.crossChain}</p>
      </div>
    );
  }

  if (tabId === 'cross_chain_routes') {
    return renderGenericXanoSection(
      'Cross-Chain Routes',
      'Evaluated source-to-target settlement paths from Xano /cross-chain/routes.',
      data.crossChain.routes,
      APP_CONFIG.disclaimers.crossChain,
    );
  }
  if (tabId === 'bridge_providers') {
    return renderGenericXanoSection(
      'Bridge Providers',
      'Canonical and third-party message-passing bridge provider research from Xano /cross-chain/bridges.',
      data.crossChain.bridges,
      APP_CONFIG.disclaimers.crossChain,
    );
  }
  if (tabId === 'bridge_risk') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Bridge Risk Assessment</h2>
          <p className="mt-1 text-xs text-slate-400">
            Structural bridge custody, finality mismatch, and canonical asset verification risks.
          </p>
        </div>
        <div className="space-y-2">
          {data.crossChain.readiness.risks.map((risk, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-amber-900/50 bg-[#0B0F17] p-3.5 flex items-start gap-2.5 text-xs text-amber-200"
            >
              <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{risk}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500">{APP_CONFIG.disclaimers.crossChain}</p>
      </div>
    );
  }
  if (tabId === 'canonical_assets') {
    return renderGenericXanoSection(
      'Canonical Assets Registry',
      'Verified wrapped/canonical MFNX contract records from Xano /cross-chain/canonical-assets.',
      data.crossChain.canonicalAssets,
      APP_CONFIG.disclaimers.crossChain,
    );
  }
  if (tabId === 'liquidity_routes') {
    return renderGenericXanoSection(
      'Liquidity Routes',
      'Cross-chain liquidity depth and slippage routing metrics from Xano /cross-chain/liquidity.',
      data.crossChain.liquidity,
      APP_CONFIG.disclaimers.crossChain,
    );
  }
  if (tabId === 'dex_integrations') {
    return renderGenericXanoSection(
      'DEX Integrations',
      'DEX router and pool verification profiles from Xano /cross-chain/dex.',
      data.crossChain.dex,
      APP_CONFIG.disclaimers.crossChain,
    );
  }
  if (tabId === 'wallet_integrations') {
    return renderGenericXanoSection(
      'Wallet Integrations',
      'Multi-chain wallet signing compatibility profiles from Xano /cross-chain/wallets.',
      data.crossChain.wallets,
      APP_CONFIG.disclaimers.crossChain,
    );
  }

  if (tabId === 'deployment_readiness') {
    const r = data.crossChain.readiness;
    const entries = Object.entries(r.components);
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Cross-Chain Deployment Readiness
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Strict verified-input rubric (capped until all security, bridge, and liquidity prerequisites are verified).
            </p>
          </div>
          <div className="flex items-center gap-4 font-mono text-xs">
            <span className="text-slate-300">
              Score: <strong className="text-slate-100">{r.score} / 100</strong>
            </span>
            <span className="text-amber-300">
              Level: <strong>{READINESS_LEVEL_LABELS[r.level]}</strong>
            </span>
            <span className="text-slate-400 capitalize">Confidence: {r.confidence}</span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {entries.map(([key, comp]) => (
            <div
              key={key}
              className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5 space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-200">{key}</span>
                <span className={comp.verified ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
                  {comp.score}/100
                </span>
              </div>
              <p className="text-xs text-slate-300">{comp.status}</p>
              <p className="text-[11px] text-slate-500 leading-relaxed">{comp.details}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">Missing Requirements</h3>
            <ul className="list-disc pl-4 space-y-1 text-xs text-slate-400">
              {r.missingRequirements.map((req, idx) => (
                <li key={idx}>{req}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">Key Deployment Risks</h3>
            <ul className="list-disc pl-4 space-y-1 text-xs text-amber-200/80">
              {r.risks.map((risk, idx) => (
                <li key={idx}>{risk}</li>
              ))}
            </ul>
          </div>
        </div>

        <p className="text-xs text-slate-500">{r.disclaimer}</p>
      </div>
    );
  }

  if (tabId === 'deployment_plans') {
    return renderGenericXanoSection(
      'Cross-Chain Deployment Plans',
      'Phased multi-chain rollout gates and prerequisites from Xano /cross-chain/deployment-plans.',
      data.crossChain.deploymentPlans,
      APP_CONFIG.disclaimers.crossChain,
    );
  }

  if (tabId === 'network_research') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Network & SPARK Research</h2>
            <p className="mt-1 text-xs text-slate-400">
              Research reports and SPARK cross-chain observations from Xano /research/*.
            </p>
          </div>
          <button
            type="button"
            disabled={researchRunning}
            onClick={onRunResearch}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {researchRunning ? 'Triggering Xano /research/run...' : 'Trigger Xano Research Run'}
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">SPARK Network Research</h3>
            <pre className="max-h-72 overflow-auto font-mono text-xs text-slate-300">
              {data.networkResearch.spark
                ? JSON.stringify(data.networkResearch.spark, null, 2)
                : 'Not configured or insufficient data.'}
            </pre>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">Saved Research Reports</h3>
            <pre className="max-h-72 overflow-auto font-mono text-xs text-slate-300">
              {data.networkResearch.reports
                ? JSON.stringify(data.networkResearch.reports, null, 2)
                : 'Not configured or insufficient data.'}
            </pre>
          </div>
        </div>
      </div>
    );
  }

  if (tabId === 'uniswap_research') {
    const u = data.uniswapResearch;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-pink-400" />
              <h2 className="text-base font-semibold text-slate-100">{u.displayName}</h2>
            </div>
            <p className="mt-1 text-xs font-medium text-pink-300">{u.classificationNote}</p>
          </div>
          <a
            href={u.officialWebsite}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
          >
            Official Docs/App <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-200">
              Supported Canonical EVM Blockchains ({u.supportedChains.length})
            </p>
            <div className="space-y-1.5 text-xs">
              {u.supportedChains.map((c) => (
                <div key={c.chainId} className="flex justify-between font-mono text-slate-300">
                  <span>{c.displayName}</span>
                  <span className="text-slate-500">EVM ID: {c.evmChainId}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-200">DEX Protocol Research Scope</p>
            <ul className="list-disc pl-4 space-y-1 text-xs text-slate-400">
              {u.researchScope.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
        </div>

        <p className="text-xs text-slate-300 rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
          {u.statusMessage}
        </p>
      </div>
    );
  }

  if (tabId === 'tokenpocket_research') {
    const tp = data.tokenPocketResearch;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-blue-400" />
              <h2 className="text-base font-semibold text-slate-100">{tp.displayName}</h2>
            </div>
            <p className="mt-1 text-xs font-medium text-blue-300">{tp.classificationNote}</p>
          </div>
          <a
            href={tp.officialWebsite}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
          >
            Official Website <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-200">
              Multi-Chain Compatibility Targets ({tp.supportedChains.length})
            </p>
            <div className="space-y-1.5 text-xs">
              {tp.supportedChains.map((c) => (
                <div key={c.chainId} className="flex justify-between font-mono text-slate-300">
                  <span>{c.displayName}</span>
                  <span className="text-slate-500">{c.architecture}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-200">Wallet Security & Research Scope</p>
            <ul className="list-disc pl-4 space-y-1 text-xs text-slate-400">
              {tp.researchScope.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3 text-xs text-slate-300 space-y-1">
          <p>{tp.activeSigningPolicy}</p>
          <p className="text-slate-400">{tp.statusMessage}</p>
        </div>
      </div>
    );
  }

  return null;
}

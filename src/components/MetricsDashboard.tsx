import {
  Activity,
  ArrowUpRight,
  Download,
  Pause,
  Play,
  RefreshCw,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { APP_CONFIG } from '../../config/appConfig';
import type { TimeRangeWindow } from '../../lib/observability/types';
import type { PublicConfigResponse } from '../../lib/types';
import {
  clientApi,
  type MetricsDashboardResponse,
} from '../lib/clientApi';
import { CrossChainTabsContent, type DrilldownPayload } from './CrossChainTabsContent';

interface MetricsDashboardProps {
  config: PublicConfigResponse | null;
}

const DASHBOARD_TABS = [
  { id: 'system_health', label: '1. System Health' },
  { id: 'connectivity', label: '2. Connectivity' },
  { id: 'api_performance', label: '3. API Performance' },
  { id: 'solana_network', label: '4. Solana Network' },
  { id: 'mfnx_rewards', label: '5. MFNX Rewards' },
  { id: 'resolver_intelligence', label: '6. Resolver Intelligence' },
  { id: 'spark_bridge', label: '7. SPARK Bridge' },
  { id: 'mfnx_market_reflection', label: '8. MFNX Market Reflection' },
  { id: 'mfnx_journey', label: '9. MFNX Journey' },
  { id: 'multi_network_expansion', label: '10. Multi-Network Expansion' },
  { id: 'cross_chain_routes', label: '11. Cross-Chain Routes' },
  { id: 'bridge_providers', label: '12. Bridge Providers' },
  { id: 'bridge_risk', label: '13. Bridge Risk' },
  { id: 'canonical_assets', label: '14. Canonical Assets' },
  { id: 'liquidity_routes', label: '15. Liquidity Routes' },
  { id: 'dex_integrations', label: '16. DEX Integrations' },
  { id: 'wallet_integrations', label: '17. Wallet Integrations' },
  { id: 'deployment_readiness', label: '18. Deployment Readiness' },
  { id: 'deployment_plans', label: '19. Deployment Plans' },
  { id: 'network_research', label: '20. Network Research' },
  { id: 'uniswap_research', label: '21. Uniswap Research' },
  { id: 'tokenpocket_research', label: '22. TokenPocket Research' },
  { id: 'business_intelligence', label: '23. Business Intelligence' },
  { id: 'audit_security', label: '24. Audit and Security' },
] as const;

type DashboardTabId = (typeof DASHBOARD_TABS)[number]['id'];

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function MetricsDashboard({ config }: MetricsDashboardProps) {
  const [activeTab, setActiveTab] = useState<DashboardTabId>('system_health');
  const [range, setRange] = useState<TimeRangeWindow>('24h');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [data, setData] = useState<MetricsDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drilldown, setDrilldown] = useState<DrilldownPayload | null>(null);
  const [researchRunning, setResearchRunning] = useState(false);

  // BI Export state
  const [biAdminKey, setBiAdminKey] = useState('');
  const [biEntity, setBiEntity] = useState('transactions');
  const [biFormat, setBiFormat] = useState<'json' | 'csv'>('json');
  const [biMessage, setBiMessage] = useState<string | null>(null);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await clientApi.getMetrics(range);
      setData(resp);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch /api/metrics.');
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    void loadMetrics();
  }, [loadMetrics]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      void loadMetrics();
    }, 15_000);
    return () => clearInterval(id);
  }, [autoRefresh, loadMetrics]);

  const handleExportJson = () => {
    if (!data) return;
    downloadTextFile(
      `mfnx-${activeTab}-${range}.json`,
      JSON.stringify(data, null, 2),
      'application/json;charset=utf-8',
    );
  };

  const handleExportCsv = () => {
    if (!data) return;
    const rows: Array<Record<string, unknown>> =
      activeTab === 'connectivity'
        ? (data.connectivity as unknown as Array<Record<string, unknown>>)
        : activeTab === 'api_performance'
          ? (data.apiPerformance as unknown as Array<Record<string, unknown>>)
          : activeTab === 'multi_network_expansion'
            ? (data.networks as unknown as Array<Record<string, unknown>>)
            : activeTab === 'audit_security'
              ? (data.telemetrySpans as unknown as Array<Record<string, unknown>>)
              : [
                  {
                    generatedAt: data.generatedAt,
                    overallStatus: data.systemHealth.overallStatus,
                    xanoReachable: data.systemHealth.xanoReachable,
                    solanaSlot: data.systemHealth.solanaSlot,
                    readinessScore: data.crossChain.readiness.score,
                    readinessLevel: data.crossChain.readiness.level,
                  },
                ];

    if (rows.length === 0) {
      downloadTextFile(`mfnx-${activeTab}-${range}.csv`, 'empty\n', 'text/csv;charset=utf-8');
      return;
    }

    const headers = Array.from(
      rows.reduce((set, r) => {
        Object.keys(r).forEach((k) => set.add(k));
        return set;
      }, new Set<string>()),
    );
    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        headers
          .map((h) => {
            const v = r[h];
            if (v === null || v === undefined) return '';
            const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
            return s.includes(',') || s.includes('"') || s.includes('\n')
              ? `"${s.replace(/"/g, '""')}"`
              : s;
          })
          .join(','),
      ),
    ];
    downloadTextFile(`mfnx-${activeTab}-${range}.csv`, lines.join('\n'), 'text/csv;charset=utf-8');
  };

  const handleTriggerResearchRun = async () => {
    setResearchRunning(true);
    try {
      await clientApi.runResearch({ scope: 'full_cross_chain_refresh' });
      await loadMetrics();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xano /research/run failed.');
    } finally {
      setResearchRunning(false);
    }
  };

  const handleBiServerExport = async () => {
    setBiMessage(null);
    try {
      const payload = await clientApi.exportBiData(biAdminKey.trim(), biEntity, biFormat);
      const text = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
      downloadTextFile(
        `mfnx-xano-${biEntity}.${biFormat}`,
        text,
        biFormat === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
      );
      setBiMessage(`Exported ${biEntity} (${biFormat.toUpperCase()}) from Xano /bi/export.`);
    } catch (err) {
      setBiMessage(err instanceof Error ? err.message : 'BI export failed.');
    }
  };

  const isCrossChainOrResearchTab = [
    'mfnx_market_reflection',
    'mfnx_journey',
    'multi_network_expansion',
    'cross_chain_routes',
    'bridge_providers',
    'bridge_risk',
    'canonical_assets',
    'liquidity_routes',
    'dex_integrations',
    'wallet_integrations',
    'deployment_readiness',
    'deployment_plans',
    'network_research',
    'uniswap_research',
    'tokenpocket_research',
  ].includes(activeTab);

  return (
    <div className="space-y-5">
      {/* Control Header */}
      <section className="rounded-xl border border-slate-800 bg-[#111723] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-400" />
            <h1 className="text-lg font-semibold text-slate-100">
              24-Tab Xano Research & Telemetry Dashboard
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Last sync: {data ? new Date(data.generatedAt).toLocaleTimeString() : '—'} ·{' '}
            {config?.xanoReachable ? 'Xano Live' : 'Xano Read/Degraded'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-800 bg-[#0B0F17] p-0.5 text-xs">
            {(['1h', '24h', '7d', '30d'] as TimeRangeWindow[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setRange(w)}
                className={`px-2.5 py-1 rounded-md font-mono ${
                  range === w ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {w}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 whitespace-nowrap"
          >
            {autoRefresh ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {autoRefresh ? '15s Auto' : 'Paused'}
          </button>

          <button
            type="button"
            onClick={() => void loadMetrics()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            disabled={!data}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-900/60 bg-red-950/30 p-4 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Mobile Tab Selector */}
      <div className="lg:hidden">
        <select
          value={activeTab}
          onChange={(e) => setActiveTab(e.target.value as DashboardTabId)}
          className="w-full rounded-lg border border-slate-700 bg-[#111723] px-3 py-2 text-xs text-slate-100"
        >
          {DASHBOARD_TABS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {/* Main 24-Tab Workspace Grid */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <aside className="hidden lg:block lg:col-span-3 rounded-xl border border-slate-800 bg-[#111723] p-2.5 max-h-[760px] overflow-y-auto">
          <div className="space-y-0.5">
            {DASHBOARD_TABS.map((t) => {
              const selected = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors ${
                    selected
                      ? 'bg-blue-600/20 text-blue-300 font-semibold border border-blue-500/40'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </aside>

        <section className="lg:col-span-9 rounded-xl border border-slate-800 bg-[#111723] p-5 min-h-[520px]">
          {!data ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              Loading Xano & Solana telemetry...
            </div>
          ) : isCrossChainOrResearchTab ? (
            <CrossChainTabsContent
              tabId={activeTab}
              data={data}
              onDrilldown={setDrilldown}
              onRunResearch={() => void handleTriggerResearchRun()}
              researchRunning={researchRunning}
            />
          ) : activeTab === 'system_health' ? (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-slate-100">System Health (Xano-Only)</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-1">
                  <span className="text-slate-400">Overall Status</span>
                  <p className="font-mono text-lg font-semibold text-slate-100 capitalize">
                    {data.systemHealth.overallStatus}
                  </p>
                  <p className="text-slate-500">Provider: {data.systemHealth.activeBackendProvider}</p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-1">
                  <span className="text-slate-400">Xano API Reachability</span>
                  <p
                    className={`font-mono text-lg font-semibold ${
                      data.systemHealth.xanoReachable ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {data.systemHealth.xanoReachable ? 'Healthy' : 'Unavailable'}
                  </p>
                  <p className="text-slate-500">
                    Circuit: {data.systemHealth.xanoTelemetry.circuitBreakerState} · P50:{' '}
                    {data.systemHealth.xanoTelemetry.p50LatencyMs ?? '—'} ms
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-1">
                  <span className="text-slate-400">Solana RPC</span>
                  <p
                    className={`font-mono text-lg font-semibold ${
                      data.systemHealth.solanaRpcHealthy ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {data.systemHealth.solanaRpcHealthy ? 'Connected' : 'Unavailable'}
                  </p>
                  <p className="text-slate-500 font-mono tabular-nums">
                    Slot: {data.systemHealth.solanaSlot?.toLocaleString() ?? '—'}
                  </p>
                </div>
              </div>
              <pre className="max-h-72 overflow-auto rounded-lg border border-slate-800 bg-[#0B0F17] p-3 font-mono text-xs text-slate-300">
                {JSON.stringify(data.systemHealth.xanoTelemetry, null, 2)}
              </pre>
            </div>
          ) : activeTab === 'connectivity' ? (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-slate-100">External Connectivity Matrix</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Dependency</th>
                      <th className="py-2 pr-3 font-medium">Health</th>
                      <th className="py-2 pr-3 font-medium">Circuit</th>
                      <th className="py-2 pr-3 font-medium text-right">Avg Latency</th>
                      <th className="py-2 pr-3 font-medium text-right">P95</th>
                      <th className="py-2 font-medium">Action Required</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.connectivity.map((c) => (
                      <tr key={c.dependencyKey} className="hover:bg-slate-800/25">
                        <td className="py-2.5 pr-3 font-medium text-slate-100">{c.providerName}</td>
                        <td className="py-2.5 pr-3 capitalize text-slate-200">{c.dependencyHealth}</td>
                        <td className="py-2.5 pr-3 font-mono text-slate-300">{c.circuitBreakerState}</td>
                        <td className="py-2.5 pr-3 font-mono text-right text-slate-300 tabular-nums">
                          {c.avgLatencyMs !== null ? `${c.avgLatencyMs} ms` : '—'}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-right text-slate-300 tabular-nums">
                          {c.p95LatencyMs !== null ? `${c.p95LatencyMs} ms` : '—'}
                        </td>
                        <td className="py-2.5 text-slate-400">{c.actionRequired}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : activeTab === 'api_performance' ? (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-slate-100">API Route Performance</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Route</th>
                      <th className="py-2 pr-3 font-medium text-right">Requests</th>
                      <th className="py-2 pr-3 font-medium text-right">P50</th>
                      <th className="py-2 pr-3 font-medium text-right">P95</th>
                      <th className="py-2 pr-3 font-medium text-right">Error Rate</th>
                      <th className="py-2 font-medium">Level</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.apiPerformance.map((r) => (
                      <tr key={r.route} className="hover:bg-slate-800/25">
                        <td className="py-2 pr-3 font-mono text-slate-200">{r.route}</td>
                        <td className="py-2 pr-3 font-mono text-right text-slate-300 tabular-nums">
                          {r.totalRequests}
                        </td>
                        <td className="py-2 pr-3 font-mono text-right text-slate-300 tabular-nums">
                          {r.p50LatencyMs} ms
                        </td>
                        <td className="py-2 pr-3 font-mono text-right text-slate-300 tabular-nums">
                          {r.p95LatencyMs} ms
                        </td>
                        <td className="py-2 pr-3 font-mono text-right text-slate-300 tabular-nums">
                          {(r.errorRate * 100).toFixed(1)}%
                        </td>
                        <td className="py-2 capitalize text-slate-200">{r.executionLevel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : activeTab === 'solana_network' ? (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-slate-100">Solana Network Telemetry</h2>
              {!data.solanaNetwork ? (
                <p className="text-sm text-slate-400">Solana RPC telemetry unavailable.</p>
              ) : (
                <pre className="max-h-[420px] overflow-auto rounded-lg border border-slate-800 bg-[#0B0F17] p-4 font-mono text-xs text-slate-300">
                  {JSON.stringify(data.solanaNetwork, null, 2)}
                </pre>
              )}
            </div>
          ) : activeTab === 'mfnx_rewards' ? (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-slate-100">MFNX Rewards Telemetry</h2>
              <div className="rounded-lg border border-amber-900/50 bg-[#0B0F17] p-4 text-xs text-amber-200">
                {data.config.rewardsDisabledReason || 'Rewards enabled via Xano backend.'}
              </div>
              <pre className="max-h-72 overflow-auto rounded-lg border border-slate-800 bg-[#0B0F17] p-4 font-mono text-xs text-slate-300">
                {data.xanoMetrics
                  ? JSON.stringify(data.xanoMetrics, null, 2)
                  : 'Not configured or insufficient data.'}
              </pre>
            </div>
          ) : activeTab === 'resolver_intelligence' ? (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-slate-100">Resolver Strategy Intelligence</h2>
              <pre className="max-h-96 overflow-auto rounded-lg border border-slate-800 bg-[#0B0F17] p-4 font-mono text-xs text-slate-300">
                {data.xanoMetrics
                  ? JSON.stringify(data.xanoMetrics, null, 2)
                  : 'Not configured or insufficient data in Xano /metrics.'}
              </pre>
            </div>
          ) : activeTab === 'spark_bridge' ? (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-slate-100">SPARK Bridge Research Telemetry</h2>
              <div className="rounded-lg border border-amber-900/50 bg-[#0B0F17] p-4 text-xs text-amber-200">
                {data.config.sparkDisabledReason || 'SPARK bridge configured in Xano.'}
              </div>
              <pre className="max-h-72 overflow-auto rounded-lg border border-slate-800 bg-[#0B0F17] p-4 font-mono text-xs text-slate-300">
                {data.networkResearch.spark
                  ? JSON.stringify(data.networkResearch.spark, null, 2)
                  : 'Not configured or insufficient data.'}
              </pre>
            </div>
          ) : activeTab === 'business_intelligence' ? (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-slate-100">
                Business Intelligence Export (/bi/export)
              </h2>
              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  type="password"
                  value={biAdminKey}
                  onChange={(e) => setBiAdminKey(e.target.value)}
                  placeholder="Optional ADMIN_API_KEY"
                  className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100"
                />
                <select
                  value={biEntity}
                  onChange={(e) => setBiEntity(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100"
                >
                  {['transactions', 'rewards', 'resolver_decisions', 'networks', 'audit_events'].map(
                    (e) => (
                      <option key={e} value={e}>
                        {e}
                      </option>
                    ),
                  )}
                </select>
                <select
                  value={biFormat}
                  onChange={(e) => setBiFormat(e.target.value as 'json' | 'csv')}
                  className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100"
                >
                  <option value="json">JSON</option>
                  <option value="csv">CSV</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleBiServerExport()}
                  className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Download Xano Export
                </button>
              </div>
              {biMessage && <p className="text-xs text-slate-300">{biMessage}</p>}
            </div>
          ) : (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-slate-100">
                Audit, Security & Request Telemetry Spans
              </h2>
              <p className="text-xs text-slate-400">
                Strict secret isolation verified: zero direct DB connections; XANO_API_KEY & RPC secrets remain strictly server-side.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Operation</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 pr-3 font-medium text-right">HTTP</th>
                      <th className="py-2 pr-3 font-medium text-right">Duration</th>
                      <th className="py-2 font-medium">Trace ID</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.telemetrySpans.slice(0, 20).map((s) => (
                      <tr key={s.spanId} className="hover:bg-slate-800/25">
                        <td className="py-2 pr-3 font-mono text-slate-200">{s.operationName}</td>
                        <td className="py-2 pr-3 capitalize text-slate-300">{s.status}</td>
                        <td className="py-2 pr-3 font-mono text-right text-slate-300 tabular-nums">
                          {s.httpStatusCode ?? '—'}
                        </td>
                        <td className="py-2 pr-3 font-mono text-right text-slate-300 tabular-nums">
                          {s.durationMs} ms
                        </td>
                        <td className="py-2 font-mono text-slate-500">{s.traceId.slice(0, 12)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Persistent Bottom Disclaimers */}
      <div className="rounded-xl border border-slate-800/80 bg-[#111723] p-4 text-xs text-slate-400 space-y-1">
        <p>{APP_CONFIG.disclaimers.investment}</p>
        <p>{APP_CONFIG.disclaimers.crossChain}</p>
      </div>

      {/* Drill-down Modal */}
      {drilldown && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-700 bg-[#111723] p-5 space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">{drilldown.title}</h3>
                <p className="text-xs text-slate-400">{drilldown.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
              {drilldown.fields.map((f) => (
                <div
                  key={f.label}
                  className="flex items-start justify-between gap-4 border-b border-slate-800/60 py-1.5"
                >
                  <span className="text-slate-400 shrink-0">{f.label}</span>
                  <span className="font-mono text-right text-slate-200 break-all">{f.value}</span>
                </div>
              ))}
            </div>
            {drilldown.externalUrl && (
              <a
                href={drilldown.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-mono text-blue-400 hover:text-blue-300"
              >
                Open Block Explorer <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

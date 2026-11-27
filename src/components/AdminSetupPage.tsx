import { CheckCircle2, KeyRound, Lock, RefreshCw, Server, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { XANO_BASE_URL } from '../../config/xanoConfig';
import type { PublicConfigResponse } from '../../lib/types';
import { clientApi, type HealthResponse } from '../lib/clientApi';

interface AdminSetupPageProps {
  config: PublicConfigResponse | null;
  onConfigured: () => void;
}

export function AdminSetupPage({ config, onConfigured }: AdminSetupPageProps) {
  const [adminApiKey, setAdminApiKey] = useState('');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [dbInfo, setDbInfo] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDiagnostics = useCallback(async () => {
    setLoading(true);
    try {
      const [h, d] = await Promise.all([
        clientApi.getHealth(),
        clientApi.getAdminDatabaseStatus(),
      ]);
      setHealth(h);
      setDbInfo(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load diagnostics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics]);

  const handleToggleMaintenance = async (next: boolean) => {
    if (!adminApiKey.trim()) {
      setError('Enter server ADMIN_API_KEY first.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      await clientApi.adminMaintenance(
        adminApiKey.trim(),
        next,
        next ? 'Maintenance mode enabled via private research console.' : 'Maintenance mode cleared.',
      );
      setMessage(`Maintenance mode ${next ? 'enabled' : 'disabled'} on Xano.`);
      onConfigured();
      await loadDiagnostics();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update Xano maintenance mode.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-[#111723] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-blue-400" />
              <h1 className="text-lg font-semibold text-slate-100">
                Xano Backend & Private Research Configuration
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              All persistence, verification, market reflection, and cross-chain profiles run strictly through Xano.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDiagnostics()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Diagnostics
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 text-xs">
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-1.5">
            <p className="text-slate-400">Xano API Base URL</p>
            <p className="font-mono text-slate-100 break-all">{config?.xanoBaseUrl || XANO_BASE_URL}</p>
            <p className={health?.xano.reachable ? 'text-emerald-400' : 'text-amber-400'}>
              {health?.xano.reachable
                ? `Connected (${health.xano.latencyMs} ms)`
                : health?.xano.error || 'Not yet verified'}
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-1.5">
            <p className="text-slate-400">Server Secret Status</p>
            <div className="flex items-center gap-2 text-slate-200">
              {config?.xanoApiKeyConfigured ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <XCircle className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span>XANO_API_KEY: {config?.xanoApiKeyConfigured ? 'Configured' : 'Placeholder'}</span>
            </div>
            <div className="flex items-center gap-2 text-slate-200">
              {config?.geminiConfigured ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <XCircle className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span>GEMINI_API_KEY: {config?.geminiConfigured ? 'Configured' : 'Missing'}</span>
            </div>
            <p className="text-slate-500">Keys remain strictly server-side in /config/secrets.local.ts or env.</p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-1.5">
            <p className="text-slate-400">Default Research Wallet</p>
            <p className="font-mono text-slate-100 break-all">{config?.defaultWalletAddress}</p>
            <p className="text-slate-500">
              Provider: {config?.walletProvider} · Multi-wallet: {config?.allowMultipleWalletConnections ? 'Yes' : 'Disabled'}
            </p>
          </div>
        </div>

        {/* Maintenance Controls */}
        <div className="border-t border-slate-800/80 pt-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Lock className="h-4 w-4 text-blue-400" />
            <span>Xano Maintenance Gate</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <KeyRound className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="password"
                value={adminApiKey}
                onChange={(e) => setAdminApiKey(e.target.value)}
                placeholder="Enter ADMIN_API_KEY (held in memory only)"
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] pl-9 pr-3 py-2 text-xs text-slate-100"
              />
            </div>
            <button
              type="button"
              disabled={submitting || !adminApiKey.trim()}
              onClick={() => void handleToggleMaintenance(!(config?.maintenanceMode ?? true))}
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
            >
              {config?.maintenanceMode ? 'Disable Maintenance Mode' : 'Enable Maintenance Mode'}
            </button>
          </div>

          {error && (
            <p className="rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-300">
              {error}
            </p>
          )}
          {message && (
            <p className="rounded-lg border border-emerald-900/60 bg-emerald-950/30 p-3 text-xs text-emerald-200">
              {message}
            </p>
          )}
        </div>

        {dbInfo && (
          <div className="border-t border-slate-800/80 pt-4 space-y-2">
            <p className="text-xs font-medium text-slate-300">Xano Backend Database Diagnostics (/admin/database)</p>
            <pre className="max-h-48 overflow-auto rounded-lg border border-slate-800 bg-[#0B0F17] p-3 font-mono text-xs text-slate-300">
              {JSON.stringify(dbInfo, null, 2)}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}

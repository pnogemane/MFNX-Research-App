import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import type { PublicConfigResponse } from '../../lib/types';

interface SetupNoticesProps {
  config: PublicConfigResponse | null;
  onOpenSetup: () => void;
}

export function SetupNotices({ config, onOpenSetup }: SetupNoticesProps) {
  const notices: Array<{ key: string; title: string; message: string; severity: 'error' | 'warn' }> = [];

  if (config && !config.xanoApiKeyConfigured) {
    notices.push({
      key: 'xano-key',
      title: 'Xano Server API Key Placeholder Active',
      message:
        'Set XANO_API_KEY in /config/secrets.local.ts (or server environment) so all authenticated Xano backend endpoints connect cleanly.',
      severity: 'warn',
    });
  } else if (config && !config.xanoReachable) {
    notices.push({
      key: 'xano-offline',
      title: 'Xano Backend Unreachable or Endpoint Unconfigured',
      message: `Unable to verify /config on ${config.xanoBaseUrl}. Check Xano API deployment and MFNX_API_KEY authorization.`,
      severity: 'error',
    });
  }

  if (config?.maintenanceMode) {
    notices.push({
      key: 'maintenance',
      title: 'Private Research Maintenance Gate Active',
      message:
        'Maintenance mode is enabled by default for the private research environment. MFNX reward issuance and SPARK conversion remain paused until explicitly configured and verified in Xano.',
      severity: 'warn',
    });
  }

  if (config && !config.geminiConfigured) {
    notices.push({
      key: 'gemini',
      title: 'Gemini Research Analyst Key Missing',
      message:
        'Set GEMINI_API_KEY on the server to enable the 14 read-only/decision Gemini function-calling tools.',
      severity: 'warn',
    });
  }

  return (
    <section
      aria-label="Private Research Notice"
      className="rounded-xl border border-slate-800 bg-[#111723] p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-4 w-4 text-blue-400 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-slate-100">
              {config?.researchBanner || APP_CONFIG.researchBanner}
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              Backend: Xano API Only · No direct database connections · Single research wallet mode
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenSetup}
          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
        >
          Inspect Xano Config
        </button>
      </div>

      {notices.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {notices.map((n) => (
            <div
              key={n.key}
              className="rounded-lg border border-slate-800/90 bg-[#0E131D] p-3.5 flex items-start gap-3"
            >
              <AlertTriangle
                className={`h-4 w-4 mt-0.5 shrink-0 ${
                  n.severity === 'error' ? 'text-red-400' : 'text-amber-400'
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-200">{n.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{n.message}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

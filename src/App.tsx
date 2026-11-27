import { useWallet } from '@solana/wallet-adapter-react';
import { useCallback, useEffect, useState } from 'react';
import { APP_CONFIG } from '../config/appConfig';
import type { PublicConfigResponse } from '../lib/types';
import { AdminSetupPage } from './components/AdminSetupPage';
import { GeminiResearchPanel } from './components/GeminiResearchPanel';
import { MetricsDashboard } from './components/MetricsDashboard';
import { OverviewConsole } from './components/OverviewConsole';
import { SetupNotices } from './components/SetupNotices';
import { SparkBridgePanel } from './components/SparkBridgePanel';
import { type ActiveTab, TopNav } from './components/TopNav';
import { WalletContextProvider } from './components/WalletContextProvider';
import { clientApi } from './lib/clientApi';

function getInitialTab(): ActiveTab {
  if (typeof window !== 'undefined') {
    const path = window.location.pathname;
    if (path.startsWith('/admin/setup')) return 'setup';
    if (path.startsWith('/dashboard') || path.startsWith('/metrics')) return 'dashboard';
    if (path.startsWith('/bridge')) return 'bridge';
    if (path.startsWith('/gemini')) return 'gemini';
  }
  return 'overview';
}

interface AppShellProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  config: PublicConfigResponse | null;
  configError: string | null;
  onRefreshConfig: () => void;
}

function AppShell({
  activeTab,
  onSelectTab,
  config,
  configError,
  onRefreshConfig,
}: AppShellProps) {
  const { publicKey, connected } = useWallet();
  const connectedAddress = connected && publicKey ? publicKey.toBase58() : null;

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col">
      <TopNav
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        connectedAddress={connectedAddress}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {configError && (
          <div className="rounded-xl border border-red-900/60 bg-red-950/30 p-4 text-sm text-red-300">
            {configError}
          </div>
        )}

        <SetupNotices config={config} onOpenSetup={() => onSelectTab('setup')} />

        {activeTab === 'overview' && (
          <OverviewConsole config={config} onRefreshConfig={onRefreshConfig} />
        )}

        {activeTab === 'dashboard' && <MetricsDashboard config={config} />}

        {activeTab === 'bridge' && <SparkBridgePanel config={config} />}

        {activeTab === 'gemini' && <GeminiResearchPanel />}

        {activeTab === 'setup' && (
          <AdminSetupPage config={config} onConfigured={onRefreshConfig} />
        )}
      </main>

      <footer className="border-t border-slate-800/80 py-4 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>
            MFNX Traffic Relief · Private Research Environment · Xano API Backend Only
          </span>
          <span>{APP_CONFIG.disclaimers.investment}</span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(getInitialTab);
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    try {
      const data = await clientApi.getConfig();
      setConfig(data);
      setConfigError(null);
    } catch (err) {
      setConfigError(err instanceof Error ? err.message : 'Unable to reach backend /api/config.');
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    const onPopState = () => {
      setActiveTab(getInitialTab());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    const nextPath =
      tab === 'setup'
        ? '/admin/setup'
        : tab === 'dashboard'
          ? '/dashboard'
          : tab === 'bridge'
            ? '/bridge'
            : tab === 'gemini'
              ? '/gemini'
              : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  };

  const rpcEndpoint = config?.solanaRpcUrl || 'https://api.devnet.solana.com';

  return (
    <WalletContextProvider endpoint={rpcEndpoint}>
      <AppShell
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        config={config}
        configError={configError}
        onRefreshConfig={() => void loadConfig()}
      />
    </WalletContextProvider>
  );
}

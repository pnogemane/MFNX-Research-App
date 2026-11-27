import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { WALLET_CONFIG } from '../../config/walletConfig';

export type ActiveTab = 'overview' | 'dashboard' | 'bridge' | 'gemini' | 'setup';

interface TopNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  connectedAddress: string | null;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'overview', label: 'Research Console' },
  { id: 'dashboard', label: '24-Tab Intelligence' },
  { id: 'bridge', label: 'SPARK Bridge' },
  { id: 'gemini', label: 'Gemini Analyst' },
  { id: 'setup', label: 'Xano & Config' },
];

export function TopNav({ activeTab, onSelectTab, connectedAddress }: TopNavProps) {
  const isMatched = connectedAddress === WALLET_CONFIG.defaultWalletAddress;

  return (
    <header className="border-b border-slate-800/80 bg-[#0B0F17]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-6 px-4 py-3.5 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          className="text-left text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        >
          MFNX Traffic Relief
        </button>

        <nav className="hidden lg:flex items-center gap-6" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`whitespace-nowrap shrink-0 text-sm font-medium transition-colors pb-1 border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  isActive
                    ? 'border-blue-500 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <span
            className={`hidden sm:inline-block text-xs font-mono whitespace-nowrap ${
              connectedAddress
                ? isMatched
                  ? 'text-emerald-400'
                  : 'text-red-400'
                : 'text-slate-400'
            }`}
          >
            {connectedAddress
              ? isMatched
                ? 'Research Wallet Connected'
                : 'Wallet Mismatch'
              : WALLET_CONFIG.defaultWalletLabel}
          </span>
          <WalletMultiButton />
        </div>
      </div>

      {/* Compact mobile/tablet nav row */}
      <nav
        className="flex lg:hidden items-center gap-4 overflow-x-auto border-t border-slate-800/60 px-4 py-2"
        aria-label="Mobile Navigation"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`whitespace-nowrap shrink-0 text-xs font-medium py-1 border-b-2 ${
                isActive ? 'border-blue-500 text-slate-100' : 'border-transparent text-slate-400'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}

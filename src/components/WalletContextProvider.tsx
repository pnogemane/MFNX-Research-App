import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { type ReactNode, useMemo } from 'react';

interface WalletContextProviderProps {
  endpoint: string;
  children: ReactNode;
}

// Private research wallet policy: Phantom signing only, no public multi-wallet selector.
export function WalletContextProvider({ endpoint, children }: WalletContextProviderProps) {
  const wallets = useMemo(() => [new PhantomWalletAdapter()], []);

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect={false}>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

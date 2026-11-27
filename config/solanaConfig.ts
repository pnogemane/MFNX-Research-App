// Server-side Solana configuration.
// Imports SECRETS from ./secrets.local, so NEVER import this file in browser code (src/*).

import { resolveServerSecret, SECRETS } from './secrets.local';

export const DEFAULT_PUBLIC_SOLANA_RPC_URL = 'https://api.devnet.solana.com';

export function getServerSolanaRpcUrl(): string {
  const resolved = resolveServerSecret('SOLANA_RPC_URL');
  if (resolved) {
    try {
      const parsed = new URL(resolved);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return resolved;
      }
    } catch {
      // Fall back to public Solana devnet endpoint if invalid
    }
  }
  return DEFAULT_PUBLIC_SOLANA_RPC_URL;
}

export function detectSolanaCluster(
  rpcUrl: string,
): 'mainnet-beta' | 'devnet' | 'testnet' | 'custom' {
  const lower = rpcUrl.toLowerCase();
  if (lower.includes('mainnet')) return 'mainnet-beta';
  if (lower.includes('testnet')) return 'testnet';
  if (lower.includes('devnet')) return 'devnet';
  return 'custom';
}

// Returns a browser-safe public cluster RPC URL without leaking private RPC API keys.
export function getPublicSafeSolanaRpcUrl(): string {
  const explicitPublic = process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim();
  if (explicitPublic) {
    try {
      const parsed = new URL(explicitPublic);
      if (!parsed.searchParams.has('api-key') && !parsed.searchParams.has('key')) {
        return explicitPublic;
      }
    } catch {
      // ignore invalid public URL
    }
  }

  const serverUrl = getServerSolanaRpcUrl();
  const cluster = detectSolanaCluster(serverUrl);
  if (cluster === 'mainnet-beta') return 'https://api.mainnet-beta.solana.com';
  if (cluster === 'testnet') return 'https://api.testnet.solana.com';
  return DEFAULT_PUBLIC_SOLANA_RPC_URL;
}

export const SOLANA_CONFIG = {
  rpcUrlPlaceholder: SECRETS.SOLANA_RPC_URL,
  defaultPublicRpcUrl: DEFAULT_PUBLIC_SOLANA_RPC_URL,
  commitment: 'confirmed' as const,
} as const;

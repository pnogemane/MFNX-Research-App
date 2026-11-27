export type ReadinessLevel =
  | 'not_ready'
  | 'partially_ready'
  | 'ready_for_testing'
  | 'ready_for_limited_launch'
  | 'ready_for_production';

export type CanonicalChainId =
  | 'solana'
  | 'ethereum'
  | 'bsc'
  | 'bitcoin'
  | 'gnosis'
  | 'arbitrum'
  | 'lisk'
  | 'tron'
  | 'polygon'
  | 'optimism'
  | 'avalanche';

export type ArchitectureFamily = 'SVM' | 'EVM' | 'UTXO' | 'TVM';

export interface CanonicalBlockchainMetadata {
  chainId: CanonicalChainId;
  displayName: string;
  architecture: ArchitectureFamily;
  evmChainId: number | null;
  nativeGasToken: string;
  tokenStandard: string;
  isMfnxHomeChain: boolean;
  explorerBaseUrl: string;
  explorerTxTemplate: string;
  uniswapSupported: boolean;
  tokenPocketSupported: boolean;
  typicalFinalityNote: string;
  researchFocus: string;
}

export const CANONICAL_BLOCKCHAINS: Record<CanonicalChainId, CanonicalBlockchainMetadata> = {
  solana: {
    chainId: 'solana',
    displayName: 'Solana',
    architecture: 'SVM',
    evmChainId: null,
    nativeGasToken: 'SOL',
    tokenStandard: 'SPL Token / Token-2022',
    isMfnxHomeChain: true,
    explorerBaseUrl: 'https://solscan.io',
    explorerTxTemplate: 'https://solscan.io/tx/{tx}',
    uniswapSupported: false,
    tokenPocketSupported: true,
    typicalFinalityNote: '~400ms slot confirmation, fee markets via ComputeBudget priority fees',
    researchFocus: 'Canonical home chain for MFNX SPL mint, congestion relief, and settlement',
  },
  ethereum: {
    chainId: 'ethereum',
    displayName: 'Ethereum',
    architecture: 'EVM',
    evmChainId: 1,
    nativeGasToken: 'ETH',
    tokenStandard: 'ERC-20',
    isMfnxHomeChain: false,
    explorerBaseUrl: 'https://etherscan.io',
    explorerTxTemplate: 'https://etherscan.io/tx/{tx}',
    uniswapSupported: true,
    tokenPocketSupported: true,
    typicalFinalityNote: '~12s slot, ~13m finality (Casper FFG); high L1 settlement security',
    researchFocus: 'Canonical EVM settlement, deep Uniswap v3/v4 liquidity, institutional custody',
  },
  bsc: {
    chainId: 'bsc',
    displayName: 'BNB Smart Chain',
    architecture: 'EVM',
    evmChainId: 56,
    nativeGasToken: 'BNB',
    tokenStandard: 'BEP-20 / ERC-20',
    isMfnxHomeChain: false,
    explorerBaseUrl: 'https://bscscan.com',
    explorerTxTemplate: 'https://bscscan.com/tx/{tx}',
    uniswapSupported: true,
    tokenPocketSupported: true,
    typicalFinalityNote: '~3s block time; PoSA validator consensus',
    researchFocus: 'High-retail EVM throughput, Uniswap v3 deployment, TokenPocket core ecosystem',
  },
  bitcoin: {
    chainId: 'bitcoin',
    displayName: 'Bitcoin',
    architecture: 'UTXO',
    evmChainId: null,
    nativeGasToken: 'BTC',
    tokenStandard: 'UTXO / Runes / Wrapped BTC bridges',
    isMfnxHomeChain: false,
    explorerBaseUrl: 'https://mempool.space',
    explorerTxTemplate: 'https://mempool.space/tx/{tx}',
    uniswapSupported: false,
    tokenPocketSupported: true,
    typicalFinalityNote: '~10m block interval, probabilistic finality (~6 blocks)',
    researchFocus: 'Non-EVM settlement anchor and wrapped BTC / cross-chain collateral research only',
  },
  gnosis: {
    chainId: 'gnosis',
    displayName: 'Gnosis Chain',
    architecture: 'EVM',
    evmChainId: 100,
    nativeGasToken: 'xDAI',
    tokenStandard: 'ERC-20',
    isMfnxHomeChain: false,
    explorerBaseUrl: 'https://gnosisscan.io',
    explorerTxTemplate: 'https://gnosisscan.io/tx/{tx}',
    uniswapSupported: false,
    tokenPocketSupported: true,
    typicalFinalityNote: '~5s block time; decentralized validator set with stablecoin gas',
    researchFocus: 'Low-cost predictable fee EVM chain with strong bridge primitives (Hashi/Gnosis)',
  },
  arbitrum: {
    chainId: 'arbitrum',
    displayName: 'Arbitrum One',
    architecture: 'EVM',
    evmChainId: 42161,
    nativeGasToken: 'ETH',
    tokenStandard: 'ERC-20',
    isMfnxHomeChain: false,
    explorerBaseUrl: 'https://arbiscan.io',
    explorerTxTemplate: 'https://arbiscan.io/tx/{tx}',
    uniswapSupported: true,
    tokenPocketSupported: true,
    typicalFinalityNote: '~250ms sequencer pre-confirmation; L1 challenge-period finality',
    researchFocus: 'Primary Ethereum L2 DEX liquidity venue with native Uniswap v3/v4 routing',
  },
  lisk: {
    chainId: 'lisk',
    displayName: 'Lisk',
    architecture: 'EVM',
    evmChainId: 1135,
    nativeGasToken: 'ETH',
    tokenStandard: 'ERC-20',
    isMfnxHomeChain: false,
    explorerBaseUrl: 'https://blockscout.lisk.com',
    explorerTxTemplate: 'https://blockscout.lisk.com/tx/{tx}',
    uniswapSupported: false,
    tokenPocketSupported: false,
    typicalFinalityNote: 'OP Stack Superchain L2 (~2s block time)',
    researchFocus: 'OP Stack EVM L2 interoperability and emerging market payment corridors',
  },
  tron: {
    chainId: 'tron',
    displayName: 'TRON',
    architecture: 'TVM',
    evmChainId: null,
    nativeGasToken: 'TRX',
    tokenStandard: 'TRC-20',
    isMfnxHomeChain: false,
    explorerBaseUrl: 'https://tronscan.org',
    explorerTxTemplate: 'https://tronscan.org/#/transaction/{tx}',
    uniswapSupported: false,
    tokenPocketSupported: true,
    typicalFinalityNote: '~3s block time, DPoS consensus; bandwidth/energy resource model',
    researchFocus: 'TVM stablecoin settlement rails; requires non-EVM contract verification',
  },
  polygon: {
    chainId: 'polygon',
    displayName: 'Polygon PoS',
    architecture: 'EVM',
    evmChainId: 137,
    nativeGasToken: 'POL',
    tokenStandard: 'ERC-20',
    isMfnxHomeChain: false,
    explorerBaseUrl: 'https://polygonscan.com',
    explorerTxTemplate: 'https://polygonscan.com/tx/{tx}',
    uniswapSupported: true,
    tokenPocketSupported: true,
    typicalFinalityNote: '~2s block time; PoS checkpoints anchored to Ethereum',
    researchFocus: 'Broad consumer EVM distribution, Uniswap liquidity, multi-bridge support',
  },
  optimism: {
    chainId: 'optimism',
    displayName: 'OP Mainnet (Optimism)',
    architecture: 'EVM',
    evmChainId: 10,
    nativeGasToken: 'ETH',
    tokenStandard: 'ERC-20',
    isMfnxHomeChain: false,
    explorerBaseUrl: 'https://optimistic.etherscan.io',
    explorerTxTemplate: 'https://optimistic.etherscan.io/tx/{tx}',
    uniswapSupported: true,
    tokenPocketSupported: true,
    typicalFinalityNote: 'OP Stack (~2s block time); Superchain canonical bridge architecture',
    researchFocus: 'Superchain standard bridge research and Uniswap DEX liquidity integration',
  },
  avalanche: {
    chainId: 'avalanche',
    displayName: 'Avalanche C-Chain',
    architecture: 'EVM',
    evmChainId: 43114,
    nativeGasToken: 'AVAX',
    tokenStandard: 'ERC-20',
    isMfnxHomeChain: false,
    explorerBaseUrl: 'https://snowtrace.io',
    explorerTxTemplate: 'https://snowtrace.io/tx/{tx}',
    uniswapSupported: true,
    tokenPocketSupported: true,
    typicalFinalityNote: '~1-2s Snowman sub-second probabilistic-to-finality settlement',
    researchFocus: 'Fast-finality EVM execution with Uniswap v3 and Wormhole/LayerZero routes',
  },
};

export const CANONICAL_CHAIN_IDS = Object.keys(CANONICAL_BLOCKCHAINS) as CanonicalChainId[];

export interface NonBlockchainProtocolProfile {
  id: 'uniswap' | 'tokenpocket';
  displayName: string;
  classification: 'dex_liquidity_protocol' | 'multi_chain_wallet_provider';
  isBlockchain: false;
  classificationNote: string;
  supportedCanonicalChains: CanonicalChainId[];
  officialWebsite: string;
  researchScope: string[];
}

// Explicit boundary: Uniswap and TokenPocket are NEVER classified as blockchains.
export const NON_BLOCKCHAIN_PROTOCOLS: Record<'uniswap' | 'tokenpocket', NonBlockchainProtocolProfile> = {
  uniswap: {
    id: 'uniswap',
    displayName: 'Uniswap Protocol',
    classification: 'dex_liquidity_protocol',
    isBlockchain: false,
    classificationNote:
      'Uniswap is a decentralized exchange and automated market maker (DEX/liquidity protocol), NOT a blockchain network.',
    supportedCanonicalChains: ['ethereum', 'arbitrum', 'optimism', 'polygon', 'bsc', 'avalanche'],
    officialWebsite: 'https://app.uniswap.org',
    researchScope: [
      'DEX pool & concentrated liquidity architecture (v3 / v4)',
      'EVM chain coverage (Ethereum, Arbitrum, Optimism, Polygon, BSC, Avalanche)',
      'Cross-chain canonical token wrapping requirements before LP creation',
      'Slippage, MEV / sandwich risk, and fee-tier selection (0.05% / 0.30% / 1.00%)',
      'Pool liquidity & routing verification gates prior to any testnet/launch',
    ],
  },
  tokenpocket: {
    id: 'tokenpocket',
    displayName: 'TokenPocket',
    classification: 'multi_chain_wallet_provider',
    isBlockchain: false,
    classificationNote:
      'TokenPocket is a non-custodial multi-chain wallet provider, NOT a blockchain network.',
    supportedCanonicalChains: [
      'solana',
      'ethereum',
      'bsc',
      'bitcoin',
      'gnosis',
      'arbitrum',
      'tron',
      'polygon',
      'optimism',
      'avalanche',
    ],
    officialWebsite: 'https://www.tokenpocket.pro',
    researchScope: [
      'Multi-chain wallet signing compatibility (Solana SPL, EVM EIP-155, TRON TVM, Bitcoin UTXO)',
      'WalletConnect v2 & dApp browser deep-linking behavior',
      'Custom SPL / ERC-20 / BEP-20 token metadata recognition',
      'Transaction simulation & phishing/domain-spoofing security guardrails',
      'Read-only research compatibility vs active Phantom research signing workflow',
    ],
  },
};

export const READINESS_LEVEL_LABELS: Record<ReadinessLevel, string> = {
  not_ready: 'Not Ready',
  partially_ready: 'Partially Ready',
  ready_for_testing: 'Ready for Testing',
  ready_for_limited_launch: 'Ready for Limited Launch',
  ready_for_production: 'Ready for Production',
};

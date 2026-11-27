import type { APP_CONFIG } from '../config/appConfig';
import type { FEATURE_FLAGS } from '../config/featureFlags';
import type { CanonicalChainId, ReadinessLevel } from '../config/networkRegistry';

export type UrgencyTier = 'standard' | 'fast' | 'urgent';
export type CongestionLevel = 'low' | 'moderate' | 'high' | 'extreme';

export interface TransactionDoc {
  id?: string;
  signature: string;
  wallet_address: string;
  urgency_tier: UrgencyTier;
  resolver_decision_id: string | null;
  resolver_strategy_id: string;
  resolver_confidence: number;
  compute_unit_limit: number;
  priority_fee_micro_lamports: number;
  status: 'pending' | 'confirmed' | 'failed' | 'expired';
  slot: number | null;
  block_time: number | null;
  fee_paid_lamports: number | null;
  confirmation_time_ms?: number | null;
  error_message: string | null;
  reward_status: 'none' | 'processing' | 'rewarded' | 'failed' | 'blocked';
  created_at: string;
  updated_at?: string;
}

export interface RewardDoc {
  id?: string;
  wallet_address: string;
  eligible_transaction_signature: string;
  reward_signature: string | null;
  mfnx_amount: number;
  status: 'pending' | 'transferred' | 'failed' | 'blocked';
  reward_pool_balance_before: number | null;
  reward_pool_balance_after: number | null;
  error_message: string | null;
  created_at: string;
  transferred_at: string | null;
}

export interface BridgeConversionDoc {
  id: string;
  user_solana_wallet: string;
  user_bittensor_wallet: string;
  spark_amount: number;
  bridge_transaction_id: string | null;
  bridge_status: 'awaiting_approval' | 'bridging' | 'arrived' | 'failed' | 'expired' | 'refunded';
  bridged_asset_mint: string | null;
  bridged_asset_amount: number | null;
  swap_signature: string | null;
  swap_status: 'not_started' | 'pending' | 'confirmed' | 'failed';
  mfnx_amount_received: number | null;
  mfnx_mint: string | null;
  route: string;
  fees?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface PublicConfigResponse {
  appName: string;
  environment: typeof APP_CONFIG.environment;
  activeBackendProvider: 'xano';
  xanoBaseUrl: string;
  xanoApiKeyConfigured: boolean;
  xanoReachable: boolean;
  appUrl: string;
  solanaRpcUrl: string;
  cluster: 'mainnet-beta' | 'devnet' | 'testnet' | 'custom';
  researchBanner: string;
  defaultWalletAddress: string;
  defaultWalletLabel: string;
  walletProvider: 'phantom';
  allowMultipleWalletConnections: boolean;
  geminiConfigured: boolean;
  mfnxMint: string | null;
  mfnxConfigured: boolean;
  rewardWalletPublicKey: string | null;
  rewardWalletConfigured: boolean;
  rewardsEnabled: boolean;
  rewardsDisabledReason: string | null;
  maintenanceMode: boolean;
  dailyMfnxRewardCap: number | null;
  perUserLifetimeMfnxCap: number | null;
  mfnxRewardPerEligibleTransaction: number | null;
  minimumRewardPoolMfnxBalance: number | null;
  sparkConversionEnabled: boolean;
  sparkDisabledReason: string | null;
  sparkConfig: {
    tokenAddress: string | null;
    tokenChain: string | null;
    bridgeProvider: string | null;
    bridgeContractAddress: string | null;
    swapDexProvider: string | null;
  };
  featureFlags: typeof FEATURE_FLAGS;
  disclaimers: typeof APP_CONFIG.disclaimers;
}

export interface ReadinessComponentStatus {
  score: number;
  status: string;
  verified: boolean;
  details: string;
}

export interface CrossChainReadinessPayload {
  crossChainReadiness: {
    score: number;
    level: ReadinessLevel;
    components: {
      canonicalAssetSpec: ReadinessComponentStatus;
      bridgeVerification: ReadinessComponentStatus;
      liquidityAvailability: ReadinessComponentStatus;
      dexIntegration: ReadinessComponentStatus;
      walletSupport: ReadinessComponentStatus;
      securityAudit: ReadinessComponentStatus;
      monitoringAndAlerts: ReadinessComponentStatus;
      operationalRunbook: ReadinessComponentStatus;
    };
    missingRequirements: string[];
    risks: string[];
    confidence: 'low' | 'medium' | 'high';
    disclaimer: string;
  };
}

export interface NetworkExpansionProfile {
  chainId: CanonicalChainId;
  displayName: string;
  architecture: 'SVM' | 'EVM' | 'UTXO' | 'TVM';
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
  readinessLevel: ReadinessLevel;
  readinessScore: number;
  deploymentConfigured: boolean;
  canonicalWrappedMintOrAddress: string | null;
  verifiedBridgeSupport: string[];
  estimatedLiquidityUsd: number | null;
  blockers: string[];
  xanoSourceAvailable: boolean;
  statusNote: string;
}

export interface StrategyPerformanceMetrics {
  strategyId: string;
  strategyName: string;
  totalDecisions: number;
  totalOutcomes: number;
  successCount: number;
  failureCount: number;
  timeoutCount: number;
  successRate: number | null;
  avgConfirmationTimeMs: number | null;
  avgPriorityFeeMicroLamports: number | null;
  fallbackRate: number | null;
  avgUserRating: number | null;
}

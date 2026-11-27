import { APP_CONFIG } from '../config/appConfig';
import { FEATURE_FLAGS } from '../config/featureFlags';
import { resolveServerSecret } from '../config/secrets.local';
import {
  detectSolanaCluster,
  getPublicSafeSolanaRpcUrl,
  getServerSolanaRpcUrl,
} from '../config/solanaConfig';
import { WALLET_CONFIG } from '../config/walletConfig';
import { XANO_BASE_URL } from '../config/xanoConfig';
import type { PublicConfigResponse } from './types';

export function getAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    'http://localhost:3000'
  );
}

export function getSolanaRpcUrl(): string {
  return getServerSolanaRpcUrl();
}

export function getPublicSolanaRpcUrl(): string {
  return getPublicSafeSolanaRpcUrl();
}

export function detectCluster(rpcUrl: string): 'mainnet-beta' | 'devnet' | 'testnet' | 'custom' {
  return detectSolanaCluster(rpcUrl);
}

export function isXanoApiKeyConfigured(): boolean {
  return Boolean(resolveServerSecret('XANO_API_KEY'));
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function buildBasePublicConfig(xanoConfigPayload?: Record<string, unknown> | null): PublicConfigResponse {
  const publicRpcUrl = getPublicSolanaRpcUrl();
  const cluster = detectSolanaCluster(getServerSolanaRpcUrl());

  const remoteMaintenance =
    typeof xanoConfigPayload?.maintenanceMode === 'boolean'
      ? xanoConfigPayload.maintenanceMode
      : typeof xanoConfigPayload?.maintenance_mode === 'boolean'
        ? xanoConfigPayload.maintenance_mode
        : APP_CONFIG.maintenanceMode;

  const mfnxMint =
    (typeof xanoConfigPayload?.mfnxMint === 'string' && xanoConfigPayload.mfnxMint) ||
    (typeof xanoConfigPayload?.mfnx_mint === 'string' && xanoConfigPayload.mfnx_mint) ||
    null;

  const rewardWalletPublicKey =
    (typeof xanoConfigPayload?.rewardWalletPublicKey === 'string' && xanoConfigPayload.rewardWalletPublicKey) ||
    (typeof xanoConfigPayload?.reward_wallet_public_key === 'string' && xanoConfigPayload.reward_wallet_public_key) ||
    null;

  const rewardsConfiguredOnXano = Boolean(
    xanoConfigPayload?.rewardsEnabled === true ||
      xanoConfigPayload?.rewards_enabled === true ||
      (mfnxMint && rewardWalletPublicKey && xanoConfigPayload?.rewardWalletConfigured === true),
  );

  const sparkConfiguredOnXano = Boolean(
    xanoConfigPayload?.sparkConversionEnabled === true ||
      xanoConfigPayload?.spark_conversion_enabled === true,
  );

  const rewardsDisabledReason = rewardsConfiguredOnXano
    ? remoteMaintenance
      ? 'MFNX rewards are temporarily paused while maintenance mode is active.'
      : null
    : 'MFNX rewards are disabled until Xano backend reward mint, pool wallet, and eligibility configuration are verified.';

  const sparkDisabledReason = sparkConfiguredOnXano
    ? null
    : 'SPARK-to-MFNX conversion is disabled until Xano backend verifies a non-custodial bridge and liquidity route.';

  return {
    appName: APP_CONFIG.appName,
    environment: APP_CONFIG.environment,
    activeBackendProvider: APP_CONFIG.activeBackendProvider,
    xanoBaseUrl: XANO_BASE_URL,
    xanoApiKeyConfigured: isXanoApiKeyConfigured(),
    xanoReachable: Boolean(xanoConfigPayload),
    appUrl: getAppUrl(),
    solanaRpcUrl: publicRpcUrl,
    cluster,
    researchBanner: APP_CONFIG.researchBanner,
    defaultWalletAddress: WALLET_CONFIG.defaultWalletAddress,
    defaultWalletLabel: WALLET_CONFIG.defaultWalletLabel,
    walletProvider: WALLET_CONFIG.walletProvider,
    allowMultipleWalletConnections: WALLET_CONFIG.allowMultipleWalletConnections,
    geminiConfigured: isGeminiConfigured(),
    mfnxMint,
    mfnxConfigured: Boolean(mfnxMint),
    rewardWalletPublicKey,
    rewardWalletConfigured: Boolean(rewardWalletPublicKey && rewardsConfiguredOnXano),
    rewardsEnabled: FEATURE_FLAGS.rewardsEnabled || (rewardsConfiguredOnXano && !remoteMaintenance),
    rewardsDisabledReason,
    maintenanceMode: remoteMaintenance,
    dailyMfnxRewardCap:
      typeof xanoConfigPayload?.dailyMfnxRewardCap === 'number'
        ? xanoConfigPayload.dailyMfnxRewardCap
        : typeof xanoConfigPayload?.daily_mfnx_reward_cap === 'number'
          ? xanoConfigPayload.daily_mfnx_reward_cap
          : null,
    perUserLifetimeMfnxCap:
      typeof xanoConfigPayload?.perUserLifetimeMfnxCap === 'number'
        ? xanoConfigPayload.perUserLifetimeMfnxCap
        : typeof xanoConfigPayload?.per_user_lifetime_mfnx_cap === 'number'
          ? xanoConfigPayload.per_user_lifetime_mfnx_cap
          : null,
    mfnxRewardPerEligibleTransaction:
      typeof xanoConfigPayload?.mfnxRewardPerEligibleTransaction === 'number'
        ? xanoConfigPayload.mfnxRewardPerEligibleTransaction
        : typeof xanoConfigPayload?.mfnx_reward_per_eligible_transaction === 'number'
          ? xanoConfigPayload.mfnx_reward_per_eligible_transaction
          : null,
    minimumRewardPoolMfnxBalance:
      typeof xanoConfigPayload?.minimumRewardPoolMfnxBalance === 'number'
        ? xanoConfigPayload.minimumRewardPoolMfnxBalance
        : typeof xanoConfigPayload?.minimum_reward_pool_mfnx_balance === 'number'
          ? xanoConfigPayload.minimum_reward_pool_mfnx_balance
          : null,
    sparkConversionEnabled: FEATURE_FLAGS.sparkBridgeEnabled || sparkConfiguredOnXano,
    sparkDisabledReason,
    sparkConfig: {
      tokenAddress:
        typeof xanoConfigPayload?.sparkTokenAddress === 'string'
          ? xanoConfigPayload.sparkTokenAddress
          : null,
      tokenChain:
        typeof xanoConfigPayload?.sparkTokenChain === 'string'
          ? xanoConfigPayload.sparkTokenChain
          : null,
      bridgeProvider:
        typeof xanoConfigPayload?.sparkBridgeProvider === 'string'
          ? xanoConfigPayload.sparkBridgeProvider
          : null,
      bridgeContractAddress:
        typeof xanoConfigPayload?.sparkBridgeContractAddress === 'string'
          ? xanoConfigPayload.sparkBridgeContractAddress
          : null,
      swapDexProvider:
        typeof xanoConfigPayload?.mfnxSwapDexProvider === 'string'
          ? xanoConfigPayload.mfnxSwapDexProvider
          : null,
    },
    featureFlags: FEATURE_FLAGS,
    disclaimers: APP_CONFIG.disclaimers,
  };
}

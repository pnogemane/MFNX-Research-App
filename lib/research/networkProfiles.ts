import {
  CANONICAL_BLOCKCHAINS,
  CANONICAL_CHAIN_IDS,
  type CanonicalChainId,
  NON_BLOCKCHAIN_PROTOCOLS,
  type ReadinessLevel,
} from '../../config/networkRegistry';
import type { NetworkExpansionProfile } from '../types';

export function buildMergedNetworkProfiles(
  xanoNetworksPayload?: unknown,
): NetworkExpansionProfile[] {
  const remoteList: Array<Record<string, unknown>> = Array.isArray(xanoNetworksPayload)
    ? (xanoNetworksPayload as Array<Record<string, unknown>>)
    : xanoNetworksPayload &&
        typeof xanoNetworksPayload === 'object' &&
        Array.isArray((xanoNetworksPayload as { networks?: unknown[] }).networks)
      ? ((xanoNetworksPayload as { networks: unknown[] }).networks as Array<Record<string, unknown>>)
      : [];

  const byChain = new Map<string, Record<string, unknown>>();
  for (const item of remoteList) {
    const id =
      typeof item.chainId === 'string'
        ? item.chainId.toLowerCase()
        : typeof item.chain_id === 'string'
          ? item.chain_id.toLowerCase()
          : '';
    if (id) {
      byChain.set(id, item);
    }
  }

  return CANONICAL_CHAIN_IDS.map((chainId) => mergeSingleNetworkProfile(chainId, byChain.get(chainId)));
}

export function mergeSingleNetworkProfile(
  chainId: CanonicalChainId,
  remote?: Record<string, unknown> | null,
): NetworkExpansionProfile {
  const canonical = CANONICAL_BLOCKCHAINS[chainId];
  const hasRemote = Boolean(remote && typeof remote === 'object');

  const readinessLevelRaw =
    typeof remote?.readinessLevel === 'string'
      ? remote.readinessLevel
      : typeof remote?.readiness_level === 'string'
        ? remote.readiness_level
        : null;

  const validLevels: ReadinessLevel[] = [
    'not_ready',
    'partially_ready',
    'ready_for_testing',
    'ready_for_limited_launch',
    'ready_for_production',
  ];

  const readinessLevel: ReadinessLevel =
    readinessLevelRaw && validLevels.includes(readinessLevelRaw as ReadinessLevel)
      ? (readinessLevelRaw as ReadinessLevel)
      : canonical.isMfnxHomeChain
        ? 'ready_for_testing'
        : 'not_ready';

  const readinessScore =
    typeof remote?.readinessScore === 'number'
      ? remote.readinessScore
      : typeof remote?.readiness_score === 'number'
        ? remote.readiness_score
        : canonical.isMfnxHomeChain
          ? 70
          : 0;

  const deploymentConfigured = Boolean(
    remote?.deploymentConfigured === true || remote?.deployment_configured === true,
  );

  const canonicalWrappedMintOrAddress =
    typeof remote?.canonicalAddress === 'string'
      ? remote.canonicalAddress
      : typeof remote?.canonical_address === 'string'
        ? remote.canonical_address
        : null;

  const verifiedBridgeSupport = Array.isArray(remote?.verifiedBridgeSupport)
    ? remote.verifiedBridgeSupport.filter((s): s is string => typeof s === 'string')
    : [];

  const estimatedLiquidityUsd =
    typeof remote?.estimatedLiquidityUsd === 'number' ? remote.estimatedLiquidityUsd : null;

  const blockers = Array.isArray(remote?.blockers)
    ? remote.blockers.filter((s): s is string => typeof s === 'string')
    : canonical.isMfnxHomeChain
      ? []
      : [
          'No verified canonical bridge contract configured.',
          'No verified cross-chain MFNX deployment or liquidity pool configured.',
        ];

  return {
    ...canonical,
    readinessLevel,
    readinessScore,
    deploymentConfigured,
    canonicalWrappedMintOrAddress,
    verifiedBridgeSupport,
    estimatedLiquidityUsd,
    blockers,
    xanoSourceAvailable: hasRemote,
    statusNote: canonical.isMfnxHomeChain
      ? 'MFNX canonical Solana-native deployment environment.'
      : hasRemote
        ? typeof remote?.statusNote === 'string'
          ? remote.statusNote
          : 'Research profile loaded from Xano backend.'
        : 'Not configured or insufficient data in Xano for live cross-chain deployment.',
  };
}

export function buildUniswapResearchProfile(xanoPayload?: Record<string, unknown> | null) {
  const base = NON_BLOCKCHAIN_PROTOCOLS.uniswap;
  return {
    ...base,
    xanoConnected: Boolean(xanoPayload),
    livePoolConfigured: Boolean(xanoPayload?.livePoolConfigured === true),
    pools: Array.isArray(xanoPayload?.pools) ? xanoPayload.pools : [],
    supportedChains: base.supportedCanonicalChains.map((id) => ({
      chainId: id,
      displayName: CANONICAL_BLOCKCHAINS[id].displayName,
      evmChainId: CANONICAL_BLOCKCHAINS[id].evmChainId,
    })),
    statusMessage:
      xanoPayload && xanoPayload.livePoolConfigured === true
        ? 'Verified Uniswap pool research data loaded from Xano.'
        : 'Not configured or insufficient data. Uniswap is profiled strictly as a DEX/liquidity protocol across supported EVM chains; no MFNX EVM pool is currently verified.',
    xanoData: xanoPayload ?? null,
  };
}

export function buildTokenPocketResearchProfile(xanoPayload?: Record<string, unknown> | null) {
  const base = NON_BLOCKCHAIN_PROTOCOLS.tokenpocket;
  return {
    ...base,
    xanoConnected: Boolean(xanoPayload),
    walletIntegrationEnabled: Boolean(xanoPayload?.walletIntegrationEnabled === true),
    supportedChains: base.supportedCanonicalChains.map((id) => ({
      chainId: id,
      displayName: CANONICAL_BLOCKCHAINS[id].displayName,
      architecture: CANONICAL_BLOCKCHAINS[id].architecture,
    })),
    activeSigningPolicy:
      'Active private research signing uses Phantom only for EKCrcVni6gTjqJxPiYe9Y6UN6zHeGS8AtdZVt5hyZQtn. TokenPocket is profiled strictly as a non-blockchain multi-chain wallet compatibility target.',
    statusMessage:
      xanoPayload && xanoPayload.walletIntegrationEnabled === true
        ? 'TokenPocket compatibility telemetry loaded from Xano.'
        : 'Research profile active. TokenPocket is classified as a multi-chain wallet provider (not a blockchain).',
    xanoData: xanoPayload ?? null,
  };
}

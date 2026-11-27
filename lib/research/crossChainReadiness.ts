import { APP_CONFIG } from '../../config/appConfig';
import type { CanonicalChainId, ReadinessLevel } from '../../config/networkRegistry';
import type { CrossChainReadinessPayload, ReadinessComponentStatus } from '../types';

function normalizeComponent(
  raw: unknown,
  fallbackDetails: string,
): ReadinessComponentStatus {
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const verified = obj.verified === true;
    const score =
      typeof obj.score === 'number' && Number.isFinite(obj.score)
        ? Math.max(0, Math.min(100, Math.round(obj.score)))
        : verified
          ? 100
          : 0;
    const status =
      typeof obj.status === 'string' && obj.status.trim()
        ? obj.status
        : verified
          ? 'Verified'
          : 'Not configured';
    const details =
      typeof obj.details === 'string' && obj.details.trim()
        ? obj.details
        : fallbackDetails;
    return { score, status, verified, details };
  }
  return {
    score: 0,
    status: 'Not configured',
    verified: false,
    details: fallbackDetails,
  };
}

export function buildCrossChainReadinessAssessment(params: {
  xanoPayload?: Record<string, unknown> | null;
  chainId?: CanonicalChainId;
}): CrossChainReadinessPayload {
  const rawRoot =
    params.xanoPayload?.crossChainReadiness &&
    typeof params.xanoPayload.crossChainReadiness === 'object'
      ? (params.xanoPayload.crossChainReadiness as Record<string, unknown>)
      : params.xanoPayload && typeof params.xanoPayload === 'object'
        ? params.xanoPayload
        : null;

  const rawComponents =
    rawRoot?.components && typeof rawRoot.components === 'object'
      ? (rawRoot.components as Record<string, unknown>)
      : {};

  const components = {
    canonicalAssetSpec: normalizeComponent(
      rawComponents.canonicalAssetSpec,
      'Canonical wrapped/native MFNX contract specification on target chain is not verified.',
    ),
    bridgeVerification: normalizeComponent(
      rawComponents.bridgeVerification,
      'Cross-chain bridge adapter, message verification, and finality proof are not configured.',
    ),
    liquidityAvailability: normalizeComponent(
      rawComponents.liquidityAvailability,
      'Verified cross-chain liquidity pool depth and reserve commitments are not configured.',
    ),
    dexIntegration: normalizeComponent(
      rawComponents.dexIntegration,
      'Target chain DEX pool and router integration (e.g., Uniswap v3/v4 on supported EVM chains) is not verified.',
    ),
    walletSupport: normalizeComponent(
      rawComponents.walletSupport,
      'Target chain wallet signing verification (Phantom/TokenPocket) is research-profiled only.',
    ),
    securityAudit: normalizeComponent(
      rawComponents.securityAudit,
      'Independent smart-contract, bridge adapter, and canonical token mint audit has not been verified.',
    ),
    monitoringAndAlerts: normalizeComponent(
      rawComponents.monitoringAndAlerts,
      'Cross-chain supply parity, bridge pause circuit-breakers, and telemetry alerts are not configured.',
    ),
    operationalRunbook: normalizeComponent(
      rawComponents.operationalRunbook,
      'Incident response, guardian pause, and recovery runbooks are not verified.',
    ),
  };

  const componentList = Object.values(components);
  const verifiedCount = componentList.filter((c) => c.verified).length;
  const computedScore = Math.round(
    componentList.reduce((sum, c) => sum + c.score, 0) / componentList.length,
  );

  // Enforce strict rule: never report ready_for_limited_launch or ready_for_production unless ALL components are verified
  let level: ReadinessLevel = 'not_ready';
  if (verifiedCount === 0 && computedScore === 0) {
    level = 'not_ready';
  } else if (verifiedCount < 4) {
    level = 'partially_ready';
  } else if (verifiedCount < componentList.length) {
    level = 'ready_for_testing';
  } else {
    const xanoLevel =
      typeof rawRoot?.level === 'string' ? (rawRoot.level as ReadinessLevel) : 'ready_for_testing';
    level =
      xanoLevel === 'ready_for_production' || xanoLevel === 'ready_for_limited_launch'
        ? xanoLevel
        : 'ready_for_testing';
  }

  const missingRequirements: string[] = Array.isArray(rawRoot?.missingRequirements)
    ? rawRoot.missingRequirements.filter((x): x is string => typeof x === 'string')
    : [];

  if (missingRequirements.length === 0) {
    if (!components.canonicalAssetSpec.verified) {
      missingRequirements.push('Verified canonical asset specification and mint/lock authority proof');
    }
    if (!components.bridgeVerification.verified) {
      missingRequirements.push('Verified cross-chain bridge provider contract and finality checks');
    }
    if (!components.liquidityAvailability.verified) {
      missingRequirements.push('Verified initial liquidity source and pool depth verification');
    }
    if (!components.dexIntegration.verified) {
      missingRequirements.push('Verified DEX router and canonical pool fee-tier configuration');
    }
    if (!components.securityAudit.verified) {
      missingRequirements.push('Completed independent security audit report');
    }
    if (!components.monitoringAndAlerts.verified) {
      missingRequirements.push('Cross-chain parity monitoring and bridge anomaly alerts');
    }
    if (!components.operationalRunbook.verified) {
      missingRequirements.push('Verified multi-chain operational and emergency pause runbook');
    }
  }

  const risks: string[] = Array.isArray(rawRoot?.risks)
    ? rawRoot.risks.filter((x): x is string => typeof x === 'string')
    : [
        'MFNX is currently a Solana-native asset; no verified cross-chain deployment is active.',
        'Bridge smart-contract and cross-chain finality mismatches carry severe custody and depeg risk.',
        'Fragmented liquidity across EVM, UTXO, or TVM venues can create high slippage.',
      ];

  const confidence: 'low' | 'medium' | 'high' =
    verifiedCount === componentList.length
      ? 'high'
      : verifiedCount >= 3
        ? 'medium'
        : 'low';

  return {
    crossChainReadiness: {
      score: computedScore,
      level,
      components,
      missingRequirements,
      risks,
      confidence,
      disclaimer: `${APP_CONFIG.disclaimers.readiness} ${APP_CONFIG.disclaimers.crossChain}`,
    },
  };
}

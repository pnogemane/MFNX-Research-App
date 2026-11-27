import type { NetworkSnapshot, ResolverDecision, ResolverStrategy } from './types';

const MIN_COMPUTE_UNIT_LIMIT = 10_000;
const MAX_COMPUTE_UNIT_LIMIT = 1_400_000;
const MIN_PRIORITY_FEE = 0;
const MAX_PRIORITY_FEE = 5_000_000;
const MAX_RETRIES = 3;
const MIN_BACKOFF_MS = 250;
const MAX_BACKOFF_MS = 5_000;

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function validateBaseParameters(params: ResolverDecision['parameters']): boolean {
  if (!Number.isFinite(params.computeUnitLimit)) return false;
  if (!Number.isFinite(params.priorityFeeMicroLamports)) return false;
  if (!Number.isFinite(params.maxRetries)) return false;
  if (!Number.isFinite(params.backoffMs)) return false;
  if (params.computeUnitLimit < MIN_COMPUTE_UNIT_LIMIT || params.computeUnitLimit > MAX_COMPUTE_UNIT_LIMIT) {
    return false;
  }
  if (params.priorityFeeMicroLamports < MIN_PRIORITY_FEE || params.priorityFeeMicroLamports > MAX_PRIORITY_FEE) {
    return false;
  }
  if (!['none', 'single', 'adaptive'].includes(params.retryPolicy)) return false;
  if (params.maxRetries < 0 || params.maxRetries > MAX_RETRIES) return false;
  if (params.backoffMs < MIN_BACKOFF_MS || params.backoffMs > MAX_BACKOFF_MS) return false;
  if (typeof params.batchingRecommended !== 'boolean') return false;
  return true;
}

export class ConservativePriorityStrategy implements ResolverStrategy {
  id = 'conservative-priority';
  name = 'Conservative Priority';
  description =
    'For low or moderate congestion. Uses lower priority fees and conservative compute limits to minimize SOL fee expenditure.';

  isApplicable(snapshot: NetworkSnapshot): boolean {
    return snapshot.congestionLevel === 'low' || snapshot.congestionLevel === 'moderate';
  }

  buildParameters(snapshot: NetworkSnapshot): ResolverDecision['parameters'] {
    const p25 = percentile(snapshot.recentPriorityFeeMicroLamports, 25);
    const fee = clamp(Math.max(500, p25), 0, 50_000);
    return {
      computeUnitLimit: 100_000,
      priorityFeeMicroLamports: fee,
      retryPolicy: 'single',
      maxRetries: 1,
      backoffMs: 500,
      batchingRecommended: false,
    };
  }

  validateParameters(parameters: ResolverDecision['parameters']): boolean {
    return (
      validateBaseParameters(parameters) &&
      parameters.priorityFeeMicroLamports <= 250_000 &&
      parameters.computeUnitLimit <= 400_000
    );
  }
}

export class AdaptivePriorityStrategy implements ResolverStrategy {
  id = 'adaptive-priority';
  name = 'Adaptive Priority';
  description =
    'For moderate or high congestion. Uses percentile-based priority fees and an adaptive retry policy to balance cost and landing probability.';

  isApplicable(snapshot: NetworkSnapshot): boolean {
    return snapshot.congestionLevel === 'moderate' || snapshot.congestionLevel === 'high';
  }

  buildParameters(snapshot: NetworkSnapshot): ResolverDecision['parameters'] {
    const targetPct = snapshot.userUrgency === 'urgent' ? 75 : snapshot.userUrgency === 'fast' ? 60 : 50;
    const baseFee = percentile(snapshot.recentPriorityFeeMicroLamports, targetPct);
    const fee = clamp(Math.max(2_500, baseFee * 1.15), 1_000, 500_000);
    return {
      computeUnitLimit: 150_000,
      priorityFeeMicroLamports: fee,
      retryPolicy: 'adaptive',
      maxRetries: 2,
      backoffMs: 750,
      batchingRecommended: false,
    };
  }

  validateParameters(parameters: ResolverDecision['parameters']): boolean {
    return validateBaseParameters(parameters) && parameters.priorityFeeMicroLamports <= 1_500_000;
  }
}

export class UrgentLandingStrategy implements ResolverStrategy {
  id = 'urgent-landing';
  name = 'Urgent Landing';
  description =
    'For high or extreme congestion and urgent user intent. Uses higher priority fees, higher compute limits, and bounded exponential retries with strict spend limits.';

  isApplicable(snapshot: NetworkSnapshot): boolean {
    return (
      snapshot.userUrgency === 'urgent' ||
      snapshot.congestionLevel === 'high' ||
      snapshot.congestionLevel === 'extreme'
    );
  }

  buildParameters(snapshot: NetworkSnapshot): ResolverDecision['parameters'] {
    const p90 = percentile(snapshot.recentPriorityFeeMicroLamports, 90);
    const multiplier = snapshot.congestionLevel === 'extreme' ? 1.4 : 1.2;
    const fee = clamp(Math.max(15_000, p90 * multiplier), 5_000, 2_000_000);
    return {
      computeUnitLimit: 250_000,
      priorityFeeMicroLamports: fee,
      retryPolicy: 'adaptive',
      maxRetries: 3,
      backoffMs: 1_000,
      batchingRecommended: false,
    };
  }

  validateParameters(parameters: ResolverDecision['parameters']): boolean {
    return validateBaseParameters(parameters) && parameters.priorityFeeMicroLamports <= 5_000_000;
  }
}

export class BatchingOptimizerStrategy implements ResolverStrategy {
  id = 'batching-optimizer';
  name = 'Batching Optimizer';
  description =
    'For repeated similar transactions or elevated throughput demand. Recommends safe client-owned instruction batching only with explicit user consent.';

  isApplicable(snapshot: NetworkSnapshot): boolean {
    return snapshot.recentTransactionsPerSecond >= 2_200 || snapshot.congestionLevel === 'moderate';
  }

  buildParameters(snapshot: NetworkSnapshot): ResolverDecision['parameters'] {
    const p50 = percentile(snapshot.recentPriorityFeeMicroLamports, 50);
    const fee = clamp(Math.max(1_500, p50), 500, 300_000);
    return {
      computeUnitLimit: 300_000,
      priorityFeeMicroLamports: fee,
      retryPolicy: 'single',
      maxRetries: 1,
      backoffMs: 800,
      batchingRecommended: true,
    };
  }

  validateParameters(parameters: ResolverDecision['parameters']): boolean {
    return validateBaseParameters(parameters) && parameters.computeUnitLimit >= 50_000;
  }
}

export class SafeModeStrategy implements ResolverStrategy {
  id = 'safe-mode';
  name = 'Safe Mode Fallback';
  description =
    'Mandatory conservative fallback used when OpenAI is unavailable, output is invalid, confidence is below threshold, RPC telemetry is incomplete, or safety limits are exceeded.';

  isApplicable(): boolean {
    return true;
  }

  buildParameters(): ResolverDecision['parameters'] {
    return {
      computeUnitLimit: 100_000,
      priorityFeeMicroLamports: 1_000,
      retryPolicy: 'none',
      maxRetries: 0,
      backoffMs: 500,
      batchingRecommended: false,
    };
  }

  validateParameters(parameters: ResolverDecision['parameters']): boolean {
    return (
      validateBaseParameters(parameters) &&
      parameters.priorityFeeMicroLamports <= 25_000 &&
      parameters.maxRetries <= 1
    );
  }
}

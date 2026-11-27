export interface NetworkSnapshot {
  rpcLatencyMs: number;
  recentTransactionsPerSecond: number;
  recentPriorityFeeMicroLamports: number[];
  blockhashAgeSeconds: number;
  confirmedTransactionRate: number;
  failedTransactionRate: number;
  congestionLevel: 'low' | 'moderate' | 'high' | 'extreme';
  userUrgency: 'standard' | 'fast' | 'urgent';
  walletAddress: string;
}

export interface ResolverDecision {
  strategyId: string;
  strategyName: string;
  confidence: number;
  reasoningSummary: string;
  parameters: {
    computeUnitLimit: number;
    priorityFeeMicroLamports: number;
    retryPolicy: 'none' | 'single' | 'adaptive';
    maxRetries: number;
    backoffMs: number;
    batchingRecommended: boolean;
  };
  risks: string[];
  fallbackUsed: boolean;
}

export interface ResolverStrategy {
  id: string;
  name: string;
  description: string;
  isApplicable(snapshot: NetworkSnapshot): boolean;
  buildParameters(snapshot: NetworkSnapshot): ResolverDecision['parameters'];
  validateParameters(parameters: ResolverDecision['parameters']): boolean;
}

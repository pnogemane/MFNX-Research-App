import type { ResolverStrategy } from './types';
import {
  AdaptivePriorityStrategy,
  BatchingOptimizerStrategy,
  ConservativePriorityStrategy,
  SafeModeStrategy,
  UrgentLandingStrategy,
} from './strategies';

export class ResolverRegistry {
  private readonly strategies = new Map<string, ResolverStrategy>();

  register(strategy: ResolverStrategy): void {
    this.strategies.set(strategy.id, strategy);
  }

  get(id: string): ResolverStrategy | undefined {
    return this.strategies.get(id);
  }

  isRegistered(id: string): boolean {
    return this.strategies.has(id);
  }

  list(): ResolverStrategy[] {
    return Array.from(this.strategies.values());
  }

  listIds(): string[] {
    return Array.from(this.strategies.keys());
  }
}

export const resolverRegistry = new ResolverRegistry();

resolverRegistry.register(new ConservativePriorityStrategy());
resolverRegistry.register(new AdaptivePriorityStrategy());
resolverRegistry.register(new UrgentLandingStrategy());
resolverRegistry.register(new BatchingOptimizerStrategy());
resolverRegistry.register(new SafeModeStrategy());

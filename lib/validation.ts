import { PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
import { z } from 'zod';

export const solanaPublicKeySchema = z
  .string()
  .trim()
  .min(32)
  .max(48)
  .refine((val) => {
    try {
      new PublicKey(val);
      return true;
    } catch {
      return false;
    }
  }, 'Invalid Solana public key');

export const solanaSignatureSchema = z
  .string()
  .trim()
  .min(64)
  .max(100)
  .refine((val) => {
    try {
      const decoded = bs58.decode(val);
      return decoded.length === 64;
    } catch {
      return false;
    }
  }, 'Invalid Solana transaction signature');

export const urgencyTierSchema = z.enum(['standard', 'fast', 'urgent']);
export const timeRangeSchema = z.enum(['1h', '24h', '7d', '30d']).default('24h');

export const sessionRequestSchema = z.object({
  walletAddress: solanaPublicKeySchema,
});

export const resolverDecideRequestSchema = z.object({
  urgency: urgencyTierSchema,
  walletAddress: solanaPublicKeySchema.optional(),
});

export const createTransactionRequestSchema = z.object({
  signature: solanaSignatureSchema,
  walletAddress: solanaPublicKeySchema,
  urgencyTier: urgencyTierSchema,
  resolverDecisionId: z.string().trim().min(1).max(128).nullable().optional(),
  confirmationTimeMs: z.number().int().min(0).max(300_000).nullable().optional(),
});

export const claimRewardSchema = z.object({
  walletAddress: solanaPublicKeySchema,
  transactionSignature: solanaSignatureSchema,
});

export const bridgeQuoteRequestSchema = z.object({
  sparkAmount: z.number().positive().max(1_000_000_000),
  destinationSolanaWallet: solanaPublicKeySchema,
  bittensorWallet: z.string().trim().min(16).max(128).optional(),
});

export const bridgeStartRequestSchema = z.object({
  sparkAmount: z.number().positive().max(1_000_000_000),
  destinationSolanaWallet: solanaPublicKeySchema,
  userBittensorWallet: z.string().trim().min(16).max(128),
  explicitApproval: z.literal(true),
  slippageBps: z.number().int().min(10).max(500).default(50),
});

export const bridgeSwapRequestSchema = z.object({
  conversionId: z.string().trim().min(1).max(128),
  userSolanaWallet: solanaPublicKeySchema,
  explicitApproval: z.literal(true),
  signedSwapTransactionBase64: z.string().trim().min(16).max(16384).optional(),
});

export const maintenanceToggleSchema = z.object({
  maintenanceMode: z.boolean(),
  reason: z.string().trim().max(300).optional(),
});

export const researchRunRequestSchema = z.object({
  scope: z.string().trim().min(1).max(120).optional(),
  chainId: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const geminiResearchQuerySchema = z.object({
  prompt: z.string().trim().min(2).max(1500),
  chainId: z.string().trim().max(64).optional(),
});

export const chainIdParamSchema = z.enum([
  'solana',
  'ethereum',
  'bsc',
  'bitcoin',
  'gnosis',
  'arbitrum',
  'lisk',
  'tron',
  'polygon',
  'optimism',
  'avalanche',
]);

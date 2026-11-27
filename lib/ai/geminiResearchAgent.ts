import { type Content, type FunctionDeclaration, GoogleGenAI, Type } from '@google/genai';
import { APP_CONFIG } from '../../config/appConfig';
import { CANONICAL_CHAIN_IDS, type CanonicalChainId } from '../../config/networkRegistry';
import { WALLET_CONFIG } from '../../config/walletConfig';
import { sanitizeError } from '../api';
import { callXano } from '../backend/mfnxBackendClient';
import { isGeminiConfigured } from '../config';
import { recordEndpointCall } from '../observability/endpointTracker';
import { getNetworkSnapshot, getSolanaConnection } from '../solana';
import { buildCrossChainReadinessAssessment } from '../research/crossChainReadiness';
import {
  buildMergedNetworkProfiles,
  buildTokenPocketResearchProfile,
  buildUniswapResearchProfile,
  mergeSingleNetworkProfile,
} from '../research/networkProfiles';

const MODEL_ID = 'gemini-4-hydrogen';

const ALLOWED_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_backend_health',
    description: 'Check live health and connectivity status of the Xano MFNX Traffic Relief backend API.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_solana_network_status',
    description: 'Retrieve Solana network congestion, TPS, slot, and priority fee telemetry.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_mfnx_market_reflection',
    description: 'Retrieve MFNX market reflection metrics from the Xano backend.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_mfnx_liquidity',
    description: 'Retrieve MFNX liquidity depth and DEX pool data from the Xano backend.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_mfnx_holder_distribution',
    description: 'Retrieve MFNX holder count and concentration research metrics from Xano.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_mfnx_journey_and_cross_chain_readiness',
    description: 'Retrieve the MFNX asset journey timeline and cross-chain origin status.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_blockchain_network_profiles',
    description: 'Retrieve research profiles for canonical blockchains (Solana, Ethereum, BSC, Bitcoin, Gnosis, Arbitrum, Lisk, TRON, Polygon, Optimism, Avalanche).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_spark_network_research',
    description: 'Retrieve SPARK network and non-custodial bridge route research data.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_research_reports',
    description: 'Retrieve existing persisted research reports from the Xano backend.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'request_resolver_decision',
    description: 'Request a bounded transaction resolver strategy recommendation for standard, fast, or urgent urgency.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        urgency: {
          type: Type.STRING,
          description: 'Urgency tier: standard, fast, or urgent.',
        },
      },
      required: ['urgency'],
    },
  },
  {
    name: 'get_network_expansion_profile',
    description: 'Retrieve detailed expansion research profile for a specific canonical blockchain ID.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        chainId: {
          type: Type.STRING,
          description: 'Canonical chainId: solana, ethereum, bsc, bitcoin, gnosis, arbitrum, lisk, tron, polygon, optimism, or avalanche.',
        },
      },
      required: ['chainId'],
    },
  },
  {
    name: 'get_cross_chain_readiness',
    description: 'Retrieve the structured cross-chain deployment readiness assessment, component scores, missing requirements, and risks.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        chainId: {
          type: Type.STRING,
          description: 'Optional target canonical chainId filter.',
        },
      },
    },
  },
  {
    name: 'get_uniswap_research',
    description: 'Retrieve research data for Uniswap (classified strictly as a DEX/liquidity protocol, NOT a blockchain).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_tokenpocket_research',
    description: 'Retrieve research data for TokenPocket (classified strictly as a multi-chain wallet provider, NOT a blockchain).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
];

function sanitizeForGemini(input: unknown): unknown {
  const serialized = JSON.stringify(input);
  const redacted = sanitizeError(serialized)
    .replace(/"(xano_?api_?key|admin_?api_?key|openai_?api_?key|solana_?rpc_?url|secret_?key|private_?key|mnemonic|seed_?phrase)"\s*:\s*"[^"]*"/gi, '"$1":"[REDACTED]"');
  try {
    return JSON.parse(redacted);
  } catch {
    return { summary: redacted };
  }
}

async function executeReadOnlyTool(
  name: string,
  args: Record<string, unknown> | undefined,
): Promise<unknown> {
  switch (name) {
    case 'get_backend_health': {
      const res = await callXano({ endpoint: 'health', method: 'GET' });
      return {
        xanoReachable: res.ok,
        statusCode: res.statusCode,
        latencyMs: res.latencyMs,
        apiKeyConfigured: res.configured,
        data: res.data ?? null,
        error: res.error,
      };
    }
    case 'get_solana_network_status': {
      const xanoNet = await callXano({ endpoint: 'network', method: 'GET' });
      if (xanoNet.ok && xanoNet.data) {
        return { source: 'xano', data: xanoNet.data };
      }
      try {
        const rpc = await getNetworkSnapshot(getSolanaConnection(), 'standard', WALLET_CONFIG.defaultWalletAddress);
        return {
          source: 'solana_rpc_sanitized',
          slot: rpc.slot,
          blockHeight: rpc.blockHeight,
          congestionLevel: rpc.snapshot.congestionLevel,
          recentTransactionsPerSecond: rpc.snapshot.recentTransactionsPerSecond,
          priorityFeePercentiles: rpc.priorityFeePercentiles,
          rpcHealthy: rpc.rpcHealthy,
        };
      } catch (err) {
        return { error: sanitizeError(err) };
      }
    }
    case 'get_mfnx_market_reflection': {
      const res = await callXano({ endpoint: 'mfnxMarket', method: 'GET' });
      return res.ok ? res.data : { status: 'Not configured or insufficient data.', error: res.error };
    }
    case 'get_mfnx_liquidity': {
      const res = await callXano({ endpoint: 'mfnxLiquidity', method: 'GET' });
      return res.ok ? res.data : { status: 'Not configured or insufficient data.', error: res.error };
    }
    case 'get_mfnx_holder_distribution': {
      const res = await callXano({ endpoint: 'mfnxHolders', method: 'GET' });
      return res.ok ? res.data : { status: 'Not configured or insufficient data.', error: res.error };
    }
    case 'get_mfnx_journey_and_cross_chain_readiness': {
      const res = await callXano({ endpoint: 'mfnxJourney', method: 'GET' });
      return res.ok
        ? res.data
        : {
            note: 'MFNX is currently a Solana-native asset. No verified cross-chain deployment has been configured.',
            error: res.error,
          };
    }
    case 'get_blockchain_network_profiles': {
      const [netRes, researchRes] = await Promise.all([
        callXano({ endpoint: 'networks', method: 'GET' }),
        callXano({ endpoint: 'researchNetworks', method: 'GET' }),
      ]);
      return {
        profiles: buildMergedNetworkProfiles(netRes.data ?? researchRes.data),
        xanoError: netRes.error || researchRes.error || null,
      };
    }
    case 'get_spark_network_research': {
      const res = await callXano({ endpoint: 'researchSpark', method: 'GET' });
      return res.ok ? res.data : { status: 'Not configured or insufficient data.', error: res.error };
    }
    case 'get_research_reports': {
      const res = await callXano({ endpoint: 'researchReports', method: 'GET' });
      return res.ok ? res.data : { reports: [], status: 'Not configured or insufficient data.', error: res.error };
    }
    case 'request_resolver_decision': {
      const rawUrgency = typeof args?.urgency === 'string' ? args.urgency.toLowerCase() : 'fast';
      const urgency =
        rawUrgency === 'standard' || rawUrgency === 'fast' || rawUrgency === 'urgent'
          ? rawUrgency
          : 'fast';
      const res = await callXano({
        endpoint: 'resolverDecide',
        method: 'POST',
        body: {
          urgency,
          walletAddress: WALLET_CONFIG.defaultWalletAddress,
        },
      });
      return res.ok
        ? { source: 'xano', decision: res.data }
        : {
            source: 'safe_mode_unavailable',
            fallbackUsed: true,
            status: 'Xano resolver endpoint unavailable.',
            error: res.error,
          };
    }
    case 'get_network_expansion_profile': {
      const rawId = typeof args?.chainId === 'string' ? args.chainId.toLowerCase().trim() : 'ethereum';
      const chainId = CANONICAL_CHAIN_IDS.includes(rawId as CanonicalChainId)
        ? (rawId as CanonicalChainId)
        : 'ethereum';
      const res = await callXano({
        endpoint: 'networkByChain',
        method: 'GET',
        pathParams: { chainId },
      });
      return mergeSingleNetworkProfile(chainId, res.data);
    }
    case 'get_cross_chain_readiness': {
      const rawId = typeof args?.chainId === 'string' ? args.chainId.toLowerCase().trim() : undefined;
      const chainId =
        rawId && CANONICAL_CHAIN_IDS.includes(rawId as CanonicalChainId)
          ? (rawId as CanonicalChainId)
          : undefined;
      const res = await callXano({
        endpoint: 'crossChainReadiness',
        method: 'GET',
        query: chainId ? { chainId } : undefined,
      });
      return buildCrossChainReadinessAssessment({ xanoPayload: res.data, chainId });
    }
    case 'get_uniswap_research': {
      const res = await callXano({ endpoint: 'researchUniswap', method: 'GET' });
      return buildUniswapResearchProfile(res.data);
    }
    case 'get_tokenpocket_research': {
      const res = await callXano({ endpoint: 'researchTokenPocket', method: 'GET' });
      return buildTokenPocketResearchProfile(res.data);
    }
    default:
      return { error: `Tool "${name}" is not authorized in this private research environment.` };
  }
}

export async function runGeminiResearchQuery(prompt: string): Promise<{
  configured: boolean;
  model: string;
  answer: string;
  toolsCalled: Array<{ name: string; args: Record<string, unknown> }>;
  disclaimer: string;
}> {
  if (!isGeminiConfigured()) {
    return {
      configured: false,
      model: MODEL_ID,
      answer:
        'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in server environment secrets to enable Gemini function-calling research analysis.',
      toolsCalled: [],
      disclaimer: APP_CONFIG.disclaimers.investment,
    };
  }

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const systemInstruction = [
    'You are the MFNX Traffic Relief Private Research Analyst.',
    'This is a private research-only Solana congestion, settlement, and multi-network expansion platform.',
    'STRICT RULES:',
    '1. Never invent, extrapolate, or fabricate metrics, TVL, balances, transaction hashes, or token prices. If tool data says "Not configured or insufficient data", state that clearly.',
    '2. Never provide investment advice, financial recommendations, or promise MFNX price appreciation or successful cross-chain deployment.',
    '3. Strictly distinguish canonical blockchains (Solana, Ethereum, BSC, Bitcoin, Gnosis, Arbitrum, Lisk, TRON, Polygon, Optimism, Avalanche) from non-blockchain protocols: Uniswap is a DEX/liquidity protocol (NOT a blockchain), and TokenPocket is a multi-chain wallet provider (NOT a blockchain).',
    '4. You have read-only and resolver-decision support tools only. Never claim to execute rewards, bridges, swaps, or admin mutations.',
  ].join('\n');

  const contents: Content[] = [{ role: 'user', parts: [{ text: prompt }] }];
  const toolsCalled: Array<{ name: string; args: Record<string, unknown> }> = [];
  const startedAt = Date.now();

  try {
    let finalText = '';
    for (let round = 0; round < 5; round += 1) {
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: ALLOWED_TOOL_DECLARATIONS }],
        },
      });

      const candidateContent = response.candidates?.[0]?.content;
      const calls = response.functionCalls;

      if (!calls || calls.length === 0) {
        finalText = response.text || 'No analysis text returned.';
        break;
      }

      if (candidateContent) {
        contents.push(candidateContent);
      }

      const functionResponses = await Promise.all(
        calls.map(async (fc) => {
          const toolName = fc.name || 'unknown';
          const toolArgs = (fc.args as Record<string, unknown>) || {};
          toolsCalled.push({ name: toolName, args: toolArgs });
          const rawOutcome = await executeReadOnlyTool(toolName, toolArgs);
          const safeOutcome = sanitizeForGemini(rawOutcome);
          return {
            functionResponse: {
              id: fc.id,
              name: toolName,
              response: { result: safeOutcome },
            },
          };
        }),
      );

      contents.push({
        role: 'user',
        parts: functionResponses,
      });
    }

    recordEndpointCall({
      dependencyKey: 'gemini_api',
      providerName: 'Gemini Research API (@google/genai)',
      endpointHost: 'generativelanguage.googleapis.com',
      method: 'POST',
      path: `/models/${MODEL_ID}:generateContent`,
      status: 'success',
      expectedStatusCodes: [200],
      actualStatusCode: 200,
      latencyMs: Math.max(1, Date.now() - startedAt),
      timeoutThresholdMs: 25_000,
      retryCount: 0,
      rateLimitRemaining: null,
      rateLimitResetAt: null,
      errorMessage: null,
      errorCode: null,
    });

    return {
      configured: true,
      model: MODEL_ID,
      answer: finalText || 'Analysis completed with no text output.',
      toolsCalled,
      disclaimer: `${APP_CONFIG.disclaimers.investment} ${APP_CONFIG.disclaimers.crossChain}`,
    };
  } catch (err) {
    const safeMsg = sanitizeError(err);
    recordEndpointCall({
      dependencyKey: 'gemini_api',
      providerName: 'Gemini Research API (@google/genai)',
      endpointHost: 'generativelanguage.googleapis.com',
      method: 'POST',
      path: `/models/${MODEL_ID}:generateContent`,
      status: 'error',
      expectedStatusCodes: [200],
      actualStatusCode: 503,
      latencyMs: Math.max(1, Date.now() - startedAt),
      timeoutThresholdMs: 25_000,
      retryCount: 0,
      rateLimitRemaining: null,
      rateLimitResetAt: null,
      errorMessage: safeMsg,
      errorCode: 'GEMINI_ERROR',
    });

    return {
      configured: true,
      model: MODEL_ID,
      answer: `Gemini research query could not complete: ${safeMsg}`,
      toolsCalled,
      disclaimer: APP_CONFIG.disclaimers.investment,
    };
  }
}

export const XANO_BASE_URL =
  'https://x8ki-letl-twmt.n7.xano.io/api:mfnx-traffic-relief';

export const XANO_ENDPOINTS = {
  health: '/health',
  metrics: '/metrics',
  config: '/config',
  session: '/session',
  network: '/network',
  resolverDecide: '/resolver/decide',
  transactions: '/transactions',
  rewardsClaim: '/rewards/claim',
  rewards: '/rewards',
  bridgeQuote: '/bridge/quote',
  bridgeStart: '/bridge/start',
  bridgeStatus: '/bridge/status',
  bridgeSwap: '/bridge/swap',
  mfnxMarket: '/mfnx/market',
  mfnxLiquidity: '/mfnx/liquidity',
  mfnxHolders: '/mfnx/holders',
  mfnxJourney: '/mfnx/journey',
  researchNetworks: '/research/networks',
  researchSpark: '/research/spark',
  researchRun: '/research/run',
  researchReports: '/research/reports',
  researchCrossChain: '/research/cross-chain',
  biExport: '/bi/export',
  adminMaintenance: '/admin/maintenance',
  adminDatabase: '/admin/database',
  networks: '/networks',
  networkByChain: '/networks/:chainId',
  crossChainRoutes: '/cross-chain/routes',
  crossChainReadiness: '/cross-chain/readiness',
  crossChainBridges: '/cross-chain/bridges',
  crossChainLiquidity: '/cross-chain/liquidity',
  crossChainCanonicalAssets: '/cross-chain/canonical-assets',
  crossChainDex: '/cross-chain/dex',
  crossChainWallets: '/cross-chain/wallets',
  crossChainDeploymentPlans: '/cross-chain/deployment-plans',
  researchUniswap: '/research/uniswap',
  researchTokenPocket: '/research/tokenpocket',
} as const;

export type XanoEndpointKey = keyof typeof XANO_ENDPOINTS;

export function buildXanoEndpointPath(
  key: XanoEndpointKey,
  pathParams?: Record<string, string | number>,
): string {
  let path: string = XANO_ENDPOINTS[key];
  if (pathParams) {
    for (const [paramKey, value] of Object.entries(pathParams)) {
      path = path.replace(`:${paramKey}`, encodeURIComponent(String(value)));
    }
  }
  return path;
}

export function buildXanoUrl(
  key: XanoEndpointKey,
  options?: {
    pathParams?: Record<string, string | number>;
    query?: Record<string, string | number | boolean | undefined | null>;
  },
): string {
  const path = buildXanoEndpointPath(key, options?.pathParams);
  const url = new URL(`${XANO_BASE_URL}${path}`);
  if (options?.query) {
    for (const [qKey, qVal] of Object.entries(options.query)) {
      if (qVal !== undefined && qVal !== null && String(qVal).length > 0) {
        url.searchParams.set(qKey, String(qVal));
      }
    }
  }
  return url.toString();
}

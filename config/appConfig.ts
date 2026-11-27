export const APP_CONFIG = {
  appName: 'MFNX Traffic Relief',
  environment: 'private_research' as const,
  activeBackendProvider: 'xano' as const,
  maintenanceMode: true,
  isPublicProduct: false,
  acceptsThirdPartyFunds: false,
  researchBanner:
    'Private research environment. Not a public product. No third-party user funds are accepted.',
  disclaimers: {
    investment:
      'Research metrics and resolver outputs are informational only. They are not investment advice and do not guarantee MFNX price performance.',
    crossChain:
      'Multi-network expansion and cross-chain profiles are research-only. They do not guarantee future cross-chain deployment, bridge availability, or liquidity depth.',
    rewards:
      'MFNX rewards are real SPL token transfers from a limited reward pool. Rewards are disabled until mint, pool wallet, and Xano configuration are verified.',
    readiness:
      'Readiness assessments reflect verified configuration and research inputs only. They are not deployment approvals or financial advice.',
  },
} as const;

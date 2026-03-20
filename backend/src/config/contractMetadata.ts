/**
 * Contract metadata for Activity feed (Unknown / contract interaction).
 * Frontend uses titleKey/descriptorKey with i18n; logos are URLs or paths.
 * Add or edit entries here to change labels and logos without deploying the frontend.
 */

export type ContractMetadataEntry = {
  titleKey: string
  descriptorKey?: string
  logos?: string[]
}

/** Lowercase address -> metadata. Frontend resolves titleKey/descriptorKey via i18n. */
export const CONTRACT_METADATA: Record<string, ContractMetadataEntry> = {
  // UNI governance (mainnet)
  '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984': {
    titleKey: 'common.uniGovernance',
    descriptorKey: 'common.contractInteraction',
    logos: [
      'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984/logo.png',
    ],
  },
  // Permit2
  '0x000000000022d473030f116ddee9f6b43ac78ba3': {
    titleKey: 'common.permit2',
    descriptorKey: 'common.uniswapProtocol',
    // Frontend may override with local permit2.svg; backend provides fallback URL if needed
    logos: [],
  },
  // ENS Public Resolver
  '0x4976fb03c32e5b8cfe2b6ccb31c09ba78ebaba41': {
    titleKey: 'common.ethereumNameService',
    descriptorKey: 'common.publicResolver',
    logos: [
      'https://464911102-files.gitbook.io/~/files/v0/b/gitbook-x-prod.appspot.com/o/collections%2F2TjMAeHSzwlQgcOdL48E%2Ficon%2FKWP0gk2C6bdRPliWIA6o%2Fens%20transparent%20background.png?alt=media&token=bd28b063-5a75-4971-890c-97becea09076',
    ],
  },
  // ENS DNS Registrar
  '0x58774bb8acd458a640af0b88238369a167546ef2': {
    titleKey: 'common.ethereumNameService',
    descriptorKey: 'common.dnsRegistrar',
    logos: [
      'https://464911102-files.gitbook.io/~/files/v0/b/gitbook-x-prod.appspot.com/o/collections%2F2TjMAeHSzwlQgcOdL48E%2Ficon%2FKWP0gk2C6bdRPliWIA6o%2Fens%20transparent%20background.png?alt=media&token=bd28b063-5a75-4971-890c-97becea09076',
    ],
  },
  // ENS Reverse Registrar
  '0x084b1c3c81545d370f3634392de611caabff8148': {
    titleKey: 'common.ethereumNameService',
    descriptorKey: 'common.reverseRegistrar',
    logos: [
      'https://464911102-files.gitbook.io/~/files/v0/b/gitbook-x-prod.appspot.com/o/collections%2F2TjMAeHSzwlQgcOdL48E%2Ficon%2FKWP0gk2C6bdRPliWIA6o%2Fens%20transparent%20background.png?alt=media&token=bd28b063-5a75-4971-890c-97becea09076',
    ],
  },
  // ENS ETH Registrar Controller
  '0x283af0b28c62c092c9727f1ee09c02ca627eb7f5': {
    titleKey: 'common.ethereumNameService',
    descriptorKey: 'common.ethRegistrarController',
    logos: [
      'https://464911102-files.gitbook.io/~/files/v0/b/gitbook-x-prod.appspot.com/o/collections%2F2TjMAeHSzwlQgcOdL48E%2Ficon%2FKWP0gk2C6bdRPliWIA6o%2Fens%20transparent%20background.png?alt=media&token=bd28b063-5a75-4971-890c-97becea09076',
    ],
  },
}

/** Get metadata for an address (case-insensitive). */
export function getContractMetadata(address: string): ContractMetadataEntry | undefined {
  return CONTRACT_METADATA[address.toLowerCase()]
}

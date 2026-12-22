// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { CurrencyAmount, ChainId as UniswapSDKChainId } from '@uniswap/sdk-core'
import { SOLANA_LOGO } from 'ui/src/assets'
import { USDC_SOLANA } from 'uniswap/src/constants/tokens'
import { Chain as BackendChainId } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/nativeAddress'
import {
  GqlChainId,
  NetworkLayer,
  RPCType,
  UniverseChainId,
  UniverseChainInfo,
} from 'uniswap/src/features/chains/types'
import { ElementName } from 'uniswap/src/features/telemetry/events'

export const SOLANA_CHAIN_INFO = {
  id: UniverseChainId.Solana,
  name: 'Solana',
  nativeCurrency: {
    name: 'Solana',
    symbol: 'SOL',
    decimals: 9,
    address: DEFAULT_NATIVE_ADDRESS,
    logo: SOLANA_LOGO,
  },
  blockExplorers: {
    default: {
      name: 'Solscan',
      url: 'https://solscan.io',
    },
  },
  testnet: false,
  sdkId: UniswapSDKChainId.SOLANA,
  assetRepoNetworkName: 'solana',
  backendChain: {
    chain: BackendChainId.Solana as GqlChainId,
    backendSupported: true,
    isSecondaryChain: false,
    nativeTokenBackendAddress: undefined,
  },
  blockPerMainnetEpochForChainId: 1,
  blockWaitMsBeforeWarning: undefined,
  bridge: undefined,
  docs: 'https://docs.solana.com/',
  elementName: ElementName.ChainEthereum,
  explorer: {
    name: 'Solscan',
    url: 'https://solscan.io/',
  },
  helpCenterUrl: undefined,
  infoLink: 'https://app.uniswap.org/explore',
  infuraPrefix: undefined,
  interfaceName: 'solana',
  label: 'Solana',
  logo: SOLANA_LOGO,
  networkLayer: NetworkLayer.L2,
  pendingTransactionsRetryOptions: undefined,
  rpcUrls: {
    // Priority: environment variable > official Solana RPC (most reliable)
    // Note: https://tyo73.nodes.rpcpool.com returns 403 Forbidden, using official RPC as default
    [RPCType.Default]: {
      http: [
        process.env.REACT_APP_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
        'https://solana-api.projectserum.com',
      ],
    },
    [RPCType.Public]: {
      http: [
        process.env.REACT_APP_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
        'https://solana-api.projectserum.com',
      ],
    },
    [RPCType.Interface]: {
      http: [
        process.env.REACT_APP_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
        'https://solana-api.projectserum.com',
      ],
    },
  } as const,
  spotPriceStablecoinAmount: CurrencyAmount.fromRawAmount(USDC_SOLANA, 10_000e6),
  stablecoins: [USDC_SOLANA],
  supportsInterfaceClientSideRouting: false,
  supportsGasEstimates: false,
  supportsV4: false,
  urlParam: 'solana',
  wrappedNativeCurrency: {
    name: 'Wrapped SOL',
    symbol: 'WSOL',
    decimals: 9,
    address: 'So11111111111111111111111111111111111111112',
  },
} as const satisfies UniverseChainInfo

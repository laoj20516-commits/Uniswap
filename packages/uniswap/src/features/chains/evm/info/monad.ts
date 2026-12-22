// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { CurrencyAmount, ChainId as UniswapSDKChainId, Token } from '@uniswap/sdk-core'
import { MONAD_LOGO } from 'ui/src/assets'
import { AUSD_MONAD, USDC_MONAD } from 'uniswap/src/constants/tokens'
import { Chain as BackendChainId } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  DEFAULT_MS_BEFORE_WARNING,
  getQuicknodeEndpointUrl,
} from 'uniswap/src/features/chains/evm/rpc'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/nativeAddress'
import {
  GqlChainId,
  NetworkLayer,
  RPCType,
  UniverseChainId,
  UniverseChainInfo,
} from 'uniswap/src/features/chains/types'
import { ElementName } from 'uniswap/src/features/telemetry/events'

export const MONAD_CHAIN_INFO = {
  id: UniverseChainId.Monad,
  testnet: false,
  sdkId: UniswapSDKChainId.MONAD,
  assetRepoNetworkName: 'monad',
  backendChain: {
    chain: BackendChainId.Monad as GqlChainId,
    backendSupported: true,
    isSecondaryChain: false,
    nativeTokenBackendAddress: undefined,
  },
  bridge: 'https://monadbridge.com/',
  docs: 'https://docs.monad.xyz/',
  helpCenterUrl: undefined,
  label: 'Monad',
  logo: MONAD_LOGO,
  name: 'Monad',
  nativeCurrency: {
    name: 'Monad',
    symbol: 'MON',
    decimals: 18,
    address: DEFAULT_NATIVE_ADDRESS,
    logo: MONAD_LOGO,
  },
  networkLayer: NetworkLayer.L1,
  pendingTransactionsRetryOptions: undefined,
  statusPage: undefined,
  supportsInterfaceClientSideRouting: true,
  supportsGasEstimates: true,
  supportsV4: true,
  urlParam: 'monad',
  rpcUrls: {
    [RPCType.Public]: {
      http: [getQuicknodeEndpointUrl(UniverseChainId.Monad)],
    },
    [RPCType.Default]: {
      http: ['https://monad.drpc.org'],
    },
    [RPCType.Interface]: {
      http: [getQuicknodeEndpointUrl(UniverseChainId.Monad)],
    },
  },
  wrappedNativeCurrency: {
    name: 'Wrapped Monad',
    symbol: 'WMON',
    decimals: 18,
    address: '0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A',
  },
  blockPerMainnetEpochForChainId: 1,
  blockWaitMsBeforeWarning: DEFAULT_MS_BEFORE_WARNING,
  elementName: ElementName.ChainMonad,
  explorer: {
    name: 'MonadVision',
    url: 'https://monadvision.com/',
  },
  infoLink: 'https://app.uniswap.org/explore',
  infuraPrefix: undefined,
  interfaceName: 'monad',
  spotPriceStablecoinAmount: CurrencyAmount.fromRawAmount(USDC_MONAD, 10_000e6),
  stablecoins: [USDC_MONAD, AUSD_MONAD] as Token[],
} as const satisfies UniverseChainInfo

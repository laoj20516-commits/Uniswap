import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SwapTab } from 'uniswap/src/types/screens/interface'

export enum PopupType {
  Transaction = 'transaction',
  Order = 'order',
  FailedSwitchNetwork = 'failedSwitchNetwork',
  SwitchNetwork = 'switchNetwork',
  Bridge = 'bridge',
  BridgeQuoteUnavailable = 'bridgeQuoteUnavailable',
  Mismatch = 'mismatch',
  Permit2Error = 'permit2Error',
}

export type PopupContent =
  | {
      type: PopupType.Transaction
      hash: string
      /** Chain the tx was submitted on — toast lookup must not rely only on wallet current chain. */
      chainId?: UniverseChainId
    }
  | {
      type: PopupType.Order
      orderHash: string
    }
  | {
      type: PopupType.FailedSwitchNetwork
      failedSwitchNetwork: UniverseChainId
    }
  | {
      type: PopupType.SwitchNetwork
      chainId: UniverseChainId
      action: SwapTab
    }
  | {
      type: PopupType.Bridge
      inputChainId: UniverseChainId
      outputChainId: UniverseChainId
    }
  | {
      type: PopupType.BridgeQuoteUnavailable
    }
  | {
      type: PopupType.Mismatch
    }
  | {
      type: PopupType.Permit2Error
      title: string
      description?: string
    }

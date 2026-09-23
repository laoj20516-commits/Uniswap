import { PreloadedState } from 'redux'
import { TransactionsState } from 'uniswap/src/features/transactions/slice'
import { createFixture } from 'uniswap/src/test/utils'
import { Account } from 'wallet/src/features/wallet/accounts/types'
import { WalletSliceState, initialWalletState } from 'wallet/src/features/wallet/slice'
import { WalletState as WalletPackageState, WalletState } from 'wallet/src/state/walletReducer'
import { signerMnemonicAccount } from 'wallet/src/test/fixtures/wallet/accounts'

type WalletPreloadedStateOptions = {
  account: Account
}

export const preloadedWalletReducerState = createFixture<
  WalletSliceState,
  WalletPreloadedStateOptions
>(() => ({
  account: signerMnemonicAccount(),
}))(({ account }) => ({
  ...initialWalletState,
  accounts: { [account.address]: account },
  activeAccountAddress: account.address,
}))

type PreloadedSharedStateOptions = {
  account: Account | undefined
}

export const preloadedWalletPackageState = createFixture<
  PreloadedState<WalletPackageState>,
  PreloadedSharedStateOptions
>({
  account: undefined,
})(({ account }) => ({
  wallet: preloadedWalletReducerState({ account }),
})) as (options?: PreloadedSharedStateOptions) => PreloadedState<WalletPackageState>

type WalletSelectorTestStateOptions = {
  account?: Account
  wallet?: Partial<WalletSliceState>
  transactions?: TransactionsState
}

/** Composes wallet package preloaded state for selector tests (wallet slice + transactions). */
export function createWalletSelectorTestState({
  account = signerMnemonicAccount(),
  wallet,
  transactions = {},
}: WalletSelectorTestStateOptions = {}): WalletState {
  const preloaded = preloadedWalletPackageState({ account })
  return {
    ...preloaded,
    wallet: {
      ...preloadedWalletReducerState({ account }),
      ...wallet,
    },
    transactions,
  } as WalletState
}

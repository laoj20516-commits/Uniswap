import { PreloadedState } from 'redux'
import { ExtensionState } from 'src/store/extensionReducer'
import { createFixture } from 'uniswap/src/test/utils'
import { preloadedWalletPackageState } from 'wallet/src/test/fixtures'

type PreloadedExtensionStateOptions = Record<string, never>

function createPreloadedExtensionState(): PreloadedState<ExtensionState> {
  return {
    ...preloadedWalletPackageState(),
  }
}

export const preloadedExtensionState: () => PreloadedState<ExtensionState> = createFixture<
  PreloadedState<ExtensionState>,
  PreloadedExtensionStateOptions
>({})(createPreloadedExtensionState)

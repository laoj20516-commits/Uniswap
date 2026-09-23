/**
 * Navigation providers for Extension surfaces (aligned with Uniswap/interface
 * `apps/extension/src/app/navigation/providers.tsx`).
 *
 * Onboarding does not host Home/Swap/Send; pass no-op navigators so shared wallet
 * UI that calls `useWalletNavigation` still mounts under a provider.
 */
import { PropsWithChildren } from 'react'
import noop from 'utilities/src/react/noop'
import {
  WalletNavigationContextState,
  WalletNavigationProvider,
} from 'wallet/src/contexts/WalletNavigationContext'

const onboardingNavigationNoops: WalletNavigationContextState = {
  navigateToAccountActivityList: noop,
  navigateToAccountTokenList: noop,
  navigateToBuyOrReceiveWithEmptyWallet: noop,
  navigateToExternalProfile: noop,
  navigateToFiatOnRamp: noop,
  navigateToNftDetails: noop,
  navigateToNftCollection: noop,
  navigateToSwapFlow: noop,
  navigateToTokenDetails: noop,
  navigateToPoolDetails: noop,
  navigateToReceive: noop,
  navigateToSend: noop,
  handleShareNft: noop,
  handleShareToken: noop,
}

export function OnboardingNavigationProvider({ children }: PropsWithChildren): JSX.Element {
  return (
    <WalletNavigationProvider {...onboardingNavigationNoops}>{children}</WalletNavigationProvider>
  )
}

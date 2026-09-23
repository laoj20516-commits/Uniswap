import AuthenticatedHeader from 'components/AccountDrawer/AuthenticatedHeader'
import LanguageMenu from 'components/AccountDrawer/LanguageMenu'
import LocalCurrencyMenu from 'components/AccountDrawer/LocalCurrencyMenu'
import { LimitsMenu } from 'components/AccountDrawer/MiniPortfolio/Limits/LimitsMenu'
import { UniExtensionPoolsMenu } from 'components/AccountDrawer/MiniPortfolio/Pools/UniExtensionPoolsMenu'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import PasskeyMenu from 'components/AccountDrawer/PasskeyMenu/PasskeyMenu'
import PortfolioBalanceMenu from 'components/AccountDrawer/PortfolioBalanceMenu'
import SmartWalletSettingsMenu from 'components/AccountDrawer/SmartWalletSettingsMenu'
import SettingsMenu from 'components/AccountDrawer/SettingsMenu'
import { MenuState, miniPortfolioMenuStateAtom } from 'components/AccountDrawer/constants'
import WalletModal from 'components/WalletModal'
import { OtherWalletsModal } from 'components/WalletModal/OtherWalletsModal'
import Column from 'components/deprecated/Column'
import { useAccount } from 'hooks/useAccount'
import usePrevious from 'hooks/usePrevious'
import { getDefaultStore, useAtom } from 'jotai'
import { passkeyMenuModalStateAtom } from 'state/passkeyMenuModalState'
import { passkeyMenuPendingVerifyAtom } from 'state/passkeyMenuPendingVerify'
import { passkeyMenuVerifyCredentialAtom } from 'state/passkeyMenuVerifyCredential'
import styled from 'lib/styled-components'
import { useCallback, useEffect, useMemo } from 'react'
import { TransitionItem } from 'ui/src/animations'
import { isWebAuthnCeremonyInProgress } from 'uniswap/src/features/passkey/passkey'
import { InterfaceEventNameLocal } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'

const DefaultMenuWrap = styled(Column)`
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
`

function DefaultMenu() {
  const account = useAccount()

  const [menu, setMenu] = useAtom(miniPortfolioMenuStateAtom)
  const openSettings = useCallback(() => setMenu(MenuState.SETTINGS), [setMenu])
  const closeSettings = useCallback(() => setMenu(MenuState.DEFAULT), [setMenu])
  const openLanguageSettings = useCallback(() => setMenu(MenuState.LANGUAGE_SETTINGS), [setMenu])
  const openLocalCurrencySettings = useCallback(
    () => setMenu(MenuState.LOCAL_CURRENCY_SETTINGS),
    [setMenu],
  )
  const openPortfolioBalanceSettings = useCallback(
    () => setMenu(MenuState.PORTFOLIO_BALANCE),
    [setMenu],
  )
  const closeLimitsMenu = useCallback(() => setMenu(MenuState.DEFAULT), [setMenu])
  const { isOpen: drawerOpen } = useAccountDrawer()
  const openPasskeySettings = useCallback(() => setMenu(MenuState.PASSKEYS), [setMenu])
  const openSmartWalletSettings = useCallback(() => setMenu(MenuState.SMART_WALLET_SETTINGS), [setMenu])

  const prevMenu = usePrevious(menu)

  const animationDirection = useMemo(() => {
    const menuIndices = {
      [MenuState.DEFAULT]: 0,
      [MenuState.SETTINGS]: 1,
      [MenuState.POOLS]: 1,
      [MenuState.OTHER_WALLETS]: 1,
      [MenuState.LANGUAGE_SETTINGS]: 2,
      [MenuState.LOCAL_CURRENCY_SETTINGS]: 2,
      [MenuState.PORTFOLIO_BALANCE]: 2,
      [MenuState.LIMITS]: 2,
      [MenuState.PASSKEYS]: 2,
      [MenuState.SMART_WALLET_SETTINGS]: 2,
    } as const

    if (!prevMenu || prevMenu === menu) {
      return 'forward'
    }

    const newIndex = menuIndices[menu] ?? 2
    const oldIndex = menuIndices[prevMenu] ?? 2
    return newIndex > oldIndex ? 'forward' : 'backward'
  }, [menu, prevMenu])

  useEffect(() => {
    if (!drawerOpen && menu !== MenuState.DEFAULT) {
      if (isWebAuthnCeremonyInProgress()) {
        return undefined
      }
      // wait for the drawer to close before resetting the menu
      const timer = setTimeout(() => {
        if (!isWebAuthnCeremonyInProgress()) {
          closeSettings()
        }
      }, 250)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [drawerOpen, menu, closeSettings])

  useEffect(() => {
    if (menu === MenuState.DEFAULT) {
      return
    } // menu is closed, don't log

    sendAnalyticsEvent(InterfaceEventNameLocal.PortfolioMenuOpened, { name: menu })
  }, [menu])

  useEffect(() => {
    if (menu === MenuState.PASSKEYS || isWebAuthnCeremonyInProgress()) {
      return
    }
    const store = getDefaultStore()
    store.set(passkeyMenuModalStateAtom, undefined)
    store.set(passkeyMenuPendingVerifyAtom, undefined)
    store.set(passkeyMenuVerifyCredentialAtom, undefined)
  }, [menu])

  // eslint-disable-next-line consistent-return
  const SubMenu = useMemo(() => {
    switch (menu) {
      case MenuState.DEFAULT:
        return account.address ? (
          <AuthenticatedHeader account={account.address} openSettings={openSettings} />
        ) : (
          <WalletModal />
        )
      case MenuState.OTHER_WALLETS:
        return <OtherWalletsModal />
      case MenuState.SETTINGS:
        return (
          <SettingsMenu
            onClose={closeSettings}
            openLanguageSettings={openLanguageSettings}
            openLocalCurrencySettings={openLocalCurrencySettings}
            openPasskeySettings={openPasskeySettings}
            openPortfolioBalanceSettings={openPortfolioBalanceSettings}
            openSmartWalletSettings={openSmartWalletSettings}
          />
        )

      case MenuState.SMART_WALLET_SETTINGS:
        return <SmartWalletSettingsMenu onClose={openSettings} />

      case MenuState.LANGUAGE_SETTINGS:
        return <LanguageMenu onClose={openSettings} />
      case MenuState.PORTFOLIO_BALANCE:
        return <PortfolioBalanceMenu onClose={openSettings} />
      case MenuState.LOCAL_CURRENCY_SETTINGS:
        return <LocalCurrencyMenu onClose={openSettings} />
      case MenuState.LIMITS:
        return account.address ? (
          <LimitsMenu onClose={closeLimitsMenu} account={account.address} />
        ) : null
      case MenuState.POOLS:
        return account.address ? (
          <UniExtensionPoolsMenu account={account.address} onClose={closeLimitsMenu} />
        ) : null
      case MenuState.PASSKEYS:
        return null
      default:
        return null
    }
  }, [
    account.address,
    closeLimitsMenu,
    closeSettings,
    menu,
    openLanguageSettings,
    openLocalCurrencySettings,
    openPortfolioBalanceSettings,
    openPasskeySettings,
    openSettings,
    openSmartWalletSettings,
  ])

  return (
    <DefaultMenuWrap>
      {menu === MenuState.PASSKEYS ? (
        // WebAuthn list/add flows need a stable mount; AnimatePresence exit/enter was unmounting mid-ceremony.
        <PasskeyMenu onClose={openSettings} />
      ) : (
        <TransitionItem animationType={animationDirection} animation="100ms" childKey={menu}>
          {SubMenu}
        </TransitionItem>
      )}
    </DefaultMenuWrap>
  )
}

export default DefaultMenu

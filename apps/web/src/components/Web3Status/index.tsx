import { InterfaceElementName, InterfaceEventName } from 'uniswap/src/features/telemetry/events'
import PortfolioDrawer from 'components/AccountDrawer'
import { usePendingActivity } from 'components/AccountDrawer/MiniPortfolio/Activity/hooks'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import StatusIcon from 'components/Identicon/StatusIcon'
import { RecentlyConnectedModal } from 'components/Web3Status/RecentlyConnectedModal'
import { useAccountIdentifier } from 'components/Web3Status/useAccountIdentifier'
import { PrefetchBalancesWrapper } from 'graphql/data/apollo/AdaptiveTokenBalancesProvider'
import { useAccount } from 'hooks/useAccount'
import { useModalState } from 'hooks/useModalState'
import { atom, useAtom } from 'jotai'
import styled from 'lib/styled-components'
import { Portal } from 'nft/components/common/Portal'
import { RefObject, forwardRef, useCallback, useEffect, useRef } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useAppSelector } from 'state/hooks'
import { Button, ButtonProps, Flex, Popover, SpinningLoader } from 'ui/src'
import { Unitag } from 'ui/src/components/icons/Unitag'
import { breakpoints } from 'ui/src/theme'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { isPlaywrightEnv } from 'utilities/src/environment/env'

const TextStyled = styled.span<{ marginRight?: number }>`
  flex: 1 1 auto;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 1rem;
  width: fit-content;
  font-weight: 485;
  margin-right: ${({ marginRight = 0 }) => marginRight}px;
  color: ${({ theme }) => theme.neutral1};
`

const Web3StatusGeneric = forwardRef<HTMLDivElement, ButtonProps>(function Web3StatusGeneric(
  { children, testID, ...props },
  ref,
) {
  return (
    <Flex row ref={ref}>
      {/*
        Host TestID on plain Flex — not on animated Button.
        Existing registry: TestID.Web3StatusConnected / TestID.NavbarConnectWallet
        (`packages/uniswap/src/test/fixtures/testIDs.ts`). Do not dual-mount the same id on
        Button; that breaks Playwright strict mode. Button keeps a stable `animation` for
        Rules of Hooks (see resolveHostTestableButtonFrameProps).
      */}
      <Flex testID={testID} width="fit-content">
        <Button
          size="xsmall"
          emphasis="text-only"
          userSelect="none"
          hoverStyle={{ backgroundColor: '$surface1Hovered' }}
          {...props}
        >
          {children}
        </Button>
      </Flex>
    </Flex>
  )
})

const AddressAndChevronContainer = styled.div<{ $loading?: boolean }>`
  display: flex;
  opacity: ${({ $loading, theme }) => $loading && theme.opacity.disabled};
  align-items: center;

  @media only screen and (max-width: ${breakpoints.xl}px) {
    display: none;
  }
`

const ExistingUserCTAButton = forwardRef<HTMLDivElement, { onPress: () => void }>(
  function ExistingUserCTAButton({ onPress }, ref) {
    const { t } = useTranslation()

    const isEmbeddedWalletEnabled = useFeatureFlag(FeatureFlags.EmbeddedWallet)
    const isLogIn = isEmbeddedWalletEnabled

    return (
      <Button
        fill={false}
        size="small"
        variant="branded"
        emphasis="primary"
        tabIndex={0}
        ref={ref}
        onPress={onPress}
      >
        {isLogIn ? t('nav.logIn.button') : t('common.connect.button')}
      </Button>
    )
  },
)

export const Web3StatusRef = atom<RefObject<HTMLElement> | undefined>(undefined)

function Web3StatusInner() {
  const switchingChain = useAppSelector((state) => state.wallets.switchingChain)
  const account = useAccount()
  const ref = useRef<HTMLDivElement>(null)
  const [, setRef] = useAtom(Web3StatusRef)

  // To share the Connect button ref with the AccountDrawer modal so it doesn't trigger useOnClickOutside
  useEffect(() => {
    setRef(ref)
  }, [setRef])

  const accountDrawer = useAccountDrawer()
  const handleWalletDropdownClick = useCallback(() => {
    sendAnalyticsEvent(InterfaceEventName.ACCOUNT_DROPDOWN_BUTTON_CLICKED)
    if (account.address) {
      sendAnalyticsEvent(InterfaceEventName.MINI_PORTFOLIO_TOGGLED, { type: 'open' })
    }
    accountDrawer.toggle()
  }, [account.address, accountDrawer])

  const { hasPendingActivity, pendingActivityCount } = usePendingActivity()
  const { accountIdentifier, hasUnitag, hasRecent } = useAccountIdentifier()

  // Reconnecting / connecting UI when we still have a cached identifier (wagmi ≥2.9.4 handles iframe contexts).
  // Playwright cold auto-connect has no `recent` entry yet — still surface the connected affordance + identicon.
  if (
    (account.isConnecting || account.isReconnecting) &&
    (hasRecent || isPlaywrightEnv())
  ) {
    return (
      <Web3StatusGeneric
        testID={TestID.Web3StatusConnected}
        opacity={0.6}
        onPress={handleWalletDropdownClick}
        ref={ref}
        icon={<StatusIcon size={24} showMiniIcons={false} />}
      >
        <AddressAndChevronContainer $loading={true}>
          <TextStyled marginRight={hasUnitag ? 32 : 0}>
            {accountIdentifier}
          </TextStyled>
          {hasUnitag ? <Unitag size={18} /> : undefined}
        </AddressAndChevronContainer>
      </Web3StatusGeneric>
    )
  }

  if (account.address) {
    return (
      <Web3StatusGeneric
        testID={TestID.Web3StatusConnected}
        onPress={handleWalletDropdownClick}
        ref={ref}
        opacity={switchingChain || hasPendingActivity ? 0.6 : 1}
        icon={
          hasPendingActivity ? (
            <SpinningLoader size={24} />
          ) : (
            <StatusIcon size={24} showMiniIcons={false} />
          )
        }
      >
        {hasPendingActivity ? (
          <TextStyled>
            <Trans i18nKey="activity.pending" values={{ pendingActivityCount }} />
          </TextStyled>
        ) : (
          <AddressAndChevronContainer>
            <TextStyled marginRight={hasUnitag ? 32 : 0}>
              {accountIdentifier}
            </TextStyled>
            {hasUnitag && <Unitag size={18} />}
          </AddressAndChevronContainer>
        )}
      </Web3StatusGeneric>
    )
  }

  return (
    <Trace
      logPress
      eventOnTrigger={InterfaceEventName.CONNECT_WALLET_BUTTON_CLICKED}
      element={InterfaceElementName.CONNECT_WALLET_BUTTON}
    >
      {/* eslint-disable-next-line react/forbid-elements */}
      <div
        data-testid={TestID.NavbarConnectWallet}
        onKeyDown={(e) => e.key === 'Enter' && handleWalletDropdownClick()}
      >
        <ExistingUserCTAButton ref={ref} onPress={handleWalletDropdownClick} />
      </div>
    </Trace>
  )
}

export default function Web3Status() {
  const { isOpen: recentlyConnectedModalIsOpen } = useModalState(ModalName.RecentlyConnectedModal)
  return (
    <PrefetchBalancesWrapper>
      <Popover
        placement="bottom"
        stayInFrame
        allowFlip
        open={recentlyConnectedModalIsOpen}
        offset={{ mainAxis: 8, crossAxis: -4 }}
      >
        <Popover.Trigger>
          <Web3StatusInner />
        </Popover.Trigger>
        <RecentlyConnectedModal />
      </Popover>
      <Portal>
        <PortfolioDrawer />
      </Portal>
    </PrefetchBalancesWrapper>
  )
}

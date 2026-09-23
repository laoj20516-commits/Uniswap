import { Alignment, Fit, Layout, useRive, type UseRiveParameters } from '@rive-app/react-canvas'
import { useMemo } from 'react'

import { Wallet } from 'pages/Landing/components/Icons'
import { PillButton } from 'pages/Landing/components/cards/PillButton'
import ValuePropCard from 'pages/Landing/components/cards/ValuePropCard'
import { useTranslation } from 'react-i18next'
import { useIsDarkMode } from 'theme/components/ThemeToggle'
import { Flex, useSporeColors } from 'ui/src'

/** Subset of {@link UseRiveParameters} injectable in tests (fixture riv / artboard). */
export type DownloadWalletCardRiveHookPatch = {
  src?: string
  artboard?: string
  stateMachines?: string | string[]
  animations?: string | string[]
}

type DownloadWalletCardProps = {
  /** Test / integration injection for light-mode Rive parameters. */
  lightRive?: DownloadWalletCardRiveHookPatch
  /** Test / integration injection for dark-mode Rive parameters. */
  darkRive?: DownloadWalletCardRiveHookPatch
}

const DEFAULT_LIGHT_RIVE: UseRiveParameters = {
  src: '/rive/landing-page.riv',
  artboard: 'Mobile-Light',
  stateMachines: 'Animation',
  layout: new Layout({ fit: Fit.Contain, alignment: Alignment.BottomCenter }),
}

const DEFAULT_DARK_RIVE: UseRiveParameters = {
  src: '/rive/landing-page.riv',
  artboard: 'Mobile-Dark',
  stateMachines: 'Animation',
  layout: new Layout({ fit: Fit.Contain, alignment: Alignment.BottomCenter }),
}

export function DownloadWalletCard({ lightRive, darkRive }: DownloadWalletCardProps = {}) {
  const theme = useSporeColors()
  const isDarkMode = useIsDarkMode()
  const { t } = useTranslation()

  const riveParameters = useMemo((): UseRiveParameters => {
    if (isDarkMode) {
      return { ...DEFAULT_DARK_RIVE, ...darkRive }
    }
    return { ...DEFAULT_LIGHT_RIVE, ...lightRive }
  }, [isDarkMode, darkRive, lightRive])

  const { rive, RiveComponent: Animation } = useRive(riveParameters)

  return (
    <ValuePropCard
      href="https://wallet.uniswap.org/"
      minHeight={500}
      color="$accent1"
      backgroundColor="rgba(252, 114, 255, 0.12)"
      button={
        <PillButton
          color={theme.accent1.val}
          label={t('common.uniswapWallet')}
          icon={<Wallet size="24px" fill={theme.accent1.val} />}
        />
      }
      titleText={t('common.walletForSwapping')}
    >
      <Flex width="100%" height="75%" position="absolute" m="auto" bottom={0} zIndex={1}>
        <Animation onMouseEnter={() => rive?.play()} />
      </Flex>
    </ValuePropCard>
  )
}

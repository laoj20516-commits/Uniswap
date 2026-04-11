import { Flex, useSporeColors } from 'ui/src'
import { SmartWallet } from 'ui/src/components/icons'

/** Accent tile + Smart Wallet glyph — shared by educational, post-swap nudge, and created modals. */
export function SmartWalletModalBrandIcon(): JSX.Element {
  const colors = useSporeColors()
  return (
    <Flex
      backgroundColor="$accent2"
      borderRadius="$rounded12"
      height="$spacing48"
      width="$spacing48"
      alignItems="center"
      justifyContent="center"
      mb="$spacing4"
    >
      <SmartWallet color={colors.accent1?.val} size="$icon.24" />
    </Flex>
  )
}

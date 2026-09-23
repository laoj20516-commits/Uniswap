import { BlockedAddressWarning } from 'uniswap/src/features/transactions/modals/BlockedAddressWarning'

/**
 * Blocked-address callout styled for the swap form footer (flush with the bottom of the form card).
 */
export function SwapFooterBlockedAddressWarning(): JSX.Element {
  return (
    <BlockedAddressWarning
      row
      alignItems="center"
      alignSelf="stretch"
      backgroundColor="$surface2"
      borderBottomLeftRadius="$rounded16"
      borderBottomRightRadius="$rounded16"
      flexGrow={1}
      px="$spacing16"
      py="$spacing12"
    />
  )
}

import { Flex } from 'ui/src'
import { iconSizes } from 'ui/src/theme'
import { AddressDisplay } from 'wallet/src/components/accounts/AddressDisplay'

export function TransactionParticipantDisplay({ address }: { address: string }): JSX.Element {
  return (
    <Flex centered flexDirection="row" gap="$spacing4">
      <AddressDisplay
        hideAddressInSubtitle
        disableForcedWidth
        address={address}
        horizontalGap="$spacing6"
        size={iconSizes.icon16}
        variant="body3"
      />
    </Flex>
  )
}

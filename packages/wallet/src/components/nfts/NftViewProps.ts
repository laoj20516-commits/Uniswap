import { NFTItem } from 'wallet/src/features/nfts/types'
import type { Address } from 'viem'

export type NftViewProps = {
  item: NFTItem
  index?: number
  onPress: () => void
}

export type NftViewWithContextMenuProps = NftViewProps & {
  owner: Address
}

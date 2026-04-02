import React from 'react'
import { CollectionPreviewCard } from 'src/features/nfts/item/CollectionPreviewCard'
import { NFT_COLLECTION } from 'uniswap/src/test/fixtures'
import renderer from 'react-test-renderer'

type MockChildrenProps = {
  children?: React.ReactNode
}

jest.mock('ui/src', () => ({
  Flex: ({ children }: MockChildrenProps) => children ?? null,
  Text: ({ children }: MockChildrenProps) => children ?? null,
  TouchableArea: ({ children }: MockChildrenProps) => children ?? null,
  useSporeColors: () => ({
    surface2: { val: '#111111' },
    neutral1: { val: '#ffffff' },
  }),
  RotatableChevron: () => null,
  Verified: () => null,
}))

jest.mock('src/features/nfts/collection/ListPriceCard', () => ({
  PriceAmount: () => null,
}))
jest.mock('wallet/src/features/images/NFTViewer', () => ({
  NFTViewer: () => null,
}))

it('renders collection preview card', () => {
  const tree = renderer.create(
    <CollectionPreviewCard collection={NFT_COLLECTION} loading={false} onPress={(): null => null} />,
  )
  expect(tree.toJSON()).toBeTruthy()
  tree.unmount()
})

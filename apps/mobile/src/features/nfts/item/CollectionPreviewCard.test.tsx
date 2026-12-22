import React from 'react'
import { I18nextProvider } from 'react-i18next'
import renderer from 'react-test-renderer'
import { CollectionPreviewCard } from 'src/features/nfts/item/CollectionPreviewCard'
import i18n from 'uniswap/src/i18n'
import { NFT_COLLECTION } from 'uniswap/src/test/fixtures'

type MockChildrenProps = {
  children?: React.ReactNode
}

jest.mock('ui/src/hooks/useSporeColors', () => ({
  useSporeColors: () => ({
    surface2: { val: '#111111' },
    neutral1: { val: '#ffffff' },
  }),
}))

jest.mock('ui/src/components/icons', () => ({
  RotatableChevron: () => null,
  Verified: () => null,
}))

jest.mock('ui/src', () => ({
  Flex: ({ children }: MockChildrenProps) => children ?? null,
  Text: ({ children }: MockChildrenProps) => children ?? null,
  TouchableArea: ({ children }: MockChildrenProps) => children ?? null,
}))

jest.mock('src/features/nfts/collection/ListPriceCard', () => ({
  PriceAmount: () => null,
}))
jest.mock('wallet/src/features/images/NFTViewer', () => ({
  NFTViewer: () => null,
}))

it('renders collection preview card', () => {
  const tree = renderer.create(
    <I18nextProvider i18n={i18n}>
      <CollectionPreviewCard collection={NFT_COLLECTION} loading={false} onPress={(): null => null} />
    </I18nextProvider>,
  )
  expect(tree.toJSON()).toBeTruthy()
  tree.unmount()
})

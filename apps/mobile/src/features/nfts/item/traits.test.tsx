import React from 'react'
import { NFTTraitCard } from 'src/features/nfts/item/traits'
import { NFT_ASSET_TRAIT } from 'uniswap/src/test/fixtures'
import renderer from 'react-test-renderer'

type MockChildrenProps = {
  children?: React.ReactNode
}

jest.mock('ui/src/hooks/useSporeColors', () => ({
  useSporeColors: () => ({
    surface2: { val: '#111111' },
    neutral1: { val: '#ffffff' },
    neutral2: { get: () => '#999999' },
  }),
}))

jest.mock('ui/src', () => ({
  Flex: ({ children }: MockChildrenProps) => children ?? null,
  Text: ({ children }: MockChildrenProps) => children ?? null,
}))

it('renders trait card', () => {
  const tree = renderer.create(<NFTTraitCard trait={NFT_ASSET_TRAIT} />)
  expect(tree.toJSON()).toBeTruthy()
  tree.unmount()
})

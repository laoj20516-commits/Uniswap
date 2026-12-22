import type { Meta, StoryObj } from '@storybook/react'
import { Flex, Text } from 'ui/src'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getChainLabel } from 'uniswap/src/features/chains/utils'

const meta = {
  title: 'Uniswap/Chains/Labels',
  tags: ['autodocs'],
} satisfies Meta

export default meta

type Story = StoryObj<typeof meta>

const SAMPLE_CHAINS = [
  UniverseChainId.Mainnet,
  UniverseChainId.Polygon,
  UniverseChainId.ArbitrumOne,
  UniverseChainId.Optimism,
  UniverseChainId.Base,
] as const

/** Renders `getChainLabel` for a fixed set of supported `UniverseChainId` values (production chain metadata). */
export const ChainLabels: Story = {
  render: () => (
    <Flex gap="$spacing8" p="$spacing16">
      {SAMPLE_CHAINS.map((id) => (
        <Text key={id} variant="body3">
          {String(id)} — {getChainLabel(id)}
        </Text>
      ))}
    </Flex>
  ),
}

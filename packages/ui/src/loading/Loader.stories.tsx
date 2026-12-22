import type { Meta, StoryObj } from '@storybook/react'
import { Flex } from 'ui/src/components/layout'
import { Loader } from 'ui/src/loading/Loader'

const meta = {
  title: 'UI/Loading/Loader',
  tags: ['autodocs'],
} satisfies Meta

export default meta

type Story = StoryObj<typeof meta>

/** Skeleton loaders used in search, lists, and portfolio surfaces. */
export const Token: Story = {
  render: () => (
    <Flex p="$spacing16" width={360}>
      <Loader.Token withPrice repeat={3} />
    </Flex>
  ),
}

export const Wallets: Story = {
  render: () => (
    <Flex p="$spacing16" width={360}>
      <Loader.Wallets repeat={2} />
    </Flex>
  ),
}

export const TransactionStack: Story = {
  render: () => (
    <Flex p="$spacing16" width={360}>
      <Loader.Transaction repeat={2} />
    </Flex>
  ),
}

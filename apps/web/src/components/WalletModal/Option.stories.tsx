import type { Meta, StoryObj } from '@storybook/react'
import { Option } from 'components/WalletModal/Option'
import {
  createUseSignInWithPasskeyTestStub,
  toPasskeySlice,
} from 'hooks/useSignInWithPasskeyTestStub'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { FeatureFlags, FeatureFlagClient, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import { Flex } from 'ui/src'

const embeddedWalletGateName = getFeatureFlagName(FeatureFlags.EmbeddedWallet, FeatureFlagClient.Web)

const meta = {
  title: 'Web/WalletModal/Option',
  component: Option,
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <Flex backgroundColor="$background" maxWidth={400} p="$spacing16" width="100%">
        <Story />
      </Flex>
    ),
  ],
} satisfies Meta<typeof Option>

export default meta

type Story = StoryObj<typeof meta>

export const WalletConnect: Story = {
  args: {
    connectorId: CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID,
  },
}

export const EmbeddedPasskeyIdle: Story = {
  args: {
    connectorId: CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID,
    passkeyOverride: toPasskeySlice(createUseSignInWithPasskeyTestStub()),
  },
  decorators: [
    (Story) => (
      <StatsigTestProvider gateValues={{ [embeddedWalletGateName]: true }}>
        <Story />
      </StatsigTestProvider>
    ),
  ],
}

export const EmbeddedPasskeyPending: Story = {
  args: {
    connectorId: CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID,
    passkeyOverride: toPasskeySlice(createUseSignInWithPasskeyTestStub({ state: 'pending' })),
  },
  decorators: [
    (Story) => (
      <StatsigTestProvider gateValues={{ [embeddedWalletGateName]: true }}>
        <Story />
      </StatsigTestProvider>
    ),
  ],
}

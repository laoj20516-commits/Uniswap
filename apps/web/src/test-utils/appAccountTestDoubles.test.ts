import type { UseAccountReturnType } from 'hooks/useAccount'
import { getAddress } from 'viem'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  createMockAppAccountChainOnly,
  createMockAppAccountConnected,
  createMockAppAccountDisconnected,
  type MockAppAccountConnected,
  type MockAppAccountDisconnected,
} from 'test-utils/appAccountTestDoubles'

const CONNECTED_TEST_ADDRESS = getAddress('0x1111111111111111111111111111111111111111')
const CHAIN_ONLY_SENTINEL_ADDRESS = getAddress('0x0000000000000000000000000000000000000001')

describe('appAccountTestDoubles', () => {
  it('should return disconnected account assignable to UseAccountReturnType without unknown cast', () => {
    const account: MockAppAccountDisconnected = createMockAppAccountDisconnected()
    const asAppAccount: UseAccountReturnType = account

    expect(account.status).toBe('disconnected')
    expect(account.address).toBeUndefined()
    expect(account.chainId).toBeUndefined()
    expect(asAppAccount.isDisconnected).toBe(true)
  })

  it('should return connected account with UniverseChainId chainId', () => {
    const account: MockAppAccountConnected = createMockAppAccountConnected({
      address: CONNECTED_TEST_ADDRESS,
      chainId: UniverseChainId.Mainnet,
    })
    const asAppAccount: UseAccountReturnType = account

    expect(account.status).toBe('connected')
    expect(account.chainId).toBe(UniverseChainId.Mainnet)
    expect(asAppAccount.isConnected).toBe(true)
  })

  it('should build chain-only fixture as a connected account shell', () => {
    const account = createMockAppAccountChainOnly(UniverseChainId.Base)
    expect(account.status).toBe('connected')
    expect(account.chainId).toBe(UniverseChainId.Base)
    expect(account.address).toBe(CHAIN_ONLY_SENTINEL_ADDRESS)
  })
})

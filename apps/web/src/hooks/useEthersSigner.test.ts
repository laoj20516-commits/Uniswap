import { clientToSigner, useEthersSigner } from 'hooks/useEthersSigner'
import { useConnectorClient } from 'hooks/wagmiConnectorClientHook'
import { mocked } from 'test-utils/mocked'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  createMockUseConnectorClientPending,
  createMockUseConnectorClientSuccess,
  createMockViemWalletClientStub,
  type MockWagmiConnectorClient,
} from 'test-utils/wagmiHookTestDoubles'
import { createWalletClient, http } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { mainnet } from 'viem/chains'

jest.mock('hooks/wagmiConnectorClientHook', () => ({
  ...jest.requireActual('hooks/wagmiConnectorClientHook'),
  useConnectorClient: jest.fn(),
}))

const TEST_ACCOUNT = privateKeyToAccount(generatePrivateKey())

/** Production-shaped connector client for `useConnectorClient().data`. */
function createTestWagmiConnectorClient(): MockWagmiConnectorClient {
  return createMockViemWalletClientStub(
    createWalletClient({
      account: TEST_ACCOUNT,
      chain: mainnet,
      transport: http(),
    }),
  )
}

describe('clientToSigner', () => {
  it('returns undefined when client is missing', () => {
    expect(clientToSigner(undefined)).toBeUndefined()
    expect(clientToSigner(null)).toBeUndefined()
  })

  it('returns undefined when wallet client has no account', () => {
    const clientWithoutAccount = createMockViemWalletClientStub(
      createWalletClient({
        chain: mainnet,
        transport: http(),
      }),
    )

    expect(clientToSigner(clientWithoutAccount)).toBeUndefined()
  })

  it('returns JsonRpcSigner for a connected wagmi connector client', async () => {
    const signer = clientToSigner(createTestWagmiConnectorClient())
    expect(signer).toBeDefined()
    expect(signer?.provider).toBeDefined()
    await expect(signer?.getAddress()).resolves.toBe(TEST_ACCOUNT.address)
  })
})

describe('useEthersSigner', () => {
  beforeEach(() => {
    mocked(useConnectorClient).mockReturnValue(createMockUseConnectorClientPending())
  })

  it('returns undefined when connector client is not connected', async () => {
    const { result } = await renderHookAndFlush(() => useEthersSigner())
    expect(result.current).toBeUndefined()
  })

  it('returns signer when connector client is connected', async () => {
    mocked(useConnectorClient).mockReturnValue(
      createMockUseConnectorClientSuccess(createTestWagmiConnectorClient()),
    )

    const { result } = await renderHookAndFlush(() => useEthersSigner())

    expect(result.current).toBeDefined()
    expect(result.current?.provider).toBeDefined()
  })
})

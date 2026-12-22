import { embeddedWalletProvider } from 'connection/EmbeddedWalletProvider'
import type { EmbeddedWalletState } from 'state/embeddedWallet/store'
import * as embeddedWalletStore from 'state/embeddedWallet/store'
import { ResourceUnavailableRpcError } from 'viem'

jest.mock('state/embeddedWallet/store', () => ({
  getEmbeddedWalletState: jest.fn(() => ({
    walletAddress: null,
    linkedWalletAddresses: [],
    chainId: 1,
    isConnected: false,
  })),
  getEmbeddedWalletAccountAddresses: jest.fn(() => []),
  setChainId: jest.fn(),
}))

const baseState = (): EmbeddedWalletState => ({
  walletAddress: null,
  linkedWalletAddresses: [],
  chainId: 1,
  isConnected: false,
})

const testAddress = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as const

describe('EmbeddedWalletProvider eth_accounts / eth_requestAccounts', () => {
  beforeEach(() => {
    jest.mocked(embeddedWalletStore.getEmbeddedWalletState).mockImplementation(() => baseState())
    jest.mocked(embeddedWalletStore.getEmbeddedWalletAccountAddresses).mockReturnValue([])
  })

  it('should return empty eth_accounts when wallet address exists but session is not connected', async () => {
    jest.mocked(embeddedWalletStore.getEmbeddedWalletState).mockReturnValue({
      ...baseState(),
      walletAddress: testAddress,
      isConnected: false,
    })
    jest.mocked(embeddedWalletStore.getEmbeddedWalletAccountAddresses).mockReturnValue([testAddress])

    const accounts = (await embeddedWalletProvider.request({ method: 'eth_accounts' })) as string[]
    expect(accounts).toEqual([])
  })

  it('should reject eth_requestAccounts when no wallet address', async () => {
    await expect(embeddedWalletProvider.request({ method: 'eth_requestAccounts' })).rejects.toMatchObject({
      code: ResourceUnavailableRpcError.code,
    })
  })

  it('should reject eth_requestAccounts when wallet exists but session is not connected', async () => {
    jest.mocked(embeddedWalletStore.getEmbeddedWalletState).mockReturnValue({
      ...baseState(),
      walletAddress: testAddress,
      isConnected: false,
    })
    jest.mocked(embeddedWalletStore.getEmbeddedWalletAccountAddresses).mockReturnValue([testAddress])

    await expect(embeddedWalletProvider.request({ method: 'eth_requestAccounts' })).rejects.toMatchObject({
      code: ResourceUnavailableRpcError.code,
    })
  })

  it('should emit empty accountsChanged when session is not connected even if persisted addresses exist', () => {
    jest.mocked(embeddedWalletStore.getEmbeddedWalletState).mockReturnValue({
      ...baseState(),
      walletAddress: testAddress,
      isConnected: false,
    })
    jest.mocked(embeddedWalletStore.getEmbeddedWalletAccountAddresses).mockReturnValue([testAddress])

    const listener = jest.fn()
    embeddedWalletProvider.on('accountsChanged', listener)
    embeddedWalletProvider.emitAccountsChanged()
    embeddedWalletProvider.removeListener('accountsChanged', listener)

    expect(listener).toHaveBeenCalledWith([])
  })

  it('should emit authorized addresses on accountsChanged when connected', () => {
    jest.mocked(embeddedWalletStore.getEmbeddedWalletState).mockReturnValue({
      ...baseState(),
      walletAddress: testAddress,
      isConnected: true,
    })
    jest.mocked(embeddedWalletStore.getEmbeddedWalletAccountAddresses).mockReturnValue([testAddress])

    const listener = jest.fn()
    embeddedWalletProvider.on('accountsChanged', listener)
    embeddedWalletProvider.emitAccountsChanged()
    embeddedWalletProvider.removeListener('accountsChanged', listener)

    expect(listener).toHaveBeenCalledWith([testAddress])
  })

  it('should return normalized accounts for eth_requestAccounts and eth_accounts when connected', async () => {
    jest.mocked(embeddedWalletStore.getEmbeddedWalletState).mockReturnValue({
      ...baseState(),
      walletAddress: testAddress,
      isConnected: true,
    })
    jest.mocked(embeddedWalletStore.getEmbeddedWalletAccountAddresses).mockReturnValue([testAddress])

    const requested = (await embeddedWalletProvider.request({
      method: 'eth_requestAccounts',
    })) as string[]
    const listed = (await embeddedWalletProvider.request({ method: 'eth_accounts' })) as string[]

    expect(requested).toEqual([testAddress])
    expect(listed).toEqual([testAddress])
  })

  it('should return unsupported wallet_getCapabilities instead of throwing', async () => {
    const caps = await embeddedWalletProvider.request({
      method: 'wallet_getCapabilities',
      params: [testAddress, ['0x1']],
    })
    expect(caps).toEqual({
      '0x1': {
        atomic: { status: 'unsupported' },
        eip7702: { status: 'unsupported' },
      },
    })
  })
})

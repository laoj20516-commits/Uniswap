import { createWalletClient, http } from 'viem'
import { mainnet } from 'viem/chains'
import { asWalletClient, resolveWalletActiveChainId } from 'utils/walletClientChain'

describe('walletClientChain', () => {
  it('should resolve chain id via getChainId when present', async () => {
    const getChainId = jest.fn().mockResolvedValue(1)
    const walletClient = { getChainId, chain: mainnet }

    await expect(resolveWalletActiveChainId(walletClient)).resolves.toBe(1)
    expect(getChainId).toHaveBeenCalled()
  })

  it('should fall back to walletClient.chain.id when getChainId is absent', async () => {
    const walletClient = { chain: mainnet }

    await expect(resolveWalletActiveChainId(walletClient)).resolves.toBe(mainnet.id)
  })

  it('should narrow wagmi wallet client data to WalletClient', () => {
    const client = createWalletClient({ chain: mainnet, transport: http() })
    expect(asWalletClient(client)).toBe(client)
    expect(asWalletClient(null)).toBeNull()
    expect(asWalletClient(undefined)).toBeNull()
  })
})

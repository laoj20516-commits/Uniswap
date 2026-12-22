import { Web3Provider } from '@ethersproject/providers'
import {
  buildEthersWeb3Network,
  viemClientToJsonRpcSigner,
  viemClientToWeb3Provider,
} from 'uniswap/src/features/providers/viemClientToEthersProject'
import { createWalletClient, http } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { mainnet } from 'viem/chains'

describe(buildEthersWeb3Network, () => {
  it('should build network from viem chain', () => {
    expect(buildEthersWeb3Network(mainnet)).toEqual({
      chainId: mainnet.id,
      name: mainnet.name,
      ensAddress: mainnet.contracts?.ensRegistry?.address,
    })
  })

  it('should fall back to chainId when chain is missing', () => {
    expect(buildEthersWeb3Network(undefined, 42161)).toEqual({
      chainId: 42161,
      name: 'Unsupported',
    })
  })
})

describe(viemClientToWeb3Provider, () => {
  const account = privateKeyToAccount(generatePrivateKey())

  it('should return undefined without client', () => {
    expect(viemClientToWeb3Provider(undefined)).toBeUndefined()
  })

  it('should wrap transport in Web3Provider and reuse WeakMap cache', () => {
    const client = createWalletClient({
      account,
      chain: mainnet,
      transport: http(),
    })
    const cache = new WeakMap()
    const first = viemClientToWeb3Provider(client, { cache })
    const second = viemClientToWeb3Provider(client, { cache })

    expect(first).toBeInstanceOf(Web3Provider)
    expect(second).toBe(first)
  })
})

describe(viemClientToJsonRpcSigner, () => {
  const account = privateKeyToAccount(generatePrivateKey())

  it('should return undefined when account is missing', () => {
    const client = createWalletClient({ chain: mainnet, transport: http() })
    expect(viemClientToJsonRpcSigner(client)).toBeUndefined()
  })

  it('should return signer for connected client', async () => {
    const client = createWalletClient({
      account,
      chain: mainnet,
      transport: http(),
    })
    const signer = viemClientToJsonRpcSigner(client)
    expect(signer).toBeDefined()
    await expect(signer?.getAddress()).resolves.toBe(account.address)
  })
})

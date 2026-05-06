import { RPCType, UniverseChainId } from 'uniswap/src/features/chains/types'
import { createEthersProvider } from 'uniswap/src/features/providers/createEthersProvider'
import { getEnsMainnetRpcTypeForReads, resolveMainnetEnsReadHttpUrl } from 'uniswap/src/features/ens/ensMainnetReadRpcUrl'

describe('ensMainnetReadRpcUrl', () => {
  describe('getEnsMainnetRpcTypeForReads', () => {
    it('always returns Public (ENS reads do not use private RPC routing)', () => {
      expect(getEnsMainnetRpcTypeForReads()).toBe(RPCType.Public)
    })
  })

  describe('resolveMainnetEnsReadHttpUrl', () => {
    it('returns a URL string aligned with createEthersProvider(Mainnet, Public)', () => {
      const fromResolver = resolveMainnetEnsReadHttpUrl()
      const fromFactory = createEthersProvider(UniverseChainId.Mainnet, RPCType.Public)
      expect(fromResolver).toBeTruthy()
      expect(fromFactory).toBeTruthy()
      const factoryUrl =
        typeof fromFactory!.connection === 'string'
          ? fromFactory!.connection
          : (fromFactory!.connection as { url: string }).url
      expect(fromResolver).toBe(factoryUrl)
    })
  })
})

import { NONFUNGIBLE_POSITION_MANAGER_ADDRESSES } from '@uniswap/sdk-core'
import NFTPositionManagerJSON from '@uniswap/v3-periphery/artifacts/contracts/NonfungiblePositionManager.sol/NonfungiblePositionManager.json'
import { Interface } from 'ethers/lib/utils'
import { owner } from 'test-utils/pools/fixtures'
import {
  setJestNpmPositionStubScenario,
  tryEncodeNpmOrInterfaceMulticallEthCallReturn,
} from 'test-utils/jestNpmPositionManagerRpcFixtures'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const npmInterface = new Interface(NFTPositionManagerJSON.abi)

describe('jestNpmPositionManagerRpcFixtures', () => {
  it('should encode mainnet balanceOf as 1 for one-mainnet-position', () => {
    setJestNpmPositionStubScenario('one-mainnet-position')
    const npm = NONFUNGIBLE_POSITION_MANAGER_ADDRESSES[UniverseChainId.Mainnet]
    const data = npmInterface.encodeFunctionData('balanceOf', [owner])
    const encoded = tryEncodeNpmOrInterfaceMulticallEthCallReturn(
      npm as `0x${string}`,
      data as `0x${string}`,
      UniverseChainId.Mainnet,
    )
    expect(encoded).toBeDefined()
    const balance = npmInterface.decodeFunctionResult('balanceOf', encoded!)[0]
    expect(balance.toNumber()).toBe(1)
  })

  it('should encode positions multicall results decodable by ethers', () => {
    setJestNpmPositionStubScenario('one-mainnet-position')
    const npm = NONFUNGIBLE_POSITION_MANAGER_ADDRESSES[UniverseChainId.Mainnet]
    const positionsCalldata = npmInterface.encodeFunctionData('positions', [1])
    const multicallData = npmInterface.encodeFunctionData('multicall', [[positionsCalldata]])
    const encoded = tryEncodeNpmOrInterfaceMulticallEthCallReturn(
      npm as `0x${string}`,
      multicallData as `0x${string}`,
      UniverseChainId.Mainnet,
    )
    expect(encoded).toBeDefined()
    const results = npmInterface.decodeFunctionResult('multicall', encoded!) as string[]
    const positionBytes = Array.isArray(results[0]) ? (results[0] as string[])[0] : results[0]
    const decoded = npmInterface.decodeFunctionResult('positions', positionBytes)
    expect(decoded.token0.toLowerCase()).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
  })
})

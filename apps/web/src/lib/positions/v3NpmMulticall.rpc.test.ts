import { MULTICALL_ADDRESSES, NONFUNGIBLE_POSITION_MANAGER_ADDRESSES } from '@uniswap/sdk-core'
import NFTPositionManagerJSON from '@uniswap/v3-periphery/artifacts/contracts/NonfungiblePositionManager.sol/NonfungiblePositionManager.json'
import MulticallJSON from '@uniswap/v3-periphery/artifacts/contracts/lens/UniswapInterfaceMulticall.sol/UniswapInterfaceMulticall.json'
import IUniswapV3PoolStateJSON from '@uniswap/v3-core/artifacts/contracts/interfaces/pool/IUniswapV3PoolState.sol/IUniswapV3PoolState.json'
import { Interface } from 'ethers/lib/utils'
import { RPC_PROVIDERS } from 'constants/providers'
import {
  getInterfaceMulticallReturnData,
  normalizeNpmMulticallReturnEntry,
} from 'lib/positions/v3NpmMulticall'
import { DEFAULT_MULTICALL_GAS_LIMIT } from 'lib/multicall/chunkedMulticall'
import { owner } from 'test-utils/pools/fixtures'
import { setJestNpmPositionStubScenario } from 'test-utils/jestNpmPositionManagerRpcFixtures'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getContract } from 'utilities/src/contracts/getContract'
import { NonfungiblePositionManager, UniswapInterfaceMulticall } from 'uniswap/src/abis/types/v3'

const poolInterface = new Interface(IUniswapV3PoolStateJSON.abi)

/**
 * Jest RPC integration: NPM + Interface Multicall against localhost stub (see jestNpmPositionManagerRpcFixtures).
 * Production UI uses Connect REST ListPositions instead of this on-chain path.
 */
describe('v3 NPM / interface multicall RPC fixtures', () => {
  beforeEach(() => {
    setJestNpmPositionStubScenario('one-mainnet-position')
  })

  it('should return NPM balance 1 on mainnet for one-mainnet-position scenario', async () => {
    const pm = getContract(
      NONFUNGIBLE_POSITION_MANAGER_ADDRESSES[UniverseChainId.Mainnet],
      NFTPositionManagerJSON.abi,
      RPC_PROVIDERS[UniverseChainId.Mainnet],
    ) as NonfungiblePositionManager

    const balance = await pm.balanceOf(owner)
    expect(balance.toNumber()).toBe(1)
  })

  it('should decode NPM multicall position details from the stub', async () => {
    const pm = getContract(
      NONFUNGIBLE_POSITION_MANAGER_ADDRESSES[UniverseChainId.Mainnet],
      NFTPositionManagerJSON.abi,
      RPC_PROVIDERS[UniverseChainId.Mainnet],
    ) as NonfungiblePositionManager

    const tokenIdCalldata = pm.interface.encodeFunctionData('tokenOfOwnerByIndex', [owner, 0])
    const tokenIdRaw = await pm.callStatic.multicall([tokenIdCalldata])
    const tokenId = normalizeNpmMulticallReturnEntry(tokenIdRaw[0])
    expect(pm.interface.decodeFunctionResult('tokenOfOwnerByIndex', tokenId)[0].toNumber()).toBe(1)

    const positionsCalldata = pm.interface.encodeFunctionData('positions', [1])
    const positionsRaw = await pm.callStatic.multicall([positionsCalldata])
    const positionsBytes = normalizeNpmMulticallReturnEntry(positionsRaw[0])
    const details = pm.interface.decodeFunctionResult('positions', positionsBytes)
    expect(details.token0.toLowerCase()).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
  })

  it('should decode interface multicall slot0 success from the stub', async () => {
    const multicall = getContract(
      MULTICALL_ADDRESSES[UniverseChainId.Mainnet],
      MulticallJSON.abi,
      RPC_PROVIDERS[UniverseChainId.Mainnet],
    ) as UniswapInterfaceMulticall

    const calls = [
      {
        target: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
        callData: poolInterface.encodeFunctionData('slot0'),
        gasLimit: DEFAULT_MULTICALL_GAS_LIMIT,
      },
    ]
    const raw = await multicall.callStatic.multicall(calls)
    const results = getInterfaceMulticallReturnData(raw)
    expect(results[0]?.success).toBe(true)
    const slot0 = poolInterface.decodeFunctionResult('slot0', results[0]!.returnData)
    expect(slot0.tick).toBeDefined()
  })
})

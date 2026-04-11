import { bytecode } from '@uniswap/v3-core/artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json'
import { defaultAbiCoder, getAddress, keccak256 } from '@laotl5342/ethers-v6-lib-utils'

export const POOL_BYTECODE_HASH = keccak256(bytecode)

export function computePoolAddress(factoryAddress: string, [tokenA, tokenB]: [string, string], fee: number): string {
  const [token0, token1] = tokenA.toLowerCase() < tokenB.toLowerCase() ? [tokenA, tokenB] : [tokenB, tokenA]
  const constructorArgumentsEncoded = defaultAbiCoder.encode(['address', 'address', 'uint24'], [token0, token1, fee])
  const create2Inputs = [
    '0xff',
    factoryAddress,
    keccak256(constructorArgumentsEncoded),
    POOL_BYTECODE_HASH,
  ]
  const sanitizedInputs = `0x${create2Inputs.map((i) => i.slice(2)).join('')}`
  return getAddress(`0x${keccak256(sanitizedInputs).slice(-40)}`)
}

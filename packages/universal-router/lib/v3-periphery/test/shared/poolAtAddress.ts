import { abi as POOL_ABI } from '@laotl5342/v3-core/artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json'
import type { SignerWithAddress } from '@nomiclabs/hardhat-ethers/signers'
import { Contract } from 'ethers'
import type { IUniswapV3Pool } from '@laotl5342/v3-core/typechain'

export default function poolAtAddress(address: string, wallet: SignerWithAddress): IUniswapV3Pool {
  return new Contract(address, POOL_ABI, wallet) as IUniswapV3Pool
}

import type { BaseContract, ContractRunner, ContractTransactionResponse } from 'ethers'

/** Minimal WETH9 surface used in swap-router tests (ethers v6). */
export interface IWETH9 extends BaseContract {
  deposit(overrides?: { value?: bigint | number }): Promise<ContractTransactionResponse>
  approve(spender: string, amount: bigint): Promise<ContractTransactionResponse>
  balanceOf(owner: string): Promise<bigint>
  transfer(to: string, amount: bigint): Promise<ContractTransactionResponse>
  connect(runner: ContractRunner): IWETH9
}

/** Minimal Uniswap V2 pair surface used in swap-router tests (ethers v6). */
export interface IUniswapV2Pair extends BaseContract {
  mint(to: string): Promise<ContractTransactionResponse>
  connect(runner: ContractRunner): IUniswapV2Pair
}

/** Minimal Uniswap V3 pool surface used in swap-router gas tests (ethers v6). */
export interface IUniswapV3Pool extends BaseContract {
  feeGrowthGlobal0X128(): Promise<bigint>
  feeGrowthGlobal1X128(): Promise<bigint>
  slot0(): Promise<{ tick: number }>
  connect(runner: ContractRunner): IUniswapV3Pool
}

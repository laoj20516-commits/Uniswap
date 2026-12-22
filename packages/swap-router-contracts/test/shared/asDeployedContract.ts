import type { BaseContract } from 'ethers'

/**
 * Hardhat `getContractFactory(...).deploy()` is typed as {@link BaseContract}, which does not
 * structurally overlap with TypeChain interfaces when `strict` is on. At runtime the instance
 * is the correct contract; TypeScript cannot prove that from the deploy return type alone.
 *
 * Use this helper at deployment boundaries instead of repeating `as unknown as T` in every test.
 */
export function asDeployedContract<T extends BaseContract>(deployed: BaseContract): T {
  return deployed as unknown as T
}

/**
 * After `array.map(() => new Contract(...))`, TypeScript infers `Contract[]`. Use this when you
 * know there are exactly three pools and want a fixed-length tuple type.
 */
export function asContractTriple<T extends BaseContract>(contracts: readonly BaseContract[]): [T, T, T] {
  if (contracts.length !== 3) {
    throw new Error(`asContractTriple: expected 3 contracts, got ${contracts.length}`)
  }
  return contracts as unknown as [T, T, T]
}

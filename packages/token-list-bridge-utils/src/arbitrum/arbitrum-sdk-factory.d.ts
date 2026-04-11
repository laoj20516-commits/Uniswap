/**
 * Type declaration for @arbitrum/sdk dist subpath (not exported from package main).
 * Runtime: use dynamic import('@arbitrum/sdk/dist/lib/abi/factories/L1GatewayRouter__factory.js') in ESM.
 */
declare module '@arbitrum/sdk/dist/lib/abi/factories/L1GatewayRouter__factory' {
  import type { ContractInterface } from 'ethers'
  export class L1GatewayRouter__factory {
    static createInterface(): {
      encodeFunctionData(name: string, args: unknown[]): string
      decodeFunctionResult(name: string, data: string): unknown[]
    }
    static readonly abi: ContractInterface
  }
}

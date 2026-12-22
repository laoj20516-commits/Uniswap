/**
 * @arbitrum/sdk does not export this subpath from package.json; runtime uses dynamic import.
 * Aligns with dist/lib/abi/factories/L1GatewayRouter__factory (ethers ContractFactory).
 */
declare module '@arbitrum/sdk/dist/lib/abi/factories/L1GatewayRouter__factory.js' {
  import type { Interface } from '@ethersproject/abi'

  export class L1GatewayRouter__factory {
    static readonly contractName: 'L1GatewayRouter'
    static createInterface(): Interface
  }

  export default L1GatewayRouter__factory
}

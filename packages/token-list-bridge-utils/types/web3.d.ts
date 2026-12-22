/**
 * web3.js default export is mis-typed as a non-constructable namespace under NodeNext + tsup DTS.
 * Runtime matches `export default class Web3` in web3/types/index.d.ts.
 */
declare module 'web3' {
  import type { provider } from 'web3-core'
  import type { Eth } from 'web3-eth'

  export default class Web3 {
    constructor(provider?: provider)
    readonly eth: Eth
    setProvider(provider: provider): boolean
  }
}

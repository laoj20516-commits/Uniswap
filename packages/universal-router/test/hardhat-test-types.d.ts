/// <reference types="@nomicfoundation/hardhat-chai-matchers" />

import '@nomiclabs/hardhat-ethers/internal/type-extensions'

declare module '*.json' {
  import type { JsonFragment } from '@ethersproject/abi'

  const artifact: { abi: JsonFragment[]; [key: string]: unknown }
  export const abi: JsonFragment[]
  export default artifact
}

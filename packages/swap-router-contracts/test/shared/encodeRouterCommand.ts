import { defaultAbiCoder, solidityPack } from '@laotl5342/ethers-v6-lib-utils'
import type { BaseContract } from 'ethers'

/** Pack `selector || abi.encode(...)` the way legacy tests used `solidityPack` + `@ethersproject/abi`. */
export function encodeRouterCommand(
  target: BaseContract,
  functionSignature: string,
  values: ReadonlyArray<string | bigint | number | boolean>
): string {
  const fn = target.interface.getFunction(functionSignature)
  if (!fn) {
    throw new Error(`Unknown router function: ${functionSignature}`)
  }
  const types = fn.inputs.map((p) => p.type)
  return solidityPack(['bytes4', 'bytes'], [fn.selector, defaultAbiCoder.encode(types, values)])
}

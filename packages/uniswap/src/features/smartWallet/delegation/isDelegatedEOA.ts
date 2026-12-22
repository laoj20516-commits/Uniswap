import { ensure0xHex } from 'uniswap/src/utils/hex'
import { isAddress } from 'viem'

/**
 * EIP-7702 delegation designator: exactly 23 bytes of code at the EOA:
 * `0xef0100` (3 bytes) || `delegate_address` (20 bytes).
 * @see https://eips.ethereum.org/EIPS/eip-7702
 */
const EIP7702_DELEGATION_PREFIX_HEX = 'ef0100'
/** Total hex length without `0x`: 23 bytes * 2 */
const EIP7702_DELEGATION_CODE_HEX_LEN = 46
const EIP7702_ADDRESS_HEX_LEN = 40

interface IsDelegatedEOAInput {
  bytecode: `0x${string}`
}

interface IsDelegatedEOAOutput {
  isDelegated: boolean
  delegateTo: `0x${string}` | null
}

export function isDelegatedEOA(input: IsDelegatedEOAInput): IsDelegatedEOAOutput {
  const { bytecode } = input

  if (bytecode === '0x') {
    return { isDelegated: false, delegateTo: null }
  }

  const bytecodeWithoutPrefix = bytecode.startsWith('0x')
    ? bytecode.slice(2).toLowerCase()
    : bytecode.toLowerCase()

  if (
    bytecodeWithoutPrefix.length !== EIP7702_DELEGATION_CODE_HEX_LEN ||
    !bytecodeWithoutPrefix.startsWith(EIP7702_DELEGATION_PREFIX_HEX)
  ) {
    return { isDelegated: false, delegateTo: null }
  }

  const addressHex = bytecodeWithoutPrefix.slice(
    EIP7702_DELEGATION_PREFIX_HEX.length,
    EIP7702_DELEGATION_PREFIX_HEX.length + EIP7702_ADDRESS_HEX_LEN,
  )
  if (addressHex.length !== EIP7702_ADDRESS_HEX_LEN) {
    return { isDelegated: false, delegateTo: null }
  }

  const delegateTo = ensure0xHex(addressHex)
  if (!isAddress(delegateTo)) {
    return { isDelegated: false, delegateTo: null }
  }

  return { isDelegated: true, delegateTo }
}

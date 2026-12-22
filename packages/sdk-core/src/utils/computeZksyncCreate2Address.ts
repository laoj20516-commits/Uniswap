import { getAddress } from '@ethersproject/address'
import { arrayify, BytesLike, concat, hexZeroPad } from '@ethersproject/bytes'
import { keccak256 } from '@ethersproject/keccak256'
import { toUtf8Bytes } from '@ethersproject/strings'

const ZKSYNC_CREATE2_PREFIX = keccak256(toUtf8Bytes('zksyncCreate2'))

/**
 * Computes the CREATE2 address for a contract on zkSync Era, which derives it as
 * keccak256(keccak256("zksyncCreate2") ‖ sender ‖ salt ‖ bytecodeHash ‖ keccak256(input))[12:].
 *
 * @param sender The deployer (factory) address
 * @param bytecodeHash The zkSync bytecode hash of the deployed contract (not the EVM init code hash)
 * @param salt The 32-byte salt value
 * @param input The ABI-encoded constructor arguments; `0x` when the constructor takes none
 * @returns The computed CREATE2 address
 */
export function computeZksyncCreate2Address(
  sender: string,
  bytecodeHash: BytesLike,
  salt: BytesLike,
  input: BytesLike = '0x'
): string {
  const saltBytes = arrayify(salt)
  if (saltBytes.length !== 32) {
    throw new Error(`Salt must be 32 bytes, got ${saltBytes.length}`)
  }

  const bytecodeHashBytes = arrayify(bytecodeHash)
  if (bytecodeHashBytes.length !== 32) {
    throw new Error(`Bytecode hash must be 32 bytes, got ${bytecodeHashBytes.length}`)
  }

  const addressBytes = keccak256(
    concat([ZKSYNC_CREATE2_PREFIX, hexZeroPad(sender, 32), saltBytes, bytecodeHashBytes, keccak256(input)])
  ).slice(26)

  return getAddress(addressBytes)
}

import { getAddress } from '@ethersproject/address'
import { keccak256 } from '@ethersproject/keccak256'
import { arrayify, hexZeroPad, concat } from '@ethersproject/bytes'

/**
 * Computes the CREATE2 address for a contract on zkSync Era.
 * zkSync uses a different CREATE2 computation than standard Ethereum.
 *
 * @param factoryAddress The factory contract address (deployer)
 * @param initCodeHash The keccak256 hash of the contract creation code
 * @param salt The 32-byte salt value
 * @returns The computed CREATE2 address
 */
export function computeZksyncCreate2Address(
  factoryAddress: string,
  initCodeHash: string,
  salt: string
): string {
  // zkSync CREATE2 prefix
  const zksyncCreate2Prefix = keccak256(Buffer.from('zksyncCreate2', 'utf8'))

  // Pad factory address to 32 bytes
  const factoryAddressPadded = hexZeroPad(factoryAddress, 32)

  // Ensure salt is 32 bytes
  const saltBytes = arrayify(salt)
  if (saltBytes.length !== 32) {
    throw new Error(`Salt must be 32 bytes, got ${saltBytes.length}`)
  }

  // Ensure initCodeHash is 32 bytes
  const initCodeHashBytes = arrayify(initCodeHash)
  if (initCodeHashBytes.length !== 32) {
    throw new Error(`Init code hash must be 32 bytes, got ${initCodeHashBytes.length}`)
  }

  // zkSync CREATE2 computation: keccak256(prefix || sender || salt || bytecodeHash || constructorInputHash)
  // For Uniswap pools, constructorInputHash is typically empty (0x00...00)
  const constructorInputHash = hexZeroPad('0x00', 32)

  const dataToHash = concat([
    zksyncCreate2Prefix,
    factoryAddressPadded,
    saltBytes,
    initCodeHashBytes,
    constructorInputHash,
  ])

  const fullHash = keccak256(dataToHash)

  // Take last 20 bytes (40 hex characters) as address
  const addressBytes = '0x' + fullHash.slice(-40)

  return getAddress(addressBytes)
}


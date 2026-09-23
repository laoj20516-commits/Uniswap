/**
 * Production-ready re-export of ethers v5 lib/utils API.
 *
 * Use this package when the workspace (or consumer) has ethers v6 and
 * `import x from 'ethers/lib/utils'` would fail. Import from
 * `@laotl5342/ethers-lib-utils` instead of `ethers/lib/utils`.
 * If the consumer is on ethers v6, prefer `@laotl5342/ethers-v6-lib-utils`.
 *
 * API matches ethers v5 utils: https://docs.ethers.org/v5/api/utils/
 */

// ABI
export {
  AbiCoder,
  defaultAbiCoder,
  Interface,
  type Result,
} from '@ethersproject/abi'

// Bytes & hex
export {
  arrayify,
  hexConcat,
  hexDataLength,
  hexDataSlice,
  hexStripZeros,
  hexValue,
  hexZeroPad,
  hexlify,
  isHexString,
  isBytes,
  isBytesLike,
  joinSignature,
  splitSignature,
  stripZeros,
  zeroPad,
} from '@ethersproject/bytes'

// Units
export { formatEther, formatUnits, parseEther, parseUnits } from '@ethersproject/units'

// Hash & strings
export { id } from '@ethersproject/hash'
export { _TypedDataEncoder } from '@ethersproject/hash'
export { keccak256 } from '@ethersproject/keccak256'
export { toUtf8Bytes, toUtf8String } from '@ethersproject/strings'

// Address
export { getAddress, getContractAddress, getCreate2Address, isAddress } from '@ethersproject/address'

// Signing
export { SigningKey } from '@ethersproject/signing-key'

// HD (defaultPath = m/44'/60'/0'/0/0)
export { HDNode, defaultPath } from '@ethersproject/hdnode'

// Solidity packing (ethers v5: solidityPack = pack, solidityKeccak256 = keccak256(types, values))
export { pack, pack as solidityPack, keccak256 as solidityKeccak256 } from '@ethersproject/solidity'

// Transaction serialization & address from public key (ethers v5 utils alias: serializeTransaction = serialize, parseTransaction = parse)
export {
  serialize as serializeTransaction,
  parse as parseTransaction,
  computeAddress,
} from '@ethersproject/transactions'
export { resolveProperties } from '@ethersproject/properties'

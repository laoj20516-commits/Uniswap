/**
 * Ethers v6 utilities with a surface aligned to `@laotl5342/ethers-lib-utils` (v5 / @ethersproject).
 *
 * Use when the consumer is on ethers v6 (e.g. `@nomicfoundation/hardhat-ethers` v3) and you want
 * familiar names like `solidityPack`, `arrayify`, `getContractAddress`, or `defaultAbiCoder`.
 *
 * @see https://docs.ethers.org/v6/migrating/
 */

import {
  AbiCoder,
  type BytesLike,
  computeAddress,
  concat,
  dataLength,
  dataSlice,
  formatEther,
  formatUnits,
  getAddress,
  getBytes,
  getCreate2Address,
  getCreateAddress,
  HDNodeWallet,
  hexlify,
  id,
  isAddress,
  isBytesLike,
  isHexString,
  keccak256,
  parseEther,
  parseUnits,
  resolveProperties,
  Signature,
  type SignatureLike,
  SigningKey,
  solidityPacked,
  solidityPackedKeccak256,
  stripZerosLeft,
  toBeHex,
  toUtf8Bytes,
  toUtf8String,
  Transaction,
  type TransactionLike,
  TypedDataEncoder,
  zeroPadBytes,
  zeroPadValue,
} from 'ethers'

// --- ABI (v5: defaultAbiCoder singleton) ---
export { AbiCoder, type Result, Typed, type TypedDataDomain, type TypedDataField } from 'ethers'

export const defaultAbiCoder = AbiCoder.defaultAbiCoder()

// --- Bytes & hex ---
export { getBytes, hexlify, isHexString, isBytesLike, stripZerosLeft, zeroPadBytes, zeroPadValue }

/** @deprecated Use {@link getBytes} (ethers v6 name). */
export const arrayify = getBytes

/** Concatenate hex byte strings (v5: `hexConcat`). */
export function hexConcat(items: readonly BytesLike[]): string {
  return concat(items)
}

export const hexDataLength = dataLength
export const hexDataSlice = dataSlice

/** Strip leading zero bytes from a hex string (v5: `hexStripZeros`). */
export function hexStripZeros(value: BytesLike): string {
  return stripZerosLeft(value)
}

/** Minimal hex encoding of a numeric value (v5: `hexValue`). */
export function hexValue(value: bigint | number): string {
  return toBeHex(value)
}

/** Right-pad a hex value to a given byte length (v5: `hexZeroPad`). */
export function hexZeroPad(value: BytesLike, length: number): string {
  return zeroPadValue(value, length)
}

export function joinSignature(sig: SignatureLike | { r: string; s: string; v: number | bigint }): string {
  return Signature.from(sig).serialized
}

export function splitSignature(data: BytesLike): { r: string; s: string; v: number } {
  const normalized = typeof data === 'string' ? data : hexlify(data)
  const s = Signature.from(normalized)
  return { r: s.r, s: s.s, v: s.v }
}

/** @deprecated Prefer {@link stripZerosLeft} on hex / {@link zeroPadBytes} for fixed width. */
export function stripZeros(data: Uint8Array): Uint8Array {
  return getBytes(stripZerosLeft(data))
}

/** @deprecated Prefer {@link zeroPadBytes}. */
export function zeroPad(data: Uint8Array, length: number): Uint8Array {
  return getBytes(zeroPadBytes(data, length))
}

export function isBytes(value: unknown): value is Uint8Array {
  return value instanceof Uint8Array
}

// --- Units ---
export { formatEther, formatUnits, parseEther, parseUnits }

// --- Hash & strings ---
export { id, keccak256, toUtf8Bytes, toUtf8String }

export { TypedDataEncoder, TypedDataEncoder as _TypedDataEncoder }

export const solidityPack = solidityPacked
export const solidityKeccak256 = solidityPackedKeccak256

// --- Address ---
export { getAddress, getCreate2Address, isAddress }

/** v5 name for {@link getCreateAddress}. */
export const getContractAddress = getCreateAddress

// --- Signing ---
export { SigningKey, Signature, type SignatureLike }

// --- HD ---
export { defaultPath, getAccountPath, getIndexedAccountPath } from 'ethers'

/** @deprecated Use {@link HDNodeWallet}; constructor API differs from ethers v5 `HDNode`. */
export const HDNode = HDNodeWallet

export { HDNodeWallet }

// --- Transactions (v5 `serialize` / `parse` live on @ethersproject/transactions) ---
export { Transaction, type TransactionLike, computeAddress }

export function parseTransaction(data: BytesLike): Transaction {
  const serialized = typeof data === 'string' ? data : hexlify(data)
  return Transaction.from(serialized)
}

/**
 * Serialize a transaction. Unsigned payloads use `unsignedSerialized`; signed use `serialized`
 * (matches common v5 `serializeTransaction(tx, signature?)` usage).
 */
export function serializeTransaction(tx: TransactionLike<string>, signature?: SignatureLike): string {
  const t = Transaction.from(tx)
  if (signature != null) {
    t.signature = Signature.from(signature)
  }
  return t.isSigned() ? t.serialized : t.unsignedSerialized
}

// --- Misc ---
export { resolveProperties }

export type { BytesLike } from 'ethers'

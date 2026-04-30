// Omit explicit `.js` on relative specifiers so Webpack / extension / Metro resolve `./foo` → `foo.ts`.
// (A physical `./foo.js` next to `foo.ts` does not exist; NodeNext-style `.js` in source breaks those bundlers.)
export * from './signatureTransfer'
/** 显式命名导出：供 `export { X } from "@laotl5342/permit2-sdk"` 等二次导出；仅 `export *` 时部分工具（如 tsup DTS）无法解析命名成员。 */
export type {
  Witness,
  TokenPermissions,
  PermitTransferFrom,
  PermitBatchTransferFrom,
  PermitTransferFromData,
  PermitBatchTransferFromData,
} from './signatureTransfer'
export { SignatureTransfer } from './signatureTransfer'
export * from './providers/index'
export { PERMIT2_INTERFACE } from './abis/permit2Interface'
export { permit2Domain } from './domain'
export type { PermitData } from './domain'
export {
  PERMIT2_ADDRESS,
  permit2Address,
  MaxUint48,
  MaxUint160,
  MaxUint256,
  MaxAllowanceTransferAmount,
  MaxAllowanceExpiration,
  MaxOrderedNonce,
  MaxSignatureTransferAmount,
  MaxUnorderedNonce,
  MaxSigDeadline,
  InstantExpiration,
} from './constants'
export {
  AllowanceTransfer,
  type PermitDetails,
  type PermitSingle,
  type PermitBatch,
  type PermitSingleData,
  type PermitBatchData,
} from './allowanceTransfer'

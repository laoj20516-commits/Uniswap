// `.js` specifiers: required for consumers with `moduleResolution: "NodeNext"` (e.g. backend).
// Jest/Webpack: apps/web uses `jest-permit2-resolver.cjs` + craco to map `./foo.js` → `foo.ts`.
export * from './signatureTransfer.js'
export * from './providers/index.js'
export { PERMIT2_INTERFACE } from './abis/permit2Interface.js'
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
} from './constants.js'
export {
  AllowanceTransfer,
  type PermitDetails,
  type PermitSingle,
  type PermitBatch,
  type PermitSingleData,
  type PermitBatchData,
} from './allowanceTransfer.js'

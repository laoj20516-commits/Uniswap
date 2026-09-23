import { z } from 'zod'

/**
 * EIP-5792 `wallet_getCallsStatus` batch-level `status` (HTTP-style codes).
 * @see https://eips.ethereum.org/EIPS/eip-5792
 */
export enum TransactionStatusCode {
  /** 100 — received by wallet, not yet completed onchain */
  Pending = 100,
  /** 200 — included onchain without reverts */
  Success = 200,
  /** 400 — not included onchain, wallet will not retry */
  OffchainFailure = 400,
  /** 500 — reverted completely onchain (gas may still apply) */
  ChainRulesFailure = 500,
  /** 600 — partial: some calls included, mixed outcomes */
  PartialFailure = 600,
}

export const TransactionStatusCodeSchema = z.nativeEnum(TransactionStatusCode)

/**
 * Capability object (e.g. `atomic` in `sendCalls` / `getCallsStatus`):
 * `optional` + `supported` | `unsupported`; extra keys allowed per wallet extensions.
 */
export const CapabilitySchema = z
  .object({
    optional: z.boolean().optional(),
    status: z.enum(['supported', 'unsupported']).optional(),
  })
  .catchall(z.unknown())

/** Loose call shape (e.g. extension-internal parsed sendCalls); not used for dapp/wallet_connect wire validation. */
export const CallSchema = z.object({
  to: z.string().optional(),
  data: z.string().optional(),
  value: z.string().optional(),
  capabilities: z.record(z.string(), CapabilitySchema).optional(),
})

export const BatchIdSchema = z
  .string()
  .regex(/^0x/, { message: "String must start with '0x'" })
  .max(8194, { message: "String must not exceed 8194 characters including '0x' prefix" })

/** `wallet_sendCalls` `chainId`: hex-encoded chain id (0x + at least one hex digit). */
export const Eip5792ChainIdHexSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]+$/i, { message: 'chainId must be 0x-prefixed hexadecimal' })

/** 20-byte address (`from` / `to` when present on EIP-5792 wire). */
export const Eip5792AddressHexSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/i, { message: 'must be a 0x-prefixed 20-byte address' })

/** Calldata: 0x plus an even number of hex digits (whole bytes); `0x` alone is valid. */
export const Eip5792CallDataHexSchema = z
  .string()
  // eslint-disable-next-line security/detect-unsafe-regex -- anchored `0x` + paired hex digits; linear scan for EIP-5792 wire validation
  .regex(/^0x(?:[0-9a-fA-F]{2})*$/i, {
    message: 'data must be 0x-prefixed hex encoding full bytes',
  })

/** Uint256-style quantity; use at least one digit after 0x (e.g. 0x0). */
export const Eip5792QuantityHexSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]+$/i, { message: 'value must be 0x-prefixed hexadecimal' })

/** Object fields for one EIP-5792 call (before `to`/`data` presence refinement). Use {@link Eip5792CallSchema} on the wire. */
export const Eip5792CallFieldsSchema = z.object({
  to: Eip5792AddressHexSchema.optional(),
  data: Eip5792CallDataHexSchema.optional(),
  value: Eip5792QuantityHexSchema.optional(),
  capabilities: z.record(z.string(), CapabilitySchema).optional(),
})

/**
 * Requires `to` and/or non-empty `data` (contract creation may omit `to` when `data` has init code).
 * Use `pathPrefix` when validating entries inside `calls` (e.g. `['calls', 0]`).
 */
export function refineEip5792CallToOrData(
  call: { to?: string | undefined; data?: string | undefined },
  ctx: z.RefinementCtx,
  pathPrefix: (string | number)[] = [],
): void {
  const hasTo = call.to !== undefined
  const hasNonemptyData = call.data !== undefined && call.data.length > 2
  if (!hasTo && !hasNonemptyData) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...pathPrefix, 'to'],
      message:
        'Each call must include `to` and/or non-empty calldata (`data` longer than 0x), e.g. for contract creation',
    })
  }
}

/**
 * Single executable call for `wallet_sendCalls` (EIP-5792 wire).
 */
export const Eip5792CallSchema = Eip5792CallFieldsSchema.superRefine((call, ctx) =>
  refineEip5792CallToOrData(call, ctx),
)

/**
 * Wire `wallet_sendCalls` params (EIP-5792). Unknown keys are stripped by Zod.
 * @see https://eips.ethereum.org/EIPS/eip-5792
 */
export const SendCallsParamsWireSchema = z.object({
  version: z.string(),
  id: BatchIdSchema.optional(),
  from: Eip5792AddressHexSchema.optional(),
  chainId: Eip5792ChainIdHexSchema,
  /** Omitted by legacy callers; normalized to `true` in {@link SendCallsParamsSchema}. */
  atomicRequired: z.boolean().optional(),
  calls: z
    .array(Eip5792CallSchema)
    .min(1, { message: 'wallet_sendCalls requires at least one call' }),
  capabilities: z.record(z.string(), CapabilitySchema).optional(),
})

export type SendCallsParamsWire = z.infer<typeof SendCallsParamsWireSchema>

/**
 * Normalized `wallet_sendCalls` params after applying EIP-5792 defaults (e.g. `atomicRequired`).
 * Prefer `normalizeSendCallsParams` after `SendCallsParamsWireSchema.safeParse` when TS cannot infer transform output.
 */
export type SendCallsParams = {
  version: string
  id?: string
  from?: string
  chainId: string
  atomicRequired: boolean
  calls: z.infer<typeof Eip5792CallSchema>[]
  capabilities?: Record<string, z.infer<typeof CapabilitySchema>>
}

export function normalizeSendCallsParams(wire: SendCallsParamsWire): SendCallsParams {
  const { atomicRequired, ...rest } = wire
  return {
    ...rest,
    /** When `false`, wallet may submit multiple txs in order (EIP-5792). Defaults to `true` when omitted. */
    atomicRequired: atomicRequired ?? true,
  }
}

/**
 * Full parse: validates wire shape, enforces ≥1 call, applies `atomicRequired` default.
 * Cast fixes Zod 3 `ZodEffects` output inference for `parse` / `safeParse` consumers (extension, mobile).
 */
export const SendCallsParamsSchema = SendCallsParamsWireSchema.transform(
  normalizeSendCallsParams,
) as z.ZodType<SendCallsParams, z.ZodTypeDef, z.input<typeof SendCallsParamsWireSchema>>

export const SendCallsResultSchema = z.object({
  id: z.string(),
  capabilities: z.record(z.string(), CapabilitySchema).optional(),
})

export const GetCallsStatusParamsSchema = BatchIdSchema

export const GetCallsStatusTransactionReceiptLogSchema = z.object({
  address: z.string(),
  data: z.string(),
  topics: z.array(z.string()),
})

export const GetCallsStatusTransactionReceiptSchema = z.object({
  logs: z.array(GetCallsStatusTransactionReceiptLogSchema),
  /** Per-receipt success flag: `0x1` / `0x0` (subset of `eth_getTransactionReceipt.status`). */
  status: z.string(),
  blockHash: z.string(),
  blockNumber: z.string(),
  gasUsed: z.string(),
  transactionHash: z.string(),
})

/** EIP-5792 `wallet_getCallsStatus` result — schema is single source of truth for type and runtime validation. */
export const GetCallsStatusResultSchema = z.object({
  version: z.string(),
  id: z.string(),
  chainId: z.string(),
  status: TransactionStatusCodeSchema,
  /**
   * How the wallet executed this batch (EIP-5792): influences receipt shape.
   * Filled from the wallet’s stored batch row (`atomic`) when set, else inferred from tx hash count.
   */
  atomic: z.boolean(),
  receipts: z.array(GetCallsStatusTransactionReceiptSchema).optional(),
  capabilities: z.record(z.string(), CapabilitySchema).optional(),
})

// Export types for use in other files
export type Capability = z.infer<typeof CapabilitySchema>
export type Call = z.infer<typeof CallSchema>
export type Eip5792Call = z.infer<typeof Eip5792CallSchema>
export type SendCallsResult = z.infer<typeof SendCallsResultSchema>
export type GetCallsStatusTransactionReceiptLog = z.infer<
  typeof GetCallsStatusTransactionReceiptLogSchema
>
export type GetCallsStatusTransactionReceipt = z.infer<
  typeof GetCallsStatusTransactionReceiptSchema
>
export type GetCallsStatusParams = z.infer<typeof GetCallsStatusParamsSchema>
export type GetCallsStatusResult = z.infer<typeof GetCallsStatusResultSchema>

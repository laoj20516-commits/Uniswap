import type { Request } from 'express'
import { z } from 'zod'
import { parseSafe } from '../../types/scalars.js'
import { unwrapRequestBody } from '../../utils/validateRequestBody.js'

export type EmbeddedWalletMethodName =
  | 'Challenge'
  | 'SecuredChallenge'
  | 'CreateWallet'
  | 'SignMessages'
  | 'SignTransactions'
  | 'WalletSignin'
  | 'SignTypedDataBatch'
  | 'ExportSeedPhrase'
  | 'DeleteAuthenticator'
  | 'DisconnectWallet'
  | 'RegisterNewAuthenticator'
  | 'ListAuthenticators'

type ValidateResult =
  | { success: true; data: Record<string, unknown> }
  | { success: false; error: string }

const stringOrRecord = z.union([z.string(), z.record(z.string(), z.unknown())])
const authType = z.union([z.string(), z.number().int()])
const optionalObject = z.record(z.string(), z.unknown()).optional()
const optionalStringArray = z.array(z.string()).optional()

const REQUEST_SCHEMAS: Record<EmbeddedWalletMethodName, z.ZodType<Record<string, unknown>>> = {
  Challenge: z.object({
    type: authType,
    action: z.union([z.string(), z.number().int()]),
    options: optionalObject,
  }),
  SecuredChallenge: z.object({
    type: authType,
    action: z.union([z.string(), z.number().int()]),
    b64EncryptionPublicKey: z.string().min(1),
  }),
  CreateWallet: z.object({ credential: stringOrRecord }),
  SignMessages: z.object({
    messages: optionalStringArray,
    credential: stringOrRecord,
  }),
  SignTransactions: z.object({
    transactions: optionalStringArray,
    credential: stringOrRecord,
  }),
  WalletSignin: z.object({ credential: stringOrRecord }),
  SignTypedDataBatch: z
    .object({
      typedDataBatch: optionalStringArray,
      typed_data_batch: optionalStringArray,
      credential: stringOrRecord,
    })
    .refine((data) => Array.isArray(data.typedDataBatch) || Array.isArray(data.typed_data_batch), {
      message: 'typedDataBatch or typed_data_batch is required',
      path: ['typedDataBatch'],
    }),
  ExportSeedPhrase: z.object({
    credential: stringOrRecord,
    b64EncryptionPublicKey: z.string().min(1),
  }),
  DeleteAuthenticator: z.object({
    credential: stringOrRecord,
    type: authType,
    authenticatorId: z.string().min(1),
    authenticatorType: z.string().min(1),
  }),
  DisconnectWallet: z.object({}).passthrough(),
  RegisterNewAuthenticator: z.object({
    newCredential: stringOrRecord,
    newAuthenticationType: authType,
    existingCredential: stringOrRecord,
    existingAuthenticationType: authType,
  }),
  ListAuthenticators: z.object({ credential: stringOrRecord }),
}

function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
    .join('; ')
}

function parseEmbeddedWalletBody(req: Request): ValidateResult {
  let merged: Record<string, unknown> = {}
  const rawMessage = typeof req.query?.message === 'string' ? req.query.message : undefined
  if (rawMessage) {
    const decoded = decodeURIComponent(rawMessage)
    const parsed = parseSafe(decoded)
    if (parsed === null) {
      return { success: false, error: 'Invalid JSON in message parameter' }
    }
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      merged = { ...merged, ...(parsed as Record<string, unknown>) }
    }
  }
  const unwrappedBody = unwrapRequestBody(req.body)
  if (typeof unwrappedBody === 'object' && unwrappedBody !== null && !Array.isArray(unwrappedBody)) {
    merged = { ...merged, ...(unwrappedBody as Record<string, unknown>) }
  }
  return { success: true, data: merged }
}

export function validateEmbeddedWalletForwardRequest(
  req: Request,
  methodName: EmbeddedWalletMethodName,
): ValidateResult {
  const parsed = parseEmbeddedWalletBody(req)
  if (!parsed.success) {
    return parsed
  }
  const schema = REQUEST_SCHEMAS[methodName]
  const result = schema.safeParse(parsed.data)
  if (!result.success) {
    return {
      success: false,
      error: `Invalid ${methodName} request: ${formatZodError(result.error)}`,
    }
  }
  return { success: true, data: result.data }
}


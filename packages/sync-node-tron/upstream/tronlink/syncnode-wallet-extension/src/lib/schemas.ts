import {z} from 'zod'
import {NetworkIdSchema} from './network'

export const ApprovalRequestSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['connect', 'signMessage', 'signTransaction']),
  origin: z.string().min(1),
  network: NetworkIdSchema,
  summary: z.string().min(1),
  riskNotes: z.array(z.string()).default([]),
  /** Human-readable tx body for preview; never auto-approved. */
  payloadPreview: z.record(z.unknown()).optional(),
})

export type ApprovalRequest = z.infer<typeof ApprovalRequestSchema>

export const ApprovalDecisionSchema = z.object({
  requestId: z.string().min(1),
  decision: z.enum(['approve', 'reject']),
  decidedAt: z.string().datetime(),
  mode: z.enum(['MOCK', 'REAL_CONNECT']),
  broadcastAttempted: z.literal(false),
})

export type ApprovalDecision = z.infer<typeof ApprovalDecisionSchema>

export const AccountViewSchema = z.object({
  address: z.string().min(1),
  label: z.string(),
  network: NetworkIdSchema,
  mode: z.enum(['MOCK', 'REAL_CONNECT']),
  balanceSunDisplay: z.string().optional(),
})

export type AccountView = z.infer<typeof AccountViewSchema>

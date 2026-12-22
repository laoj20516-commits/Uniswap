/**
 * L08 — Zod lab snapshot contract (evidence format only).
 * formalVerified / authorizationGranted / broadcastEnabled locked false.
 */
import {z} from 'zod';

export const LabSnapshotSchema = z
  .object({
    environment: z.literal('LAB_ONLY'),
    snapshotId: z.string().min(1),
    runtimeStatus: z.enum(['UNKNOWN', 'TRUST_VERIFIED', 'INCONSISTENT', 'BOUND', 'PAIRED']),
    formalVerified: z.literal(false),
    frontendStatus: z.enum(['UNKNOWN', 'TRUST_VERIFIED', 'INCONSISTENT', 'BOUND', 'PAIRED']),
    depositDeviceReady: z.boolean(),
    depositReady: z.boolean(),
    summary: z.string(),
    authorizationGranted: z.literal(false),
    broadcastEnabled: z.literal(false),
  })
  .strict();

export function parseLabSnapshot(input) {
  return LabSnapshotSchema.safeParse(input);
}

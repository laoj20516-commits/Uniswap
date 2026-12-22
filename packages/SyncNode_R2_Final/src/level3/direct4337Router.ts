import { Router, type Request, type Response } from 'express'
import { randomUUID } from 'node:crypto'
import { isAddressEqual, recoverTypedDataAddress, type Hex } from 'viem'
import { z } from 'zod'
import { requireInternalApiKey } from '../auth/middleware.js'
import { controlledUserOperationTypedData } from '../sponsored/accounts.js'
import type { Direct4337Adapter } from './direct4337.js'
import { assertDirect4337Ready, type Direct4337Plan } from './direct4337Plan.js'

const request = z
  .object({
    controller: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
    chainId: z.number().int().positive(),
    planId: z.string().min(1).max(128).optional(),
    planHash: z
      .string()
      .regex(/^0x[0-9a-fA-F]{64}$/)
      .optional(),
    signature: z
      .string()
      .regex(/^0x[0-9a-fA-F]{130}$/)
      .optional(),
  })
  .strict()
const json = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (_key, field: unknown) =>
      typeof field === 'bigint' ? field.toString() : field,
    ),
  )

/** Accept only a bounded symbolic code; never log arbitrary exception text. */
export function direct4337ErrorCode(error: unknown): string {
  if (error instanceof z.ZodError) return 'INVALID_REQUEST'
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505')
    return 'NONCE_RESERVATION_CONFLICT'
  if (error instanceof Error && /^[A-Z][A-Z0-9_]{2,63}$/.test(error.message)) return error.message
  return 'INTERNAL_ERROR'
}

/** Explicit availability failures are retryable; never classify by a broad name suffix. */
export function direct4337ErrorStatus(code: string): number {
  if (code === 'INVALID_REQUEST') return 400
  if (code === 'INTERNAL_ERROR') return 500
  if (
    code === 'BUNDLER_UNAVAILABLE' ||
    code === 'SPONSOR_GENERATION_NOT_READY' ||
    code === 'FINALITY_UNAVAILABLE'
  )
    return 503
  return 409
}

/** Server integration boundary. Mount behind the existing CSRF/rate-limited application proxy;
 * never expose INTERNAL_API_KEY to a browser. `issue` is an authoritative deployment registry,
 * not a client-supplied Policy: unknown controllers/implementations/policies must be refused. */
export function createDirect4337Router(deps: {
  adapter: Direct4337Adapter
  internalApiKey: string
  issue(controller: string, chainId: number): Promise<Direct4337Plan>
  reconcile(planId: string): Promise<unknown>
  /** Receives only sanitized metadata; never raw errors, signatures, keys or RPC URLs. */
  log?: (event: { event: string; code: string; path: string; requestId: string }) => void
}): Router {
  const router = Router()
  router.use(requireInternalApiKey(deps.internalApiKey))
  const route =
    (work: (body: z.infer<typeof request>) => Promise<unknown>) =>
    async (req: Request, res: Response) => {
      try {
        res.json(json(await work(request.parse(req.body))))
      } catch (error) {
        const code = direct4337ErrorCode(error)
        const requestId = randomUUID()
        const event = {
          event: 'level3-direct4337-refused',
          code,
          path: req.path,
          requestId,
        }
        try {
          ;(deps.log ?? ((entry) => console.error(JSON.stringify(entry))))(event)
        } catch {
          console.error(JSON.stringify({ ...event, code: 'LOGGER_FAILURE' }))
        }
        res.status(direct4337ErrorStatus(code)).json({
          requestId,
          error: 'LEVEL3_DIRECT4337_REFUSED',
          message:
            'The sponsored atomic operation could not proceed. Keep the plan ID for recovery.',
        })
      }
    }
  async function existing(body: z.infer<typeof request>) {
    if (!body.planId || !body.planHash) throw new Error('PLAN_REQUIRED')
    const record = await deps.adapter.sponsor.store.get(body.planId)
    if (
      record.plan.planHash.toLowerCase() !== body.planHash.toLowerCase() ||
      record.plan.chainId !== body.chainId ||
      !isAddressEqual(record.plan.controller, `0x${body.controller.slice(2)}`)
    )
      throw new Error('PLAN_BINDING_MISMATCH')
    return deps.adapter.sponsor.expire(record.plan.planId)
  }
  router.post(
    '/plan',
    route(async (body) => {
      const plan = await deps.issue(body.controller, body.chainId)
      if (
        plan.chainId !== body.chainId ||
        !isAddressEqual(plan.controller, `0x${body.controller.slice(2)}`)
      )
        throw new Error('ISSUANCE_BINDING_MISMATCH')
      await assertDirect4337Ready(plan, deps.adapter.sponsor.reads)
      return deps.adapter.sponsor.store.issue(plan)
    }),
  )
  router.post(
    '/prepare',
    route(async (body) => {
      const record = await existing(body)
      const { plan } = record
      if (record.state === 'EXPIRED') throw new Error('PLAN_EXPIRED_NEW_PLAN_REQUIRED')
      if (record.state === 'SPONSORED' || record.state === 'REJECTED') {
        if (!record.userOpHash) throw new Error('SPONSORSHIP_MISSING')
        return {
          ...record,
          typedData: controlledUserOperationTypedData({
            account: plan.executionAccount,
            chainId: plan.chainId,
            userOpHash: record.userOpHash,
          }),
        }
      }
      if (record.state === 'RESERVED') {
        const recovered = await deps.adapter.sponsor.recoverReserved(plan.planId)
        if (!recovered.userOpHash) throw new Error('SPONSORSHIP_MISSING')
        return {
          ...recovered,
          typedData: controlledUserOperationTypedData({
            account: plan.executionAccount,
            chainId: plan.chainId,
            userOpHash: recovered.userOpHash,
          }),
        }
      }
      if (record.state !== 'ISSUED') throw new Error('RECOVERY_REQUIRED')
      const stub = await deps.adapter.sponsor.stub(plan.planId, plan.planHash)
      const operation = await deps.adapter.transport.estimate(plan, stub)
      const sponsored = await deps.adapter.sponsor.final(plan.planId, plan.planHash, operation)
      if (!sponsored.userOpHash) throw new Error('SPONSORSHIP_MISSING')
      return {
        ...sponsored,
        typedData: controlledUserOperationTypedData({
          account: plan.executionAccount,
          chainId: plan.chainId,
          userOpHash: sponsored.userOpHash,
        }),
      }
    }),
  )
  router.post(
    '/submit',
    route(async (body) => {
      const record = await existing(body)
      if (record.state === 'SPONSORED' || record.state === 'REJECTED') {
        if (!record.userOpHash || !body.signature) throw new Error('SIGNATURE_REQUIRED')
        const signature: Hex = `0x${body.signature.slice(2)}`
        const typed = controlledUserOperationTypedData({
          account: record.plan.executionAccount,
          chainId: record.plan.chainId,
          userOpHash: record.userOpHash,
        })
        if (
          !isAddressEqual(
            await recoverTypedDataAddress({ ...typed, signature }),
            record.plan.controller,
          )
        )
          throw new Error('SIGNATURE_MISMATCH')
        await assertDirect4337Ready(record.plan, deps.adapter.sponsor.reads)
        await deps.adapter.sponsor.store.cas(record.plan.planId, ['SPONSORED', 'REJECTED'], {
          state: 'SIGNED',
          signature,
        })
      }
      return deps.adapter.resume(record.plan.planId)
    }),
  )
  router.post(
    '/status',
    route(async (body) => {
      const record = await existing(body)
      return deps.reconcile(record.plan.planId)
    }),
  )
  return router
}

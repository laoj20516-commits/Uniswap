/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, jest } from '@jest/globals'

type MakeEnvFn = (overrides: Record<string, string | undefined>) => NodeJS.ProcessEnv

export function applyStableRecoveryTestEnv(makeEnv: MakeEnvFn, keyPrefix: string): void {
  process.env = makeEnv({
    DISABLE_CACHE: 'false',
    REDIS_CACHE_ENABLED: 'true',
    REDIS_CLUSTER_ENABLED: 'false',
    REDIS_KEY_PREFIX: keyPrefix,
    REDIS_HOST: 'localhost',
    REDIS_PORT: '6379',
    REDIS_DB: '0',
    REDIS_CACHESET_MAX_RETRIES: '0',
    REDIS_RECOVERY_POLL_MS: '10',
    REDIS_RECOVERY_STABLE_PINGS: '2',
  })
}

export async function assertAuxiliaryFakeTimerSemantics(): Promise<void> {
  jest.useFakeTimers()
  try {
    let timerFired = false
    setTimeout(() => {
      timerFired = true
    }, 10)
    expect(timerFired).toBe(false)
    await jest.advanceTimersByTimeAsync(10)
    expect(timerFired).toBe(true)
  } finally {
    jest.useRealTimers()
  }
}

export async function runStableRecoveryFlow(args: {
  cacheSet: (key: string, value: unknown, ttlSeconds?: number, useQueue?: boolean) => Promise<boolean>
  setAvailabilityChecker: (checker: ((client: unknown) => Promise<boolean>) | null) => void
  runRecoveryCheck: () => Promise<boolean>
  keyPrefixForAssertion: string
  redisSetexRecords: string[]
}): Promise<void> {
  let phase: 'fail' | 'success' = 'fail'
  args.setAvailabilityChecker(async () => phase === 'success')

  const first = await args.cacheSet(`${args.keyPrefixForAssertion}:first`, { ok: true }, 60, false)
  expect(first).toBe(false)

  phase = 'success'
  const second = await args.cacheSet(`${args.keyPrefixForAssertion}:second`, { ok: true }, 60, false)
  expect(second).toBe(false)

  const tick1 = await args.runRecoveryCheck()
  expect(tick1).toBe(false)
  const tick2 = await args.runRecoveryCheck()
  expect(tick2).toBe(true)

  const third = await args.cacheSet(`${args.keyPrefixForAssertion}:third`, { ok: true }, 60, false)
  expect(third).toBe(true)
  expect(args.redisSetexRecords.some((k) => k.includes(`${args.keyPrefixForAssertion}:third`))).toBe(true)
}

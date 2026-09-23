import { describe, expect, it, beforeEach, afterEach } from '@jest/globals'
import {
  getAnvilE2eRpcGateSnapshot,
  resetAnvilE2eLocalRpcGateForTests,
  withAnvilE2eLocalRpcGate,
} from './anvilE2eLocalRpcGate.js'

describe('anvilE2eLocalRpcGate', () => {
  const savedEnv = { ...process.env }

  beforeEach(() => {
    resetAnvilE2eLocalRpcGateForTests()
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    process.env.ANVIL_E2E_RPC_CONCURRENCY = '1'
  })

  afterEach(() => {
    process.env = { ...savedEnv }
    resetAnvilE2eLocalRpcGateForTests()
  })

  it('should run operations sequentially when concurrency is 1', async () => {
    const order: string[] = []
    const first = withAnvilE2eLocalRpcGate(async () => {
      order.push('start-1')
      await new Promise((resolve) => setTimeout(resolve, 30))
      order.push('end-1')
    })
    const second = withAnvilE2eLocalRpcGate(async () => {
      order.push('start-2')
      await new Promise((resolve) => setTimeout(resolve, 10))
      order.push('end-2')
    })
    await Promise.all([first, second])
    expect(order).toEqual(['start-1', 'end-1', 'start-2', 'end-2'])
  })

  it('should allow overlapping operations up to configured concurrency', async () => {
    process.env.ANVIL_E2E_RPC_CONCURRENCY = '2'
    resetAnvilE2eLocalRpcGateForTests()
    const order: string[] = []
    const first = withAnvilE2eLocalRpcGate(async () => {
      order.push('start-1')
      await new Promise((resolve) => setTimeout(resolve, 40))
      order.push('end-1')
    })
    const second = withAnvilE2eLocalRpcGate(async () => {
      order.push('start-2')
      await new Promise((resolve) => setTimeout(resolve, 10))
      order.push('end-2')
    })
    await Promise.all([first, second])
    expect(order.indexOf('start-2')).toBeLessThan(order.indexOf('end-1'))
    expect(order).toContain('end-1')
    expect(order).toContain('end-2')
  })

  it('should bypass the gate when not in Anvil exclusive mode', async () => {
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    const order: string[] = []
    const first = withAnvilE2eLocalRpcGate(async () => {
      order.push('start-1')
      await new Promise((resolve) => setTimeout(resolve, 30))
      order.push('end-1')
    })
    const second = withAnvilE2eLocalRpcGate(async () => {
      order.push('start-2')
      order.push('end-2')
    })
    await Promise.all([first, second])
    expect(order).toEqual(['start-1', 'start-2', 'end-2', 'end-1'])
  })

  it('should allow nested gate calls on the same async chain (PositionManager → StateView)', async () => {
    const order: string[] = []
    await withAnvilE2eLocalRpcGate(async () => {
      order.push('outer-start')
      await withAnvilE2eLocalRpcGate(async () => {
        order.push('inner')
      })
      order.push('outer-end')
    })
    expect(order).toEqual(['outer-start', 'inner', 'outer-end'])
  })

  it('should release the gate when timeout is nested inside (AlphaRouter contract)', async () => {
    async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        return await Promise.race([
          promise,
          new Promise<T>((_, reject) => {
            timer = setTimeout(() => reject(new Error('timeout')), timeoutMs)
          }),
        ])
      } finally {
        if (timer) {
          clearTimeout(timer)
        }
      }
    }

    const hanging = withAnvilE2eLocalRpcGate(async () =>
      withTimeout(
        new Promise<string>((resolve) => {
          setTimeout(() => resolve('late'), 200)
        }),
        40,
      ),
    )
    await expect(hanging).rejects.toThrow('timeout')

    const startedAt = Date.now()
    await withAnvilE2eLocalRpcGate(async () => 'next')
    expect(Date.now() - startedAt).toBeLessThan(80)
  })

  it('should keep the gate held for the full op when timeout wraps the gate (anti-pattern)', async () => {
    async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        return await Promise.race([
          promise,
          new Promise<T>((_, reject) => {
            timer = setTimeout(() => reject(new Error('timeout')), timeoutMs)
          }),
        ])
      } finally {
        if (timer) {
          clearTimeout(timer)
        }
      }
    }

    let innerSettled = false
    const hangMs = 80
    const outerTimeout = withTimeout(
      withAnvilE2eLocalRpcGate(async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, hangMs))
        innerSettled = true
        return 'late'
      }),
      20,
    )
    await expect(outerTimeout).rejects.toThrow('timeout')
    expect(innerSettled).toBe(false)

    await withAnvilE2eLocalRpcGate(async () => 'blocked-until-late')
    expect(innerSettled).toBe(true)
  })

  it('should expose gate snapshot for connect-warmup skip-when-busy', async () => {
    process.env.ANVIL_E2E_RPC_CONCURRENCY = '1'
    resetAnvilE2eLocalRpcGateForTests()
    expect(getAnvilE2eRpcGateSnapshot()).toEqual({ active: 0, waiting: 0, concurrency: 1 })

    let release!: () => void
    const held = withAnvilE2eLocalRpcGate(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    await new Promise((r) => setTimeout(r, 5))
    expect(getAnvilE2eRpcGateSnapshot().active).toBe(1)

    const waiting = withAnvilE2eLocalRpcGate(async () => 'queued')
    await new Promise((r) => setTimeout(r, 5))
    expect(getAnvilE2eRpcGateSnapshot().waiting).toBe(1)

    release()
    await held
    await expect(waiting).resolves.toBe('queued')
    expect(getAnvilE2eRpcGateSnapshot()).toEqual({ active: 0, waiting: 0, concurrency: 1 })
  })
})

import { usePermitAfterConnect } from 'hooks/usePermitAfterConnect'
import { renderHook } from 'test-utils/render'

/**
 * 默认 Jest 在 `setupTests.ts` 里 mock 了 `hooks/usePermitAfterConnect`，避免真实 Permit2 异步路径触发 act 噪声。
 * 本文件锁定 **stub 的对外形状**；真实 hook 行为见 `yarn test:permit2-integration` 与
 * `src/integration/permit2/harness.permit2-integration.test.ts`。
 */
describe('usePermitAfterConnect (default Jest stub)', () => {
  it('should expose idle WalletFlowResult shape from setupTests mock', () => {
    const { result } = renderHook(() => usePermitAfterConnect())

    expect(result.current.loading).toBe(false)
    expect(result.current.success).toBe(false)
    expect(result.current.error).toBeNull()
    expect(result.current.data).toBeNull()
    expect(typeof result.current.start).toBe('function')
  })

  it('should resolve start without throwing', async () => {
    const { result } = renderHook(() => usePermitAfterConnect())
    await expect(result.current.start()).resolves.toBeUndefined()
  })
})

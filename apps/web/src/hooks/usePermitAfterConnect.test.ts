import { usePermitAfterConnect } from 'hooks/usePermitAfterConnect'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'

/** 避免在完整 `AppTestProviders` 下拉起 Tron/Solana/Aptos 侧真实异步扫描（本文件只验证 hook 可挂载与返回形状）。 */
jest.mock('hooks/useTronWeb', () => ({
  useTronWeb: () => ({ tronWeb: undefined, address: undefined, isTron: false }),
}))
jest.mock('hooks/useSolanaWeb', () => ({
  useSolanaWeb: () => ({ provider: undefined, address: undefined, connection: undefined }),
}))
jest.mock('hooks/useAptosWeb', () => ({
  useAptosWeb: () => null,
}))

/**
 * `AppTestProviders` 默认 `autoStartPermitFlow: true`（与生产 `indexRoot` 一致）。
 * 真实 Permit2 端到端见 `yarn test:permit2-integration`。
 */
describe('usePermitAfterConnect', () => {
  it('should expose WalletFlowResult under AppTestProviders', async () => {
    const { result } = await renderHookAndFlush(() => usePermitAfterConnect())

    expect(result.current).toEqual(
      expect.objectContaining({
        start: expect.any(Function),
      }),
    )
  })
})

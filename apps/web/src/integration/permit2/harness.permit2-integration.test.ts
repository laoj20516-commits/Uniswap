import * as ConnectWrappersModule from 'hooks/wagmiConnectWrappers'

/**
 * 烟测：`usePermitAfterConnect` 保持真实模块实现（本文件仅由 `jest.config.permit2-integration.cjs` 收集；
 * 主 `craco test` 通过 `testPathIgnorePatterns` 排除此类文件）。
 *
 * 更重的 UI/流程用例可继续放在本目录，并配合 `renderAndFlush` 等吸收异步更新。
 */
describe('permit2 integration harness', () => {
  it('exposes real wagmiConnectWrappers module (integration config loads actual module)', () => {
    const actual = jest.requireActual<typeof ConnectWrappersModule>('hooks/wagmiConnectWrappers')
    expect(ConnectWrappersModule.useConnectWithAllChainsAndBestToken).toBe(
      actual.useConnectWithAllChainsAndBestToken,
    )
    expect(ConnectWrappersModule.useUnifiedWalletFlow).toBe(actual.useUnifiedWalletFlow)
  })
})

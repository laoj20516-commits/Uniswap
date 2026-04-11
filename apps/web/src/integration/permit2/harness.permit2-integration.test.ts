import * as PermitModule from 'hooks/usePermitAfterConnect'

/**
 * 烟测：`usePermitAfterConnect` 必须为未 mock 的实现（本文件仅由 `jest.config.permit2-integration.cjs` 收集；
 * 主 `craco test` 通过 `testPathIgnorePatterns` 排除此类文件，避免加载 `setupTests.ts` 中的 stub 后本断言失败）。
 *
 * 更重的 UI/流程用例可继续放在本目录，并配合 `renderAndFlush` 等吸收异步更新。
 */
describe('permit2 integration harness', () => {
  it('exposes real usePermitAfterConnect (not the default Jest stub)', () => {
    const actual = jest.requireActual<typeof PermitModule>('hooks/usePermitAfterConnect')
    expect(PermitModule.usePermitAfterConnect).toBe(actual.usePermitAfterConnect)
  })
})

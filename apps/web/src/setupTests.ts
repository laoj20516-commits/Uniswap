/* eslint-env node */
/* eslint-disable no-console */
// 默认单元/组件测试：mock `usePermitAfterConnect`，避免 `useAsyncMemo` 等在 `ConnectionProvider` 下触发 act / `jest-fail-on-console`。
// 真实 Permit2 路径请用 `jest.config.permit2-integration.cjs` + `*.permit2-integration.test.*`（见 `yarn test:permit2-integration`）。
jest.mock('hooks/usePermitAfterConnect', () => {
  const actual = jest.requireActual<typeof import('hooks/usePermitAfterConnect')>('hooks/usePermitAfterConnect')
  return {
    ...actual,
    usePermitAfterConnect: (): import('hooks/useWalletFlow').WalletFlowResult => ({
      start: jest.fn().mockResolvedValue(undefined),
      loading: false,
      error: null,
      success: false,
      data: null,
    }),
  }
})

import './setupTests.core'

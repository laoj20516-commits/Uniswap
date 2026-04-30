/* eslint-env node */
/* eslint-disable no-console */
// Permit2 集成测试专用：与 `setupTests.ts` 相同的全局 harness（默认测试也不再全局 stub Permit2 hook）。
// 仅由 `jest.config.permit2-integration.cjs` 加载；用例文件命名 `*.permit2-integration.test.ts(x)`。
import './setupTests.wagmiConnectorsStub'
import './setupTests.core'

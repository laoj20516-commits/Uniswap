/* eslint-env node */
/* eslint-disable no-console */
// Permit2 自动指纹 + `flow.start()` 在 Jest 中由 `AppTestProviders` 的 `PermitAfterConnectControlProvider` 关闭，
// 无需再全局 mock `hooks/usePermitAfterConnect`。真实 Permit2 路径见 `jest.config.permit2-integration.cjs`。
import './setupTests.wagmiConnectorsStub'
import './setupTests.core'

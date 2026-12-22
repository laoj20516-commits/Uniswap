/* eslint-env node */
/* eslint-disable no-console */
// Permit2 默认与生产一致（`autoStartPermitFlow: true`）。需隔离 Permit 副作用的用例在 `render` 传 `autoStartPermitFlow: false` 或边界 mock。
import 'setupTests.wagmiConnectorsStub'
import 'setupTests.core'

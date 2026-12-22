import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { PERMIT2_E2E_DESCRIBE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { setAnvilAutomine } from 'playwright/utils/anvilAutomine'
import { mineAnvilResilient } from 'playwright/utils/anvilMineResilient'
import { findBackendDiaryByIssueCode } from 'playwright/utils/backendDiaryAssert'
import {
  stabilizeAnvilBeforeSnapshot,
  waitForAnvilRpcReady,
  resolveAnvilMainnetRpcHttpUrl,
} from 'test-fixtures/anvil/testWallet'
import {
  clearPermit2AutoStartAllowancesOnAnvil,
  runPermit2ConnectEip712ClosedLoop,
} from 'pages/Swap/permit2ConnectEip712E2e'
import { getPermit2AllowanceSpenderAddress } from 'constants/permit2'
import { assume0xAddress } from 'utils/wagmi'
import { Permit2E2eIssueCode } from 'utilities/src/e2e/backendHttpForensics'

const ANVIL_RPC = resolveAnvilMainnetRpcHttpUrl()
const WALLET = assume0xAddress(TEST_WALLET_ADDRESS)

/**
 * Production closed loop (matches live diary `flow.start()` → typed-data → POST submit 200):
 * - `indexRoot`: `Permit2Provider` → `ConnectionProvider`
 * - `useConnect` / modal mock wallet
 * - `useCsrfToken` / `csrf` / `api` → CSRF on submit
 * - `useBestToken` → token for Permit2 (USDC fallback)
 * - `Permit2Context` + `usePermit2Builder` + `usePermit2Sign` → EIP-712
 * - `usePermitAfterConnect` + `useWalletFlow` → auto `flow.start()`
 * - `permit2` / `permit2Service` / `permit2Api` → SerializablePermitSingle wire
 * - backend `routes/permit2.ts` → diary `PERMIT2_STATUS_*` / `PERMIT2_SUBMIT_*`
 */
test.describe('Permit2 connect EIP-712', () => {
  test.describe.configure({ mode: 'serial', timeout: PERMIT2_E2E_DESCRIBE_TIMEOUT_MS })

  test.beforeAll(async () => {
    await waitForAnvilRpcReady(ANVIL_RPC, { timeoutMs: 15_000 })
  })

  test.beforeEach(async ({ anvil }) => {
    await waitForAnvilRpcReady(ANVIL_RPC)
    await setAnvilAutomine(true)
    // Single allowance clear per test (helper does not clear again).
    await clearPermit2AutoStartAllowancesOnAnvil(WALLET, ANVIL_RPC)
    await mineAnvilResilient(anvil)
  })

  test.afterEach(async () => {
    await setAnvilAutomine(true)
    await stabilizeAnvilBeforeSnapshot(ANVIL_RPC)
  })

  test('should auto-start EIP-712 after connect and POST SerializablePermitSingle to /api/permit2/submit', async ({
    page,
    anvil,
  }) => {
    const { submitBody, signatureHash } = await runPermit2ConnectEip712ClosedLoop(page, anvil, {
      wallet: WALLET,
      chainId: 1,
    })

    expect(signatureHash).toMatch(/^0x[0-9a-fA-F]+$/)
    expect(submitBody.from.toLowerCase()).toBe(WALLET.toLowerCase())
    expect(Number(submitBody.chainId)).toBe(1)
    expect(submitBody.permitData.spender.toLowerCase()).toBe(
      getPermit2AllowanceSpenderAddress(1).toLowerCase(),
    )
    // Wire fields must remain strings (never JSON bigint) — same as backend Permit2SerializedPermitSchema.
    expect(typeof submitBody.permitData.details.amount).toBe('string')
    expect(typeof submitBody.permitData.details.nonce).toBe('string')
    expect(typeof submitBody.permitData.details.expiration).toBe('string')
    expect(typeof submitBody.permitData.sigDeadline).toBe('string')

    expect(findBackendDiaryByIssueCode(Permit2E2eIssueCode.StatusCompleted).length).toBeGreaterThan(0)
    expect(findBackendDiaryByIssueCode(Permit2E2eIssueCode.SubmitCompleted).length).toBeGreaterThan(0)
  })
})

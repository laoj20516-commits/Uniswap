/**
 * Backend cache warmup: ensure Playwright test EOA has EIP-7702 designator on Anvil fork.
 * Closes the loop with Trading API check_delegation (eth_getCode → parse designator).
 *
 * Does not replace full `prepareAnvilTestWallets` (fund + Permit2); run-anvil-fork / bootstrap handle that.
 * This is a lightweight idempotent guard when bytecode warmup runs before wallet prepare completes.
 */
import { getAddress, type Address, type Hex } from 'viem'
import { UNISWAP_DELEGATION_ADDRESS } from '../constants/chainAddresses.js'
import { buildEip7702DelegationBytecode, parseEip7702DelegateFromCode } from './eip7702Bytecode.js'
import { getLogger } from './logger.js'

const log = getLogger()

/** Foundry default mnemonic account #8 — same as apps/web anvilTestWalletAddress.ts */
export const PLAYWRIGHT_ANVIL_TEST_WALLET: Address = getAddress(
  '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
)

function isAnvilEip7702DelegationEnabled(): boolean {
  const explicit =
    process.env.REACT_APP_ANVIL_ENABLE_EIP7702_DELEGATION?.trim() ||
    process.env.ANVIL_ENABLE_EIP7702_DELEGATION?.trim()
  if (explicit === '0' || explicit === 'false') {
    return false
  }
  if (explicit === '1' || explicit === 'true') {
    return true
  }
  return process.env.REACT_APP_LOCAL_ANVIL_FORK === 'true'
}

function isLocalAnvilForkEnabled(): boolean {
  return (
    process.env.REACT_APP_LOCAL_ANVIL_FORK === 'true' ||
    process.env.AUTO_START_LOCAL_RPC_CHAIN === '1' ||
    process.env.AUTO_START_LOCAL_RPC_CHAIN === 'true'
  )
}

async function ethGetCode(rpcHttpUrl: string, address: Address): Promise<string> {
  const res = await fetch(rpcHttpUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_getCode',
      params: [address, 'latest'],
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const json = (await res.json()) as { result?: string; error?: { message?: string } }
  if (json.error) {
    throw new Error(`eth_getCode failed: ${json.error.message ?? 'unknown'}`)
  }
  return json.result ?? '0x'
}

async function anvilSetCode(rpcHttpUrl: string, address: Address, code: Hex): Promise<void> {
  const res = await fetch(rpcHttpUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'anvil_setCode',
      params: [address, code],
    }),
    signal: AbortSignal.timeout(30_000),
  })
  const json = (await res.json()) as { error?: { message?: string } }
  if (json.error) {
    throw new Error(`anvil_setCode(${address}) failed: ${json.error.message ?? 'unknown'}`)
  }
}

function isTestWalletDelegatedToUniswap(code: string): boolean {
  const delegate = parseEip7702DelegateFromCode(code)
  if (!delegate) {
    return false
  }
  return delegate.toLowerCase() === UNISWAP_DELEGATION_ADDRESS.toLowerCase()
}

/** Write `0xef0100 || UNISWAP_DELEGATION_ADDRESS` on the shared test EOA when missing. */
export async function warmupAnvilEip7702TestWalletIfEnabled(
  rpcHttpUrl: string,
  anvilPort: number,
): Promise<void> {
  if (!isLocalAnvilForkEnabled() || !isAnvilEip7702DelegationEnabled()) {
    log.debug('[warmup-anvil-7702] Skipped (local fork or 7702 delegation disabled)', { anvilPort })
    return
  }

  try {
    const existingCode = await ethGetCode(rpcHttpUrl, PLAYWRIGHT_ANVIL_TEST_WALLET)
    if (isTestWalletDelegatedToUniswap(existingCode)) {
      log.debug('[warmup-anvil-7702] Test wallet already delegated', { anvilPort })
      return
    }

    const designator = buildEip7702DelegationBytecode(UNISWAP_DELEGATION_ADDRESS) as Hex
    await anvilSetCode(rpcHttpUrl, PLAYWRIGHT_ANVIL_TEST_WALLET, designator)
    log.info('[warmup-anvil-7702] Seeded EIP-7702 designator on test EOA', {
      anvilPort,
      wallet: PLAYWRIGHT_ANVIL_TEST_WALLET,
      implementation: UNISWAP_DELEGATION_ADDRESS,
    })
  } catch (err) {
    log.warn('[warmup-anvil-7702] Failed (check_delegation may report not delegated until prepare runs)', {
      anvilPort,
      message: err instanceof Error ? err.message : String(err),
    })
  }
}

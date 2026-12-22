/**
 * On-chain portfolio balance tests against a local mainnet Anvil fork.
 *
 * Excluded from default `yarn test` (see jest.config.js). Run explicitly:
 *   yarn test:portfolio-api
 *
 * Requires Foundry `anvil` and a reachable fork RPC (ANVIL_FORK_URL / ETH_RPC_URL).
 * CI strict mode: JEST_REQUIRE_ANVIL_PORTFOLIO=1
 */
import { waitFor } from '@testing-library/react-native'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  getOnChainBalancesFetch,
  useOnChainCurrencyBalance,
  useOnChainNativeCurrencyBalance,
} from 'uniswap/src/features/portfolio/api'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import { renderHook } from 'uniswap/src/test/test-utils'
import { parseEther } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'

const { ensureAnvilMainnetFork, teardownAnvilMainnetFork } =
  require('../../../scripts/ensure-anvil-mainnet-fork.cjs') as {
    ensureAnvilMainnetFork: (options?: {
      rpcUrl?: string
      autoStart?: boolean
    }) => Promise<{ ready: boolean; rpcUrl: string; spawnedByUs: boolean }>
    teardownAnvilMainnetFork: () => Promise<void>
  }

const env = process.env as Record<string, string | undefined>

const MAINNET = UniverseChainId.Mainnet
const ETH = NativeCurrency.onChain(MAINNET)

/** Anvil / fork default account #0 — funded with 10_000 ETH on local nodes. */
const ANVIL_FUNDED_ACCOUNT = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as const

/** Random wallet — virtually no mainnet history, expect ~0 ETH on fork. */
const ZERO_BALANCE_ACCOUNT = privateKeyToAccount(generatePrivateKey()).address

/** Mainnet address with large USDC balance on a mainnet fork. */
const USDC_WHALE_ACCOUNT = '0x28C6c06298d514Db089934071355E5743bf21d60' as const

function saveEnv(keys: string[]): Record<string, string | undefined> {
  const saved: Record<string, string | undefined> = {}
  for (const key of keys) {
    saved[key] = env[key]
  }
  return saved
}

function restoreEnv(saved: Record<string, string | undefined>): void {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) {
      delete env[key]
    } else {
      env[key] = value
    }
  }
}

function applyDirectAnvilRpcEnv(rpcUrl: string): void {
  env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
  env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
  env.REACT_APP_LOCAL_ANVIL_RPC_1 = rpcUrl
}

const ANVIL_NOT_READY_MESSAGE =
  'Anvil mainnet fork not ready. Install Foundry, configure ANVIL_FORK_URL / ETH_RPC_URL, or start a fork on :8545.'

describe('portfolio/api (Anvil mainnet fork, real RPC)', () => {
  jest.setTimeout(180_000)

  const envKeys = [
    'REACT_APP_RPC_USE_BACKEND_PROXY',
    'REACT_APP_LOCAL_ANVIL_FORK',
    'REACT_APP_LOCAL_ANVIL_RPC_1',
  ]
  let savedEnv: Record<string, string | undefined>

  beforeAll(async () => {
    savedEnv = saveEnv(envKeys)
    const fork = await ensureAnvilMainnetFork({ autoStart: true })
    if (!fork.ready) {
      throw new Error(ANVIL_NOT_READY_MESSAGE)
    }
    applyDirectAnvilRpcEnv(fork.rpcUrl)
  })

  afterAll(async () => {
    await teardownAnvilMainnetFork()
    restoreEnv(savedEnv)
  })

  describe('on-chain RPC', () => {
    it('getOnChainBalancesFetch reads native ETH balance from the node', async () => {
      const { balance } = await getOnChainBalancesFetch({
        currencyAddress: ETH.address as `0x${string}`,
        chainId: MAINNET,
        currencyIsNative: true,
        accountAddress: ANVIL_FUNDED_ACCOUNT,
      })

      expect(balance).toBeDefined()
      if (balance === undefined) {
        throw new Error('expected native balance')
      }
      expect(BigInt(balance)).toBeGreaterThanOrEqual(parseEther('10000'))
    })

    it('getOnChainBalancesFetch reads ERC20 balance via balanceOf', async () => {
      const { balance } = await getOnChainBalancesFetch({
        currencyAddress: USDC_MAINNET.address as `0x${string}`,
        chainId: MAINNET,
        currencyIsNative: false,
        accountAddress: USDC_WHALE_ACCOUNT,
      })

      expect(balance).toBeDefined()
      if (balance === undefined) {
        throw new Error('expected ERC20 balance')
      }
      expect(BigInt(balance)).toBeGreaterThan(0n)
    })

    it('getOnChainBalancesFetch returns zero native balance for an unfunded address', async () => {
      const { balance } = await getOnChainBalancesFetch({
        currencyAddress: ETH.address as `0x${string}`,
        chainId: MAINNET,
        currencyIsNative: true,
        accountAddress: ZERO_BALANCE_ACCOUNT,
      })

      expect(BigInt(balance ?? '0')).toBe(0n)
    })

    it('useOnChainCurrencyBalance resolves funded native balance and clears loading', async () => {
      const { result } = await renderHook(() =>
        useOnChainCurrencyBalance(ETH, ANVIL_FUNDED_ACCOUNT),
      )

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false)
      })

      expect(result.current.error).toBeNull()
      const balance = result.current.balance
      expect(balance).toBeDefined()
      if (!balance) {
        throw new Error('expected funded native balance')
      }
      expect(BigInt(balance.quotient.toString())).toBeGreaterThanOrEqual(parseEther('10000'))
    })

    it('useOnChainCurrencyBalance reads ERC20 via React Query', async () => {
      const { result } = await renderHook(() =>
        useOnChainCurrencyBalance(USDC_MAINNET, USDC_WHALE_ACCOUNT),
      )

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false)
      })

      const balance = result.current.balance
      expect(balance).toBeDefined()
      if (!balance) {
        throw new Error('expected ERC20 balance from hook')
      }
      expect(balance.greaterThan(0)).toBe(true)
    })

    it('useOnChainCurrencyBalance treats zero balance as loaded (not indefinite loading)', async () => {
      const { result } = await renderHook(() =>
        useOnChainCurrencyBalance(ETH, ZERO_BALANCE_ACCOUNT),
      )

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false)
      })

      const balance = result.current.balance
      expect(balance).toBeDefined()
      if (!balance) {
        throw new Error('expected zero balance amount')
      }
      expect(balance.equalTo(0)).toBe(true)
    })

    it('useOnChainCurrencyBalance skips fetch without account address', async () => {
      const { result } = await renderHook(() => useOnChainCurrencyBalance(ETH, undefined))

      expect(result.current.isLoading).toBe(false)
      expect(result.current.balance).toBeUndefined()
      expect(result.current.error).toBeNull()
    })

    it('useOnChainNativeCurrencyBalance reads native balance on chain', async () => {
      const { result } = await renderHook(() =>
        useOnChainNativeCurrencyBalance(MAINNET, ANVIL_FUNDED_ACCOUNT),
      )

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false)
      })

      const balance = result.current.balance
      expect(balance).toBeDefined()
      if (!balance) {
        throw new Error('expected native balance from useOnChainNativeCurrencyBalance')
      }
      expect(balance.currency.isNative).toBe(true)
      expect(balance.greaterThan(0)).toBe(true)
    })
  })
})

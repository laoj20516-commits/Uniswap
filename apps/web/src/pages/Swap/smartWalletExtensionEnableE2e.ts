import { expect, type Page } from '@playwright/test'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { routeApiPath } from 'playwright/fixtures/tradingApi'
import {
  SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { parseEther } from 'viem'
import { createPublicClient, http } from 'viem'
import { getTransactionCount } from 'viem/actions'
import { mainnet } from 'viem/chains'
import { experimental_signAuthorization, privateKeyToAccount } from 'viem/accounts'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { domClick } from 'playwright/utils/domClick'
import {
  expectEnableCalloutHidden,
  expectEnableCalloutVisible,
  smartWalletSwapPageUrl,
  stubSmartWalletTradingApi,
  waitForDelegationSyncAfterSeed,
} from 'pages/Swap/smartWalletSwapExecutionE2e'
import {
  clearAnvilEip7702Delegation,
  forceSetAnvilEip7702Delegation,
} from 'test-fixtures/anvil/testWallet'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'
import {
  PLAYWRIGHT_ANVIL_TEST_WALLET_PRIVATE_KEY,
} from 'test-fixtures/anvil/anvilTestWalletAddress'
import { OFFICIAL_CALIBUR_DELEGATION_ADDRESS } from 'uniswap/src/constants/caliburDeployments'

const PLAYWRIGHT_TEST_ACCOUNT = privateKeyToAccount(PLAYWRIGHT_ANVIL_TEST_WALLET_PRIVATE_KEY)
const UNISWAP_EXTENSION_RDNS = CONNECTION_PROVIDER_IDS.UNISWAP_EXTENSION_RDNS
const E2E_UNISWAP_DELEGATION_IMPL = OFFICIAL_CALIBUR_DELEGATION_ADDRESS
const PLAYWRIGHT_EIP7702_SEND_TX_HASH =
  '0xabababababababababababababababababababababababababababababababab'

async function applyEip7702DelegationOnPlaywrightAnvil(rpcHttpUrl?: string): Promise<void> {
  // Use the same Anvil URL + timed `anvil_setCode` path as seed/clear helpers.
  // Hardcoded `anvilClient` (`127.0.0.1:8545`, no transport timeout) can hang forever and
  // never reach `onDelegationApplied`, which is what the enable E2E was timing out on.
  await forceSetAnvilEip7702Delegation(
    rpcHttpUrl ?? resolveAnvilMainnetRpcHttpUrl(),
    [TEST_WALLET_ADDRESS],
    E2E_UNISWAP_DELEGATION_IMPL,
  )
}

/**
 * Viem `sendTransaction` / public clients poll receipt via `/api/rpc` (Anvil), not the
 * injected EIP-6963 provider. Synthetic enable hashes never land on Anvil — stub them here
 * so enable does not hang for the default viem receipt timeout (~minutes).
 */
async function stubPlaywrightEip7702SyntheticReceiptOnRpcProxy(page: Page): Promise<void> {
  const txHash = PLAYWRIGHT_EIP7702_SEND_TX_HASH
  const receipt = {
    transactionHash: txHash,
    status: '0x1',
    blockNumber: '0x1',
    blockHash: '0x1111111111111111111111111111111111111111111111111111111111111111',
    transactionIndex: '0x0',
    type: '0x4',
    from: TEST_WALLET_ADDRESS,
    to: TEST_WALLET_ADDRESS,
    gasUsed: '0x5208',
    cumulativeGasUsed: '0x5208',
    effectiveGasPrice: '0x1',
    logs: [],
    logsBloom: `0x${'0'.repeat(512)}`,
    contractAddress: null,
  }
  const txByHash = {
    hash: txHash,
    type: '0x4',
    from: TEST_WALLET_ADDRESS,
    to: TEST_WALLET_ADDRESS,
    blockNumber: '0x1',
    blockHash: receipt.blockHash,
    transactionIndex: '0x0',
    input: '0x',
    value: '0x0',
    nonce: '0x0',
    gas: '0x5208',
    gasPrice: '0x1',
  }

  await page.route('**/api/rpc**', async (route) => {
    const postData = route.request().postData()
    if (!postData) {
      await route.continue()
      return
    }
    try {
      const body = JSON.parse(postData) as
        | { method?: string; params?: unknown[]; id?: number | string }
        | Array<{ method?: string; params?: unknown[]; id?: number | string }>

      const isSynthetic = (item: { method?: string; params?: unknown[] }, method: string) =>
        item.method === method &&
        typeof item.params?.[0] === 'string' &&
        item.params[0].toLowerCase() === txHash.toLowerCase()

      if (Array.isArray(body)) {
        const patched = body.map((item) => {
          if (isSynthetic(item, 'eth_getTransactionReceipt')) {
            return { jsonrpc: '2.0' as const, id: item.id ?? 1, result: receipt }
          }
          if (isSynthetic(item, 'eth_getTransactionByHash')) {
            return { jsonrpc: '2.0' as const, id: item.id ?? 1, result: txByHash }
          }
          return null
        })
        if (patched.every((entry) => entry !== null)) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(patched),
          })
          return
        }
        await route.continue()
        return
      }

      if (isSynthetic(body, 'eth_getTransactionReceipt')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ jsonrpc: '2.0', id: body.id ?? 1, result: receipt }),
        })
        return
      }
      if (isSynthetic(body, 'eth_getTransactionByHash')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ jsonrpc: '2.0', id: body.id ?? 1, result: txByHash }),
        })
        return
      }
    } catch {
      // Fall through to Anvil.
    }
    await route.continue()
  })
}

function smartWalletExtensionEnablePageUrl(swapPath: string): string {
  const base = smartWalletSwapPageUrl(swapPath)
  const separator = base.includes('?') ? '&' : '?'
  return `${base}${separator}eagerlyConnect=false`
}

function buildUniswapExtensionInjectScript(
  walletAddress: string,
  rpcProxyPath: string,
  eip7702SendTxHash: string,
): string {
  return `(() => {
    const walletAddress = ${JSON.stringify(walletAddress)};
    const rpcProxyPath = ${JSON.stringify(rpcProxyPath)};
    const rdns = ${JSON.stringify(UNISWAP_EXTENSION_RDNS)};
    const eip7702SendTxHash = ${JSON.stringify(eip7702SendTxHash)};

    function isEip7702Transaction(tx) {
      if (!tx || typeof tx !== 'object') {
        return false;
      }
      const txType = tx.type;
      // viem / production wallets may send type as number 4, hex '0x4', bigint, or string 'eip7702'.
      const typeAsNumber = typeof txType === 'bigint' ? Number(txType) : Number(txType);
      const isType4 =
        txType === '0x4' ||
        txType === 4 ||
        txType === '0x04' ||
        txType === 'eip7702' ||
        typeAsNumber === 4;
      const hasAuthorizationList = Array.isArray(tx.authorizationList) && tx.authorizationList.length > 0;
      if (isType4 || hasAuthorizationList) {
        return true;
      }
      const from = tx.from?.toLowerCase?.();
      const to = tx.to?.toLowerCase?.();
      return (
        from === walletAddress.toLowerCase() &&
        to === from &&
        (tx.data === '0x' || tx.data === undefined || tx.data === null)
      );
    }

    async function handleEip7702SendTransaction() {
      // Mark applied before Anvil setCode so enable CTA can finish; setCode is best-effort.
      window.__playwrightEip7702DelegationApplied = true;
      window.__playwrightEip7702SendTransactionCount =
        (window.__playwrightEip7702SendTransactionCount ?? 0) + 1;
      try {
        await Promise.race([
          callPlaywrightE2eBridge('applyDelegation', {}),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('applyDelegation_timeout')), 5_000),
          ),
        ]);
      } catch {
        // Designator may still land asynchronously; check_delegation stub flips on bridge success.
      }
      return eip7702SendTxHash;
    }

    function buildEip7702Receipt(hash) {
      return {
        transactionHash: hash,
        status: '0x1',
        blockNumber: '0x1',
        blockHash: '0x1111111111111111111111111111111111111111111111111111111111111111',
        transactionIndex: '0x0',
        type: '0x4',
        from: walletAddress,
        to: walletAddress,
        gasUsed: '0x5208',
        cumulativeGasUsed: '0x5208',
        effectiveGasPrice: '0x1',
        logs: [],
      };
    }

    window.__playwrightWalletSignAuthorizationCalls = [];
    window.__playwrightEip5792Batches = {};
    window.__playwrightEip7702DelegationApplied = false;

    /**
     * Bridge to Playwright Node via page.route (fetch).
     * Do **not** use exposeFunction/exposeBinding — calling those from the injected
     * EIP-6963 provider path throws "binding is not a function" in Chromium.
     * Do **not** use a page.evaluate job queue — shifting jobs while the page awaits
     * deadlocks Chromium's execution context under Playwright.
     */
    async function callPlaywrightE2eBridge(kind, payload) {
      const res = await fetch('/__playwright/e2e-bridge', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, payload: payload ?? {} }),
      });
      const json = await res.json();
      if (!res.ok || !json || json.ok === false) {
        throw new Error((json && json.error) || ('Playwright E2E bridge failed: ' + kind));
      }
      return json.value;
    }

    function randomBatchId() {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      return '0x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }

    async function rpcRequest(method, params) {
      const res = await fetch(rpcProxyPath, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: params ?? [] }),
      });
      const json = await res.json();
      if (json.error) {
        throw new Error(json.error.message ?? 'RPC error');
      }
      return json.result;
    }

    const wrappedRequest = async ({ method, params }) => {
      if (method === 'wallet_getCapabilities') {
        // EIP-5792 / viem: params = [address, chainIds?]. params[0] is the EOA, not chain IDs.
        const requestedChainIds = params?.[1];
        const ids =
          Array.isArray(requestedChainIds) && requestedChainIds.length > 0
            ? requestedChainIds
            : ['0x1'];
        return Object.fromEntries(
          ids.map((chainId) => [
            chainId,
            {
              atomic: { status: 'supported', optional: false },
              eip7702: { status: 'supported', optional: false },
            },
          ]),
        );
      }

      if (method === 'wallet_signAuthorization') {
        window.__playwrightWalletSignAuthorizationCalls.push({ method, params });
        const raw = params?.[0] ?? {};
        const normalized = {
          chainId: Number(raw.chainId),
          address: String(raw.address ?? raw.contractAddress ?? ''),
          contractAddress: String(raw.contractAddress ?? raw.address ?? ''),
          nonce:
            raw.nonce === undefined || raw.nonce === null ? undefined : Number(raw.nonce),
        };
        // Off-chain support probe uses a dummy impl — must not mutate Anvil / delegation stubs.
        const isProbe =
          normalized.contractAddress.toLowerCase() ===
          '0x0000000000000000000000000000000000000001';
        if (isProbe) {
          return {
            chainId: Number.isFinite(normalized.chainId) ? normalized.chainId : 1,
            address: normalized.contractAddress,
            nonce: normalized.nonce ?? 0,
            r: '0x' + '11'.repeat(32),
            s: '0x' + '22'.repeat(32),
            yParity: 0,
          };
        }
        try {
          return await callPlaywrightE2eBridge('signAuthorization', normalized);
        } catch (error) {
          window.__playwrightE2eSignAuthorizationError = String(
            error && typeof error === 'object' && 'message' in error
              ? error.message
              : error,
          );
          try {
            await callPlaywrightE2eBridge('applyDelegation', {});
          } catch (_) {
            /* best-effort Anvil designator after sign failure */
          }
          throw error;
        }
      }

      if (method === 'wallet_sendCalls') {
        const payload = params?.[0];
        const batchId = randomBatchId();
        const txHashes = [];
        window.__playwrightSendCallsInvocations = window.__playwrightSendCallsInvocations ?? [];
        window.__playwrightSendCallsInvocations.push({
          callCount: (payload.calls ?? []).length,
          atomicRequired: payload.atomicRequired === true,
          batchId,
        });
        for (const call of payload.calls ?? []) {
          const hash = await rpcRequest('eth_sendTransaction', [
            {
              from: payload.from ?? walletAddress,
              to: call.to,
              data: call.data ?? '0x',
              value: call.value ?? '0x0',
            },
          ]);
          txHashes.push(hash);
        }
        window.__playwrightEip5792Batches[batchId] = {
          chainId: payload.chainId ?? '0x1',
          txHashes,
          status: 200,
        };
        return { id: batchId, capabilities: {} };
      }

      if (method === 'wallet_getCallsStatus') {
        const batchId = params?.[0];
        const batch = window.__playwrightEip5792Batches[batchId];
        if (!batch) {
          throw new Error('Batch not found: ' + batchId);
        }
        return {
          id: batchId,
          version: '2.0.0',
          chainId: batch.chainId,
          status: batch.status,
          atomic: true,
          receipts: batch.txHashes.map((transactionHash) => ({
            transactionHash,
            status: '0x1',
          })),
        };
      }

      if (method === 'eth_requestAccounts') {
        return [walletAddress];
      }

      if (method === 'eth_accounts') {
        return [walletAddress];
      }

      if (method === 'eth_chainId') {
        return '0x1';
      }

      if (method === 'wallet_getPermissions') {
        return [{ parentCapability: 'eth_accounts', caveats: [{ type: 'restrictReturnedAccounts', value: [walletAddress] }] }];
      }

      if (method === 'wallet_requestPermissions') {
        return [{ parentCapability: 'eth_accounts', caveats: [{ type: 'restrictReturnedAccounts', value: [walletAddress] }] }];
      }

      if (method === 'wallet_switchEthereumChain') {
        return null;
      }

      if (method === 'wallet_addEthereumChain') {
        return null;
      }

      if (method === 'wallet_revokePermissions') {
        return null;
      }

      if (method === 'eth_sendTransaction' || method === 'wallet_sendTransaction') {
        const tx = params?.[0];
        // Only short-circuit real EIP-7702 type-4 / authorizationList sends.
        // Hijacking every \`from === wallet\` send breaks delegated swap_7702 execution.
        if (isEip7702Transaction(tx)) {
          return handleEip7702SendTransaction();
        }
        // After signAuthorization, enable may omit type/authorizationList on the self-send;
        // mirror eth_sendRawTransaction so we never fall through to a live type-4 Anvil hang.
        const signedCount = window.__playwrightWalletSignAuthorizationCalls?.length ?? 0;
        const applied = window.__playwrightEip7702DelegationApplied === true;
        const from = tx?.from?.toLowerCase?.();
        const to = tx?.to?.toLowerCase?.();
        if (
          signedCount > 0 &&
          !applied &&
          from === walletAddress.toLowerCase() &&
          to === from
        ) {
          return handleEip7702SendTransaction();
        }
      }

      // Some viem paths serialize type-0x4 and broadcast via eth_sendRawTransaction.
      // After wallet_signAuthorization for enable/revoke, treat the next raw send as the
      // delegation broadcast (production extension signs+sends auth list on-chain).
      if (method === 'eth_sendRawTransaction') {
        const signedCount = window.__playwrightWalletSignAuthorizationCalls?.length ?? 0;
        const applied = window.__playwrightEip7702DelegationApplied === true;
        if (signedCount > 0 && !applied) {
          return handleEip7702SendTransaction();
        }
      }

      if (method === 'eth_getTransactionReceipt') {
        if (params?.[0] === eip7702SendTxHash) {
          return buildEip7702Receipt(eip7702SendTxHash);
        }
      }

      if (method === 'eth_getTransactionByHash') {
        if (params?.[0] === eip7702SendTxHash) {
          return {
            hash: eip7702SendTxHash,
            type: '0x4',
            from: walletAddress,
            to: walletAddress,
            blockNumber: '0x1',
            blockHash: '0x1111111111111111111111111111111111111111111111111111111111111111',
            transactionIndex: '0x0',
          };
        }
      }

      return rpcRequest(method, params);
    };

    const listeners = new Map();

    const provider = {
      request: wrappedRequest,
      isMetaMask: false,
      on(event, listener) {
        if (!listeners.has(event)) {
          listeners.set(event, new Set());
        }
        listeners.get(event).add(listener);
        return provider;
      },
      removeListener(event, listener) {
        listeners.get(event)?.delete(listener);
        return provider;
      },
      emit(event, ...args) {
        listeners.get(event)?.forEach((listener) => {
          try {
            listener(...args);
          } catch {
            // noop — test provider
          }
        });
      },
    };
    window.ethereum = provider;

    const info = {
      uuid: '11111111-1111-4111-8111-111111111111',
      name: 'Uniswap Extension',
      icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
      rdns,
    };

    const announce = () => {
      window.dispatchEvent(
        new CustomEvent('eip6963:announceProvider', {
          detail: Object.freeze({ info, provider }),
        }),
      );
    };

    announce();
    window.addEventListener('eip6963:requestProvider', announce);
  })();`
}

type WalletSignAuthorizationMonitor = {
  getCallCount: () => Promise<number>
  waitForCall: (timeoutMs?: number) => Promise<void>
}

type PlaywrightE2eBridgeRequest = {
  kind: 'signAuthorization' | 'applyDelegation'
  payload?: { chainId?: number; address?: string; contractAddress?: string; nonce?: number }
}

async function handlePlaywrightE2eBridgeRequest(
  body: PlaywrightE2eBridgeRequest,
  rpcHttpUrl: string,
  options?: { onSignAuthorization?: () => void; onDelegationApplied?: () => void },
): Promise<unknown> {
  const account = PLAYWRIGHT_TEST_ACCOUNT
  if (body.kind === 'applyDelegation') {
    // Await setCode (bounded) so the next real check_delegation eth_getCode sees the designator.
    // Flip the toggle stub first so any in-flight poll already reports delegated.
    options?.onDelegationApplied?.()
    try {
      await Promise.race([
        applyEip7702DelegationOnPlaywrightAnvil(rpcHttpUrl),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('applyDelegation_setCode_timeout')), 5_000)
        }),
      ])
    } catch {
      // Best-effort; refreshDelegation still polls check_delegation.
    }
    return null
  }
  if (body.kind !== 'signAuthorization') {
    throw new Error(`Unknown Playwright E2E bridge job: ${String(body.kind)}`)
  }

  const auth = body.payload ?? {}
  const contractAddress = (auth.contractAddress ?? auth.address) as `0x${string}`
  const isRevoke = contractAddress.toLowerCase() === '0x0000000000000000000000000000000000000000'
  let nonce = typeof auth.nonce === 'number' && Number.isFinite(auth.nonce) ? auth.nonce : undefined
  if (nonce === undefined) {
    const countPromise = getTransactionCount(
      createPublicClient({
        chain: mainnet,
        transport: http(rpcHttpUrl, { timeout: 5_000 }),
      }),
      { address: account.address },
    )
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('playwright_signAuthorization_nonce_timeout')), 5_000)
    })
    nonce = Number(await Promise.race([countPromise, timeoutPromise]))
  }
  const chainId = Number(auth.chainId)
  const signed = await experimental_signAuthorization({
    chainId: Number.isFinite(chainId) ? chainId : 1,
    contractAddress,
    nonce: nonce ?? 0,
    privateKey: PLAYWRIGHT_ANVIL_TEST_WALLET_PRIVATE_KEY,
  })
  options?.onSignAuthorization?.()
  // Enable path: flip check_delegation stub as soon as the typed auth is signed so
  // refreshDelegation (often racing eth_sendTransaction) already sees delegated=true.
  if (!isRevoke) {
    options?.onDelegationApplied?.()
  }
  const yParity =
    typeof signed.yParity === 'number'
      ? signed.yParity
      : typeof signed.v === 'bigint'
        ? Number(signed.v % 2n)
        : typeof signed.v === 'number'
          ? signed.v % 2
          : 0
  const signedValue = {
    chainId: Number(signed.chainId),
    address: (signed.contractAddress ?? contractAddress) as `0x${string}`,
    nonce: Number(signed.nonce),
    r: signed.r,
    s: signed.s,
    yParity,
  }
  // Do not anvil_setCode here — that blocked the page's fetch until setCode finished and
  // prevented eth_sendTransaction → applyDelegation. Designator is applied on applyDelegation.
  if (isRevoke) {
    try {
      await clearAnvilEip7702Delegation(rpcHttpUrl, [TEST_WALLET_ADDRESS])
    } catch {
      // best-effort; revoke send path also clears via applyDelegation
    }
  }
  return signedValue
}

/** Simulates Uniswap Extension injected provider (EIP-6963) with wallet_signAuthorization bridged to Node. */
export async function installPlaywrightUniswapExtensionProvider(
  page: Page,
  options?: { onSignAuthorization?: () => void; onDelegationApplied?: () => void; rpcHttpUrl?: string },
): Promise<WalletSignAuthorizationMonitor & { processBridgeJobs: () => Promise<void> }> {
  const rpcHttpUrl = options?.rpcHttpUrl ?? resolveAnvilMainnetRpcHttpUrl()

  // Public RPC receipt stub must be registered before enable sends type-4 (viem waits on /api/rpc).
  await stubPlaywrightEip7702SyntheticReceiptOnRpcProxy(page)

  // Register the route before init script / navigation so the first signAuthorization fetch is handled.
  await page.route('**/__playwright/e2e-bridge', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fulfill({ status: 405, body: JSON.stringify({ ok: false, error: 'method not allowed' }) })
      return
    }
    let body: PlaywrightE2eBridgeRequest
    try {
      body = route.request().postDataJSON() as PlaywrightE2eBridgeRequest
    } catch {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, error: 'invalid bridge payload' }),
      })
      return
    }
    try {
      const value = await handlePlaywrightE2eBridgeRequest(body, rpcHttpUrl, options)
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, value }),
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, error: message }),
      })
    }
  })

  await page.addInitScript({
    content: buildUniswapExtensionInjectScript(
      TEST_WALLET_ADDRESS,
      '/api/rpc?chainId=1',
      PLAYWRIGHT_EIP7702_SEND_TX_HASH,
    ),
  })

  // Route-based bridge is serviced by page.route; retained for call-site compatibility.
  const processBridgeJobs = async (): Promise<void> => undefined

  return {
    processBridgeJobs,
    getCallCount: async () =>
      page.evaluate(() => (window as unknown as { __playwrightWalletSignAuthorizationCalls?: unknown[] }).__playwrightWalletSignAuthorizationCalls?.length ?? 0),
    waitForCall: async (timeoutMs = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS) => {
      await expect
        .poll(
          async () =>
            page.evaluate(
              () =>
                (window as unknown as { __playwrightWalletSignAuthorizationCalls?: unknown[] })
                  .__playwrightWalletSignAuthorizationCalls?.length ?? 0,
            ),
          {
            timeout: timeoutMs,
            message: 'wallet_signAuthorization was not observed on injected extension provider',
          },
        )
        .toBeGreaterThan(0)
      // Sign observed: flip check_delegation stub even if Anvil setCode is still in flight.
      options?.onDelegationApplied?.()
    },
  }
}

export async function gotoSmartWalletExtensionEnablePage(
  page: Page,
  swapPath: string,
  anvil: ExtendedAnvilClient,
): Promise<void> {
  await expect
    .poll(async () => anvil.getBalance({ address: TEST_WALLET_ADDRESS }))
    .toBeGreaterThanOrEqual(parseEther('1'))

  await page.goto(smartWalletExtensionEnablePageUrl(swapPath), { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId(TestID.AmountInputIn)).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
}

export async function connectUniswapExtensionWallet(page: Page): Promise<void> {
  const connectButton = page.getByRole('button', { name: /connect wallet/i })
  await expect(connectButton).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
  await connectButton.click()
  const extensionOption = page.getByTestId(TestID.ConnectUniswapExtension)
  await expect(extensionOption).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
  await extensionOption.click()
  await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({
    timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  })
}

export async function clickEnableSmartWallet(
  page: Page,
  options?: { processBridgeJobs?: () => Promise<void> },
): Promise<void> {
  const callout = page.getByTestId(TestID.EnableSmartWalletCallout)
  const button = page.getByTestId(TestID.EnableSmartWalletButton)
  // Tamagui Button uses onPress — Playwright locator.click can miss the pressable host.
  await domClick(button)
  // Success path: Redux sync hides the whole callout (button unmounts) — treat that as done.
  // In-progress path: Tamagui `loading` may set aria-busy / data-disabled rather than aria-disabled.
  // Service Node bridge jobs on each poll tick (queue IPC — avoids exposeFunction binding failures).
  try {
    await expect
      .poll(
        async () => {
          await options?.processBridgeJobs?.()
          const calloutVisible = await callout.isVisible().catch(() => false)
          if (!calloutVisible) {
            return true
          }
          // Delegation applied on the injected bridge but callout still mounted: keep waiting for
          // Redux refreshDelegation — do not treat a still-loading CTA as "finished".
          const delegationApplied = await page
            .evaluate(
              () =>
                (window as unknown as { __playwrightEip7702DelegationApplied?: boolean })
                  .__playwrightEip7702DelegationApplied === true,
            )
            .catch(() => false)
          if (delegationApplied) {
            return false
          }
          const ariaDisabled = await button.getAttribute('aria-disabled', { timeout: 1_000 }).catch(() => null)
          const ariaBusy = await button.getAttribute('aria-busy', { timeout: 1_000 }).catch(() => null)
          const dataDisabled = await button.getAttribute('data-disabled', { timeout: 1_000 }).catch(() => null)
          const disabled = await button.isDisabled().catch(() => false)
          return (
            ariaDisabled !== 'true' &&
            ariaBusy !== 'true' &&
            dataDisabled !== 'true' &&
            !disabled
          )
        },
        {
          timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
          message: 'Enable smart wallet flow did not finish',
        },
      )
      .toBe(true)
  } catch (error) {
    await options?.processBridgeJobs?.().catch(() => undefined)
    const bridgeDebug = await page
      .evaluate(() => {
        const win = window as unknown as {
          __playwrightE2eSignAuthorizationError?: string
          __playwrightWalletSignAuthorizationCalls?: Array<{ params?: unknown[] }>
          __playwrightSendCallsInvocations?: unknown[]
          __playwrightEip7702DelegationApplied?: boolean
          __playwrightEip7702SendTransactionCount?: number
        }
        const calls = win.__playwrightWalletSignAuthorizationCalls ?? []
        return {
          signError: win.__playwrightE2eSignAuthorizationError ?? null,
          signCalls: calls.length,
          sendCalls: win.__playwrightSendCallsInvocations?.length ?? 0,
          ethSendTransactionCount: win.__playwrightEip7702SendTransactionCount ?? 0,
          delegationApplied: win.__playwrightEip7702DelegationApplied === true,
          lastSignContract:
            (calls.at(-1)?.params?.[0] as { contractAddress?: string; address?: string } | undefined)
              ?.contractAddress ??
            (calls.at(-1)?.params?.[0] as { contractAddress?: string; address?: string } | undefined)?.address ??
            null,
        }
      })
      .catch(() => null)
    throw new Error(
      `Enable smart wallet flow did not finish. bridge=${JSON.stringify(bridgeDebug)}. cause=${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }

  const signError = await page
    .evaluate(
      () =>
        (window as unknown as { __playwrightE2eSignAuthorizationError?: string })
          .__playwrightE2eSignAuthorizationError,
    )
    .catch(() => undefined)
  if (signError) {
    throw new Error(`wallet_signAuthorization bridge failed: ${signError}`)
  }
}

export async function stubSmartWalletDelegationToggle(page: Page, isDelegated: { value: boolean }): Promise<void> {
  const path = `${uniswapUrls.tradingApiUrl}${uniswapUrls.tradingApiPaths.wallet.checkDelegation}`
  await routeApiPath(page, path, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        requestId: 'e2e-check-delegation-toggle',
        delegationDetails: {
          [TEST_WALLET_ADDRESS.toLowerCase()]: {
            '1': {
              isWalletDelegatedToUniswap: isDelegated.value,
              currentDelegationAddress: isDelegated.value ? E2E_UNISWAP_DELEGATION_IMPL : null,
              latestDelegationAddress: E2E_UNISWAP_DELEGATION_IMPL,
            },
          },
        },
      }),
    })
  })
}

export async function waitForDelegationSyncAfterEnable(page: Page): Promise<void> {
  // Enable flow already POSTs check_delegation during refreshDelegation; do not wait for a
  // second response that may never arrive. Ensure the stub reports delegated and the callout hides.
  await stubSmartWalletDelegationToggle(page, { value: true })
  await waitForDelegationSyncAfterSeed(page)
}

export {
  expectEnableCalloutHidden,
  expectEnableCalloutVisible,
  stubSmartWalletTradingApi,
}

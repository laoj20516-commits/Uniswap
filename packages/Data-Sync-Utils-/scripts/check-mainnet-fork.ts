import 'dotenv/config';
import * as http from 'http';
import { JsonRpcProvider } from 'ethers';

const FORK_BLOCK = 22_000_000;
const MAINNET_CHAIN_ID = 1n;
const PERMIT2 = '0x000000000022D473030F116dDEE9F6B43aC78BA3';
const PROXY_PROBE_TIMEOUT_MS = 10_000;

function configuredProxy(): string | undefined {
  for (const name of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy']) {
    const value = process.env[name]?.trim();
    if (value) {
      return value;
    }
  }
  return undefined;
}

function isNoProxyHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (process.env.NO_PROXY ?? process.env.no_proxy ?? '')
    .split(',')
    .map(entry => entry.trim().toLowerCase())
    .filter(Boolean)
    .some(entry => {
      if (entry === '*') {
        return true;
      }
      const bare = entry.replace(/^\./, '');
      return host === bare || host.endsWith(`.${bare}`);
    });
}

/**
 * ethers' JsonRpcProvider ignores HTTP(S)_PROXY, while Hardhat (EDR) and
 * Foundry fork through it. Probe the same tunnel so a dead proxy fails here
 * instead of passing preflight and breaking the fork suites.
 */
async function assertProxyTunnel(rpcUrl: string): Promise<void> {
  const target = new URL(rpcUrl);
  const proxyValue = configuredProxy();
  if (!proxyValue || isNoProxyHost(target.hostname)) {
    return;
  }
  const proxy = new URL(proxyValue);
  if (proxy.protocol !== 'http:') {
    console.warn(`Skipping proxy tunnel probe: unsupported proxy scheme ${proxy.protocol}`);
    return;
  }
  const targetPort = target.port || (target.protocol === 'https:' ? '443' : '80');
  try {
    await new Promise<void>((resolve, reject) => {
      const request = http.request({
        host: proxy.hostname,
        port: proxy.port || 80,
        method: 'CONNECT',
        path: `${target.hostname}:${targetPort}`,
        timeout: PROXY_PROBE_TIMEOUT_MS,
      });
      request.on('connect', (response, socket) => {
        socket.destroy();
        if (response.statusCode === 200) {
          resolve();
        } else {
          reject(new Error(`proxy answered CONNECT with HTTP ${response.statusCode ?? 'unknown'}`));
        }
      });
      request.on('timeout', () => request.destroy(new Error('proxy CONNECT timed out')));
      request.on('error', reject);
      request.end();
    });
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Configured proxy ${proxy.host} cannot tunnel to ${target.hostname}:${targetPort} (${reason}). ` +
        'Hardhat and Foundry forks route through HTTPS_PROXY/HTTP_PROXY; fix the proxy port or unset it.',
    );
  }
}

async function main(): Promise<void> {
  const rpcUrl = process.env.MAINNET_RPC_URL?.trim();
  if (!rpcUrl) {
    throw new Error('MAINNET_RPC_URL is required for the dedicated fork suite');
  }
  await assertProxyTunnel(rpcUrl);

  const provider = new JsonRpcProvider(rpcUrl, undefined, {
    staticNetwork: true,
  });
  const network = await provider.getNetwork();
  if (network.chainId !== MAINNET_CHAIN_ID) {
    throw new Error('MAINNET_RPC_URL must connect to Ethereum mainnet');
  }

  const [block, permit2Code] = await Promise.all([
    provider.getBlock(FORK_BLOCK),
    provider.getCode(PERMIT2, FORK_BLOCK),
  ]);
  if (!block) {
    throw new Error(`RPC cannot serve pinned block ${FORK_BLOCK}`);
  }
  if (permit2Code === '0x') {
    throw new Error(`Canonical Permit2 has no code at block ${FORK_BLOCK}`);
  }

  console.log(
    `Mainnet fork preflight passed (chain 1, block ${FORK_BLOCK}, canonical Permit2)`
  );
  provider.destroy();
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown error';
  console.error(`Mainnet fork preflight failed: ${message}`);
  process.exitCode = 1;
});

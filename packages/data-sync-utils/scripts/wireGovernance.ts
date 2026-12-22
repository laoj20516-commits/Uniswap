/**
 * Wire production governance (Safe / Timelock) + Uniswap router allowlist onto a live Factory/Proxy set.
 *
 * Env:
 *   GOVERNANCE_ADDRESS   — Safe or Timelock that already holds (or will receive) Factory roles
 *   ALLOWED_ROUTERS      — comma-separated Uniswap Universal Router (or other allowlisted) addresses
 *   TARGET_PROXY         — optional single SyncNode Proxy to configure; omit to skip per-proxy calls
 *   WIRE_GOVERNANCE_LOG_PATH — optional override (default logs/wire-governance.log)
 *
 * Does NOT deploy Safe/Timelock — operators point GOVERNANCE_ADDRESS at an existing Safe/Timelock
 * at Factory deploy time (`yarn init`) or transfer Ownable + ADMIN/UPGRADER roles afterward.
 */
import hre, { network } from 'hardhat';
import type { Address } from 'viem';
import { getAddress, isAddress } from 'viem';
import fs from 'fs';
import path from 'path';
import { contractsConfig, ContractType } from './contracts-config';

const LOG_PATH =
  process.env.WIRE_GOVERNANCE_LOG_PATH ??
  path.join(process.cwd(), 'logs/wire-governance.log');

function ensureLogDir(): void {
  const dir = path.dirname(LOG_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function log(message: string, level = 'info'): void {
  const entry = `${new Date().toISOString()}|${level}|${message}`;
  try {
    ensureLogDir();
    fs.appendFileSync(LOG_PATH, `${entry}\n`);
  } catch (err) {
    console.warn('Failed to write wire-governance log:', err);
  }
  if (level === 'error') {
    console.error(message);
  } else if (level === 'warn') {
    console.warn(message);
  } else if (level === 'success') {
    console.log(`\x1b[32m${message}\x1b[0m`);
  } else {
    console.log(message);
  }
}

function parseAddressList(raw: string | undefined): Address[] {
  if (!raw?.trim()) {
    return [];
  }
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      if (!isAddress(s, { strict: false })) {
        throw new Error(`Invalid address in ALLOWED_ROUTERS: ${s}`);
      }
      return getAddress(s);
    });
}

async function main() {
  ensureLogDir();
  fs.writeFileSync(
    LOG_PATH,
    `--- ${network.name} wireGovernance 开始于 ${new Date().toISOString()} ---\n`,
  );

  await contractsConfig.initialize();
  const publicClient = await hre.viem.getPublicClient();
  const [wallet] = await hre.viem.getWalletClients();
  if (!wallet.account) {
    throw new Error('wallet account missing');
  }

  log(`操作员: ${wallet.account.address}`);

  const governanceRaw = process.env.GOVERNANCE_ADDRESS?.replace(/['"]/g, '').trim();
  if (governanceRaw) {
    if (!isAddress(governanceRaw, { strict: false })) {
      throw new Error(`GOVERNANCE_ADDRESS invalid: ${governanceRaw}`);
    }
    const governance = getAddress(governanceRaw);
    log(`Expected governance (Safe/Timelock): ${governance}`);
    log(
      'Tip: Factory constructor already grants Ownable + ADMIN/UPGRADER to GOVERNANCE_ADDRESS at deploy.',
    );
    log('If deployer still holds roles, transferOwnership + grantRole/renounceRole via Safe txs.');
  } else {
    log('GOVERNANCE_ADDRESS unset — skipping governance reminder', 'warn');
  }

  const routers = parseAddressList(process.env.ALLOWED_ROUTERS);
  const proxyRaw = process.env.TARGET_PROXY?.replace(/['"]/g, '').trim();
  if (routers.length === 0) {
    log('ALLOWED_ROUTERS empty — nothing to allowlist', 'warn');
    return;
  }
  if (!proxyRaw || !isAddress(proxyRaw, { strict: false })) {
    log(
      'TARGET_PROXY unset/invalid — routers listed for ops reference only:\n  ' +
        routers.join('\n  '),
      'warn',
    );
    return;
  }

  const proxy = getAddress(proxyRaw);
  const engine = await hre.viem.getContractAt('SyncEngineV2', proxy);
  log(`TARGET_PROXY: ${proxy}`);

  for (const router of routers) {
    const hash = await engine.write.setRouterAllowed([router, true]);
    await publicClient.waitForTransactionReceipt({ hash });
    log(`allowedRouters[${router}] = true on ${proxy} (tx=${hash})`, 'success');
  }

  const factory = await contractsConfig.getContractAddress(ContractType.FACTORY);
  log(`Factory (roles live here): ${factory}`);
  log('wireGovernance done', 'success');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    log(err instanceof Error ? err.message : String(err), 'error');
    process.exit(1);
  });

/**
 * Source verification entry used by `yarn audit` / `yarn audit:sepolia`.
 *
 * - sepolia / mainnet: full explorer path (impl + Factory + Proxy↔Impl ABI link)
 * - localhost / hardhat: skip (no block explorer) — exit 0 with guidance
 *
 * Public-chain audit auto-links known node proxies so explorers show `sync` etc.
 * Opt out: LINK_PROXIES=none
 * Single proxy: PROXY_ADDRESS=0x...
 */
import { network } from 'hardhat';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { runExplorerVerification } from './lib/explorer-verify';

const DEBUG = process.env.DEBUG === 'true';
const VERBOSE = process.env.VERBOSE === 'true';
const LOG_PATH = process.env.LOG_PATH ?? path.join(os.tmpdir(), '.verify_log');

const log = (message: string, level: string = 'info') => {
  try {
    const entry = `${new Date().toISOString()}|${level}|${message}\n`;
    fs.appendFileSync(LOG_PATH, entry);
  } catch (err) {
    console.warn('Failed to write to log file:', err);
  }

  if (DEBUG && level === 'error') {
    console.error(message);
  } else if (VERBOSE) {
    console.warn(message);
  } else if (level === 'error') {
    console.error(message);
  } else if (level === 'success') {
    console.log(`\x1b[32m${message}\x1b[0m`);
  } else {
    console.log(message);
  }
};

async function main() {
  if (network.name === 'sepolia' || network.name === 'mainnet') {
    log(
      `Public network ${network.name}: explorer verify + Proxy↔Impl ABI link (auto)`,
      'info'
    );
    await runExplorerVerification({ linkMode: 'auto' });
    log('验证流程完成（含节点 Proxy ABI 关联）', 'success');
    return;
  }

  if (network.name === 'hardhat' || network.name === 'localhost') {
    log(
      `Network "${network.name}" has no block explorer — skipping source ` +
        'verification. Use yarn audit:sepolia / yarn verify:explorer:sepolia ' +
        'on a public network with ETHERSCAN_API_KEY.',
      'info'
    );
    log('本地网络：已跳过浏览器源码验证', 'success');
    return;
  }

  throw new Error(
    `Unsupported audit network "${network.name}". Use sepolia, mainnet, ` +
      'localhost, or hardhat.'
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    log(`验证过程中发生错误: ${error.message}`, 'error');
    process.exit(1);
  });

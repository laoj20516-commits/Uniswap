/**
 * Sync Sepolia governance config from a live Safe + deployer key.
 *
 * - Reads SAFE_ADDRESS / SEPOLIA_RPC_URL / DEPLOYER_PRIVATE_KEY from env
 * - Verifies the address is an official Safe v1.5.0 proxy (canonical singleton)
 * - Pulls owners + threshold on-chain and pins the proxy code hash
 * - Predicts Timelock CREATE address from deployer pending nonce
 * - Writes governance/sepolia.json (and optionally patches .env)
 *
 * Does NOT send transactions.
 */
import * as fs from 'fs';
import * as path from 'path';
import dotenv from 'dotenv';
import minimist from 'minimist';
import {
  JsonRpcProvider,
  Network,
  Wallet,
  getAddress,
  getCreateAddress,
  formatEther,
  isAddress,
} from 'ethers';
import { assertCanonicalSafe } from '../../utils/governance-safe';
import { fail } from './common';

dotenv.config();

const HARDHAT_ACCOUNT0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const SEPOLIA = 11155111;

function patchEnvFile(envPath: string, updates: Record<string, string>): void {
  let raw = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  for (const [key, value] of Object.entries(updates)) {
    const line = `${key}=${value}`;
    if (new RegExp(`^${key}=`, 'm').test(raw)) {
      raw = raw.replace(new RegExp(`^${key}=.*$`, 'm'), line);
    } else {
      raw = `${raw.replace(/\s*$/, '')}\n${line}\n`;
    }
  }
  fs.writeFileSync(envPath, raw);
}

async function main(): Promise<void> {
  const args = minimist(process.argv.slice(2), {
    boolean: ['write-env', 'allow-hardhat-key', 'help'],
    string: ['config', 'out', 'executor'],
    default: {
      config: process.env.GOVERNANCE_CONFIG || 'governance/sepolia.json',
      'write-env': false,
      'allow-hardhat-key': false,
    },
  });

  if (args.help) {
    console.log(`Usage:
  yarn governance:sync-sepolia-config -- [--write-env] \\
    [--allow-hardhat-key] [--executor 0x...] \\
    [--config governance/sepolia.json]

Requires env: SEPOLIA_RPC_URL, SAFE_ADDRESS, DEPLOYER_PRIVATE_KEY
Optional: TIMELOCK_MIN_DELAY_SECONDS (default 172800), TIMELOCK_EXECUTORS,
  TREASURY_ADDRESS (node ops; must differ from SAFE_ADDRESS)`);
    return;
  }

  const rpcUrl = process.env.SEPOLIA_RPC_URL?.trim();
  const safeAddressRaw = process.env.SAFE_ADDRESS?.trim();
  const deployerKey = process.env.DEPLOYER_PRIVATE_KEY?.trim();
  if (!rpcUrl) throw new Error('SEPOLIA_RPC_URL is required');
  if (!safeAddressRaw || !isAddress(safeAddressRaw)) {
    throw new Error('SAFE_ADDRESS must be a valid address');
  }
  if (!deployerKey) {
    throw new Error(
      'DEPLOYER_PRIVATE_KEY is required (do not use Hardhat/Anvil default keys)'
    );
  }

  const network = Network.from(SEPOLIA);
  const provider = new JsonRpcProvider(rpcUrl, network, { staticNetwork: network });
  const connected = await provider.getNetwork();
  if (Number(connected.chainId) !== SEPOLIA) {
    throw new Error(`RPC chainId ${connected.chainId} is not Sepolia`);
  }

  const safeAddress = getAddress(safeAddressRaw);
  const code = await provider.getCode(safeAddress);
  if (code === '0x') {
    throw new Error(
      `No contract code at SAFE_ADDRESS ${safeAddress} on Sepolia. ` +
        'Create the Safe first in the Safe UI (app.safe.global) on Sepolia, then retry.'
    );
  }

  const safeState = await assertCanonicalSafe(provider, safeAddress);
  const owners = safeState.owners;
  const threshold = Number(safeState.threshold);
  if (owners.length === 0 || threshold < 1 || threshold > owners.length) {
    throw new Error(`Invalid Safe owners/threshold: ${owners.length}/${threshold}`);
  }

  const wallet = new Wallet(deployerKey, provider);
  const deployer = getAddress(await wallet.getAddress());
  if (
    deployer.toLowerCase() === HARDHAT_ACCOUNT0.toLowerCase() &&
    !args['allow-hardhat-key']
  ) {
    throw new Error(
      `Deployer ${deployer} is the Hardhat account #0 test key. ` +
        'Create a dedicated Sepolia EOA, fund it, set DEPLOYER_PRIVATE_KEY, ' +
        'or pass --allow-hardhat-key (not recommended).'
    );
  }

  const nonce = await provider.getTransactionCount(deployer, 'pending');
  const predictedTimelock = getCreateAddress({ from: deployer, nonce });
  const balance = await provider.getBalance(deployer);
  const minDelay = Number(
    process.env.TIMELOCK_MIN_DELAY_SECONDS ?? 172800
  );
  if (!Number.isSafeInteger(minDelay) || minDelay < 1) {
    throw new Error('TIMELOCK_MIN_DELAY_SECONDS must be a positive integer');
  }

  const executorFromArg =
    typeof args.executor === 'string' ? getAddress(args.executor) : undefined;
  const executorFromEnv = process.env.TIMELOCK_EXECUTORS?.split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(getAddress);
  const executors =
    executorFromArg
      ? [executorFromArg]
      : executorFromEnv && executorFromEnv.length > 0
        ? executorFromEnv
        : [deployer];

  const existingPath = path.resolve(String(args.config));
  const existing = fs.existsSync(existingPath)
    ? (JSON.parse(fs.readFileSync(existingPath, 'utf8')) as Record<string, unknown>)
    : {};

  const treasuryRaw = process.env.TREASURY_ADDRESS?.trim() ||
    (typeof existing.treasury === 'string' ? existing.treasury : undefined);
  if (treasuryRaw !== undefined && !isAddress(treasuryRaw)) {
    throw new Error('TREASURY_ADDRESS must be a valid address');
  }
  const treasury = treasuryRaw === undefined ? undefined : getAddress(treasuryRaw);
  if (treasury === safeAddress) {
    throw new Error('TREASURY_ADDRESS (node ops) must differ from SAFE_ADDRESS (node owner)');
  }

  const config = {
    chainId: SEPOLIA,
    safe: safeAddress,
    timelock: predictedTimelock,
    factory:
      typeof existing.factory === 'string' &&
      isAddress(existing.factory) &&
      getAddress(existing.factory) !==
        getAddress('0x0000000000000000000000000000000000000003')
        ? getAddress(existing.factory)
        : getAddress('0x0000000000000000000000000000000000000003'),
    deployer,
    timelockAdmin: deployer,
    minDelay,
    executors,
    allowOpenExecutor: false,
    safeOwners: owners,
    safeThreshold: threshold,
    safeCodeHash: safeState.proxyCodeHash,
    ...(treasury ? { treasury } : {}),
  };

  const outPath =
    typeof args.out === 'string' ? path.resolve(args.out) : existingPath;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(config, null, 2)}\n`);

  if (args['write-env']) {
    patchEnvFile(path.resolve('.env'), {
      SAFE_ADDRESS: safeAddress,
      TIMELOCK_ADDRESS: predictedTimelock,
      TIMELOCK_MIN_DELAY_SECONDS: String(minDelay),
      TIMELOCK_EXECUTORS: executors.join(','),
      GOVERNANCE_CONFIG: path.relative(process.cwd(), outPath).replace(/\\/g, '/'),
      GOVERNANCE_EVIDENCE_OUT: 'results/governance/sepolia-timelock.json',
      GOVERNANCE_RPC_URL: rpcUrl,
    });
  }

  console.log(
    JSON.stringify(
      {
        wrote: outPath,
        wroteEnv: Boolean(args['write-env']),
        safe: safeAddress,
        safeVersion: safeState.version,
        safeSingleton: safeState.singleton,
        safeOwners: owners,
        safeThreshold: threshold,
        deployer,
        deployerBalanceEth: formatEther(balance),
        deployerNonce: nonce,
        predictedTimelock,
        executors,
        minDelay,
        next:
          balance === 0n
            ? 'Fund deployer with Sepolia ETH, then set ' +
              'PUBLIC_NETWORK_CONFIRM=sepolia and run ' +
              'yarn governance:deploy-timelock:sepolia'
            : 'Set PUBLIC_NETWORK_CONFIRM=sepolia and run ' +
              'yarn governance:deploy-timelock:sepolia ' +
              '(nonce must still match)',
      },
      null,
      2
    )
  );

  provider.destroy();
}

main().catch(fail);

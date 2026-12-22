/**
 * Seed official Permit2 deployed bytecode onto a blank Hardhat / Anvil localhost.
 *
 * Blank `yarn node` has no code at the canonical Permit2 address, so `yarn update`
 * fails with "Permit2 地址没有合约代码". Run this after starting the node, before update.
 *
 * Fixture (mainnet eth_getCode snapshot):
 *   apps/web/src/test-fixtures/anvil/bytecode/permit2.deployed.json
 *
 * Env:
 *   PERMIT2_ADDRESS          — override address (default: fixture / canonical)
 *   PERMIT2_BYTECODE_PATH    — override fixture JSON path
 *   SEED_PERMIT2_LOG_PATH    — optional log path
 */
import hre, { network } from 'hardhat';
import fs from 'fs';
import path from 'path';
import { getAddress, isAddress, type Address, type Hex } from 'viem';
import {
  CANONICAL_PERMIT2_ADDRESS,
  contractsConfig,
} from './contracts-config';

const LOG_PATH =
  process.env.SEED_PERMIT2_LOG_PATH ?? path.join(process.cwd(), 'logs/seed-permit2.log');

const DEFAULT_FIXTURE = path.resolve(
  __dirname,
  '../../../apps/web/src/test-fixtures/anvil/bytecode/permit2.deployed.json',
);

type Permit2Artifact = {
  address?: string;
  deployedBytecode?: string;
};

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function log(message: string, level = 'info'): void {
  const entry = `${new Date().toISOString()}|${level}|${message}`;
  if (level === 'error') {
    console.error(entry);
  } else if (level === 'success') {
    console.log(`\x1b[32m${entry}\x1b[0m`);
  } else if (level === 'warn') {
    console.warn(entry);
  } else {
    console.log(entry);
  }
  try {
    ensureDir(path.dirname(LOG_PATH));
    fs.appendFileSync(LOG_PATH, `${entry}\n`);
  } catch (err) {
    console.warn('Failed to write seed-permit2 log:', err);
  }
}

function assertLocalDevNetwork(): void {
  const name = network.name;
  if (name === 'hardhat' || name === 'localhost') {
    return;
  }
  throw new Error(
    `seedPermit2 仅允许 hardhat/localhost（当前: ${name}）。禁止对远端网 setCode。`,
  );
}

function loadArtifact(): { address: Address; deployedBytecode: Hex } {
  const fixturePath =
    process.env.PERMIT2_BYTECODE_PATH?.replace(/['"]/g, '').trim() || DEFAULT_FIXTURE;
  if (!fs.existsSync(fixturePath)) {
    throw new Error(`找不到 Permit2 fixture: ${fixturePath}`);
  }
  const artifact = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as Permit2Artifact;
  const envAddress = process.env.PERMIT2_ADDRESS?.replace(/['"]/g, '').trim();
  const addressRaw = envAddress || artifact.address || CANONICAL_PERMIT2_ADDRESS;
  if (!isAddress(addressRaw, { strict: false })) {
    throw new Error(`无效 Permit2 地址: ${addressRaw}`);
  }
  const deployedBytecode = artifact.deployedBytecode;
  if (!deployedBytecode || deployedBytecode === '0x' || !deployedBytecode.startsWith('0x')) {
    throw new Error(`fixture 缺少有效 deployedBytecode: ${fixturePath}`);
  }
  return {
    address: getAddress(addressRaw),
    deployedBytecode: deployedBytecode as Hex,
  };
}

async function setCode(address: Address, bytecode: Hex): Promise<string> {
  const provider = hre.network.provider;
  try {
    await provider.send('hardhat_setCode', [address, bytecode]);
    return 'hardhat_setCode';
  } catch (hardhatErr) {
    try {
      await provider.send('anvil_setCode', [address, bytecode]);
      return 'anvil_setCode';
    } catch (anvilErr) {
      const h = hardhatErr instanceof Error ? hardhatErr.message : String(hardhatErr);
      const a = anvilErr instanceof Error ? anvilErr.message : String(anvilErr);
      throw new Error(
        `setCode 失败（需 Hardhat node 或 Anvil）。hardhat: ${h}; anvil: ${a}`,
      );
    }
  }
}

async function main(): Promise<void> {
  ensureDir(path.dirname(LOG_PATH));
  fs.writeFileSync(
    LOG_PATH,
    `--- ${network.name} seedPermit2 开始于 ${new Date().toISOString()} ---\n`,
  );

  assertLocalDevNetwork();
  await contractsConfig.initialize();

  const { address, deployedBytecode } = loadArtifact();
  log(`Permit2 目标地址: ${address}`);
  log(`bytecode 长度: ${deployedBytecode.length} chars`);

  const publicClient = await hre.viem.getPublicClient();
  const before = await publicClient.getCode({ address });
  const beforeLen = before && before !== '0x' ? before.length : 0;
  log(`setCode 前 eth_getCode 长度: ${beforeLen}`);

  if (beforeLen > 2) {
    log('地址已有合约代码，跳过 setCode（仍写入 deployment.permit2）', 'warn');
  } else {
    const method = await setCode(address, deployedBytecode);
    log(`已调用 ${method}`);
  }

  const after = await publicClient.getCode({ address });
  const afterLen = after && after !== '0x' ? after.length : 0;
  log(`setCode 后 eth_getCode 长度: ${afterLen}`);
  if (afterLen <= 2) {
    throw new Error(`Permit2 仍无代码: ${address}`);
  }

  await contractsConfig.updateDeploymentData({
    permit2: address,
  });

  // Keep .env PERMIT2_ADDRESS aligned when present
  const envPath = path.join(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    let env = fs.readFileSync(envPath, 'utf8');
    if (/^PERMIT2_ADDRESS=/m.test(env)) {
      env = env.replace(/^PERMIT2_ADDRESS=.*$/m, `PERMIT2_ADDRESS="${address}"`);
      fs.writeFileSync(envPath, env);
      log('.env PERMIT2_ADDRESS 已更新');
    }
  }

  log(`Permit2 就绪: ${address}`, 'success');
  log('下一步: yarn update（若尚未升级）→ yarn mock-erc20 → yarn sync');
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    log(error instanceof Error ? error.message : String(error), 'error');
    process.exit(1);
  });

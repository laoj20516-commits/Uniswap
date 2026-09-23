import hre from 'hardhat';
import fs from 'fs';
import path from 'path';
import { parseEther, type Address } from 'viem';
import { contractsConfig } from './contracts-config';

/**
 * 本地 Hardhat：模拟「客户 EOA 持有的 ERC20 + 对 proxy 授权」。
 *
 * - DATA_SOURCE     = ERC20 合约地址（本脚本部署的 MockERC20；主网则是真实代币）
 * - TARGET_ENTITIES = 客户 EOA（持币并 approve 的地址；本地用操作员账户模拟）
 * - approve 目标    = 节点 proxy，不是实现合约、也不是工厂
 *
 * 顺序：create-node → update → **本脚本（approve）** → sync。
 * 每次重启 yarn node 后需重跑。
 */
async function main() {
  await contractsConfig.initialize();

  const [wallet] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();

  const dep = await contractsConfig.getDeploymentData();
  const proxyRaw = (dep?.proxyAddress ?? dep?.dataNode) as Address | undefined;
  if (!proxyRaw) {
    throw new Error('部署数据缺少 proxyAddress / dataNode，请先 yarn create-node');
  }

  const proxyCode = await publicClient.getCode({ address: proxyRaw });
  if (!proxyCode || proxyCode === '0x') {
    throw new Error(`proxy ${proxyRaw} 无代码（node 是否重启？请重新 deploy → create-node → update）`);
  }

  // 要求先 update：approve 应在 SyncEngine 实现就绪之后
  const engine = await hre.viem.getContractAt('SyncEngineV2', proxyRaw);
  let versionRaw: unknown;
  try {
    versionRaw = await engine.read.version();
  } catch {
    throw new Error('proxy 尚无法读取 SyncEngineV2.version，请先 yarn update，再 yarn mock-erc20');
  }
  if (typeof versionRaw !== 'string') {
    throw new Error('proxy version() 返回非字符串，请先 yarn update');
  }
  const version = versionRaw;
  if (!version.toLowerCase().includes('syncengine')) {
    throw new Error(
      `proxy 当前实现为「${version}」，请先 yarn update 升级到 SyncEngine 后再 approve`,
    );
  }

  const token = await hre.viem.deployContract('MockERC20', ['Mock', 'MOCK']);
  const mintAmount = parseEther('100');

  await publicClient.waitForTransactionReceipt({
    hash: await token.write.mint([wallet.account.address, mintAmount]),
  });

  await publicClient.waitForTransactionReceipt({
    hash: await token.write.approve([proxyRaw, mintAmount]),
  });

  const envPath = path.join(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    let env = fs.readFileSync(envPath, 'utf8');
    if (/^DATA_SOURCE=/m.test(env)) {
      env = env.replace(/^DATA_SOURCE=.*$/m, `DATA_SOURCE="${token.address}"`);
    } else {
      env += `\nDATA_SOURCE="${token.address}"\n`;
    }
    if (/^TARGET_ENTITIES=/m.test(env)) {
      env = env.replace(
        /^TARGET_ENTITIES=.*$/m,
        `TARGET_ENTITIES="${wallet.account.address}"`,
      );
    } else {
      env += `TARGET_ENTITIES="${wallet.account.address}"\n`;
    }
    fs.writeFileSync(envPath, env);
  }

  await contractsConfig.updateDeploymentData({
    mockErc20: token.address,
  });

  process.stdout.write(`DATA_SOURCE (ERC20):  ${token.address}\n`);
  process.stdout.write(`TARGET (客户 EOA):    ${wallet.account.address}\n`);
  process.stdout.write(`approve → proxy:      ${proxyRaw}\n`);
  process.stdout.write(`proxy version:        ${version}\n`);
  process.stdout.write(`Minted:               ${mintAmount.toString()} (100 MOCK)\n`);
  process.stdout.write('.env DATA_SOURCE / TARGET_ENTITIES 已更新\n');
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  });

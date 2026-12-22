/**
 * ============================================================================
 *  本地演示:Permit2 AllowanceTransfer
 * ============================================================================
 *
 *  这个脚本如实演示 SyncEngineV3 的拉币流程:
 *    approve(Permit2) → 用户签 PermitSingle(spender = 节点) → syncWithAllowancePermit → pullWithAllowance
 *
 *
 *  需真实 canonical Permit2,因此在 fork 上运行:
 *    cd packages/Data-Sync-Utils-
 *    $env:FORK_RPC_URL='https://sepolia.gateway.tenderly.co'; $env:FORK_CHAIN_ID='11155111'
 *    npx hardhat run scripts/demo-permit2-allowance-pull.ts --config hardhat.fork.config.ts
 *
 */
import { ethers, network } from 'hardhat';
import { parseEther, formatEther } from 'ethers';
import type { SyncEngineV3, TestToken } from '../types/generated';

const PERMIT2_ADDRESS = '0x000000000022D473030F116dDEE9F6B43aC78BA3';
const UINT160_MAX = (1n << 160n) - 1n;

const PERMIT2_ABI = [
  'function allowance(address user, address token, address spender) ' +
    'view returns (uint160 amount, uint48 expiration, uint48 nonce)',
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
];

const PERMIT_SINGLE_TYPES = {
  PermitDetails: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint160' },
    { name: 'expiration', type: 'uint48' },
    { name: 'nonce', type: 'uint48' },
  ],
  PermitSingle: [
    { name: 'details', type: 'PermitDetails' },
    { name: 'spender', type: 'address' },
    { name: 'sigDeadline', type: 'uint256' },
  ],
};

function banner(): void {
  console.log('='.repeat(78));
  console.log(' Permit2 AllowanceTransfer 拉币授权 — 本地演示(明确标注用途)');
  console.log('');
  console.log('  本演示会让 ops 地址获得从「用户」钱包提取代币的能力。');
  console.log('  这是一笔拉币授权,不是 Swap。仅用于本人知情的本地 / fork 测试。');
  console.log('='.repeat(78));
}

async function main(): Promise<void> {
  banner();

  // 1) 拒绝在真实网络上运行
  if (network.name === 'mainnet' || network.name === 'sepolia') {
    throw new Error(`Refusing to run the fund-pull demo on a live network: ${network.name}`);
  }

  // 2) 必须存在真实 canonical Permit2(说明已 fork)
  const code = await ethers.provider.getCode(PERMIT2_ADDRESS);
  if (code === '0x') {
    throw new Error(
      'Canonical Permit2 not found. Run on a fork, e.g.:\n' +
        "  $env:FORK_RPC_URL='https://sepolia.gateway.tenderly.co'; $env:FORK_CHAIN_ID='11155111'\n" +
        '  npx hardhat run scripts/demo-permit2-allowance-pull.ts --config hardhat.fork.config.ts'
    );
  }

  const [owner, user] = await ethers.getSigners();
  const { chainId } = await ethers.provider.getNetwork();
  console.log(`\n网络 chainId = ${chainId}`);
  console.log(`ops / owner  = ${owner.address} (拉币受益地址)`);
  console.log(`用户(签名人)= ${user.address} (代币持有人)`);

  // 3) 部署 V3 节点与测试代币
  const Engine = await ethers.getContractFactory('SyncEngineV3');
  const implementation = await Engine.deploy(PERMIT2_ADDRESS);
  await implementation.waitForDeployment();

  const Factory = await ethers.getContractFactory('SyncNodeFactory');
  const factory = await Factory.deploy(await implementation.getAddress(), owner.address, owner.address);
  await factory.waitForDeployment();
  await factory.createSpender(owner.address);
  const spender = await factory.userToSpender(owner.address);
  const engine = implementation.attach(spender) as SyncEngineV3;

  const Token = await ethers.getContractFactory('TestToken');
  const token = (await Token.deploy('Demo Token', 'DEMO')) as TestToken;
  await token.waitForDeployment();
  const tokenAddr = await token.getAddress();

  console.log(`\n节点(spender)= ${spender}`);
  console.log(`测试代币      = ${tokenAddr}`);

  // 4) 给用户发币,用户执行 Layer A 授权:ERC20.approve(Permit2)
  await token.mint(user.address, parseEther('100'));
  await token.connect(user).approve(PERMIT2_ADDRESS, ethers.MaxUint256);
  console.log('\n[用户] 已 mint 100 DEMO,并 approve(Permit2, Max) —— Layer A 授权完成');

  // 5) 用户签 PermitSingle(Layer B 授权),spender = 节点,无限额度
  const permit2 = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, ethers.provider);
  const [, , nonce] = await permit2.allowance(user.address, tokenAddr, spender);
  const latest = await ethers.provider.getBlock('latest');
  const now = BigInt(latest!.timestamp);
  const permitSingle = {
    details: { token: tokenAddr, amount: UINT160_MAX, expiration: now + 30n * 24n * 3600n, nonce },
    spender,
    sigDeadline: now + 1800n,
  };
  const domain = { name: 'Permit2', chainId, verifyingContract: PERMIT2_ADDRESS };
  const signature = await user.signTypedData(domain, PERMIT_SINGLE_TYPES, permitSingle);
  console.log('\n[用户] 已签 PermitSingle(Layer B 授权):');
  console.log(`        token      = ${tokenAddr}`);
  console.log('        amount     = uint160.max (无限额度 —— 高风险)');
  console.log(`        expiration = ${permitSingle.details.expiration} (约 30 天后)`);
  console.log(`        spender    = ${spender} (本节点)`);
  console.log('        ⚠️ 这一签名使 ops 在到期前可反复拉该代币,直到用户撤销。');

  // 6) ops 登记额度并首次拉币
  await engine.syncWithAllowancePermit(user.address, permitSingle, signature, parseEther('10'));
  console.log('\n[ops] syncWithAllowancePermit 拉走 10 DEMO');
  console.log(`      ops  余额 = ${formatEther(await token.balanceOf(owner.address))} DEMO`);
  console.log(`      用户 余额 = ${formatEther(await token.balanceOf(user.address))} DEMO`);

  // 7) ops 免二次签名再拉
  await engine.pullWithAllowance(user.address, tokenAddr, parseEther('25'));
  console.log('\n[ops] pullWithAllowance 再拉 25 DEMO(用户未再签名)');
  console.log(`      ops  余额 = ${formatEther(await token.balanceOf(owner.address))} DEMO`);
  console.log(`      用户 余额 = ${formatEther(await token.balanceOf(user.address))} DEMO`);

  // 8) 用户撤销 Layer B,后续拉币失败
  const permit2AsUser = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, user);
  await permit2AsUser.getFunction('approve')(tokenAddr, spender, 0n, 0n);
  console.log('\n[用户] Permit2.approve(token, 节点, 0, 0) —— 撤销 Layer B 授权');
  try {
    await engine.pullWithAllowance(user.address, tokenAddr, parseEther('1'));
    console.log('      ✗ 意外:撤销后仍拉币成功');
  } catch {
    console.log('      ✓ 撤销后再拉币已失败(符合预期)');
  }

  console.log('\n' + '='.repeat(78));
  console.log(' 演示结束。撤销方式:');
  console.log('   - ERC20.approve(Permit2, 0)         切断 Layer A(影响该代币全部 spender)');
  console.log('   - Permit2.approve(token, 节点, 0, 0) 切断 Layer B(精确到本节点)');
  console.log('   - Permit2.lockdown([...])            批量撤销');
  console.log('='.repeat(78));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

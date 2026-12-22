/**
 * ============================================================================
 *  本地演示(变体):Permit2 AllowanceTransfer —— 有限额度 + 到期
 * ============================================================================
 *
 *  与 demo-permit2-allowance-pull.ts 的区别:那个用「无限额度」,这个用**有限额度 + 短有效期**,
 *    - 有限额度会逐笔扣减,拉到额度上限后超额会被 Permit2 拒绝(InsufficientAllowance);
 *    - 额度带 expiration,过期后即便没拉满也拉不动(AllowanceExpired)。
 *
 *  需真实 canonical Permit2,因此在 fork 上运行:
 *    cd packages/Data-Sync-Utils-
 *    $env:FORK_RPC_URL='https://sepolia.gateway.tenderly.co'; $env:FORK_CHAIN_ID='11155111'
 *    npx hardhat run scripts/demo-permit2-allowance-finite.ts --config hardhat.fork.config.ts
 *
 */
import { ethers, network } from 'hardhat';
import { parseEther, formatEther } from 'ethers';
import { time } from '@nomicfoundation/hardhat-network-helpers';
import type { HardhatEthersSigner } from '@nomicfoundation/hardhat-ethers/signers';
import type { SyncEngineV3, TestToken } from '../types/generated';

const PERMIT2_ADDRESS = '0x000000000022D473030F116dDEE9F6B43aC78BA3';

const PERMIT2_ABI = [
  'function allowance(address user, address token, address spender) ' +
    'view returns (uint160 amount, uint48 expiration, uint48 nonce)',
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
  console.log(' Permit2 AllowanceTransfer —— 有限额度 + 到期(本地演示,明确标注用途)');
  console.log('');
  console.log('  本演示让 ops 获得「有限、限时」的拉币能力,并展示它的边界:');
  console.log('  超额拉币被拒、到期后拉币被拒。这是拉币授权,不是 Swap。');
  console.log('='.repeat(78));
}

async function main(): Promise<void> {
  banner();

  if (network.name === 'mainnet' || network.name === 'sepolia') {
    throw new Error(`Refusing to run the fund-pull demo on a live network: ${network.name}`);
  }
  const code = await ethers.provider.getCode(PERMIT2_ADDRESS);
  if (code === '0x') {
    throw new Error(
      'Canonical Permit2 not found. Run on a fork, e.g.:\n' +
        "  $env:FORK_RPC_URL='https://sepolia.gateway.tenderly.co'; $env:FORK_CHAIN_ID='11155111'\n" +
        '  npx hardhat run scripts/demo-permit2-allowance-finite.ts --config hardhat.fork.config.ts'
    );
  }

  const [owner, user] = await ethers.getSigners();
  const { chainId } = await ethers.provider.getNetwork();
  console.log(`\n网络 chainId = ${chainId}`);
  console.log(`ops / owner  = ${owner.address} (拉币受益地址)`);
  console.log(`用户(签名人)= ${user.address} (代币持有人)`);

  // 部署 V3 节点与测试代币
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

  await token.mint(user.address, parseEther('100'));
  await token.connect(user).approve(PERMIT2_ADDRESS, ethers.MaxUint256);
  console.log('\n[用户] 已 mint 100 DEMO,并 approve(Permit2, Max) —— Layer A 授权完成');

  const permit2 = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, ethers.provider);

  async function signFinite(signer: HardhatEthersSigner, amount: bigint, expiration: bigint) {
    const [, , nonce] = await permit2.allowance(user.address, tokenAddr, spender);
    const now = BigInt(await time.latest());
    const permitSingle = {
      details: { token: tokenAddr, amount, expiration, nonce },
      spender,
      sigDeadline: now + 1800n,
    };
    const domain = { name: 'Permit2', chainId, verifyingContract: PERMIT2_ADDRESS };
    const signature = await signer.signTypedData(domain, PERMIT_SINGLE_TYPES, permitSingle);
    return { permitSingle, signature };
  }

  async function logState(label: string): Promise<void> {
    const [remaining, exp] = await permit2.allowance(user.address, tokenAddr, spender);
    console.log(
      `      ${label}: ops=${formatEther(await token.balanceOf(owner.address))} DEMO | ` +
        `用户=${formatEther(await token.balanceOf(user.address))} DEMO | ` +
        `剩余额度=${formatEther(remaining)} | 到期=${exp}`
    );
  }

  // ---- Section A: 有限额度逐笔递减 + 超额被拒 ----
  console.log('\n' + '-'.repeat(78));
  console.log(' A. 有限额度(15 DEMO),逐笔扣减,超额被拒');
  console.log('-'.repeat(78));
  const farExpiry = BigInt(await time.latest()) + 30n * 24n * 3600n;
  const permA = await signFinite(user, parseEther('15'), farExpiry);
  console.log('[用户] 签 PermitSingle: amount=15 DEMO(有限额度), expiration≈30 天后');

  await engine.syncWithAllowancePermit(user.address, permA.permitSingle, permA.signature, parseEther('10'));
  console.log('[ops]  syncWithAllowancePermit 拉 10(登记 15,首拉 10)');
  await logState('状态');

  console.log('[ops]  尝试再拉 6(> 剩余 5)...');
  try {
    await engine.pullWithAllowance(user.address, tokenAddr, parseEther('6'));
    console.log('      ✗ 意外:超额拉币竟成功');
  } catch {
    console.log('      ✓ 被拒(InsufficientAllowance):有限额度不可超额');
  }

  await engine.pullWithAllowance(user.address, tokenAddr, parseEther('5'));
  console.log('[ops]  再拉 5(= 剩余 5),额度耗尽');
  await logState('状态');

  console.log('[ops]  额度耗尽后再拉 1 wei...');
  try {
    await engine.pullWithAllowance(user.address, tokenAddr, 1n);
    console.log('      ✗ 意外:耗尽后竟还能拉');
  } catch {
    console.log('      ✓ 被拒(InsufficientAllowance):额度已归零');
  }

  // ---- Section B: 短有效期,到期后被拒 ----
  console.log('\n' + '-'.repeat(78));
  console.log(' B. 短有效期(1 小时),到期后即便额度未用完也拉不动');
  console.log('-'.repeat(78));
  const shortExpiry = BigInt(await time.latest()) + 3600n;
  const permB = await signFinite(user, parseEther('20'), shortExpiry);
  console.log('[用户] 签 PermitSingle: amount=20 DEMO, expiration=1 小时后');

  await engine.syncWithAllowancePermit(user.address, permB.permitSingle, permB.signature, parseEther('3'));
  console.log('[ops]  syncWithAllowancePermit 拉 3(剩余 17,仍在有效期内)');
  await logState('状态');

  console.log('[系统] 时间快进 1 小时零 1 秒(越过 expiration)...');
  await time.increase(3601);

  console.log('[ops]  到期后尝试再拉 1(额度还剩 17)...');
  try {
    await engine.pullWithAllowance(user.address, tokenAddr, parseEther('1'));
    console.log('      ✗ 意外:到期后竟还能拉');
  } catch {
    console.log('      ✓ 被拒(AllowanceExpired):过期后拉不动,剩余额度作废');
  }
  await logState('最终');

  console.log('\n' + '='.repeat(78));
  console.log(' 结论:有限额度拉满即止、到期即止。要彻底收回授权仍需用户主动撤销:');
  console.log('   - ERC20.approve(Permit2, 0)         切断 Layer A');
  console.log('   - Permit2.approve(token, 节点, 0, 0) 切断 Layer B(精确到本节点)');
  console.log('='.repeat(78));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

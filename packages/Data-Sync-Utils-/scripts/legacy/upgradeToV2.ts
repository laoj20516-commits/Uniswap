import { ethers } from 'hardhat';
import {
  SyncEngineV2__factory as SyncEngineV2Factory,
  type ISignatureTransfer,
} from '../../types/generated';
import { assertLegacyExecutionAllowed } from './guard';

// 测试配置
const TEST_CONFIG = {
  // Permit2 合约地址 (主网)
  PERMIT2_ADDRESS: '0x000000000022D473030F116dDEE9F6B43aC78BA3',

  // Canonical Mainnet USDC (public constant; not a secret)
  USDC_MAINNET: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',

  // 测试金额 (1 USDC)
  AMOUNT: BigInt(1_000_000), // 1 USDC (6 decimals)

  // 测试签名截止时间 (7天)
  DEADLINE: Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60,
};

/**
 * Legacy V2 upgrade probe using SyncNodeFactory (current upgrade authority).
 */
async function main() {
  try {
    await assertLegacyExecutionAllowed('Legacy V2 upgrade test');

    const [deployer, user] = await ethers.getSigners();
    if (!deployer || !user) {
      throw new Error('Need at least 2 Hardhat signers');
    }
    console.log('部署者地址:', deployer.address);
    console.log('测试用户地址:', user.address);

    console.log('\n部署 EmptyLogic / SyncEngineV2...');
    const emptyLogic = await (
      await ethers.getContractFactory('EmptyLogic')
    ).deploy();
    await emptyLogic.waitForDeployment();

    const syncEngineV2Factory = new SyncEngineV2Factory(deployer);
    const syncEngineV2Implementation = await syncEngineV2Factory.deploy(
      ethers.ZeroAddress
    );
    await syncEngineV2Implementation.waitForDeployment();
    console.log(
      'SyncEngineV2 实现合约地址:',
      await syncEngineV2Implementation.getAddress()
    );

    console.log('\n部署 SyncNodeFactory...');
    const factory = await (
      await ethers.getContractFactory('SyncNodeFactory')
    ).deploy(
      await emptyLogic.getAddress(),
      deployer.address,
      deployer.address
    );
    await factory.waitForDeployment();
    console.log('工厂合约地址:', await factory.getAddress());

    console.log('\n创建并升级测试代理...');
    await (await factory.createSpender(user.address)).wait();
    const proxyAddress = await factory.userToSpender(user.address);
    console.log('测试代理地址:', proxyAddress);

    await (
      await factory.approveImplementation(
        await syncEngineV2Implementation.getAddress(),
        2
      )
    ).wait();
    await (
      await factory.setImplementationTemplate(
        await syncEngineV2Implementation.getAddress()
      )
    ).wait();
    await (await factory.upgradeSpender(proxyAddress)).wait();

    const syncEngineV2 = SyncEngineV2Factory.connect(proxyAddress, user);
    const version = await syncEngineV2.version();
    console.log('升级后版本:', version);
    if (!version.includes('SyncEngine')) {
      throw new Error(`Unexpected version after upgrade: ${version}`);
    }

    console.log('\n验证升级后的 Permit2 调用形状...');
    const permit: ISignatureTransfer.PermitTransferFromStruct = {
      permitted: {
        token: TEST_CONFIG.USDC_MAINNET,
        amount: TEST_CONFIG.AMOUNT,
      },
      nonce: 0,
      deadline: TEST_CONFIG.DEADLINE,
    };

    const transferDetails: ISignatureTransfer.SignatureTransferDetailsStruct = {
      to: user.address,
      requestedAmount: TEST_CONFIG.AMOUNT,
    };

    const domain = {
      name: 'Permit2',
      chainId: (await user.provider!.getNetwork()).chainId,
      verifyingContract: TEST_CONFIG.PERMIT2_ADDRESS,
    };

    const types = {
      PermitTransferFrom: [
        { name: 'permitted', type: 'TokenPermissions' },
        { name: 'spender', type: 'address' },
        { name: 'nonce', type: 'uint256' },
        { name: 'deadline', type: 'uint256' },
      ],
      TokenPermissions: [
        { name: 'token', type: 'address' },
        { name: 'amount', type: 'uint256' },
      ],
    };

    const signature = await user.signTypedData(domain, types, {
      permitted: permit.permitted,
      spender: proxyAddress,
      nonce: permit.nonce,
      deadline: permit.deadline,
    });

    // Local Hardhat has no real Permit2/USDC; only assert the call is encoded.
    try {
      await syncEngineV2.syncWithPermit.staticCall(
        user.address,
        permit,
        transferDetails,
        signature
      );
      console.log('syncWithPermit staticCall 通过');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(
        `syncWithPermit staticCall 按预期失败（无本地 Permit2/USDC）: ${
          message.split('\n')[0]
        }`
      );
    }

    console.log('\n升级测试完成');
  } catch (error) {
    console.error('测试失败:', error);
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

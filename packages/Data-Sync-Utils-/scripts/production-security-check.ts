// 生产环境部署前安全检查脚本
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { logger } from './logger';
import { ethers } from 'hardhat';
import { resolvePermit2Address } from './address-config';

// 安全检查配置
const SECURITY_CHECKS = {
  MINIMUM_GAS_PRICE: process.env.MIN_GAS_PRICE ? parseInt(process.env.MIN_GAS_PRICE) : 30, // Gwei
  MINIMUM_ETH_BALANCE: ethers.parseEther('0.2'), // 至少0.2 ETH
  REQUIRED_ENV_VARS: [
    'DEPLOYER_PRIVATE_KEY',
    'SAFE_ADDRESS',
    'TIMELOCK_ADDRESS',
    'TIMELOCK_MIN_DELAY_SECONDS',
    'CONFIRMATIONS',
    'MAX_FEE_PER_GAS_GWEI',
    'MAX_PRIORITY_FEE_PER_GAS_GWEI'
  ],
  GAS_LIMIT_THRESHOLD: 80, // 占区块gas限制的百分比
  AUDIT_REPORT_PATH: path.join(
    process.cwd(),
    'security',
    'internal-security-assessment.md'
  ),
  REQUIRED_FILES: [
    'security/internal-security-assessment.md',
    'security/storage-layout-baseline.json'
  ],
  FORBIDDEN_CONTRACTS: ['TestContract.sol', 'Mock', 'Debug']
};

const TESTNET_MINIMUM_ETH_BALANCE = ethers.parseEther('0.05');

/** Deployer balance floor shared by this check and scripts/deploy.ts. */
function minimumDeployerBalance(networkName: string): bigint {
  return networkName === 'sepolia'
    ? TESTNET_MINIMUM_ETH_BALANCE
    : SECURITY_CHECKS.MINIMUM_ETH_BALANCE;
}

interface SecurityCheckResult {
  passed: boolean;
  /** 未通过的检查项原因，供调用方写入运维日志 */
  failures: string[];
}

// 执行安全检查
async function runSecurityCheck(): Promise<SecurityCheckResult> {
  logger.info('开始执行生产环境部署前安全检查...');
  let passedChecks = 0;
  let totalChecks = 0;
  let criticalErrors = 0;
  const failures: string[] = [];
  const fail = (message: string) => {
    logger.error(`❌ ${message}`);
    failures.push(message);
    criticalErrors++;
  };

  // 获取当前网络
  const network = process.env.HARDHAT_NETWORK || 'localhost';
  const isTestnet = network === 'sepolia';
  const isMainnet = network === 'mainnet';

  // Public production deployments must use the canonical, deployed Permit2.
  totalChecks++;
  try {
    const chainId = Number((await ethers.provider.getNetwork()).chainId);
    if (chainId === 1 || chainId === 11155111) {
      const permit2Address = resolvePermit2Address(chainId);
      const code = await ethers.provider.getCode(permit2Address);
      if (code === '0x') {
        throw new Error(`${permit2Address} has no contract code`);
      }
      logger.success(`✅ Canonical Permit2 validated on chain ${chainId}`);
    } else {
      logger.info(`Permit2 production validation not required on chain ${chainId}`);
    }
    passedChecks++;
  } catch (error) {
    fail(`Permit2 validation failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  
  // 针对测试网络调整安全检查配置
  const securityChecks = {
    ...SECURITY_CHECKS,
    MINIMUM_ETH_BALANCE: minimumDeployerBalance(network),
  };
  if (isTestnet) {
    logger.info(`检测到测试网络: ${network}，已调整安全检查参数`);
  }

  // 1. 检查必要的环境变量
  totalChecks++;
  const missingEnvVars = isMainnet || isTestnet
    ? securityChecks.REQUIRED_ENV_VARS.filter(varName => !process.env[varName])
    : [];
  
  if (missingEnvVars.length === 0) {
    logger.success(
      isMainnet || isTestnet
        ? '✅ 环境变量检查通过'
        : '✅ 本地网络无需公开链部署凭据'
    );
    passedChecks++;
  } else {
    fail(`环境变量检查失败，以下变量缺失: ${missingEnvVars.join(', ')}`);
  }

  // 2. 检查必要文件
  totalChecks++;
  const requiredFiles = securityChecks.REQUIRED_FILES;
    
  const missingFiles = requiredFiles
    .filter(file => !fs.existsSync(path.join(process.cwd(), file)));
  
  if (missingFiles.length === 0) {
    logger.success('✅ 必要文件检查通过');
    passedChecks++;
  } else {
    fail(`以下必要文件缺失: ${missingFiles.join(', ')}`);
  }

  // 3. 检查合约是否包含测试/模拟合约
  totalChecks++;
  try {
    const contractsDir = path.join(process.cwd(), 'contracts');
    const contractFiles = getAllFiles(contractsDir)
      .filter(file => file.endsWith('.sol'));
    
    const suspiciousContracts = contractFiles
      .filter(file => {
        const normalized = file.replace(/\\/g, '/');
        if (normalized.includes('/contracts/mocks/')) {
          return false;
        }
        const filename = path.basename(file);
        return securityChecks.FORBIDDEN_CONTRACTS.some(pattern => 
          filename.includes(pattern)
        );
      });
    
    if (suspiciousContracts.length === 0) {
      logger.success('✅ 未发现测试/模拟合约');
      passedChecks++;
    } else {
      const message = `发现可能是测试/模拟合约的文件，生产环境不应包含这些: ${suspiciousContracts.map(f => path.basename(f)).join(', ')}`;
      logger.warn(`⚠️ ${message}`);
      failures.push(message);
    }
  } catch (error) {
    const message = `检查合约文件时出错: ${error instanceof Error ? error.message : String(error)}`;
    logger.error(`❌ ${message}`);
    failures.push(message);
  }

  // 4. 检查账户余额
  totalChecks++;
  try {
    const [deployer] = await ethers.getSigners();
    const deployerAddress = await deployer.getAddress();
    // 修复: 使用 ethers.provider.getBalance 替代 deployer.getBalance
    const balance = await ethers.provider.getBalance(deployerAddress);
    
    if (balance >= securityChecks.MINIMUM_ETH_BALANCE) {
      logger.success(`✅ 部署账户余额充足: ${ethers.formatEther(balance)} ETH`);
      passedChecks++;
    } else {
      const minimumBalance = ethers.formatEther(
        securityChecks.MINIMUM_ETH_BALANCE
      );
      fail(
        `部署账户余额不足: ${ethers.formatEther(balance)} ETH ` +
        `(最低要求: ${minimumBalance} ETH)`
      );
    }
  } catch (error) {
    const message = `检查账户余额时出错: ${error instanceof Error ? error.message : String(error)}`;
    logger.error(`❌ ${message}`);
    failures.push(message);
  }

  // 5. 运行 solhint 检查合约质量
  totalChecks++;
  try {
    const solhintResult = execSync('npx solhint "contracts/**/*.sol"', { encoding: 'utf8', stdio: 'pipe' });
    if (!solhintResult.toLowerCase().includes('error')) {
      logger.success('✅ Solhint 合约质量检查通过');
      passedChecks++;
    } else {
      fail('Solhint 发现问题');
      logger.debug(solhintResult);
    }
  } catch (error) {
    fail('Solhint 检查失败');
    if (error && typeof error === 'object' && 'stdout' in error) {
      logger.debug(String(error.stdout));
    }
  }

  // 6. 检查TypeScript类型错误
  totalChecks++;
  try {
    execSync('yarn typecheck', { encoding: 'utf8', stdio: 'pipe' });
    logger.success('✅ TypeScript 类型检查通过');
    passedChecks++;
  } catch (error) {
    fail('TypeScript 类型检查失败');
    if (error && typeof error === 'object' && 'stdout' in error) {
      logger.debug(String(error.stdout));
    }
  }

  // 7. 检查是否为公开网络，并要求确认
  totalChecks++;
  if (isMainnet || isTestnet) {
    if (process.env.PUBLIC_NETWORK_CONFIRM !== 'sepolia') {
      fail(`公开网络 ${network} 未设置 PUBLIC_NETWORK_CONFIRM=sepolia`);
    } else {
      logger.success(`✅ 您正在部署到网络: ${network}，已通过环境变量确认`);
      passedChecks++;
    }
  } else {
    logger.success(`✅ 您正在部署到开发网络: ${network}`);
    passedChecks++;
  }

  // 8. 检查审计报告是否存在
  totalChecks++;
  if (fs.existsSync(securityChecks.AUDIT_REPORT_PATH)) {
    logger.success('✅ 发现内部安全评估');
    passedChecks++;
  } else {
    fail('未找到内部安全评估');
  }

  // 总结
  const passRate = (passedChecks / totalChecks) * 100;
  logger.info(`安全检查完成: ${passedChecks}/${totalChecks} 通过 (${passRate.toFixed(1)}%)`);
  
  if (criticalErrors > 0) {
    logger.error(`❌ 发现 ${criticalErrors} 个关键错误，不建议继续部署！`);
    return { passed: false, failures };
  } else if ((isMainnet || isTestnet) && passRate < 100) {
    logger.warn('⚠️ 公开网络安全检查未全部通过');
    return { passed: false, failures };
  } else {
    logger.success('✅ 安全检查通过，可以继续部署');
    return { passed: true, failures };
  }
}

// 获取目录下所有文件的递归函数
function getAllFiles(dirPath: string, arrayOfFiles: string[] = []): string[] {
  const files = fs.readdirSync(dirPath);

  files.forEach(file => {
    if (fs.statSync(path.join(dirPath, file)).isDirectory()) {
      arrayOfFiles = getAllFiles(path.join(dirPath, file), arrayOfFiles);
    } else {
      arrayOfFiles.push(path.join(dirPath, file));
    }
  });

  return arrayOfFiles;
}

// 如果直接运行此脚本，执行安全检查
if (require.main === module) {
  runSecurityCheck()
    .then(result => {
      if (!result.passed) {
        logger.error('安全检查未通过；不存在绕过选项。');
        process.exit(1);
      }
    })
    .catch(error => {
      logger.error(`执行安全检查时出错: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    });
}

export { minimumDeployerBalance, runSecurityCheck, type SecurityCheckResult };
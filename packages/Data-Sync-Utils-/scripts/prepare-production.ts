// 生产环境部署前准备脚本 - 移除测试/模拟合约
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

// 打印带颜色的日志
function logInfo(message: string): void {
  console.log(`\x1b[36m[INFO]\x1b[0m ${message}`);
}

function logSuccess(message: string): void {
  console.log(`\x1b[32m[SUCCESS]\x1b[0m ${message}`);
}

function logWarning(message: string): void {
  console.log(`\x1b[33m[WARNING]\x1b[0m ${message}`);
}

// 确保production部署目录存在
function ensureProductionDir(): string {
  const baseDir = process.cwd();
  const productionDir = path.join(baseDir, 'production-deploy');

  if (fs.existsSync(productionDir)) {
    fs.rmSync(productionDir, { recursive: true, force: true });
  }
  fs.mkdirSync(productionDir, { recursive: true });
  logInfo(`重新创建生产部署目录: ${productionDir}`);

  return productionDir;
}

// 复制并清理合约目录
function copyAndCleanContracts(productionDir: string): void {
  const baseDir = process.cwd();
  const srcContractsDir = path.join(baseDir, 'contracts');
  const destContractsDir = path.join(productionDir, 'contracts');
  
  // 确保目标目录存在
  if (!fs.existsSync(destContractsDir)) {
    fs.mkdirSync(destContractsDir, { recursive: true });
  } else {
    // 如果目录已存在，先清空它
    fs.rmSync(destContractsDir, { recursive: true, force: true });
    fs.mkdirSync(destContractsDir, { recursive: true });
  }
  
  // 需要排除的目录和文件模式
  const excludeDirs = ['mocks', 'test'];
  const excludePatterns = [
    'Mock.sol',
    'Test.sol',
    'Debug.sol',
    // 构造函数限定 chainId 31337，公网部署必然 revert；生产使用官方 Permit2
    'Permit2Deployer.sol',
    'Permit2Forwarder.sol',
  ];
  
  // 递归复制文件，排除测试和模拟文件
  copyFilesRecursively(srcContractsDir, destContractsDir, excludeDirs, excludePatterns);
  assertNoLocalOnlyContracts(destContractsDir);
}

function assertNoLocalOnlyContracts(contractsDir: string): void {
  const offenders: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(entryPath);
      } else if (
        entry.name.endsWith('.sol') &&
        fs.readFileSync(entryPath, 'utf8').includes('LocalDevelopmentOnly')
      ) {
        offenders.push(path.relative(contractsDir, entryPath));
      }
    }
  };
  walk(contractsDir);
  if (offenders.length > 0) {
    throw new Error(
      `Local-development-only contracts must not ship in production-deploy: ${offenders.join(', ')}`
    );
  }
}

// 递归复制文件函数
function copyFilesRecursively(
  srcDir: string, 
  destDir: string, 
  excludeDirs: string[], 
  excludePatterns: string[]
): void {
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    
    if (entry.isDirectory()) {
      // 跳过被排除的目录
      if (excludeDirs.includes(entry.name)) {
        logWarning(`跳过目录: ${srcPath}`);
        continue;
      }
      
      // 创建目标子目录
      if (!fs.existsSync(destPath)) {
        fs.mkdirSync(destPath, { recursive: true });
      }
      
      // 递归复制子目录
      copyFilesRecursively(srcPath, destPath, excludeDirs, excludePatterns);
    } else {
      // 检查文件是否应该被排除
      const shouldExclude = excludePatterns.some(pattern => 
        entry.name.includes(pattern) || entry.name.match(/^I?.*Test.*\.sol$/)
      );
      
      if (shouldExclude) {
        logWarning(`跳过文件: ${srcPath}`);
        continue;
      }
      
      // 复制文件
      fs.copyFileSync(srcPath, destPath);
      logInfo(`复制文件: ${entry.name}`);
    }
  }
}

// 复制必要的配置文件和脚本
function copyConfigFiles(productionDir: string): void {
  const baseDir = process.cwd();
  const filesToCopy = [
    'hardhat.config.ts',
    'tsconfig.json',
    'package.json',
    'yarn.lock',
    '.env.example',
    '.solhint.json',
    'scripts/production-security-check.ts',
    'scripts/deploy.ts',
    'scripts/address-config.ts',
    'scripts/contracts-config.ts',
    'scripts/logger.ts',
    'scripts/types.ts',
    'scripts/ops/canary-target.ts',
    'scripts/ops/upgrade-direction.ts',
    'src/utils/globalFlag.ts',
    'types/solidity-coverage.d.ts',
    // Referenced by hardhat.config.ts (`/// <reference path=...`); required for the package tsc gate.
    'types/hardhat-plugins.d.ts',
    'utils/governance.ts'
  ];
  
  for (const file of filesToCopy) {
    const srcPath = path.join(baseDir, file);
    const destDir = path.join(productionDir, path.dirname(file));
    const destPath = path.join(productionDir, file);
    
    // 确保目标目录存在
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    
    // 检查源文件是否存在
    if (fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, destPath);
      logInfo(`复制配置文件: ${file}`);
    } else {
      logWarning(`文件不存在，跳过: ${file}`);
    }
  }
  
  // 复制审计报告
  const auditSrcDir = path.join(baseDir, 'audit');
  const auditDestDir = path.join(productionDir, 'audit');
  
  if (!fs.existsSync(auditDestDir)) {
    fs.mkdirSync(auditDestDir, { recursive: true });
  }
  
  if (fs.existsSync(path.join(auditSrcDir, 'audit-report.md'))) {
    fs.copyFileSync(
      path.join(auditSrcDir, 'audit-report.md'),
      path.join(auditDestDir, 'audit-report.md')
    );
    logInfo('复制审计状态说明（第三方审计待完成）');
  }

  for (const directory of [
    'docs/runbooks',
    'security',
    'scripts/operations',
    'scripts/release',
    'scripts/safety',
    'utils/deployments',
  ]) {
    const source = path.join(baseDir, directory);
    const destination = path.join(productionDir, directory);
    if (fs.existsSync(source)) {
      fs.cpSync(source, destination, { recursive: true });
      logInfo(`复制运维/审计资料: ${directory}`);
    }
  }
  if (fs.existsSync(path.join(baseDir, 'SECURITY.md'))) {
    fs.copyFileSync(path.join(baseDir, 'SECURITY.md'), path.join(productionDir, 'SECURITY.md'));
  }
}

function writeProductionPackageManifest(productionDir: string): void {
  const packagePath = path.join(productionDir, 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8')) as {
    scripts?: Record<string, string>;
  };
  packageJson.scripts = {
    build: 'hardhat compile',
    typecheck: 'tsc --noEmit -p tsconfig.json',
    'deploy:sepolia': 'hardhat run scripts/deploy.ts --network sepolia',
    'security-check:sepolia':
      'hardhat run scripts/production-security-check.ts --network sepolia',
  };
  fs.writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
  logInfo('已写入最小化生产命令清单');
}

// 主函数
async function main() {
  logInfo('开始准备生产环境部署...');
  
  // 确保production目录存在
  const productionDir = ensureProductionDir();
  
  // 复制并清理合约
  logInfo('开始复制和清理合约...');
  copyAndCleanContracts(productionDir);
  
  // 复制配置文件
  logInfo('复制必要的配置文件...');
  copyConfigFiles(productionDir);
  writeProductionPackageManifest(productionDir);
  
  // 不创建或复制含密钥的 .env；操作员在受控环境中单独配置密钥。
  fs.writeFileSync(
    path.join(productionDir, 'OPERATOR-CONFIG.md'),
    '# Operator configuration\n\n' +
    'No `.env` or signing key is included. Configure RPC and the signer through the controlled Hardhat environment. ' +
    'Operational scripts never parse or construct wallets from raw keys. ' +
    'Monitoring uses `RPC_URL` only and never sends transactions.\n'
  );
  
  logSuccess('生产环境准备完成!');
  logSuccess(`生产部署文件位于: ${productionDir}`);
  logWarning('不要将私钥或 .env 放入生产包；通过受控 Hardhat 环境配置签名者');

  logInfo('验证生产部署包 TypeScript 依赖闭包...');
  const tscPath = require.resolve('typescript/bin/tsc');
  execFileSync(process.execPath, [tscPath, '--noEmit', '-p', path.join(productionDir, 'tsconfig.json')], {
    cwd: productionDir,
    stdio: 'inherit',
  });
  logSuccess('生产部署包依赖闭包验证通过');
  
  // 建议运行安全检查
  logInfo('建议在部署前运行安全检查:');
  logInfo('cd production-deploy && npx hardhat run scripts/production-security-check.ts --network mainnet');
}

// 运行脚本
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
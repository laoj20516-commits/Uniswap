// 处理模块混淆和加密配置
// 注意: 运行此脚本前需要先将TypeScript编译到dist目录
const {
  existsSync,
  readdirSync,
  statSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  cpSync,
  copyFileSync,
} = require('fs');
const { join, extname, basename, resolve } = require('path');
const { obfuscate } = require('javascript-obfuscator');
const { createHash } = require('crypto');
const { spawnSync } = require('child_process');
const { localFileSpecPaths } = require('./dev/local-file-specs.cjs');

// 核心混淆配置 - 针对高价值代码
const highSecurityOptions = {
  compact: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.75, // 增加混淆强度
  deadCodeInjection: true,
  deadCodeInjectionThreshold: 0.4,
  debugProtection: true, // 启用调试保护
  debugProtectionInterval: 3000, // 调试检测间隔
  disableConsoleOutput: true,
  identifierNamesGenerator: 'hexadecimal',
  log: false,
  numbersToExpressions: true,
  renameGlobals: false,
  rotateStringArray: true,
  selfDefending: true,
  simplify: true,
  splitStrings: true,
  splitStringsChunkLength: 5, // 减小分割长度，增加混淆强度
  stringArray: true,
  stringArrayCallsTransform: true,
  stringArrayCallsTransformThreshold: 0.8, // 增加混淆强度
  stringArrayEncoding: ['rc4'], // 使用更强的RC4加密
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 5, // 增加包装层数
  stringArrayWrappersChainedCalls: true,
  stringArrayWrappersParametersMaxCount: 5,
  stringArrayWrappersType: 'function',
  stringArrayThreshold: 0.8, // 增加混淆强度
  transformObjectKeys: true,
  unicodeEscapeSequence: false,
};

// 中等安全级别配置 - 用于普通业务逻辑
const mediumSecurityOptions = {
  compact: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.7,
  deadCodeInjection: true,
  deadCodeInjectionThreshold: 0.4,
  debugProtection: false,
  debugProtectionInterval: 0,
  disableConsoleOutput: true,
  identifierNamesGenerator: 'hexadecimal',
  log: false,
  numbersToExpressions: true,
  renameGlobals: false,
  selfDefending: true,
  simplify: true,
  splitStrings: true,
  splitStringsChunkLength: 10,
  stringArray: true,
  stringArrayCallsTransform: true,
  stringArrayCallsTransformThreshold: 0.75,
  stringArrayEncoding: ['base64'],
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 2,
  stringArrayWrappersChainedCalls: true,
  stringArrayWrappersParametersMaxCount: 4,
  stringArrayWrappersType: 'function',
  stringArrayThreshold: 0.75,
  transformObjectKeys: true,
  unicodeEscapeSequence: false,
};

// 轻量级混淆配置 - 用于常规工具函数，保持性能
const lightSecurityOptions = {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  debugProtection: false,
  disableConsoleOutput: false,
  identifierNamesGenerator: 'hexadecimal',
  log: false,
  numbersToExpressions: false,
  renameGlobals: false,
  selfDefending: false,
  simplify: true,
  splitStrings: false,
  stringArray: true,
  stringArrayCallsTransform: false,
  stringArrayEncoding: ['none'],
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 1,
  stringArrayWrappersType: 'variable',
  stringArrayThreshold: 0.5,
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
};

// 安全敏感文件规则和安全级别映射
const securityRules = [
  { pattern: /sync.*\.js$/, level: 'high', reason: '同步数据处理核心逻辑' },
  { pattern: /secure.*\.js$/, level: 'high', reason: '安全相关功能' },
  { pattern: /auth.*\.js$/, level: 'high', reason: '认证相关功能' },
  { pattern: /upgrade\.js$/, level: 'high', reason: '升级逻辑包含敏感操作' },
  { pattern: /factory.*\.js$/, level: 'high', reason: '工厂合约交互逻辑' },
  { pattern: /config.*\.js$/, level: 'medium', reason: '配置文件含敏感参数' },
  { pattern: /utils.*\.js$/, level: 'light', reason: '通用工具函数' },
  { pattern: /log.*\.js$/, level: 'light', reason: '日志记录功能' },
  // 默认为中等级别
  { pattern: /.*/, level: 'medium', reason: '默认安全级别' },
];

// 记录混淆处理的信息，方便调试和审计
const obfuscationLog = [];

// 递归处理目录中的所有JS文件
function processDirectory(directory) {
  // 确保目录存在
  if (!existsSync(directory)) {
    console.error(`错误: 目录不存在 ${directory}`);
    return;
  }

  const files = readdirSync(directory);

  for (const file of files) {
    const filePath = join(directory, file);
    const stat = statSync(filePath);

    if (stat.isDirectory()) {
      // 递归处理子目录
      processDirectory(filePath);
    } else if (extname(file) === '.js' && !file.includes('.min.js') && !file.includes('.test.js')) {
      // 跳过测试文件和已压缩文件
      obfuscateFile(filePath);
    }
  }
}

function copyDistributionAssets(distDir) {
  const packageJson = JSON.parse(readFileSync(resolve('./package.json'), 'utf8'));
  const runtimeManifest = JSON.parse(
    readFileSync(resolve('./dist-runtime.json'), 'utf8')
  );
  const packageScripts = runtimeManifest.packageScripts;
  if (!packageScripts || typeof packageScripts !== 'object') {
    throw new Error('dist-runtime.json packageScripts must be an object');
  }
  const forbiddenLifecycle = [
    'preinstall',
    'install',
    'postinstall',
    'prepare',
    'prepublish',
    'prepublishOnly',
    'publish',
    'postpublish',
    'prepack',
    'postpack',
  ];
  const leaked = forbiddenLifecycle.filter((name) =>
    Object.prototype.hasOwnProperty.call(packageScripts, name)
  );
  if (leaked.length > 0) {
    throw new Error(
      `dist-runtime.json packageScripts must not include lifecycle hooks: ${leaked.join(
        ', '
      )}`
    );
  }
  // Replace root scripts entirely so repo "prepare": "yarn build" never ships in dist.
  packageJson.scripts = { ...packageScripts };
  writeFileSync(join(distDir, 'package.json'), `${JSON.stringify(packageJson, null, 2)}\n`);
  copyFileSync(resolve('./yarn.lock'), join(distDir, 'yarn.lock'));
  // yarn.lock pins `file:` packages (e.g. the solidity-coverage globby shim) by path.
  for (const localPath of localFileSpecPaths(packageJson)) {
    cpSync(resolve(localPath), join(distDir, localPath), { recursive: true });
  }
  copyFileSync(
    resolve('./dist-runtime.json'),
    join(distDir, 'dist-runtime.json')
  );
  if (existsSync(resolve('./.solhint.json'))) {
    copyFileSync(resolve('./.solhint.json'), join(distDir, '.solhint.json'));
  }
  cpSync(resolve('./contracts'), join(distDir, 'contracts'), {
    recursive: true,
    filter: source => {
      const relative = source.slice(resolve('./contracts').length);
      return !relative.includes(`${require('path').sep}mocks`) && !relative.includes(`${require('path').sep}test`);
    },
  });
}

function assertRuntimeManifest(distDir) {
  const runtimeManifest = JSON.parse(
    readFileSync(resolve('./dist-runtime.json'), 'utf8')
  );
  const compilerManifest = JSON.parse(
    readFileSync(resolve('./tsconfig.dist.json'), 'utf8')
  );
  const normalize = entry => entry.replace(/^\.\//, '').replace(/\\/g, '/');
  const runtimeEntries = runtimeManifest.entries.map(normalize).sort();
  const compilerEntries = compilerManifest.files.map(normalize).sort();
  if (JSON.stringify(runtimeEntries) !== JSON.stringify(compilerEntries)) {
    throw new Error('dist-runtime.json and tsconfig.dist.json entries differ');
  }
  for (const entry of runtimeManifest.entries) {
    if (entry.endsWith('.d.ts')) continue;
    const compiledEntry = join(distDir, entry.replace(/\.ts$/, '.js'));
    if (!existsSync(compiledEntry)) {
      throw new Error(`Runtime manifest entry was not compiled: ${entry}`);
    }
  }
}

function assertNoForbiddenOutput(directory) {
  for (const entry of readdirSync(directory)) {
    const entryPath = join(directory, entry);
    if (statSync(entryPath).isDirectory()) {
      if (entry === 'legacy') {
        throw new Error(`Quarantined legacy directory leaked into dist: ${entryPath}`);
      }
      assertNoForbiddenOutput(entryPath);
    } else if (entry.endsWith('.map') || entry.endsWith('.d.ts')) {
      throw new Error(`Forbidden distribution artifact: ${entryPath}`);
    }
  }
}

// 根据文件名确定安全级别
function determineSecurityLevel(filePath) {
  const fileName = basename(filePath);

  for (const rule of securityRules) {
    if (rule.pattern.test(fileName)) {
      return {
        level: rule.level,
        reason: rule.reason,
      };
    }
  }

  return { level: 'medium', reason: '默认安全级别' };
}

// 获取适用于指定安全级别的混淆选项
function getObfuscationOptions(securityLevel) {
  switch (securityLevel) {
    case 'high':
      return highSecurityOptions;
    case 'medium':
      return mediumSecurityOptions;
    case 'light':
      return lightSecurityOptions;
    default:
      return mediumSecurityOptions;
  }
}

// 计算文件哈希值，用于检测文件变化
function calculateFileHash(content) {
  return createHash('md5').update(content).digest('hex');
}

// 混淆单个文件
function obfuscateFile(filePath) {
  try {
    const code = readFileSync(filePath, 'utf8');

    // 快速检查文件是否已混淆
    if (code.includes('_0x') && code.includes('function(') && code.includes('shift')) {
      console.log(`跳过: ${filePath} (已混淆)`);
      return;
    }

    // 确定安全级别
    const { level, reason } = determineSecurityLevel(filePath);

    // 获取对应的混淆选项
    const options = getObfuscationOptions(level);

    // 计算原始文件hash
    const originalHash = calculateFileHash(code);

    console.log(`混淆中: ${filePath} (${level}级安全 - ${reason})`);

    // 执行混淆
    const startTime = Date.now();
    const obfuscatedCode = obfuscate(code, options).getObfuscatedCode();
    const endTime = Date.now();

    // 计算混淆后文件hash
    const obfuscatedHash = calculateFileHash(obfuscatedCode);

    // 写入文件
    writeFileSync(filePath, obfuscatedCode);

    // 记录到日志
    obfuscationLog.push({
      file: filePath,
      securityLevel: level,
      reason: reason,
      originalSize: code.length,
      obfuscatedSize: obfuscatedCode.length,
      sizeChange: (((obfuscatedCode.length - code.length) / code.length) * 100).toFixed(2) + '%',
      originalHash: originalHash,
      obfuscatedHash: obfuscatedHash,
      timeMs: endTime - startTime,
    });

    console.log(
      `完成: ${filePath} (${(((obfuscatedCode.length - code.length) / code.length) * 100).toFixed(2)}% 体积变化)`,
    );
  } catch (error) {
    console.error(`混淆文件失败 ${filePath}: ${error.message}`);
    obfuscationLog.push({
      file: filePath,
      error: error.message,
    });
  }
}

// 编译TS并混淆JS的主流程
async function main() {
  const distDir = resolve('./dist');
  rmSync(distDir, { recursive: true, force: true });
  console.log('编译TypeScript发布文件...');
  const compiler = require.resolve('typescript/bin/tsc');
  const compilation = spawnSync(process.execPath, [compiler, '-p', resolve('./tsconfig.dist.json')], {
    cwd: resolve('.'),
    stdio: 'inherit',
  });
  if (compilation.status !== 0) {
    throw new Error(`TypeScript compilation failed with exit code ${compilation.status}`);
  }

  if (!existsSync(distDir)) {
    throw new Error('TypeScript compilation did not create dist/');
  }

  console.log('开始混淆编译后的JavaScript文件...');

  // 创建logs目录(如果不存在)
  const logsDir = resolve('./logs');
  if (!existsSync(logsDir)) {
    mkdirSync(logsDir, { recursive: true });
  }

  // 只混淆发布运行时，不处理测试、声明文件或生成绑定。
  for (const target of ['scripts', 'src', 'utils']) {
    const targetDir = join(distDir, target);
    if (existsSync(targetDir)) processDirectory(targetDir);
  }
  copyDistributionAssets(distDir);
  assertRuntimeManifest(distDir);
  assertNoForbiddenOutput(distDir);

  // 写入混淆处理日志(用于审计)
  const logFile = join(logsDir, `obfuscation-${Date.now()}.json`);
  writeFileSync(logFile, JSON.stringify(obfuscationLog, null, 2));

  // 混淆成功统计
  const successCount = obfuscationLog.filter(entry => !entry.error).length;
  const errorCount = obfuscationLog.filter(entry => entry.error).length;

  console.log('混淆完成!');
  console.log(`成功: ${successCount} 文件`);

  if (errorCount > 0) {
    throw new Error(`混淆失败: ${errorCount} 个文件；详细日志: ${logFile}`);
  }
}

// 执行主流程
main().catch(error => {
  console.error(`混淆过程发生错误: ${error}`);
  process.exit(1);
});

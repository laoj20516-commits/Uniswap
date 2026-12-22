// 安全运行模式 - 增加隐私保护和随机延迟（显式 CommonJS）
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PRIVACY_ENV = path.resolve('./.env.privacy');
const DEFAULT_COMMAND = 'yarn';
const DEFAULT_ARGS = ['sync'];

function parsePrivacyEnv(filePath) {
  const env = {};
  if (!fs.existsSync(filePath)) {
    return env;
  }
  const privacyEnvContent = fs.readFileSync(filePath, 'utf8');
  for (const line of privacyEnvContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const separator = trimmed.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    if (key) {
      env[key] = value;
    }
  }
  return env;
}

function isLiteralTemplatePath(value) {
  return (
    typeof value === 'string' &&
    (value.includes('${') || value.includes('Date.now()'))
  );
}

function createTempDir() {
  const tempDir = path.join(
    os.tmpdir(),
    `sync_${crypto.randomBytes(8).toString('hex')}`
  );
  fs.mkdirSync(tempDir, { recursive: true });
  return tempDir;
}

function resolveLogPath(env, tempDir) {
  if (env.LOG_PATH && !isLiteralTemplatePath(env.LOG_PATH)) {
    return { logPath: env.LOG_PATH, replacedTemplate: false };
  }
  return {
    logPath: path.join(tempDir, `process-${Date.now().toString(36)}.log`),
    replacedTemplate: Boolean(env.LOG_PATH),
  };
}

function printHelp() {
  console.log(`Usage:
  yarn secure-run -- --check
  yarn secure-run -- <command> [args...]
  node scripts/secure-run.cjs --check
  node scripts/secure-run.cjs yarn sync:localhost

Loads .env.privacy (if present), fixes literal LOG_PATH templates in-process,
optionally applies MIN_DELAY/MAX_DELAY, then runs the command (default: yarn sync).
`);
}

function buildRuntime() {
  const privacy = parsePrivacyEnv(PRIVACY_ENV);
  const env = { ...process.env, ...privacy };
  const tempDir = createTempDir();
  const { logPath, replacedTemplate } = resolveLogPath(env, tempDir);
  env.LOG_PATH = logPath;

  const minDelay = parseInt(env.MIN_DELAY || '0', 10);
  const maxDelay = parseInt(env.MAX_DELAY || '0', 10);
  const delayConfigured =
    Number.isFinite(minDelay) &&
    Number.isFinite(maxDelay) &&
    minDelay > 0 &&
    maxDelay > minDelay;

  return {
    env,
    tempDir,
    privacyFileExists: fs.existsSync(PRIVACY_ENV),
    privacyLogPathRaw: privacy.LOG_PATH,
    replacedTemplate,
    minDelay,
    maxDelay,
    delayConfigured,
  };
}

function runCheck() {
  const runtime = buildRuntime();
  try {
    fs.rmSync(runtime.tempDir, { recursive: true, force: true });
  } catch {
    // ignore
  }

  const issues = [];
  if (!runtime.privacyFileExists) {
    issues.push('WARN: .env.privacy not found; using process env only');
  }
  if (runtime.replacedTemplate) {
    issues.push(
      `WARN: .env.privacy LOG_PATH was a literal template (${runtime.privacyLogPathRaw}); runtime will substitute a temp path`
    );
  }
  if (
    runtime.privacyFileExists &&
    runtime.minDelay > 0 &&
    !(runtime.maxDelay > runtime.minDelay)
  ) {
    issues.push(
      `WARN: MIN_DELAY=${runtime.minDelay} MAX_DELAY=${runtime.maxDelay} will not apply random delay`
    );
  }

  console.log('secure-run check');
  console.log(`  privacy file: ${runtime.privacyFileExists ? PRIVACY_ENV : '(missing)'}`);
  console.log(`  LOG_PATH raw: ${runtime.privacyLogPathRaw || '(unset)'}`);
  console.log(`  LOG_PATH effective: ${runtime.env.LOG_PATH}`);
  console.log(
    `  delay: ${
      runtime.delayConfigured
        ? `${runtime.minDelay}-${runtime.maxDelay}ms`
        : 'disabled'
    }`
  );
  console.log(`  default command: ${DEFAULT_COMMAND} ${DEFAULT_ARGS.join(' ')}`);
  console.log(`  entry: scripts/secure-run.cjs`);
  for (const issue of issues) {
    console.log(`  ${issue}`);
  }
  if (issues.some(item => item.startsWith('ERROR:'))) {
    process.exitCode = 1;
    return;
  }
  console.log('  OK');
}

function executeCommand(env, tempDir, command, commandArgs) {
  console.log(`执行: ${command} ${commandArgs.join(' ')}`);
  console.log(`日志路径: ${env.LOG_PATH}`);

  const child = spawn(command, commandArgs, {
    env,
    stdio: 'inherit',
    shell: true,
  });

  child.on('close', code => {
    if (env.OBFUSCATE_LOGS === 'true') {
      setTimeout(() => {
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // 静默错误
        }
      }, 5000);
    }
    process.exit(code ?? 1);
  });
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    printHelp();
    return;
  }
  if (argv.includes('--check') || argv.includes('--dry-run')) {
    runCheck();
    return;
  }

  const runtime = buildRuntime();
  const command = argv.length > 0 ? argv[0] : DEFAULT_COMMAND;
  const commandArgs = argv.length > 1 ? argv.slice(1) : DEFAULT_ARGS;

  if (runtime.replacedTemplate) {
    console.warn(
      `LOG_PATH template ignored (${runtime.privacyLogPathRaw}); using ${runtime.env.LOG_PATH}`
    );
  }

  if (runtime.delayConfigured) {
    const delay =
      Math.floor(
        Math.random() * (runtime.maxDelay - runtime.minDelay + 1)
      ) + runtime.minDelay;
    console.log(`应用随机延迟: ${delay}ms`);
    setTimeout(() => {
      executeCommand(runtime.env, runtime.tempDir, command, commandArgs);
    }, delay);
    return;
  }

  executeCommand(runtime.env, runtime.tempDir, command, commandArgs);
}

main();

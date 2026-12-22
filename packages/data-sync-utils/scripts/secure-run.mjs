// 安全运行模式 - 增加隐私保护和随机延迟
import { spawn } from 'child_process';
import { mkdirSync, existsSync, readFileSync, rmSync, appendFileSync, writeFileSync, copyFileSync } from 'fs';
import { resolve, join } from 'path';
import { randomBytes } from 'crypto';
import { tmpdir } from 'os';

const PRIVACY_ENV = resolve('./.env.privacy');
const DEFAULT_COMMAND = 'yarn';
const DEFAULT_ARGS = ['sync'];
const PACKAGE_LOGS_DIR = resolve('./logs');
const SECURE_RUN_LOG = join(PACKAGE_LOGS_DIR, 'secure-run.log');
const PROCESS_LOG = join(PACKAGE_LOGS_DIR, 'process.log');

const tempDir = join(tmpdir(), `sync_${randomBytes(8).toString('hex')}`);
mkdirSync(tempDir, { recursive: true });
mkdirSync(PACKAGE_LOGS_DIR, { recursive: true });

function secureLog(message, level = 'info') {
  const entry = `${new Date().toISOString()}|${level}|${message}`;
  if (level === 'error') {
    console.error(entry);
  } else {
    console.log(entry);
  }
  try {
    appendFileSync(SECURE_RUN_LOG, `${entry}\n`);
  } catch {
    // 静默：日记失败不阻断执行
  }
}

function mergeEnv() {
  const env = { ...process.env };

  if (existsSync(PRIVACY_ENV)) {
    const privacyEnvContent = readFileSync(PRIVACY_ENV, 'utf8');
    const envLines = privacyEnvContent.split('\n');

    for (const line of envLines) {
      if (line.trim() && !line.startsWith('#')) {
        const [key, value] = line.split('=');
        if (key && value) {
          env[key.trim()] = value.trim();
        }
      }
    }
  }

  // 子进程日记：默认写入包内 logs/process.log；隐私模式用临时文件，结束后可拷贝
  const obfuscate = env.OBFUSCATE_LOGS === 'true';
  env.LOG_PATH = obfuscate ? join(tempDir, 'process.log') : (env.LOG_PATH || PROCESS_LOG);

  writeFileSync(
    SECURE_RUN_LOG,
    `--- secure-run 开始于 ${new Date().toISOString()} ---\n`,
  );
  secureLog(`LOG_PATH=${env.LOG_PATH}`);
  secureLog(`OBFUSCATE_LOGS=${obfuscate}`);

  const minDelay = parseInt(env.MIN_DELAY || '0', 10);
  const maxDelay = parseInt(env.MAX_DELAY || '0', 10);

  if (minDelay > 0 && maxDelay > minDelay) {
    const delay = Math.floor(Math.random() * (maxDelay - minDelay + 1)) + minDelay;
    secureLog(`应用随机延迟: ${delay}ms`);
    setTimeout(() => {
      executeCommand(env);
    }, delay);
  } else {
    executeCommand(env);
  }
}

function executeCommand(env) {
  const args = process.argv.slice(2);
  const command = args.length > 0 ? args[0] : DEFAULT_COMMAND;
  const commandArgs = args.length > 1 ? args.slice(1) : DEFAULT_ARGS;
  const cmdline = `${command} ${commandArgs.join(' ')}`;

  secureLog(`执行: ${cmdline}`);

  const child = spawn(command, commandArgs, {
    env,
    stdio: 'inherit',
    shell: true,
  });

  child.on('close', (code) => {
    secureLog(`子进程退出码: ${code}`, code === 0 ? 'success' : 'error');

    // 隐私临时日志：结束后拷贝一份到包内 process.log，便于排查；再按需删除临时目录
    if (env.OBFUSCATE_LOGS === 'true') {
      const tempLog = join(tempDir, 'process.log');
      try {
        if (existsSync(tempLog)) {
          copyFileSync(tempLog, PROCESS_LOG);
          secureLog(`已拷贝临时 process.log → ${PROCESS_LOG}`);
        }
      } catch (err) {
        secureLog(`拷贝临时日志失败: ${err instanceof Error ? err.message : String(err)}`, 'warn');
      }
      setTimeout(() => {
        try {
          rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // 静默错误
        }
      }, 5000);
    } else {
      try {
        rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // 静默错误
      }
    }

    process.exit(code);
  });
}

mergeEnv();

// 安全运行模式 - 增加隐私保护和随机延迟
import { spawn } from 'child_process';
import { mkdirSync, existsSync, readFileSync, rmSync } from 'fs';
import { resolve, join } from 'path';
import { randomBytes } from 'crypto';
import { tmpdir } from 'os';

// 配置
const PRIVACY_ENV = resolve('./.env.privacy');
const DEFAULT_COMMAND = 'yarn';
const DEFAULT_ARGS = ['sync'];

// 生成临时目录用于存储日志
const tempDir = join(tmpdir(), `sync_${randomBytes(8).toString('hex')}`);
mkdirSync(tempDir, { recursive: true });

// 合并环境变量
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
  
  // 设置随机延迟
  const minDelay = parseInt(env.MIN_DELAY || '0', 10);
  const maxDelay = parseInt(env.MAX_DELAY || '0', 10);
  
  if (minDelay > 0 && maxDelay > minDelay) {
    const delay = Math.floor(Math.random() * (maxDelay - minDelay + 1)) + minDelay;
    console.log(`应用随机延迟: ${delay}ms`);
    
    // 设置日志路径到临时目录
    env.LOG_PATH = join(tempDir, 'process.log');
    
    // 实际延迟
    setTimeout(() => {
      executeCommand(env);
    }, delay);
  } else {
    executeCommand(env);
  }
}

// 执行命令
function executeCommand(env) {
  const args = process.argv.slice(2);
  const command = args.length > 0 ? args[0] : DEFAULT_COMMAND;
  const commandArgs = args.length > 1 ? args.slice(1) : DEFAULT_ARGS;
  
  console.log(`执行: ${command} ${commandArgs.join(' ')}`);
  
  // 添加shell:true选项，确保命令在Windows环境中正确执行
  const child = spawn(command, commandArgs, {
    env,
    stdio: 'inherit',
    shell: true
  });
  
  child.on('close', (code) => {
    // 执行完成后清理
    if (env.OBFUSCATE_LOGS === 'true') {
      setTimeout(() => {
        try {
          rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // 静默错误
        }
      }, 5000);
    }
    
    process.exit(code);
  });
}

// 开始执行
mergeEnv();
// 自动同步 .env.example 缺失变量到 .env.defaults（仅补充，不覆盖已有值）。后端统一只从 .env.defaults 获取。
// 用法：node scripts/syncEnv.cjs

const fs = require('fs');
const path = require('path');

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const lines = fs.readFileSync(filePath, 'utf8').split('\n');
  const env = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const [key, ...rest] = trimmed.split('=');
    if (key) env[key.trim()] = rest.join('=').trim();
  }
  return env;
}

function syncEnv(targetPath, exampleEnv) {
  let targetEnv = {};
  if (fs.existsSync(targetPath)) {
    targetEnv = parseEnvFile(targetPath);
  }
  let changed = false;
  for (const key of Object.keys(exampleEnv)) {
    if (!(key in targetEnv)) {
      targetEnv[key] = exampleEnv[key];
      changed = true;
      console.log(`补充 ${targetPath} 缺失变量: ${key}=${exampleEnv[key]}`);
    }
  }
  if (changed) {
    const appendStr = Object.keys(exampleEnv)
      .filter(k => !(k in parseEnvFile(targetPath)))
      .map(k => `\n${k}=${exampleEnv[k]}`)
      .join('');
    fs.appendFileSync(targetPath, appendStr);
    console.log(`已自动补充 ${targetPath} 缺失变量`);
  } else {
    console.log(`${targetPath} 已包含所有变量，无需补充`);
  }
}

const repoRoot = path.resolve(__dirname, '../..');
const exampleEnv = parseEnvFile(path.join(repoRoot, '.env.example'));
const defaultsPath = path.join(repoRoot, '.env.defaults');

syncEnv(defaultsPath, exampleEnv);

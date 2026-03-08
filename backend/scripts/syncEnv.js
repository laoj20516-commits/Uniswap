// 自动同步 .env.example 缺失变量到 .env/.env.production（仅补充，不覆盖已有值）
// 用法：node scripts/syncEnv.js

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

function envToString(envObj) {
  return Object.entries(envObj).map(([k, v]) => `${k}=${v}`).join('\n');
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
    // 追加到文件末尾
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

const root = path.resolve(__dirname, '..');
const exampleEnv = parseEnvFile(path.join(root, '.env.example'));
const prodPath = path.join(root, '.env.production');
const localPath = path.join(root, '.env');

syncEnv(prodPath, exampleEnv);
syncEnv(localPath, exampleEnv);

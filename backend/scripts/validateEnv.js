// 自动校验 .env.example 与实际 .env/.env.production 的变量一致性
// 用法：node scripts/validateEnv.js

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

const root = path.resolve(__dirname, '..');
const exampleEnv = parseEnvFile(path.join(root, '.env.example'));
const prodEnv = parseEnvFile(path.join(root, '.env.production'));
const localEnv = parseEnvFile(path.join(root, '.env'));

function diffKeys(base, target) {
  return Object.keys(base).filter(k => !(k in target));
}

console.log('--- 环境变量校验 ---');

const prodMissing = diffKeys(exampleEnv, prodEnv);
const localMissing = diffKeys(exampleEnv, localEnv);

if (prodMissing.length === 0 && localMissing.length === 0) {
  console.log('✅ .env.production 和 .env 变量齐全，和 .env.example 一致');
} else {
  if (prodMissing.length > 0) {
    console.warn('⚠️  .env.production 缺少变量:', prodMissing);
  }
  if (localMissing.length > 0) {
    console.warn('⚠️  .env 缺少变量:', localMissing);
  }
  process.exit(1);
}

const fs = require('fs');
const path = require('path');

// 所有需要同步的 .env 文件路径
const envPaths = [
  path.resolve(__dirname, '../.env.defaults'),
  path.resolve(__dirname, '../.env'),
  path.resolve(__dirname, '../apps/web/.env'),
  path.resolve(__dirname, '../apps/web/.env.production'),
  path.resolve(__dirname, '../apps/extension/.env'),
  path.resolve(__dirname, '../backend/.env'),
  path.resolve(__dirname, '../backend/.env.production'),
];

// 需要同步的变量（REACT_APP + 域名相关）
const VARS = [
  'REACT_APP_DOMAIN',
  'REACT_APP_HOST',
  'REACT_APP_API_BASE_URL',
  'REACT_APP_API_BASE',
  'REACT_APP_FRONTEND_URL',
  'REACT_APP_TRADING_API_URL_OVERRIDE',
  'DOMAIN',
  'UNISWAP_WEB_BASE',
];

// 从 .env.defaults 中读取 DOMAIN 和 PORT
function getEnvValue(content, key) {
  const match = content.match(new RegExp(`^${key}=(.*)$`, 'm'));
  return match ? match[1].trim() : undefined;
}

function setOrReplaceEnv(content, key, value) {
  const reg = new RegExp(`^${key}=.*$`, 'm');
  if (reg.test(content)) {
    return content.replace(reg, `${key}=${value}`);
  } else {
    return content + `\n${key}=${value}`;
  }
}

function removeVars(content, keys) {
  return content
    .split('\n')
    .filter(line => {
      const k = line.split('=')[0];
      return !keys.includes(k.trim());
    })
    .join('\n');
}

function syncEnv() {
  const defaultsPath = envPaths[0];
  const defaultsContent = fs.existsSync(defaultsPath)
    ? fs.readFileSync(defaultsPath, 'utf-8')
    : '';

  const domain = getEnvValue(defaultsContent, 'DOMAIN');
  const port = getEnvValue(defaultsContent, 'PORT') || '4000';

  if (!domain) {
    console.error('[sync-domain-env] 错误：.env.defaults 中缺少 DOMAIN');
    process.exit(1);
  }

  const cleanDomain = domain.replace(/\/$/, '');

  const generated = {
    REACT_APP_DOMAIN: cleanDomain,
    REACT_APP_HOST: new URL(cleanDomain).hostname,
    REACT_APP_API_BASE_URL: '/api',
    REACT_APP_API_BASE: '/api',
    REACT_APP_FRONTEND_URL: cleanDomain,
    REACT_APP_TRADING_API_URL_OVERRIDE: '/api/proxy',
    DOMAIN: cleanDomain,
    UNISWAP_WEB_BASE: cleanDomain,
  };

  envPaths.forEach(envPath => {
    let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf-8') : '';

    content = removeVars(content, VARS);
    Object.entries(generated).forEach(([k, v]) => {
      content = setOrReplaceEnv(content, k, v);
    });

    fs.writeFileSync(envPath, content, 'utf-8');
    console.log(`[sync-domain-env] 已更新: ${envPath}`);
  });

  // 校验同步结果
  envPaths.forEach(envPath => {
    const content = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf-8') : '';
    let ok = true;
    Object.entries(generated).forEach(([k, v]) => {
      const actual = getEnvValue(content, k);
      if (actual !== v) {
        ok = false;
        console.error(`[sync-domain-env] ❌ 校验失败: ${envPath} ${k}=${actual} (应为 ${v})`);
      }
    });
    if (ok) {
      console.log(`[sync-domain-env] ✅ 校验通过: ${envPath}`);
    }
  });
}

syncEnv();

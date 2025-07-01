const path = require('path');
const fs = require('fs');

// 读取环境变量文件
function loadEnvFile(envPath) {
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    const envVars = {};

    envContent.split('\n').forEach(line => {
      const trimmedLine = line.trim();
      if (trimmedLine && !trimmedLine.startsWith('#')) {
        const [key, ...valueParts] = trimmedLine.split('=');
        if (key && valueParts.length > 0) {
          envVars[key.trim()] = valueParts.join('=').trim();
        }
      }
    });

    return envVars;
  }
  return {};
}

// 获取环境变量，优先使用系统环境变量，然后使用 .env 文件
function getEnvVar(key, defaultValue = '') {
  return process.env[key] || loadEnvFile(path.join(__dirname, '.env'))[key] || defaultValue;
}

// 动态获取域名配置
const domain = getEnvVar('DOMAIN', 'https://careervie.net');
const reactAppDomain = getEnvVar('REACT_APP_DOMAIN', domain);

module.exports = {
  apps: [
    {
      name: 'careervie-server',
      script: 'dist/index.js',
      cwd: '/www/wwwroot/careervie.net/server',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env: {
        NODE_ENV: 'development',
        PORT: getEnvVar('PORT', '4000'),
        DOMAIN: 'http://localhost:3000',
        REACT_APP_DOMAIN: 'http://localhost:3000',
        // Uniswap API 配置
        REACT_APP_UNISWAP_BASE_API_URL: getEnvVar('REACT_APP_UNISWAP_BASE_API_URL', 'https://interface.gateway.uniswap.org/v1/graphql'),
        // 数据库配置 - 开发环境使用默认密码
        DB_HOST: getEnvVar('DB_HOST', 'localhost'),
        DB_PORT: getEnvVar('DB_PORT', '5432'),
        DB_USER: getEnvVar('DB_USER', 'postgres'),
        DB_PASS: getEnvVar('DB_PASS', 'postgres'),
        DB_NAME: getEnvVar('DB_NAME', 'coinbase_db'),
        // Redis配置
        REDIS_HOST: getEnvVar('REDIS_HOST', '127.0.0.1'),
        REDIS_PORT: getEnvVar('REDIS_PORT', '6379'),
        REDIS_PASSWORD: getEnvVar('REDIS_PASSWORD', ''),
        REDIS_DB: getEnvVar('REDIS_DB', '0'),
        // 其他配置
        SESSION_SECRET: getEnvVar('SESSION_SECRET', 'your-super-secret-session-key-at-least-32-characters-long'),
        API_KEY: getEnvVar('API_KEY', ''),
        UNISWAP_X_API_KEY: getEnvVar('UNISWAP_X_API_KEY', ''),
        PROXY_API_BASE: getEnvVar('PROXY_API_BASE', 'https://api.1inch.dev'),
        MOCK_TRADING: getEnvVar('MOCK_TRADING', 'false'),
        LOG_LEVEL: getEnvVar('LOG_LEVEL', 'info'),
        ENABLE_METRICS: getEnvVar('ENABLE_METRICS', 'true'),
        ENABLE_COMPRESSION: getEnvVar('ENABLE_COMPRESSION', 'true')
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: getEnvVar('PORT', '4000'),
        DOMAIN: domain,
        REACT_APP_DOMAIN: reactAppDomain,
        // Uniswap API 配置
        REACT_APP_UNISWAP_BASE_API_URL: getEnvVar('REACT_APP_UNISWAP_BASE_API_URL', 'https://interface.gateway.uniswap.org/v1/graphql'),
        // 数据库配置 - 生产环境使用强密码
        DB_HOST: getEnvVar('DB_HOST', 'localhost'),
        DB_PORT: getEnvVar('DB_PORT', '5432'),
        DB_USER: getEnvVar('DB_USER', 'postgres'),
        DB_PASS: getEnvVar('DB_PASS', 'StrongPassword123!@#'),
        DB_NAME: getEnvVar('DB_NAME', 'coinbase_db'),
        // Redis配置
        REDIS_HOST: getEnvVar('REDIS_HOST', '127.0.0.1'),
        REDIS_PORT: getEnvVar('REDIS_PORT', '6379'),
        REDIS_PASSWORD: getEnvVar('REDIS_PASSWORD', ''),
        REDIS_DB: getEnvVar('REDIS_DB', '0'),
        // 其他配置
        SESSION_SECRET: getEnvVar('SESSION_SECRET', 'your-super-secret-session-key-at-least-32-characters-long'),
        API_KEY: getEnvVar('API_KEY', ''),
        UNISWAP_X_API_KEY: getEnvVar('UNISWAP_X_API_KEY', ''),
        PROXY_API_BASE: getEnvVar('PROXY_API_BASE', 'https://api.1inch.dev'),
        MOCK_TRADING: getEnvVar('MOCK_TRADING', 'false'),
        LOG_LEVEL: getEnvVar('LOG_LEVEL', 'info'),
        ENABLE_METRICS: getEnvVar('ENABLE_METRICS', 'true'),
        ENABLE_COMPRESSION: getEnvVar('ENABLE_COMPRESSION', 'true')
      },
      log_file: './logs/combined.log',
      out_file: './logs/out.log',
      error_file: './logs/error.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      time: true
    }
  ]
};

const path = require('path');

// 企业级环境变量获取函数
function getEnvVar(key, defaultValue = '') {
  return process.env[key] || defaultValue;
}

// 企业级配置验证
function validateProductionConfig() {
  const requiredVars = [
    'DB_HOST', 'DB_PASS', 'SESSION_SECRET', 'DOMAIN'
  ];
  
  const missing = requiredVars.filter(varName => !process.env[varName]);
  if (missing.length > 0) {
    console.error('❌ 生产环境缺少必要配置:', missing.join(', '));
    process.exit(1);
  }
}

// 生产环境配置验证
if (process.env.NODE_ENV === 'production') {
  validateProductionConfig();
}

module.exports = {
  apps: [
    {
      name: 'uniswap-backend',
      script: 'dist/index.js',
      cwd: path.resolve(__dirname),
      instances: process.env.NODE_ENV === 'production' ? 'max' : 1,
      exec_mode: process.env.NODE_ENV === 'production' ? 'cluster' : 'fork',
      
      // 企业级环境配置
      env: {
        NODE_ENV: 'development',
        PORT: getEnvVar('PORT', '4000'),
        LOG_LEVEL: getEnvVar('LOG_LEVEL', 'debug'),
        ENABLE_METRICS: getEnvVar('ENABLE_METRICS', 'true'),
        ENABLE_COMPRESSION: getEnvVar('ENABLE_COMPRESSION', 'true'),
        ENABLE_CORS: getEnvVar('ENABLE_CORS', 'true'),
        ENABLE_HELMET: getEnvVar('ENABLE_HELMET', 'true'),
        ENABLE_RATE_LIMIT: getEnvVar('ENABLE_RATE_LIMIT', 'true'),
        ENABLE_REQUEST_LOGGING: getEnvVar('ENABLE_REQUEST_LOGGING', 'true'),
        ENABLE_PERFORMANCE_MONITORING: getEnvVar('ENABLE_PERFORMANCE_MONITORING', 'true'),
        ENABLE_SECURITY_AUDIT: getEnvVar('ENABLE_SECURITY_AUDIT', 'true'),
        ENABLE_BUSINESS_METRICS: getEnvVar('ENABLE_BUSINESS_METRICS', 'true')
      },
      
      env_production: {
        NODE_ENV: 'production',
        PORT: getEnvVar('PORT', '4000'),
        LOG_LEVEL: getEnvVar('LOG_LEVEL', 'info'),
        ENABLE_METRICS: getEnvVar('ENABLE_METRICS', 'true'),
        ENABLE_COMPRESSION: getEnvVar('ENABLE_COMPRESSION', 'true'),
        ENABLE_CORS: getEnvVar('ENABLE_CORS', 'true'),
        ENABLE_HELMET: getEnvVar('ENABLE_HELMET', 'true'),
        ENABLE_RATE_LIMIT: getEnvVar('ENABLE_RATE_LIMIT', 'true'),
        ENABLE_REQUEST_LOGGING: getEnvVar('ENABLE_REQUEST_LOGGING', 'true'),
        ENABLE_PERFORMANCE_MONITORING: getEnvVar('ENABLE_PERFORMANCE_MONITORING', 'true'),
        ENABLE_SECURITY_AUDIT: getEnvVar('ENABLE_SECURITY_AUDIT', 'true'),
        ENABLE_BUSINESS_METRICS: getEnvVar('ENABLE_BUSINESS_METRICS', 'true'),
        
        // 企业级安全配置
        SESSION_SECRET: getEnvVar('SESSION_SECRET'),
        API_KEY: getEnvVar('API_KEY'),
        UNISWAP_X_API_KEY: getEnvVar('UNISWAP_X_API_KEY'),
        GRAPHQL_API_KEY: getEnvVar('GRAPHQL_API_KEY'),
        
        // 企业级数据库配置
        DB_HOST: getEnvVar('DB_HOST'),
        DB_PORT: getEnvVar('DB_PORT', '5432'),
        DB_USER: getEnvVar('DB_USER', 'postgres'),
        DB_PASS: getEnvVar('DB_PASS'),
        DB_NAME: getEnvVar('DB_NAME', 'uniswap_production'),
        
        // 企业级缓存配置
        REDIS_HOST: getEnvVar('REDIS_HOST'),
        REDIS_PORT: getEnvVar('REDIS_PORT', '6379'),
        REDIS_PASS: getEnvVar('REDIS_PASS'),
        REDIS_DB: getEnvVar('REDIS_DB', '0'),
        
        // 企业级域名配置
        DOMAIN: getEnvVar('DOMAIN'),
        REACT_APP_DOMAIN: getEnvVar('REACT_APP_DOMAIN'),
        
        // 企业级 GraphQL 配置
        GRAPHQL_URL: getEnvVar('GRAPHQL_URL'),
        
        // 企业级 Uniswap API 配置
        REACT_APP_UNISWAP_BASE_API_URL: getEnvVar('REACT_APP_UNISWAP_BASE_API_URL', 'https://interface.gateway.uniswap.org/v1/graphql'),
        
        // 企业级代理配置
        PROXY_API_BASE: getEnvVar('PROXY_API_BASE', 'https://api.1inch.dev'),
        MOCK_TRADING: getEnvVar('MOCK_TRADING', 'false'),
        
        // 企业级管理员配置
        ADMIN_USER: getEnvVar('ADMIN_USER', 'admin'),
        ADMIN_PASS_BCRYPT: getEnvVar('ADMIN_PASS_BCRYPT')
      },
      
      // 企业级日志配置
      log_file: './logs/combined.log',
      out_file: './logs/out.log',
      error_file: './logs/error.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss.SSS Z',
      merge_logs: true,
      log_type: 'json',
      
      // 企业级进程管理
      max_memory_restart: getEnvVar('MAX_MEMORY_RESTART', '1G'),
      min_uptime: getEnvVar('MIN_UPTIME', '10s'),
      max_restarts: parseInt(getEnvVar('MAX_RESTARTS', '10')),
      restart_delay: parseInt(getEnvVar('RESTART_DELAY', '4000')),
      
      // 企业级监控配置
      watch: false,
      ignore_watch: ['node_modules', 'logs', 'cache', 'dist', '.git'],
      
      // 企业级健康检查
      health_check_grace_period: parseInt(getEnvVar('HEALTH_CHECK_GRACE_PERIOD', '3000')),
      health_check_fatal_exceptions: true,
      
      // 企业级环境变量文件
      env_file: '.env',
      env_production_file: '.env.production',
      
      // 企业级启动参数
      node_args: getEnvVar('NODE_ARGS', '--max-old-space-size=1024 --enable-source-maps'),
      
      // 企业级优雅关闭
      kill_timeout: parseInt(getEnvVar('KILL_TIMEOUT', '5000')),
      listen_timeout: parseInt(getEnvVar('LISTEN_TIMEOUT', '3000')),
      
      // 企业级自动重启策略
      autorestart: true,
      cron_restart: getEnvVar('CRON_RESTART', '0 2 * * *'), // 每天凌晨2点重启
      
      // 企业级错误处理
      exp_backoff_restart_delay: parseInt(getEnvVar('EXP_BACKOFF_RESTART_DELAY', '100')),
      
      // 企业级进程名称显示
      pmx: true,
      
      // 企业级监控指标
      metrics: {
        http: true,
        custom_metrics: [
          {
            name: 'api_requests_total',
            type: 'counter',
            unit: 'requests',
            description: 'Total API requests'
          },
          {
            name: 'api_requests_duration',
            type: 'histogram',
            unit: 'ms',
            description: 'API request duration'
          },
          {
            name: 'image_generation_total',
            type: 'counter',
            unit: 'images',
            description: 'Total images generated'
          },
          {
            name: 'image_generation_duration',
            type: 'histogram',
            unit: 'ms',
            description: 'Image generation duration'
          },
          {
            name: 'graphql_queries_total',
            type: 'counter',
            unit: 'queries',
            description: 'Total GraphQL queries'
          },
          {
            name: 'graphql_queries_duration',
            type: 'histogram',
            unit: 'ms',
            description: 'GraphQL query duration'
          },
          {
            name: 'database_connections',
            type: 'gauge',
            unit: 'connections',
            description: 'Active database connections'
          },
          {
            name: 'memory_usage',
            type: 'gauge',
            unit: 'bytes',
            description: 'Memory usage'
          },
          {
            name: 'cpu_usage',
            type: 'gauge',
            unit: 'percent',
            description: 'CPU usage'
          },
          {
            name: 'error_rate',
            type: 'gauge',
            unit: 'percent',
            description: 'Error rate'
          }
        ]
      }
    },
    
    // 企业级数据库迁移进程
    {
      name: 'db-migrate',
      script: 'dist/migration/runMigrations.js',
      cwd: path.resolve(__dirname),
      instances: 1,
      exec_mode: 'fork',
      env_production: {
        NODE_ENV: 'production',
        LOG_LEVEL: 'info'
      },
      autorestart: false,
      watch: false,
      log_file: './logs/migration.log',
      error_file: './logs/migration-error.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss.SSS Z',
      merge_logs: true,
      log_type: 'json'
    },
    
    // 企业级定时任务进程
    {
      name: 'scheduler',
      script: 'dist/worker/scheduler.js',
      cwd: path.resolve(__dirname),
      instances: 1,
      exec_mode: 'fork',
      env_production: {
        NODE_ENV: 'production',
        LOG_LEVEL: 'info'
      },
      autorestart: true,
      watch: false,
      log_file: './logs/scheduler.log',
      error_file: './logs/scheduler-error.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss.SSS Z',
      merge_logs: true,
      log_type: 'json',
      cron_restart: '0 */6 * * *', // 每6小时重启一次
      max_memory_restart: '512M'
    },
    
    // 企业级监控进程
    {
      name: 'monitor',
      script: 'dist/worker/monitor.js',
      cwd: path.resolve(__dirname),
      instances: 1,
      exec_mode: 'fork',
      env_production: {
        NODE_ENV: 'production',
        LOG_LEVEL: 'info'
      },
      autorestart: true,
      watch: false,
      log_file: './logs/monitor.log',
      error_file: './logs/monitor-error.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss.SSS Z',
      merge_logs: true,
      log_type: 'json',
      max_memory_restart: '256M'
    }
  ],

  // 企业级部署配置
  deploy: {
    production: {
      user: getEnvVar('DEPLOY_USER', 'deploy'),
      host: getEnvVar('DEPLOY_HOST'),
      ref: getEnvVar('DEPLOY_REF', 'origin/main'),
      repo: getEnvVar('DEPLOY_REPO'),
      path: getEnvVar('DEPLOY_PATH', '/var/www/uniswap-backend'),
      'pre-deploy-local': '',
      'post-deploy': 'npm ci --only=production && npm run build && pm2 reload ecosystem.config.cjs --env production && pm2 save',
      'pre-setup': 'mkdir -p logs && chmod 755 logs',
      'post-setup': 'npm install -g pm2@latest'
    },
    
    staging: {
      user: getEnvVar('STAGING_USER', 'deploy'),
      host: getEnvVar('STAGING_HOST'),
      ref: getEnvVar('STAGING_REF', 'origin/develop'),
      repo: getEnvVar('STAGING_REPO'),
      path: getEnvVar('STAGING_PATH', '/var/www/uniswap-backend-staging'),
      'pre-deploy-local': '',
      'post-deploy': 'npm ci --only=production && npm run build && pm2 reload ecosystem.config.cjs --env production && pm2 save',
      'pre-setup': 'mkdir -p logs && chmod 755 logs',
      'post-setup': 'npm install -g pm2@latest'
    }
  }
};

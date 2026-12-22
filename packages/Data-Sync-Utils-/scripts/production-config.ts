/**
 * 生产环境专用配置
 * 包含了针对生产环境的特殊设置和安全参数
 */

export const PRODUCTION_CONFIG = {
  // 部署安全设置
  deployment: {
    // 最低ETH余额要求（21000 gas * maxGasPrice）
    MIN_BALANCE_ETH: '0.2',
    // 最低确认块数
    MIN_CONFIRMATIONS: 3,
    // 部署超时 (毫秒)
    TIMEOUT_MS: 300000, // 5分钟
    // 管理员数量阈值
    ADMIN_THRESHOLD: 2,
    // 强制执行的安全检查
    FORCE_CHECKS: [
      'environmentCheck',
      'balanceCheck',
      'adminCheck',
      'contractCheck'
    ],
    // 部署和升级之间的最小等待时间（生产环境）
    MIN_UPGRADE_WAIT_HOURS: 24
  },

  // 网络特定设置
  networks: {
    mainnet: {
      maxGasPrice: 150, // Gwei
      priorityFee: 1.5, // Gwei
      confirmations: 5
    },
    sepolia: {
      maxGasPrice: 50, // Gwei
      priorityFee: 1.0, // Gwei
      confirmations: 3
    },
    goerli: {
      maxGasPrice: 30, // Gwei
      priorityFee: 1.0, // Gwei
      confirmations: 3
    }
  },

  // 交易执行策略
  transactions: {
    // 是否启用交易特征识别 (防止钓鱼)
    enableTransactionSignatureVerification: true,
    // 是否启用交易确认时显示确认弹窗
    showConfirmationPrompt: true,
    // 是否启用批量交易模式（更高效的gas使用）
    enableBatchMode: true,
    // 批量大小限制
    maxBatchSize: 5,
    // 批量处理间隔（毫秒）
    batchInterval: 2000
  },

  // 审计和日志
  audit: {
    // 第三方审计尚未完成；内部检查不得描述为外部审计
    thirdPartyAuditStatus: 'pending',
    // 是否启用全面事件监听
    enableEventMonitoring: true,
    // 是否捕获合约日志事件
    captureContractLogs: true,
    // 结构化日志输出格式
    logFormat: 'json',
    // 日志轮替大小(MB)
    logRotationSize: 10,
    // 保留的日志文件数
    logRetentionCount: 30,
    // 敏感信息过滤器（将被屏蔽的字段）
    sensitiveFields: ['privateKey', 'mnemonic', 'secret']
  },

  // 错误处理和恢复
  errorHandling: {
    // 出错时是否自动重试
    enableRetry: true,
    // 最大重试次数
    maxRetries: 3,
    // 重试间隔 (毫秒)
    retryInterval: 5000,
    // 链上交易不可由脚本自动回滚；失败后按运行手册人工处置
    automaticRollbackSupported: false
  },

  // 安全设置
  security: {
    // 是否强制执行地址安全检查
    enforceAddressValidation: true,
    // 是否允许与不可验证的合约交互
    allowInteractionWithUnverifiedContracts: false,
    // 发布门禁必须明确接受第三方审计仍待完成
    requireThirdPartyAuditAcknowledgement: true,
    // 是否启用通过远程API进行的安全检查
    enableRemoteSecurityChecks: true,
    // 启用交易模拟以验证交易不会失败
    enableTransactionSimulation: true,
    // 交易价值限制 (ETH)
    maxTransactionValue: '10',
    // 启用交易价值变化监控
    monitorValueChange: true,
    // 可接受的代币余额变化范围 (%)
    acceptableBalanceChangePct: 2
  },

  // 监控设置
  monitoring: {
    // 运维监控只创建本地报告，不加载签名者或发送交易
    readOnly: true,
    // 是否启用主动健康检查
    enableHealthChecks: true,
    // 检查间隔（秒）
    healthCheckInterval: 300,
    // 健康检查超时（毫秒）
    healthCheckTimeout: 5000,
    // 是否发送健康检查报告
    sendHealthReports: true,
    // 报告间隔（小时）
    reportInterval: 24
  },

  // 性能优化
  performance: {
    // 是否使用批量请求
    useBulkRequests: true,
    // 并发请求限制
    maxConcurrentRequests: 10,
    // 使用缓存
    useCache: true,
    // 缓存过期时间 (毫秒)
    cacheExpiry: 60000,
    // 是否预先估计gas以避免交易失败
    estimateGasWithBuffer: true,
    // Gas估算缓冲区 (%)
    gasEstimateBuffer: 20
  }
};

/**
 * 获取特定网络的生产环境配置
 * @param networkName 网络名称
 * @returns 合并了通用配置和网络特定配置的完整配置
 */
export function getNetworkProductionConfig(
  networkName: string
): typeof PRODUCTION_CONFIG & {
  network:
    | (typeof PRODUCTION_CONFIG.networks)[keyof typeof PRODUCTION_CONFIG.networks]
    | Record<string, never>;
} {
  const networkConfig = PRODUCTION_CONFIG.networks[networkName as keyof typeof PRODUCTION_CONFIG.networks] || {};
  return {
    ...PRODUCTION_CONFIG,
    network: networkConfig
  };
}

/**
 * 检查是否为生产环境
 * @returns 是否为生产环境的布尔值
 */
export function isProduction(): boolean {
  const env = process.env.NODE_ENV || 'development';
  const network = process.env.HARDHAT_NETWORK || 'hardhat';
  
  // 如果环境变量明确指定为生产环境，或者部署到主网络
  return env === 'production' || 
         network === 'mainnet' || 
         network === 'sepolia' ||
         network === 'goerli';
}

/**
 * 加载完整的生产环境配置，应用网络特定设置
 * @returns 合并后的生产配置
 */
export function loadProductionConfig(): ReturnType<typeof getNetworkProductionConfig> {
  const network = process.env.HARDHAT_NETWORK || 'hardhat';
  return getNetworkProductionConfig(network);
}
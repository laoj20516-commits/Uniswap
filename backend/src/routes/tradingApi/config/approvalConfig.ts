import {
  parseServiceEnvBool,
  parseServiceEnvBoolFromRaw,
} from '../../../services/config/parseServiceEnvBool.js'

/**
 * Approval Service Configuration
 *
 * 与前端请求参数一致：前端 ApprovalRequest 必填字段为 walletAddress, token, amount, chainId；
 * 可选 includeGasInfo?, tokenOut?, tokenOutChainId?, gasStrategies?, urgency?。
 * 配置项与请求参数对应：includeGasInfo（请求）→ includeGasInfoGasEstimation（当请求 includeGasInfo 为 true 时是否返回 gas 估算）。
 * 无 defaultChainId：chainId 由前端必传，未传时由路由/服务返回 400。
 */
export interface ApprovalConfig {
  /** Timeout for allowance check in milliseconds */
  allowanceCheckTimeout: number
  /**
   * 当请求参数 includeGasInfo 为 true 时，是否返回 gas 估算（与 ApprovalRequest.includeGasInfo 语义一致）
   */
  includeGasInfoGasEstimation: boolean
  /** Enable reset approval detection for tokens like USDT */
  enableResetApprovalDetection: boolean
  /** Maximum approval amount (2^256 - 1) */
  maxApprovalAmount: string
}

/**
 * Default approval configuration
 */
export const DEFAULT_APPROVAL_CONFIG: ApprovalConfig = {
  allowanceCheckTimeout: 3000, // 3 seconds
  includeGasInfoGasEstimation: true,
  enableResetApprovalDetection: true,
  maxApprovalAmount: '0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff', // Max uint256
}

/**
 * Load approval configuration from environment variables.
 * 兼容旧 env：未设置 APPROVAL_INCLUDE_GAS_ESTIMATION 时回退到 APPROVAL_ENABLE_GAS_ESTIMATION。
 */
export function loadApprovalConfig(): ApprovalConfig {
  const includeGasRaw =
    process.env.APPROVAL_INCLUDE_GAS_ESTIMATION ??
    process.env.APPROVAL_ENABLE_GAS_ESTIMATION
  return {
    allowanceCheckTimeout: parseInt(
      process.env.APPROVAL_ALLOWANCE_CHECK_TIMEOUT || '3000',
      10
    ),
    includeGasInfoGasEstimation: parseServiceEnvBoolFromRaw(
      includeGasRaw,
      DEFAULT_APPROVAL_CONFIG.includeGasInfoGasEstimation
    ),
    enableResetApprovalDetection: parseServiceEnvBool(
      'APPROVAL_ENABLE_RESET_DETECTION',
      DEFAULT_APPROVAL_CONFIG.enableResetApprovalDetection
    ),
    maxApprovalAmount:
      process.env.APPROVAL_MAX_AMOUNT ||
      DEFAULT_APPROVAL_CONFIG.maxApprovalAmount,
  }
}


// src/config.ts
import { z } from 'zod';
import type { Address } from 'viem';

// 定义环境变量 schema
const EnvSchema = z.object({
  REACT_APP_SPENDER_ADDRESS: z
    .string()
    .regex(/^0x[0-9a-fA-F]{40}$/, 'REACT_APP_SPENDER_ADDRESS 必须是有效的以太坊地址'),
  REACT_APP_API_BASE_URL: z
    .string()
    .url('REACT_APP_API_BASE_URL 必须是有效的 URL'),
  REACT_APP_DEFAULT_PERMIT2_DEADLINE: z
    .string()
    .regex(/^\d+$/, 'REACT_APP_DEFAULT_PERMIT2_DEADLINE 必须是数字')
    .optional(),
});

// 校验 process.env
const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues
    .map(i => `${i.path.join('.')}: ${i.message}`)
    .join('; ');
  throw new Error(`环境变量校验失败: ${issues}`);
}

export const SPENDER_ADDRESS = parsed.data.REACT_APP_SPENDER_ADDRESS as Address;
export const API_BASE_URL = parsed.data.REACT_APP_API_BASE_URL;

// Permit2 相关常量
export const MAX_UINT160 = (1n << 160n) - 1n;

// 默认授权期限（24小时）
export const DEFAULT_PERMIT2_DEADLINE = parsed.data.REACT_APP_DEFAULT_PERMIT2_DEADLINE
  ? parseInt(parsed.data.REACT_APP_DEFAULT_PERMIT2_DEADLINE)
  : 24 * 60 * 60;

// 获取当前时间戳（秒）
export function getCurrentTimestamp(): number {
  return Math.floor(Date.now() / 1000);
}

// 计算授权过期时间
export function calculateDeadline(deadlineSeconds: number): number {
  return getCurrentTimestamp() + deadlineSeconds;
}

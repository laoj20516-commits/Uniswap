import { z } from 'zod'
import type { Address } from 'viem'

/* ─────────────── 环境变量校验 ─────────────── */
const EnvSchema = z.object({
  REACT_APP_SPENDER_ADDRESS: z
    .string()
    .regex(/^0x[0-9a-fA-F]{40}$/, 'REACT_APP_SPENDER_ADDRESS 必须是有效 EVM 地址'),

  REACT_APP_API_BASE: z
    .string()
    .url('REACT_APP_API_BASE 必须是合法 URL')
    .catch(''),

  REACT_APP_DEFAULT_PERMIT2_DEADLINE: z
    .string()
    .regex(/^[0-9]+$/, 'REACT_APP_DEFAULT_PERMIT2_DEADLINE 必须是纯数字')
    .optional(),
})

const parsed = EnvSchema.safeParse(process.env)
if (!parsed.success) {
  const issues = parsed.error.issues
    .filter(i => i.path[0] !== 'REACT_APP_API_BASE')
    .map(i => `${i.path.join('.')}: ${i.message}`).join('; ')
  if (issues) throw new Error(`环境变量校验失败: ${issues}`)
}

// 只在 success 时才有 data，类型安全
const env = parsed.success ? parsed.data : {} as any

/* ─────────────── 导出配置 ─────────────── */
export const SPENDER_ADDRESS           = env.REACT_APP_SPENDER_ADDRESS as Address
export const API_BASE_URL              = env.REACT_APP_API_BASE
export const MAX_UINT160               = (1n << 160n) - 1n
export const DEFAULT_PERMIT2_DEADLINE  =
  env.REACT_APP_DEFAULT_PERMIT2_DEADLINE
    ? Number(env.REACT_APP_DEFAULT_PERMIT2_DEADLINE)
    : 24 * 60 * 60       // 24h 默认

export const getCurrentTimestamp = () => Math.floor(Date.now() / 1000)
export const calculateDeadline   = (delta: number) => getCurrentTimestamp() + delta

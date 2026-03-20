/**
 * CLASSIC 报价的 URA / Trading API「portion」字段（与前端 `getSwapFee`、ClassicQuoteData 对齐）。
 *
 * ## 可选 integrator 手续费（环境变量，前缀 `QUOTE_SERVICE_`）
 *
 * | 变量 | 说明 |
 * |------|------|
 * | `INTEGRATOR_PORTION_ENABLED` | `true`/`1`（默认）允许读取下方配置；`false`/`0`/`no` 时**完全关闭** integrator 费（忽略 BIPS/RECIPIENT）。 |
 * | `INTEGRATOR_PORTION_BIPS` | `0`–`10000`，按 **quoted output** 的 raw 数量收取的比例（basis points）。`0` 表示不收费。 |
 * | `INTEGRATOR_PORTION_RECIPIENT` | 42 位十六进制地址；当 `BIPS > 0` 时**必须**有效，否则不收费并产生告警。 |
 * | `INTEGRATOR_PORTION_STRICT_VALIDATION` | 设为 `true` 时：若 `BIPS > 0` 但地址无效，或 `BIPS > 10000`，**进程启动失败**（在 `config/env.ts` 中校验）。默认 `false` 时仅告警并视为无费。 |
 *
 * 无 integrator 费时仍返回 `portionBips: 0`、`portionAmount: '0'`、占位 `portionRecipient`（与集成测试 mock 一致）；前端 `getSwapFee` 因 `portionBips===0` 仍为 `undefined`。
 */

import { BigNumber } from '@ethersproject/bignumber'

const ENV_PREFIX = 'QUOTE_SERVICE_'
const BASIS_POINTS = 10_000

/** 对外文档用：完整环境变量名。 */
export const INTEGRATOR_PORTION_ENV = {
  ENABLED: `${ENV_PREFIX}INTEGRATOR_PORTION_ENABLED`,
  BIPS: `${ENV_PREFIX}INTEGRATOR_PORTION_BIPS`,
  RECIPIENT: `${ENV_PREFIX}INTEGRATOR_PORTION_RECIPIENT`,
  STRICT: `${ENV_PREFIX}INTEGRATOR_PORTION_STRICT_VALIDATION`,
} as const

/** 与 `quote.integration.test.ts` mock 一致的无费率占位 recipient。 */
export const DEFAULT_CLASSIC_PORTION_RECIPIENT_ZERO_FEE =
  '0x0000000000000000000000000000000000000002'

function parseEnvInt(key: string, defaultVal: number): number {
  const raw = process.env[key]
  if (raw === undefined || raw === '') {
    return defaultVal
  }
  const n = parseInt(raw, 10)
  return Number.isNaN(n) ? defaultVal : n
}

function isIntegratorPortionExplicitlyDisabled(): boolean {
  const raw = process.env[INTEGRATOR_PORTION_ENV.ENABLED]?.trim().toLowerCase()
  return raw === 'false' || raw === '0' || raw === 'no' || raw === 'off'
}

function isValidEvmAddress(a: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(a)
}

export type IntegratorPortionConfig = {
  /** 是否对报价应用 integrator 费（非零 portion） */
  active: boolean
  bips: number
  recipient: string | undefined
  warnings: string[]
}

/**
 * 解析当前进程环境下的 integrator 配置（每次调用重新读 env，便于测试覆盖）。
 */
export function parseIntegratorPortionConfig(): IntegratorPortionConfig {
  const warnings: string[] = []

  if (isIntegratorPortionExplicitlyDisabled()) {
    return { active: false, bips: 0, recipient: undefined, warnings }
  }

  const bps = parseEnvInt(INTEGRATOR_PORTION_ENV.BIPS, 0)
  if (bps > BASIS_POINTS) {
    warnings.push(
      `${INTEGRATOR_PORTION_ENV.BIPS}=${bps} exceeds ${BASIS_POINTS}; integrator portion disabled.`,
    )
    return { active: false, bips: 0, recipient: undefined, warnings }
  }
  if (bps <= 0) {
    return { active: false, bips: 0, recipient: undefined, warnings }
  }

  const recipient = process.env[INTEGRATOR_PORTION_ENV.RECIPIENT]?.trim() ?? ''
  if (!recipient || !isValidEvmAddress(recipient)) {
    warnings.push(
      `${INTEGRATOR_PORTION_ENV.BIPS}=${bps} but ${INTEGRATOR_PORTION_ENV.RECIPIENT} is missing or invalid; integrator portion disabled.`,
    )
    return { active: false, bips: 0, recipient: undefined, warnings }
  }

  return { active: true, bips: bps, recipient, warnings }
}

export type IntegratorPortionStartupValidation = {
  ok: boolean
  errors: string[]
  warnings: string[]
}

/**
 * 启动时校验：当 `INTEGRATOR_PORTION_STRICT_VALIDATION=true` 时，`BIPS` 与 `RECIPIENT` 必须同时合法。
 * 由 `config/env.ts` 调用；非 strict 时仅收集 `warnings`，不失败。
 */
export function validateIntegratorPortionEnvForStartup(): IntegratorPortionStartupValidation {
  const errors: string[] = []
  const strict = process.env[INTEGRATOR_PORTION_ENV.STRICT] === 'true'

  const cfg = parseIntegratorPortionConfig()
  const warnings = [...cfg.warnings]

  if (!strict) {
    return { ok: true, errors, warnings }
  }

  if (isIntegratorPortionExplicitlyDisabled()) {
    return { ok: true, errors, warnings }
  }

  const bps = parseEnvInt(INTEGRATOR_PORTION_ENV.BIPS, 0)
  const recipient = process.env[INTEGRATOR_PORTION_ENV.RECIPIENT]?.trim() ?? ''

  if (bps > BASIS_POINTS) {
    errors.push(
      `${INTEGRATOR_PORTION_ENV.BIPS} must be between 0 and ${BASIS_POINTS} (got ${bps})`,
    )
  }
  if (bps > 0 && (!recipient || !isValidEvmAddress(recipient))) {
    errors.push(
      `${INTEGRATOR_PORTION_ENV.RECIPIENT} is required and must be a valid 0x address when ${INTEGRATOR_PORTION_ENV.BIPS} > 0 (strict mode)`,
    )
  }

  return { ok: errors.length === 0, errors, warnings }
}

export function computeClassicPortionFields(
  quoteOutputRaw: string,
  tokenOutDecimals: number,
): {
  portionBips: number
  portionAmount: string
  portionRecipient: string
  portionAmountDecimals: string
} {
  const cfg = parseIntegratorPortionConfig()
  const decimalsStr = tokenOutDecimals.toString()

  const zeroFee = (): ReturnType<typeof computeClassicPortionFields> => ({
    portionBips: 0,
    portionAmount: '0',
    portionRecipient: DEFAULT_CLASSIC_PORTION_RECIPIENT_ZERO_FEE,
    portionAmountDecimals: decimalsStr,
  })

  if (!cfg.active || !cfg.recipient) {
    return zeroFee()
  }

  const bps = cfg.bips
  const recipient = cfg.recipient

  try {
    if (!quoteOutputRaw || quoteOutputRaw === '0') {
      return zeroFee()
    }
    const out = BigNumber.from(quoteOutputRaw)
    if (out.lte(0)) {
      return zeroFee()
    }
    const feeAmt = out.mul(bps).div(BASIS_POINTS)
    if (feeAmt.lte(0)) {
      return zeroFee()
    }
    return {
      portionBips: bps,
      portionAmount: feeAmt.toString(),
      portionRecipient: recipient,
      portionAmountDecimals: decimalsStr,
    }
  } catch {
    return zeroFee()
  }
}

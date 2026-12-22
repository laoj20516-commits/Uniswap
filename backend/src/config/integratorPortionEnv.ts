/**
 * QUOTE_SERVICE integrator portion env parsing + startup validation.
 * Lives under config/ so env.ts does not import quoteService.portion (avoids bootstrap cycles).
 */
import { isValidIntegratorRecipient } from '../utils/addressFormat.js'

const ENV_PREFIX = 'QUOTE_SERVICE_'
const BASIS_POINTS = 10_000

/** 对外文档用：完整环境变量名。 */
export const INTEGRATOR_PORTION_ENV = {
  ENABLED: `${ENV_PREFIX}INTEGRATOR_PORTION_ENABLED`,
  BIPS: `${ENV_PREFIX}INTEGRATOR_PORTION_BIPS`,
  RECIPIENT: `${ENV_PREFIX}INTEGRATOR_PORTION_RECIPIENT`,
  STRICT: `${ENV_PREFIX}INTEGRATOR_PORTION_STRICT_VALIDATION`,
} as const

export type IntegratorPortionConfig = {
  active: boolean
  bips: number
  recipient: string | undefined
  warnings: string[]
}

export type IntegratorPortionStartupValidation = {
  ok: boolean
  errors: string[]
  warnings: string[]
}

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
  if (!recipient || !isValidIntegratorRecipient(recipient)) {
    warnings.push(
      `${INTEGRATOR_PORTION_ENV.BIPS}=${bps} but ${INTEGRATOR_PORTION_ENV.RECIPIENT} is missing or invalid; integrator portion disabled.`,
    )
    return { active: false, bips: 0, recipient: undefined, warnings }
  }

  return { active: true, bips: bps, recipient, warnings }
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
    errors.push(`${INTEGRATOR_PORTION_ENV.BIPS} must be between 0 and ${BASIS_POINTS} (got ${bps})`)
  }
  if (bps > 0 && (!recipient || !isValidIntegratorRecipient(recipient))) {
    errors.push(
      `${INTEGRATOR_PORTION_ENV.RECIPIENT} is required and must be a valid 0x address when ${INTEGRATOR_PORTION_ENV.BIPS} > 0 (strict mode)`,
    )
  }

  return { ok: errors.length === 0, errors, warnings }
}

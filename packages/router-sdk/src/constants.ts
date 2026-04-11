export const ADDRESS_ZERO = '0x0000000000000000000000000000000000000000'
export const MSG_SENDER = '0x0000000000000000000000000000000000000001'
export const ADDRESS_THIS = '0x0000000000000000000000000000000000000002'

// 这里用原生 number，避免跨包 JSBI 实例的 instanceof 不一致导致 sdk-core 的 Fraction.tryParseFraction 报错
export const ZERO = 0
export const ONE = 1

// = 1 << 23 or 100000000000000000000000
export const V2_FEE_PATH_PLACEHOLDER = 8388608

// 使用 sdk-core 的 Percent 仍然没问题，构造函数接受 BigintIsh（number 也支持）
export { Percent } from '@laotl5342/sdk-core'
import { Percent } from '@laotl5342/sdk-core'
export const ZERO_PERCENT = new Percent(ZERO)
export const ONE_HUNDRED_PERCENT = new Percent(100, 100)

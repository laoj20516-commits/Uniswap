import type { UnsignedPriorityOrderInfo } from '../order/types.js'

export interface IPriorityOrderTrade {
  order: UnsignedPriorityOrderInfo
  execute(): Promise<void>
}

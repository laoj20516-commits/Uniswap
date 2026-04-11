import type { UnsignedV3DutchOrderInfo } from '../order/types.js'

export interface IV3DutchOrderTrade {
  order: UnsignedV3DutchOrderInfo
  execute(): Promise<void>
}

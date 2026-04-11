import type { UnsignedPriorityOrderInfo } from '../order/types.js'

export class PriorityOrderTrade {
  readonly order: UnsignedPriorityOrderInfo

  constructor(order: UnsignedPriorityOrderInfo) {
    this.order = order
  }

  public async execute(): Promise<void> {
    // 这里可以实现合约交互、签名、发送交易等逻辑
    throw new Error('PriorityOrderTrade.execute() not implemented')
  }
}

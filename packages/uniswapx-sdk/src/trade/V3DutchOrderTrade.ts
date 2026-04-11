import type { UnsignedV3DutchOrderInfo } from '../order/types.js'

export class V3DutchOrderTrade {
  readonly order: UnsignedV3DutchOrderInfo

  constructor(order: UnsignedV3DutchOrderInfo) {
    this.order = order
  }

  public async execute(): Promise<void> {
    // 这里可以实现合约交互、签名、发送交易等逻辑
    throw new Error('V3DutchOrderTrade.execute() not implemented')
  }
}

import { describe, expect, it } from '@jest/globals'
import { ForHandlersFactory } from './forHandlersFactory.js'
import { forGatewayForwardHandler } from './forGatewayForwardHandler.js'

describe('ForHandlersFactory', () => {
  it('should register proxy handler last', () => {
    const factory = new ForHandlersFactory()
    const order = factory.getHandlersInOrder()
    expect(order[order.length - 1]?.name).toBe(forGatewayForwardHandler.name)
  })

  it('should include TransferServiceProviders stub handler when stubs are in the list', () => {
    const factory = new ForHandlersFactory()
    const names = factory.getHandlersInOrder().map((h) => h.name)
    expect(names).toContain('TransferServiceProvidersLocalStub')
  })
})

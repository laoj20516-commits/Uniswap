import type { ForHandler } from './types.js'
import { forLocalStubHandlers } from './localStubHandlers.js'
import { forTransactionHandler } from './transactionHandler.js'
import { forOffRampTransferDetailsHandler } from './offRampTransferDetailsHandler.js'
import { forLocalMetadataHandler } from './localMetadataHandler.js'
import { forGatewayForwardHandler } from './forGatewayForwardHandler.js'

/**
 * Ordered FOR handlers (WidgetsFactory-style registry).
 * First matching handler wins; proxy is always last.
 */
export class ForHandlersFactory {
  private readonly handlers: ForHandler[]

  constructor(handlers?: ForHandler[]) {
    this.handlers =
      handlers ??
      [
        ...forLocalStubHandlers,
        forTransactionHandler,
        forOffRampTransferDetailsHandler,
        forLocalMetadataHandler,
        forGatewayForwardHandler,
      ]
  }

  findHandler(ctx: import('./types.js').ForHandlerContext): ForHandler | undefined {
    return this.handlers.find((h) => h.matches(ctx))
  }

  listHandlers(): ForHandler[] {
    return [...this.handlers]
  }

  getHandlersInOrder(): ForHandler[] {
    return this.handlers
  }
}

export const defaultForHandlersFactory = new ForHandlersFactory()

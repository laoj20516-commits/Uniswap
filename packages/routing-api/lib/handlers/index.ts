import { QuoteHandlerInjector } from './quote/injector'
import { QuoteHandler } from './quote/quote'
import { default as bunyan, default as Logger } from 'bunyan'

const log: Logger = bunyan.createLogger({
  name: 'Root',
  serializers: bunyan.stdSerializers,
  level: bunyan.INFO,
})

let quoteHandler: QuoteHandler
try {
  const quoteInjectorPromise = new QuoteHandlerInjector('quoteInjector').build()
  quoteHandler = new QuoteHandler('quote', quoteInjectorPromise)
} catch (error) {
  log.fatal({ error }, 'Fatal error')
  throw error
}

/** 0 = normal operation. Set env `ROUTING_API_SIMULATE_DECOMMISSION=1` to force 500s for migration drills. */
const DECOMMISSION_FAILURE_RATE = process.env.ROUTING_API_SIMULATE_DECOMMISSION === '1' ? 1 : 0

module.exports = {
  quoteHandler: async (event: any, context: any) => {
    if (!event?.headers?.['x-disable-decommission-failure'] && Math.random() < DECOMMISSION_FAILURE_RATE) {
      return {
        statusCode: 500,
        body: JSON.stringify({ errorCode: 'DECOMMISSIONED', detail: 'Routing API is being decommissioned' }),
      }
    }
    return quoteHandler.handler(event, context)
  },
}

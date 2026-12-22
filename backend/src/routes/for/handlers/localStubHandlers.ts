import {
  getForOffRampWidgetUrlLocalStubResponse,
  getForTransferServiceProvidersLocalStubWidgetUrl,
  getForWidgetUrlLocalStubResponse,
  getForTransferWidgetUrlLocalStubResponse,
} from '../constants/forLocalStubUrls.js'
import {
  isForOffRampWidgetUrlLocalStubEnabled,
  isForQuoteLocalStubEnabled,
  isForTransferServiceProvidersLocalStubEnabled,
  isForTransferWidgetUrlLocalStubEnabled,
  isForWidgetUrlLocalStubEnabled,
} from '../config/forStubFlags.js'
import { getQuoteLocalStub, getTransferServiceProvidersLocalStub } from '../services/forService.js'
import type { ForHandler } from './types.js'
import { sendForJson } from './forResponse.js'

function stubHandler(
  name: string,
  pathName: string,
  enabled: () => boolean,
  getData: () => object,
  responseType: 'Quote' | 'WidgetUrl' | 'TransferServiceProviders'
): ForHandler {
  return {
    name,
    matches: (ctx) => ctx.pathName === pathName && enabled(),
    handle: (ctx) => {
      sendForJson(ctx.res, pathName, getData(), responseType, 'LOCAL_STUB')
    },
  }
}

export const forLocalStubHandlers: ForHandler[] = [
  stubHandler(
    'TransferServiceProvidersLocalStub',
    'TransferServiceProviders',
    isForTransferServiceProvidersLocalStubEnabled,
    getTransferServiceProvidersLocalStub,
    'TransferServiceProviders'
  ),
  stubHandler('QuoteLocalStub', 'Quote', isForQuoteLocalStubEnabled, getQuoteLocalStub, 'Quote'),
  stubHandler(
    'WidgetUrlLocalStub',
    'WidgetUrl',
    isForWidgetUrlLocalStubEnabled,
    getForWidgetUrlLocalStubResponse,
    'WidgetUrl'
  ),
  stubHandler(
    'TransferWidgetUrlLocalStub',
    'TransferWidgetUrl',
    isForTransferWidgetUrlLocalStubEnabled,
    getForTransferWidgetUrlLocalStubResponse,
    'WidgetUrl'
  ),
  stubHandler(
    'OffRampWidgetUrlLocalStub',
    'OffRampWidgetUrl',
    isForOffRampWidgetUrlLocalStubEnabled,
    getForOffRampWidgetUrlLocalStubResponse,
    'WidgetUrl'
  ),
]

/** Exported for tests — stub widget URL must not use example.com. */
export function getExpectedLocalStubWidgetUrl(): string {
  return getForTransferServiceProvidersLocalStubWidgetUrl()
}

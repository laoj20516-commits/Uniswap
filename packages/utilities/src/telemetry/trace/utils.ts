import React from 'react'
import { getLogger } from 'utilities/src/logger/logger'
import { isWeb } from 'utilities/src/platform'
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { analytics } from 'utilities/src/telemetry/analytics/analytics'
import { ITraceContext } from 'utilities/src/telemetry/trace/TraceContext'

/**
 * Given a set of child element and action props, returns a spreadable
 * object of the event handlers augmented with telemetry logging.
 */
export function getEventHandlers(
  child: React.ReactElement,
  consumedProps: ITraceContext,
  triggers: string[],
  eventName: string,
  element?: string,
  properties?: Record<string, unknown>,
): Partial<Record<string, (e: Event) => void>> {
  const eventHandlers: Partial<Record<string, (e: Event) => void>> = {}
  for (const event of triggers) {
    eventHandlers[event] = (eventHandlerArgs: unknown): void => {
      const props = child.props as Record<string, unknown>
      const pressHandler =
        typeof props.onPress === 'function'
          ? (props.onPress as (...a: unknown[]) => void)
          : undefined
      const domHandler =
        typeof props[event] === 'function' ? (props[event] as (...a: unknown[]) => void) : undefined
      // Web Trace uses onClick; Tamagui / RN-web typically expose onPress only.
      const originalHandler =
        domHandler ?? (isWeb && event === 'onClick' ? pressHandler : undefined)

      if (!originalHandler) {
        getLogger().debug(
          'trace/utils.ts',
          'getEventHandlers',
          'Found a null handler while logging an event',
          {
            eventName,
            ...consumedProps,
            ...properties,
          },
        )
      }

      originalHandler?.apply(child, [eventHandlerArgs])

      // augment handler with analytics logging
      analytics.sendEvent(eventName, {
        element,
        ...consumedProps,
        ...properties,
      })
    }
  }

  // return a spreadable event handler object
  return eventHandlers
}

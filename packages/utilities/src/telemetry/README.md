# Telemetry

## Summary

We use Amplitude as our logging library and it's implemented using the Trace component. We also have the ability to log single events where Trace is not possible to use.

A key component for analytics are the user properties, these need to be set at app start and updated every time they change during an app session. These properties will be tied to all events logged in the app without having to manually do so. The component `<TraceUserProperties/>` keeps track of these custom properties and updates them as they change.

All screens that are part of the navigation stack will automatically log impressions as a `<Trace>` element has already been setup for every [onStateChange](https://github.com/Uniswap/mobile/blob/3903efcf27f0bcb08d9e1b15e3b39a71d7d56c17/src/app/navigation/NavigationContainer.tsx#L52).

Components that need special Trace events for impressions are Modals, Banners and all sections of the app that are not part of the higher level screens, e.g. NFT Tab, Tokens Tab, etc.

## Integration with @uniswap/analytics and @uniswap/analytics-events

This project integrates with:

- **@uniswap/analytics-events** (v2.42+): Event names, trace context (Page/Section/Modal/Element), property definitions. Import from `uniswap/src/features/telemetry/events` for the unified entry point.
- **@uniswap/analytics** (v1.7+): `ANONYMOUS_DEVICE_ID`, shared constants. The utilities package provides a **React Native–compatible** implementation (the @uniswap/analytics package is web-only).

### Unified Events Entry Point

Import event names and trace context from a single module:

```typescript
import {
  SharedEventName,
  InterfaceEventName,
  UniswapEventName,
  ModalName,
  ElementName,
} from 'uniswap/src/features/telemetry/events'
```

### Sending Events (Web + React Native)

Use the utilities `sendAnalyticsEvent` for API compatibility with @uniswap/analytics across web and React Native:

```typescript
import { sendAnalyticsEvent } from 'utilities/src/telemetry/analytics/sendAnalyticsEvent'
import { SharedEventName } from '@uniswap/analytics-events'

sendAnalyticsEvent(SharedEventName.ELEMENT_CLICKED, {
  element: ElementName.SWAP_BUTTON,
  page: 'swap',
})
```

For typed events with full property validation, use the uniswap package:

```typescript
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { SharedEventName } from 'uniswap/src/features/telemetry/events'

sendAnalyticsEvent(SharedEventName.PAGE_VIEWED, { page: 'explore', section: 'tokens' })
```

### Platform Support

| Platform       | Analytics Implementation     | Notes                                   |
|----------------|------------------------------|-----------------------------------------|
| Web            | `analytics.web.ts`           | Amplitude browser, custom transport     |
| React Native   | `analytics.native.ts`        | Amplitude React Native                  |
| Extension      | Uses web implementation      | Chrome storage for allow-analytics atom |

## Usage

For more information, check out the documentation for the [Trace](./trace/Trace.tsx) component.

## Logging beyond the Trace component

The function `sendAnalyticsEvent(eventName, eventProperties)` is available to directly log an event for cases that are not covered by the Trace component such as:

1. When logging from effects or callbacks that are not triggered by an impression or click
2. When logging from components that handle their own navigation (e.g. TabView)
3. Outside of a React's render context

### Including TraceContext

In cases where you're in a React's render context, we still want to send the parent TraceContext with these events. The hook `useTrace()` returns any properties from a parent TraceContext in case they exist:

```typescript
const parentTrace = useTrace()

const onSomeAction = (index: number) => {
  sendAnalyticsEvent(EventName.MyEventName, {
    ...needed properties,
    ...parentTrace,
  })
}
```

## Local Event Extensions

Event names in `uniswap/src/features/telemetry/constants/` (UniswapEventName, InterfaceEventNameLocal, UnitagEventName, ExtensionEventName, MobileEventName, WalletEventName, etc.) are local to this repo. Consider contributing these to [@uniswap/analytics-events](https://github.com/Uniswap/analytics-events) upstream for cross-product consistency.

# Analytics Integration Guide

## Overview

This monorepo integrates `@uniswap/analytics` and `@uniswap/analytics-events` for consistent event logging across web, mobile, and extension. The utilities package provides a **React Native–compatible** implementation since `@uniswap/analytics` is web-only.

## Architecture

┌─────────────────────────────────────────────────────────────────┐
│  uniswap/sendAnalyticsEvent (typed, UniverseEventProperties)     │
│  → analytics.sendEvent (utilities)                               │
└─────────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┴─────────────────────┐
        ▼                                           ▼
┌──────────────────────┐                 ┌──────────────────────┐
│ analytics.web.ts     │                 │ analytics.native.ts   │
│ @amplitude/browser   │                 │ @amplitude/react-native│
└──────────────────────┘                 └──────────────────────┘

## Event Definitions

| Source | Import Path | Contents |
| @uniswap/analytics-events | `@uniswap/analytics-events` | SharedEventName, InterfaceEventName, SwapEventName, NFTEventName, etc. |
| Local extensions | `uniswap/.../constants` | UniswapEventName, InterfaceEventNameLocal, UnitagEventName, etc. |
| **Unified** | `uniswap/src/features/telemetry/events` | Re-exports both |

## API Compatibility

| @uniswap/analytics | utilities/telemetry | Notes |
| `sendAnalyticsEvent(name, props)` | `analytics.sendEvent(name, props)` | Same API |
| `Trace` | `utilities/telemetry/trace/Trace` | RN-compatible Trace |
| `TraceEvent` | `utilities/telemetry/trace/utils` | Via Trace + getEventHandlers |
| `ANONYMOUS_DEVICE_ID` | Import from @uniswap/analytics | Shared constant |
| `initializeAnalytics` | `analytics.init` | Custom init with transport, testnet mode |

## Usage Examples

### Typed events (uniswap)

```typescript
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { SharedEventName } from 'uniswap/src/features/telemetry/events'

sendAnalyticsEvent(SharedEventName.PAGE_VIEWED, { page: 'swap', section: 'form' })
```

### Raw events (utilities, RN + Web)

```typescript
import { sendAnalyticsEvent } from 'utilities/src/telemetry/analytics/sendAnalyticsEvent'
import { SharedEventName } from '@uniswap/analytics-events'

sendAnalyticsEvent(SharedEventName.ELEMENT_CLICKED, { element: 'max-button' })
```

### Trace component

```typescript
import { Trace } from 'utilities/src/telemetry/trace/Trace'
import { SharedEventName } from 'uniswap/src/features/telemetry/events'

<Trace logImpression eventOnTrigger={SharedEventName.PAGE_VIEWED} page="explore">
  <ExploreContent />
</Trace>
```

## Production Verification

To ensure analytics works in actual use:

<!-- markdownlint-disable MD060 -->
| Platform   | Init entry point                                | Trace + sendEvent flow                                                               |
|------------|-------------------------------------------------|--------------------------------------------------------------------------------------|
| Web        | `sideEffects` → `tracing` → `setupAmplitude()`  | Trace uses `analytics.sendEvent`; resolves to `analytics.web.ts`                     |
| Extension  | `initExtensionAnalytics()` in each app entry    | Same as web; `.web.ts` resolution via webpack                                       |
| Mobile     | `telemetry/saga.ts` → `analytics.init`          | Trace + `AnalyticsNavigationContextProvider`; `analytics.native.ts`                  |
<!-- markdownlint-enable MD060 -->
 **Trace**: Import from `uniswap/src/features/telemetry/Trace` (typed) or `utilities/.../trace/Trace` (untyped).

- **sendAnalyticsEvent**: Use `uniswap/src/features/telemetry/send` for typed events; `utilities/.../sendAnalyticsEvent` for raw.
- **AnalyticsNavigationContextProvider**: Only required on mobile for nav-aware impression logging. Web/extension use mount-based logging by default.

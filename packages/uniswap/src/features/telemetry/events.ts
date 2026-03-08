/**
 * Unified Analytics Events
 *
 * Single entry point for all analytics event definitions across the application.
 * Aligns with @uniswap/analytics-events package and extends with local event names
 * that are specific to this monorepo (web, mobile, extension, wallet).
 *
 * Usage:
 *   import { SharedEventName, UniswapEventName, InterfaceEventName } from 'uniswap/src/features/telemetry/events'
 *
 * Event Taxonomy:
 * - @uniswap/analytics-events: Shared event names, trace context (Page/Section/Modal/Element),
 *   Swap, NFT, Liquidity, Moonpay, Interface events - used across Uniswap Labs products.
 * - Local extensions: UniswapEventName, InterfaceEventNameLocal, UnitagEventName,
 *   FiatOnRampEventName, FiatOffRampEventName, ExtensionEventName, MobileEventName,
 *   WalletEventName - specific to this interface; consider contributing to analytics-events upstream.
 *
 * @see https://github.com/Uniswap/analytics-events
 * @see packages/utilities/src/telemetry/README.md
 */

// Re-export all from @uniswap/analytics-events (Interface, Swap, NFT, Liquidity, Moonpay, Shared, Docs, Primitives)
export * from '@uniswap/analytics-events'

// Local event names and trace context (to be contributed to @uniswap/analytics-events upstream)
export * from './constants'

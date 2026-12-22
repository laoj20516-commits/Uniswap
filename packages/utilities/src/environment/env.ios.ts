/**
 * iOS / Android entry for Metro + Jest haste when `platforms` includes `ios`/`android`
 * but not `native` (e.g. `packages/wallet` Jest). Production Metro also prefers
 * `.ios.ts` / `.android.ts` over `.native.ts` over the stub.
 */
export * from './env.native'

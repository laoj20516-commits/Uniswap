/**
 * Empty module stub so Cloud Functions Jest (Workers-only Fetch typings) does not
 * pull `react-native/types/modules/globals.d.ts` BodyInit_ / Response into the
 * typecheck graph. Runtime never executes RN in Pages Functions.
 *
 * @see https://developers.cloudflare.com/workers/languages/typescript/
 */
declare const ReactNativeWorkersStub: Record<string, never>
export = ReactNativeWorkersStub

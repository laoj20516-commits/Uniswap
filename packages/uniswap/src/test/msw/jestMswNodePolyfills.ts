/**
 * MSW / `@mswjs/interceptors` expects Web Streams; RN-ish Jest may omit them. MSW core imports `BroadcastChannel`.
 *
 * `TransformStream` mirrors `apps/web/src/test-utils/msw/jestMswNodePolyfills.ts`; `BroadcastChannel` is extra for `jest-expo` / RN globals.
 */
import { TransformStream } from 'node:stream/web'

if (typeof globalThis.TransformStream === 'undefined') {
  Object.assign(globalThis, { TransformStream })
}

if (typeof globalThis.BroadcastChannel === 'undefined') {
  class BroadcastChannelStub {
    name = ''
    constructor(name: string) {
      this.name = name
    }
    postMessage(): void {}
    close(): void {}
    addEventListener(): void {}
    removeEventListener(): void {}
    dispatchEvent(): boolean {
      return true
    }
  }
  Object.assign(globalThis, { BroadcastChannel: BroadcastChannelStub })
}

// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../index.d.ts" />

// leave this blank
// don't re-export files from this workspace. it'll break next.js tree shaking
// https://github.com/vercel/next.js/issues/12557
export {}

declare global {
  interface Window {
    // `Cypress` is declared in repo root `index.d.ts` so all projects share one type; do not redeclare here (TS2717).
    __playwright__binding__?: unknown
  }
}

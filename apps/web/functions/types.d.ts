declare module 'colorthief/src/color-thief-node'

/**
 * Local Pages / Jest env surface without full `@types/node`.
 * Full Node typings pull undici Fetch and conflict with `@cloudflare/workers-types`
 * (see Cloudflare Workers TypeScript guide: exclusive Workers Fetch globals).
 */
declare namespace NodeJS {
  interface ProcessEnv {
    [key: string]: string | undefined
  }
  interface Process {
    env: ProcessEnv
  }
}

declare let process: NodeJS.Process
declare let global: typeof globalThis

/** So shared utilities can read `globalThis.process` under Workers-only typings (avoids CRA inlining). */
interface GlobalThis {
  process: NodeJS.Process
}

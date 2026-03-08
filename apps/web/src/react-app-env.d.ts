/// <reference types="react-scripts" />
/// <reference path="types/global.d.ts" />

// Window interface extensions are now defined in types/global.d.ts
  // TODO: Remove all references to window.ethereum once old injection process is fully deprecated

declare module 'content-hash' {
  declare function decode(x: string): string
  declare function getCodec(x: string): string
}

declare module 'multihashes' {
  declare function decode(buff: Uint8Array): {
    code: number
    name: string
    length: number
    digest: Uint8Array
  }
  declare function toB58String(hash: Uint8Array): string
}

declare module '*.webm' {
  const src: string
  export default src
}

declare module '*.mov' {
  const src: string
  export default src
}

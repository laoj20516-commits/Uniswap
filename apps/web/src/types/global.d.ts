declare global {
  interface Window {
    __PERMIT2_STORAGE_LISTENER__?: boolean;
    BroadcastChannel?: {
      prototype: BroadcastChannel;
      new(name: string): BroadcastChannel;
    };
    tronWeb?: typeof import('tronweb');
  }
}

export {};

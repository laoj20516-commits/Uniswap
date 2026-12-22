import {defineConfig} from 'wxt'

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  // Keep `wxt` alive; auto-launched Chromium exiting was killing the dev server.
  runner: {disabled: true},
  manifest: {
    name: 'SyncNode Wallet (Lab)',
    description:
      'SyncNode independent wallet extension — mock mode default. Not TronLink. Does not broadcast.',
    version: '0.1.0',
    permissions: ['storage'],
    host_permissions: [],
  },
  vite: () => ({
    define: {
      'process.env.SYNCNODE_WALLET_MODE': JSON.stringify(
        process.env.SYNCNODE_WALLET_MODE ?? 'MOCK',
      ),
      'process.env.SYNCNODE_BROADCAST_ENABLED': JSON.stringify('false'),
    },
  }),
})

/**
 * Node Jest (`jest.config.node.cjs`) only: stub push registration so `walletConnectClient` can load
 * without pulling `react-native-onesignal` / `NativeEventEmitter`.
 */
export async function registerWCClientForPushNotifications(_clientId: string): Promise<void> {}

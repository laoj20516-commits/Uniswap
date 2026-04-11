/**
 * Test-only state shared between the hoisted `@connectrpc/connect` jest mock and
 * `requests.test.ts`. Avoids `globalThis` augmentation and `declare global` / `var`.
 */
export type EmbeddedWalletRpcMocks = {
  challenge: jest.Mock
  securedChallenge: jest.Mock
  createWallet: jest.Mock
  walletSignin: jest.Mock
  signMessages: jest.Mock
  signTransactions: jest.Mock
  signTypedDataBatch: jest.Mock
  exportSeedPhrase: jest.Mock
  disconnectWallet: jest.Mock
  listAuthenticators: jest.Mock
  registerNewAuthenticator: jest.Mock
  deleteAuthenticator: jest.Mock
}

export const embeddedWalletRpcTestState: { mocks: EmbeddedWalletRpcMocks | undefined } = {
  mocks: undefined,
}

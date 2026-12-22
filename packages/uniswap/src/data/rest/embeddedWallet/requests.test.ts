import {
  Action,
  AuthenticationTypes,
  RegistrationOptions,
} from '@uniswap/client-embeddedwallet/dist/uniswap/embeddedwallet/v1/service_pb'
import {
  embeddedWalletRpcTestState,
  type EmbeddedWalletRpcMocks,
} from 'uniswap/src/data/rest/embeddedWallet/embeddedWalletTestRpcState'
import {
  fetchChallengeRequest,
  fetchCreateWalletRequest,
  fetchDeleteAuthenticatorRequest,
  fetchDisconnectRequest,
  fetchExportSeedPhraseRequest,
  fetchListAuthenticatorsRequest,
  fetchRegisterNewAuthenticatorRequest,
  fetchSecuredChallengeRequest,
  fetchSignMessagesRequest,
  fetchSignTransactionRequest,
  fetchSignTypedDataRequest,
  fetchWalletSigninRequest,
} from 'uniswap/src/data/rest/embeddedWallet/requests'

function getEmbeddedWalletRpcMocks(): EmbeddedWalletRpcMocks {
  const mocks = embeddedWalletRpcTestState.mocks
  if (!mocks) {
    throw new Error(
      'Embedded wallet RPC mocks not initialized (expected @connectrpc/connect jest mock)',
    )
  }
  return mocks
}

jest.mock('@connectrpc/connect-web', () => ({
  createConnectTransport: jest.fn(() => ({})),
}))

jest.mock('uniswap/src/data/rest/base', () => ({
  createConnectTransportWithDefaults: jest.fn(() => ({})),
}))

jest.mock('@connectrpc/connect', () => {
  const rpcTestModule =
    require('./embeddedWalletTestRpcState') as typeof import('./embeddedWalletTestRpcState')
  const mocks: EmbeddedWalletRpcMocks = {
    challenge: jest.fn().mockResolvedValue({}),
    securedChallenge: jest.fn().mockResolvedValue({}),
    createWallet: jest.fn().mockResolvedValue({}),
    walletSignin: jest.fn().mockResolvedValue({}),
    signMessages: jest.fn().mockResolvedValue({}),
    signTransactions: jest.fn().mockResolvedValue({}),
    signTypedDataBatch: jest.fn().mockResolvedValue({}),
    exportSeedPhrase: jest.fn().mockResolvedValue({}),
    disconnectWallet: jest.fn().mockResolvedValue({}),
    listAuthenticators: jest.fn().mockResolvedValue({}),
    registerNewAuthenticator: jest.fn().mockResolvedValue({}),
    deleteAuthenticator: jest.fn().mockResolvedValue({}),
  }
  rpcTestModule.embeddedWalletRpcTestState.mocks = mocks
  return {
    createPromiseClient: jest.fn(() => mocks),
  }
})

describe('embeddedWallet requests', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should call challenge with type, action, and optional options when fetchChallengeRequest is used', async () => {
    const options = new RegistrationOptions()
    const rpc = getEmbeddedWalletRpcMocks()

    await fetchChallengeRequest({
      type: AuthenticationTypes.PASSKEY_REGISTRATION,
      action: Action.CREATE_WALLET,
      options,
    })

    expect(rpc.challenge).toHaveBeenCalledWith({
      type: AuthenticationTypes.PASSKEY_REGISTRATION,
      action: Action.CREATE_WALLET,
      options,
    })
  })

  it('should call securedChallenge with b64EncryptionPublicKey when fetchSecuredChallengeRequest is used', async () => {
    const rpc = getEmbeddedWalletRpcMocks()

    await fetchSecuredChallengeRequest({
      type: AuthenticationTypes.PASSKEY_AUTHENTICATION,
      action: Action.SIGN_MESSAGES,
      b64EncryptionPublicKey: 'dGVzdA==',
    })

    expect(rpc.securedChallenge).toHaveBeenCalledWith({
      type: AuthenticationTypes.PASSKEY_AUTHENTICATION,
      action: Action.SIGN_MESSAGES,
      b64EncryptionPublicKey: 'dGVzdA==',
    })
  })

  it('should call createWallet and walletSignin with credential', async () => {
    const rpc = getEmbeddedWalletRpcMocks()

    await fetchCreateWalletRequest({ credential: 'cred-a' })
    await fetchWalletSigninRequest({ credential: 'cred-b' })

    expect(rpc.createWallet).toHaveBeenCalledWith({ credential: 'cred-a' })
    expect(rpc.walletSignin).toHaveBeenCalledWith({ credential: 'cred-b' })
  })

  it('should call sign RPCs with messages/transactions/typedDataBatch and credential', async () => {
    const rpc = getEmbeddedWalletRpcMocks()

    await fetchSignMessagesRequest({ messages: ['m1'], credential: 'c1' })
    await fetchSignTransactionRequest({ transactions: ['t1'], credential: undefined })
    await fetchSignTypedDataRequest({ typedDataBatch: ['td1'], credential: 'c2' })

    expect(rpc.signMessages).toHaveBeenCalledWith({ messages: ['m1'], credential: 'c1' })
    expect(rpc.signTransactions).toHaveBeenCalledWith({
      transactions: ['t1'],
      credential: undefined,
    })
    expect(rpc.signTypedDataBatch).toHaveBeenCalledWith({
      typedDataBatch: ['td1'],
      credential: 'c2',
    })
  })

  it('should map encryptionKey to b64EncryptionPublicKey for exportSeedPhrase', async () => {
    const rpc = getEmbeddedWalletRpcMocks()

    await fetchExportSeedPhraseRequest({ encryptionKey: 'key-b64', credential: 'cred' })

    expect(rpc.exportSeedPhrase).toHaveBeenCalledWith({
      credential: 'cred',
      b64EncryptionPublicKey: 'key-b64',
    })
  })

  it('should call disconnectWallet with empty object', async () => {
    const rpc = getEmbeddedWalletRpcMocks()

    await fetchDisconnectRequest()

    expect(rpc.disconnectWallet).toHaveBeenCalledWith({})
  })

  it('should call listAuthenticators with credential', async () => {
    const rpc = getEmbeddedWalletRpcMocks()

    await fetchListAuthenticatorsRequest({ credential: 'list-cred' })

    expect(rpc.listAuthenticators).toHaveBeenCalledWith({ credential: 'list-cred' })
  })

  it('should forward registerNewAuthenticator fields', async () => {
    const rpc = getEmbeddedWalletRpcMocks()

    await fetchRegisterNewAuthenticatorRequest({
      newCredential: 'n',
      newAuthenticationType: AuthenticationTypes.PASSKEY_REGISTRATION,
      existingCredential: 'e',
      existingAuthenticationType: AuthenticationTypes.PASSKEY_AUTHENTICATION,
    })

    expect(rpc.registerNewAuthenticator).toHaveBeenCalledWith({
      newCredential: 'n',
      newAuthenticationType: AuthenticationTypes.PASSKEY_REGISTRATION,
      existingCredential: 'e',
      existingAuthenticationType: AuthenticationTypes.PASSKEY_AUTHENTICATION,
    })
  })

  it('should map authenticationType to type for deleteAuthenticator', async () => {
    const rpc = getEmbeddedWalletRpcMocks()

    await fetchDeleteAuthenticatorRequest({
      credential: 'del-cred',
      authenticationType: AuthenticationTypes.SIGN_MESSAGE,
      authenticatorId: 'id-1',
      authenticatorType: 'passkey',
    })

    expect(rpc.deleteAuthenticator).toHaveBeenCalledWith({
      credential: 'del-cred',
      type: AuthenticationTypes.SIGN_MESSAGE,
      authenticatorId: 'id-1',
      authenticatorType: 'passkey',
    })
  })
})

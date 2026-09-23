import {
  createPromiseClient,
  type Interceptor,
  StreamResponse,
  UnaryResponse,
} from '@connectrpc/connect'
import { createConnectTransport } from '@connectrpc/connect-web'
import { EmbeddedWalletService } from '@uniswap/client-embeddedwallet/dist/uniswap/embeddedwallet/v1/service_connect'
import {
  Action,
  AuthenticationTypes,
  ChallengeResponse,
  CreateWalletResponse,
  DeleteAuthenticatorResponse,
  DisconnectWalletResponse,
  ExportSeedPhraseResponse,
  ListAuthenticatorsResponse,
  RegisterNewAuthenticatorResponse,
  RegistrationOptions,
  SecuredChallengeResponse,
  SignMessagesResponse,
  SignTransactionsResponse,
  SignTypedDataBatchResponse,
  WalletSigninResponse,
} from '@uniswap/client-embeddedwallet/dist/uniswap/embeddedwallet/v1/service_pb'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { getVersionHeader, REQUEST_SOURCE } from 'uniswap/src/data/constants'
import { createConnectTransportWithDefaults } from 'uniswap/src/data/rest/base'
import { isMobileApp } from 'utilities/src/platform'

/**
 * EmbeddedWallet Connect 与 Explore / Pools / Conversion Proxy 共用 {@link createConnectTransportWithDefaults} 的 baseUrl 规则
 *（`getConnectRpcBaseUrl`：本地同源 `/v2` + setupProxy → 后端；未在后端落地的 RPC 由 `/v2` 代理转生产网关）。
 *
 * 必须直连 Evervault enclave（与历史行为一致）时，设置绝对 URL（无尾斜杠）：
 * `REACT_APP_EMBEDDED_WALLET_CONNECT_BASE_URL`（例如 `uniswapUrls.evervaultStagingUrl` 对应主机）。
 */
const embeddedWalletConnectBaseOverride =
  process.env.REACT_APP_EMBEDDED_WALLET_CONNECT_BASE_URL?.trim() ?? ''

const reownClientId = process.env.REACT_APP_REOWN_CLIENT_ID?.trim() ?? ''

const embeddedWalletHeaderInterceptor: Interceptor =
  (next) =>
  (request): Promise<UnaryResponse | StreamResponse> => {
    if (isMobileApp) {
      request.header.set('Origin', uniswapUrls.requestOriginUrl)
    }
    request.header.set('x-request-source', REQUEST_SOURCE)
    request.header.set('x-app-version', getVersionHeader())
    if (reownClientId !== '') {
      request.header.set('X-Reown-Client-Id', reownClientId)
    }
    return next(request)
  }

const embeddedWalletTransport =
  embeddedWalletConnectBaseOverride !== ''
    ? createConnectTransport({
        baseUrl: embeddedWalletConnectBaseOverride.replace(/\/$/, ''),
        credentials: 'include',
        interceptors: [embeddedWalletHeaderInterceptor],
      })
    : createConnectTransportWithDefaults({
        credentials: 'include',
        interceptors: [embeddedWalletHeaderInterceptor],
      })

export const EMBEDDED_WALLET_CLIENT = createPromiseClient(
  EmbeddedWalletService,
  embeddedWalletTransport,
)

/* DATA FETCHING FUNCTIONS */
export async function fetchChallengeRequest({
  type,
  action,
  options,
}: {
  type: AuthenticationTypes
  action: Action
  options?: RegistrationOptions
}): Promise<ChallengeResponse> {
  return await EMBEDDED_WALLET_CLIENT.challenge({ type, action, options })
}

export async function fetchSecuredChallengeRequest({
  type,
  action,
  b64EncryptionPublicKey,
}: {
  type: AuthenticationTypes
  action: Action
  b64EncryptionPublicKey: string
}): Promise<SecuredChallengeResponse> {
  return await EMBEDDED_WALLET_CLIENT.securedChallenge({ type, action, b64EncryptionPublicKey })
}

export async function fetchCreateWalletRequest({
  credential,
}: {
  credential: string
}): Promise<CreateWalletResponse> {
  return await EMBEDDED_WALLET_CLIENT.createWallet({ credential })
}

export async function fetchWalletSigninRequest({
  credential,
}: {
  credential: string
}): Promise<WalletSigninResponse> {
  return await EMBEDDED_WALLET_CLIENT.walletSignin({ credential })
}

export async function fetchSignMessagesRequest({
  messages,
  credential,
}: {
  messages: string[]
  credential: string | undefined
}): Promise<SignMessagesResponse> {
  return await EMBEDDED_WALLET_CLIENT.signMessages({ messages, credential })
}

export async function fetchSignTransactionRequest({
  transactions,
  credential,
}: {
  transactions: string[]
  credential: string | undefined
}): Promise<SignTransactionsResponse> {
  return await EMBEDDED_WALLET_CLIENT.signTransactions({ transactions, credential })
}

export async function fetchSignTypedDataRequest({
  typedDataBatch,
  credential,
}: {
  typedDataBatch: string[]
  credential: string | undefined
}): Promise<SignTypedDataBatchResponse> {
  return await EMBEDDED_WALLET_CLIENT.signTypedDataBatch({ typedDataBatch, credential })
}

export async function fetchExportSeedPhraseRequest({
  encryptionKey,
  credential,
}: {
  encryptionKey: string
  credential: string
}): Promise<ExportSeedPhraseResponse> {
  return await EMBEDDED_WALLET_CLIENT.exportSeedPhrase({
    credential,
    b64EncryptionPublicKey: encryptionKey,
  })
}

export async function fetchDisconnectRequest(): Promise<DisconnectWalletResponse> {
  return await EMBEDDED_WALLET_CLIENT.disconnectWallet({})
}

export async function fetchListAuthenticatorsRequest({
  credential,
}: {
  credential: string
}): Promise<ListAuthenticatorsResponse> {
  return await EMBEDDED_WALLET_CLIENT.listAuthenticators({ credential })
}

export async function fetchRegisterNewAuthenticatorRequest({
  newCredential,
  newAuthenticationType,
  existingCredential,
  existingAuthenticationType,
}: {
  newCredential: string
  newAuthenticationType: AuthenticationTypes
  existingCredential: string
  existingAuthenticationType: AuthenticationTypes
}): Promise<RegisterNewAuthenticatorResponse> {
  return await EMBEDDED_WALLET_CLIENT.registerNewAuthenticator({
    newCredential,
    newAuthenticationType,
    existingCredential,
    existingAuthenticationType,
  })
}

export async function fetchDeleteAuthenticatorRequest({
  credential,
  authenticationType,
  authenticatorId,
  authenticatorType,
}: {
  credential: string
  authenticationType: AuthenticationTypes
  authenticatorId: string
  authenticatorType: string
}): Promise<DeleteAuthenticatorResponse> {
  return await EMBEDDED_WALLET_CLIENT.deleteAuthenticator({
    credential,
    type: authenticationType,
    authenticatorId,
    authenticatorType,
  })
}

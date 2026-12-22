/**
 * Connect JSON 序列化：与 `@uniswap/client-embeddedwallet` 的 `Message.toJson()` 对齐，
 * 保证本地 stub 响应可被前端 Connect client（`requests.ts` + `createConnectTransportWithDefaults`）正确 `fromJson`。
 */
import { Timestamp } from '@bufbuild/protobuf'
import {
  Authenticator,
  AuthenticatorNameType,
  CreateWalletResponse,
  ExportSeedPhraseResponse,
  ListAuthenticatorsResponse,
} from '@uniswap/client-embeddedwallet/dist/uniswap/embeddedwallet/v1/service_pb.js'

export type StubAuthenticatorRecord = {
  id: string
  type: string
  /** Persisted stub store may hold enum name strings; normalized before `Authenticator` construction. */
  providerName?: AuthenticatorNameType | string
  creationTimeIso: string
}

function resolveStubProviderName(raw?: AuthenticatorNameType | string): AuthenticatorNameType {
  if (raw === undefined || raw === null || raw === '' || raw === 'AUTHENTICATOR_NAME_TYPE_UNSPECIFIED') {
    return AuthenticatorNameType.AUTHENTICATOR_NAME_TYPE_UNSPECIFIED
  }
  if (typeof raw === 'number') {
    return raw
  }
  const asEnum = AuthenticatorNameType[raw as keyof typeof AuthenticatorNameType]
  if (typeof asEnum === 'number') {
    return asEnum
  }
  return AuthenticatorNameType.AUTHENTICATOR_NAME_TYPE_UNSPECIFIED
}

function connectJsonBodyFromMessage(message: { toJson(): unknown }): string {
  return JSON.stringify(message.toJson())
}

export function buildListAuthenticatorsConnectBody(records: StubAuthenticatorRecord[]): string {
  const response = new ListAuthenticatorsResponse({
    authenticators: records.map(
      (record) =>
        new Authenticator({
          id: record.id,
          type: record.type,
          providerName: resolveStubProviderName(record.providerName),
          creationTime: Timestamp.fromDate(new Date(record.creationTimeIso)),
        }),
    ),
  })
  return connectJsonBodyFromMessage(response)
}

/** 供单测与集成测试验证 stub JSON 可被 Connect client 解析。 */
export function parseListAuthenticatorsConnectBody(body: string): ListAuthenticatorsResponse {
  return ListAuthenticatorsResponse.fromJson(JSON.parse(body) as Parameters<typeof ListAuthenticatorsResponse.fromJson>[0])
}

export function buildExportSeedPhraseConnectBody(encryptedSeedPhrase: string): string {
  return connectJsonBodyFromMessage(new ExportSeedPhraseResponse({ encryptedSeedPhrase }))
}

export function buildCreateWalletConnectBody(walletAddress: string): string {
  return connectJsonBodyFromMessage(new CreateWalletResponse({ walletAddress }))
}

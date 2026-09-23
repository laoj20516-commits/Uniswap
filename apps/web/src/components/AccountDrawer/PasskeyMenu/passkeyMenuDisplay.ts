import { AuthenticatorNameType } from 'uniswap/src/features/passkey/embeddedWallet'

export enum AuthenticatorProvider {
  Google = 'Chrome',
  Apple = 'iCloud',
  Microsoft = 'Windows',
  Android = 'Android',
  Other = 'Other',
}

/** Plain display fields — protobuf Authenticator carries Message methods unsuitable for React state. */
export type AuthenticatorDisplay = {
  id: string
  type: string
  providerName: AuthenticatorNameType
  creationTime?: Date
  provider: AuthenticatorProvider
  label: string
}

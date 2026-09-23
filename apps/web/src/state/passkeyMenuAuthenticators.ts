import { atom } from 'jotai'
import { type AuthenticatorDisplay } from 'components/AccountDrawer/PasskeyMenu/passkeyMenuDisplay'

/** Passkey rows for {@link PasskeyMenu}; jotai survives StrictMode remount during WebAuthn list fetch. */
export const passkeyMenuAuthenticatorsAtom = atom<AuthenticatorDisplay[]>([])

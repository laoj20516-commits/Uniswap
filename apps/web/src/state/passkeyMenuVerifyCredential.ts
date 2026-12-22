import { atom } from 'jotai'

/** WebAuthn credential from verify step; survives StrictMode remount during add/delete passkey flows. */
export const passkeyMenuVerifyCredentialAtom = atom<string | undefined>(undefined)

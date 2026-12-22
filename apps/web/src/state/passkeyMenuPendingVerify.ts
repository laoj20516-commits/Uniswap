import { Action } from '@uniswap/client-embeddedwallet/dist/uniswap/embeddedwallet/v1/service_pb'
import { atom } from 'jotai'
import { PasskeyMenuModalState } from 'components/AccountDrawer/PasskeyMenu/PasskeyMenuModal'

export type PasskeyMenuPendingVerify = {
  action: Action
  nextModalState:
    | PasskeyMenuModalState.ADD_PASSKEY
    | PasskeyMenuModalState.DELETE_PASSKEY_SPEEDBUMP
}

/** Pending verify ceremony; survives StrictMode remount between modal open and WebAuthn. */
export const passkeyMenuPendingVerifyAtom = atom<PasskeyMenuPendingVerify | undefined>(undefined)

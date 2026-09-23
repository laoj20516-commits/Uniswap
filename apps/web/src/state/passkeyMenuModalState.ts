import { PasskeyMenuModalState } from 'components/AccountDrawer/PasskeyMenu/PasskeyMenuModal'
import { atom } from 'jotai'

/** Sub-modal overlay state for {@link PasskeyMenu}; survives StrictMode remount during WebAuthn. */
export const passkeyMenuModalStateAtom = atom<PasskeyMenuModalState | undefined>(undefined)

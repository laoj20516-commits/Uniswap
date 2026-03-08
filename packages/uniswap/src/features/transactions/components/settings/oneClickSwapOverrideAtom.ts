import { atom } from 'jotai'

/**
 * Jotai atom for the one-click swap override flag (WEB-7763).
 * When true, one-click/batch swap is disabled for this session (e.g. after user rejected batch).
 * Single source of truth; Redux is kept in sync for wallet/selectors via TransactionSettingsContext.
 */
export const oneClickSwapOverrideDisabledAtom = atom<boolean>(false)

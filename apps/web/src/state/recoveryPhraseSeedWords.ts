import { atom } from 'jotai'

/**
 * Decrypted recovery-phrase words for {@link RecoveryPhraseModal}.
 * Survives React StrictMode remount during the ExportSeedPhrase WebAuthn ceremony
 * (same pattern as passkeyMenuAuthenticatorsAtom).
 */
export const recoveryPhraseSeedWordsAtom = atom<string[] | undefined>(undefined)

/** Coalesce concurrent export calls (StrictMode double-effect) onto one WebAuthn ceremony. */
let recoveryPhraseExportInFlight: Promise<string | undefined> | null = null

export function coalesceRecoveryPhraseExport(
  run: () => Promise<string | undefined>,
): Promise<string | undefined> {
  if (!recoveryPhraseExportInFlight) {
    recoveryPhraseExportInFlight = run().finally(() => {
      recoveryPhraseExportInFlight = null
    })
  }
  return recoveryPhraseExportInFlight
}

/** Split / validate BIP-39 style phrases for the Reveal UI (12 or 24 words). */
export function parseRecoveryPhraseWords(phrase: string | undefined): string[] | undefined {
  if (phrase === undefined) {
    return undefined
  }
  const words = phrase
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0)
  if (words.length !== 12 && words.length !== 24) {
    return undefined
  }
  return words
}

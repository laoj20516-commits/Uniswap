import { startAuthentication, startRegistration } from '@simplewebauthn/browser'

/** Serialize WebAuthn ceremonies — concurrent calls abort each other (StrictMode, React Query, E2E). */
let webAuthnCeremonyQueue: Promise<unknown> = Promise.resolve()
let webAuthnCeremonyInProgress = false

/** WebAuthn rpId rejects IP literals; dev must use http://localhost (see apps/web indexEntryPreamble redirect). */
export function isWebAuthnInvalidDevDomainError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  if (error.name !== 'SecurityError') {
    return false
  }
  const msg = error.message.toLowerCase()
  return msg.includes('invalid domain') || msg.includes('127.0.0.1')
}

/** True while `startAuthentication` / `startRegistration` is in flight (drawer must not dismiss on outside click). */
export function isWebAuthnCeremonyInProgress(): boolean {
  return webAuthnCeremonyInProgress
}

function withWebAuthnCeremonyMutex<T>(runCeremony: () => Promise<T>): Promise<T> {
  const runWithFlag = async (): Promise<T> => {
    webAuthnCeremonyInProgress = true
    try {
      return await runCeremony()
    } finally {
      webAuthnCeremonyInProgress = false
    }
  }
  const ceremony = webAuthnCeremonyQueue.then(runWithFlag, runWithFlag)
  webAuthnCeremonyQueue = ceremony.then(
    () => undefined,
    () => undefined,
  )
  return ceremony
}

export async function registerPasskey(_challenge: string): Promise<string> {
  return withWebAuthnCeremonyMutex(async () =>
    JSON.stringify(
      await startRegistration({
        optionsJSON: JSON.parse(_challenge),
      }),
    ),
  )
}

export async function authenticatePasskey(_challenge: string): Promise<string> {
  // an empty challenge signifies the user is sessioned and no authentication is needed
  if (!_challenge.length) {
    return ''
  }
  return withWebAuthnCeremonyMutex(async () =>
    JSON.stringify(
      await startAuthentication({
        optionsJSON: JSON.parse(_challenge),
      }),
    ),
  )
}

// PRF (WebAuthn prf extension) handling for the vault: build the get() extension input and validate the result the
// authenticator returns. The PRF output is the ONLY accepted secret for the passkey KEK and must be exactly 32 bytes
// (no "at least", no silent truncation). There is deliberately no fallback to userHandle, credential id, public key or
// the assertion signature: if PRF is unavailable the caller must fail or switch to offline recovery.
// Platform-neutral (Uint8Array + crypto.getRandomValues, no node:* and no Buffer) because PRF stays in the browser.
// No persistent side effects; it handles the PRF output in memory at runtime; tests use only synthetic secrets.
// No network; nothing logged.
import { b64decodeStrict } from './local-wallet-vault-format.mjs';

export const PRF_BYTES = 32;

export class PrfError extends Error {
  constructor(code, message) { super(message); this.name = 'PrfError'; this.code = code; }
}

/**
 * View a PRF value (ArrayBuffer | TypedArray | DataView | canonical padded base64 string) as a Uint8Array. Anything
 * else, including non-canonical base64, yields an empty array so the exact-length checks reject it.
 */
export function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (typeof value === 'string') return b64decodeStrict(value) ?? new Uint8Array(0);
  return new Uint8Array(0);
}

/**
 * A fresh 32-byte PRF eval input. Generate it BEFORE the WebAuthn ceremony, request PRF on it, then pass the same bytes
 * to createVault, which stores them verbatim as the envelope's `prfInput`.
 */
export const newPrfInput = () => globalThis.crypto.getRandomValues(new Uint8Array(PRF_BYTES));

/**
 * The `extensions` object for navigator.credentials.get(): requests prf.eval.first = prfInput (exactly 32 bytes). The
 * browser returns the PRF output under getClientExtensionResults().prf.results.first.
 */
export function buildPrfGetExtension(prfInput) {
  const bytes = toBytes(prfInput);
  if (bytes.length !== PRF_BYTES) throw new PrfError('BAD_INPUT', `prfInput must be exactly ${PRF_BYTES} bytes`);
  return { prf: { eval: { first: Uint8Array.from(bytes) } } };
}

/**
 * Problems with the PRF portion of getClientExtensionResults(). An empty list means `results.first` is present and
 * exactly 32 bytes. Supporting passkeys is not the same as supporting PRF: this is the check that proves it.
 */
export function prfResultProblems(clientExtensionResults) {
  const prf = clientExtensionResults?.prf;
  if (!prf) return ['authenticator returned no prf extension result (PRF not supported for this credential)'];
  if (prf.enabled === false) return ['prf extension is reported as not enabled'];
  const first = prf?.results?.first;
  if (first == null) return ['prf.results.first is missing'];
  const bytes = toBytes(first);
  if (bytes.length !== PRF_BYTES) return [`prf.results.first is ${bytes.length} bytes, need exactly ${PRF_BYTES}`];
  return [];
}

/**
 * Copy the PRF output into a new exactly-32-byte Uint8Array, or throw. Throwing (not truncating, not returning a weaker
 * secret) is intentional: the vault must never be keyed on userHandle / credential id / public key / signature.
 */
export function prfOutputBytes(clientExtensionResults) {
  const problems = prfResultProblems(clientExtensionResults);
  if (problems.length) throw new PrfError('PRF_UNAVAILABLE', problems[0]);
  return Uint8Array.from(toBytes(clientExtensionResults.prf.results.first));
}

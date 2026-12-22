// Test-only helper (P5 Batch03 B03-01). Detects a Tron hex address (0x41 prefix + 20 bytes = 42 hex chars)
// disclosed as its own token. A 64-hex deviceId is NOT an address: it may contain "41" followed by 40 hex
// digits by chance, so the match must not be a window inside a longer hex run.
const TRON_HEX_ADDRESS = /(?<![0-9a-f])41[0-9a-f]{40}(?![0-9a-f])/gi;

export function findTronHexAddresses(text) {
  return typeof text === 'string' ? text.match(TRON_HEX_ADDRESS) ?? [] : [];
}

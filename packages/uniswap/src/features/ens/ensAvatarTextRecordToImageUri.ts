/**
 * Maps an ENS `avatar` text record to an Image-ready URI **without** off-chain HTTP/IPFS
 * fetches. Following those URIs via global `fetch` (ethers `getAvatar` / viem `isImageUri`) is
 * what left unabortable TCP sockets after ENS queries.
 *
 * `ipfs://` / `ipns://` are rewritten to a public gateway URL; the image pipeline loads later.
 * NFT `eip155:` records need contract + metadata follow-up — return `null` here rather than
 * opening unscoped sockets (AccountIcon falls back to address-based icon).
 */
export function ensAvatarTextRecordToImageUri(record: string | null | undefined): string | null {
  if (record == null) {
    return null
  }
  const trimmed = record.trim()
  if (trimmed.length === 0) {
    return null
  }
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) {
    return trimmed
  }
  if (trimmed.startsWith('ipfs://')) {
    const path = trimmed.slice('ipfs://'.length).replace(/^ipfs\//, '')
    return `https://ipfs.io/ipfs/${path}`
  }
  if (trimmed.startsWith('ipns://')) {
    const path = trimmed.slice('ipns://'.length).replace(/^ipns\//, '')
    return `https://ipfs.io/ipns/${path}`
  }
  if (/^eip155:/i.test(trimmed)) {
    return null
  }
  return null
}

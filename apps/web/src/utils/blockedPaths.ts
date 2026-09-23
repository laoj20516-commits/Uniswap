/**
 * Snapshot meta-driven bloced paths once per `document` when a nonempty list is found.
 * react-helmet-async may remove `meta[property="x:blocked-paths"]` after commit; App reads
 * while the tag is still present. Do **not** cache a permanent `null` — Playwright init
 * scripts / HTML injection may add the meta slightly after the first empty probe.
 * WeakMap keys avoid leaking state across navigations (new Document per full load).
 */
import { isBrowserDomAvailable } from 'utilities/src/environment'
const blockedPathsByDocument = new WeakMap<Document, string[]>()

function readBlockedPathsFromMeta(doc: Document): string[] | null {
  const raw = doc.querySelector('meta[property="x:blocked-paths"]')?.getAttribute('content')
  if (!raw) {
    return null
  }
  const list = raw.split(',').map((s) => s.trim()).filter(Boolean)
  return list.length > 0 ? list : null
}

function snapshotBlockedPathsForDocument(doc: Document): string[] | null {
  const cached = blockedPathsByDocument.get(doc)
  if (cached) {
    return cached
  }
  const list = readBlockedPathsFromMeta(doc)
  if (list) {
    blockedPathsByDocument.set(doc, list)
  }
  return list
}

/**
 * Call once from bootstrap before `createRoot().render` so the snapshot is taken while
 * `meta[property="x:blocked-paths"]` is still in the document (tests inject it in HTML; Helmet may remove it later).
 */
export function primeBlockedPathsSnapshot(): void {
  if (isBrowserDomAvailable()) {
    snapshotBlockedPathsForDocument(document)
  }
}

export function isPathBlocked(pathname: string): boolean {
  if (isBrowserDomAvailable()) {
    const list = snapshotBlockedPathsForDocument(document)
    return list?.includes(pathname) ?? false
  }
  return false
}

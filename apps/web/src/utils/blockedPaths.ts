/**
 * Snapshot meta-driven blocked paths once per `document`. react-helmet-async may remove
 * `meta[property="x:blocked-paths"]` after commit; App reads on first render while the tag
 * is still in the initial HTML. WeakMap keys avoid leaking state across Playwright tests
 * (new full loads get a new Document).
 */
const blockedPathsByDocument = new WeakMap<Document, string[] | null>()

function snapshotBlockedPathsForDocument(doc: Document): string[] | null {
  let list = blockedPathsByDocument.get(doc)
  if (list === undefined) {
    const raw = doc.querySelector('meta[property="x:blocked-paths"]')?.getAttribute('content')
    list = raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : null
    blockedPathsByDocument.set(doc, list)
  }
  return list
}

/**
 * Call once from bootstrap before `createRoot().render` so the snapshot is taken while
 * `meta[property="x:blocked-paths"]` is still in the document (tests inject it in HTML; Helmet may remove it later).
 */
export function primeBlockedPathsSnapshot(): void {
  if (typeof document === 'undefined') {
    return
  }
  snapshotBlockedPathsForDocument(document)
}

export function isPathBlocked(pathname: string): boolean {
  if (typeof document === 'undefined') {
    return false
  }
  const list = snapshotBlockedPathsForDocument(document)
  return list?.includes(pathname) ?? false
}

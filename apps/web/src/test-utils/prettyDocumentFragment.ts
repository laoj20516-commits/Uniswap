import { prettyDOM } from '@testing-library/dom'
import { normalizeTamaguiWebDomSnapshotString } from 'test-utils/tamaguiWebDomSnapshotNormalizer'

/**
 * RTL `asFragment()` returns a `DocumentFragment`, which has no `outerHTML`. Testing Library’s
 * `prettyDOM` expects an `Element` host to pretty-print a subtree.
 *
 * **Highlight / `pretty-format`:** Jest and `pretty-format` use **`highlight: false` by default**
 * so serialized output is plain text. `@testing-library/dom`’s `prettyDOM` forwards options to
 * `pretty-format` (`PrettyDOMOptions` extends `OptionsReceived` in `pretty-dom.d.ts`) but sets
 * `highlight` from `shouldHighlight()`, which is **`true` under Node** so `logDOM` / debug output is
 * colorized in terminals. For **machine-readable** strings (snapshots, normalizers), the supported
 * contract is to pass **`highlight: false` in the third argument**—restoring `pretty-format`’s
 * default semantics, aligned with serializers such as `touchableAreaSnapshotSerializer.cjs` (which
 * calls `format` without enabling highlight).
 *
 * Jest snapshot normalization for Tamagui / RN Web strings is registered via
 * `config/jest-presets/jest/registerWebSnapshotSerializers.cjs` (`touchableAreaSnapshotSerializer`,
 * `tamaguiWebDomSnapshotSerializer`). This module bridges **fragment → pretty string** and optionally
 * applies the same normalization as `tamaguiWebDomSnapshotSerializer.cjs` (see
 * `tamaguiWebDomSnapshotNormalizer.cjs`) so explicit `prettyDOM` snapshots stay stable without
 * duplicating regex in each test file.
 */

/**
 * Deep-clone `fragment`’s children into a detached `div` so callers can serialize without moving
 * nodes out of the live RTL tree.
 */
export function cloneDocumentFragmentForPrettyDOM(fragment: DocumentFragment | null): HTMLDivElement | null {
  if (!fragment) {
    return null
  }
  const host = document.createElement('div')
  for (const child of Array.from(fragment.childNodes)) {
    host.appendChild(child.cloneNode(true))
  }
  return host
}

/**
 * @returns `prettyDOM` output for the fragment subtree, or `''` when empty / unsupported.
 * Uses `highlight: false` so output matches **pretty-format’s default** (plain text), not the
 * terminal-oriented default inside `prettyDOM` under Node.
 */
export function prettyDocumentFragment(
  fragment: DocumentFragment | null,
  maxLength: number = Number.POSITIVE_INFINITY,
): string {
  const host = cloneDocumentFragmentForPrettyDOM(fragment)
  if (!host) {
    return ''
  }
  const raw = prettyDOM(host, maxLength, { highlight: false })
  if (raw === false || raw === undefined) {
    return ''
  }
  return raw
}

/**
 * `prettyDocumentFragment` + `normalizeTamaguiWebDomSnapshotString` (shared with Jest serializer).
 */
export function prettyTamaguiWebDocumentFragment(
  fragment: DocumentFragment | null,
  maxLength: number = Number.POSITIVE_INFINITY,
): string {
  return normalizeTamaguiWebDomSnapshotString(prettyDocumentFragment(fragment, maxLength))
}

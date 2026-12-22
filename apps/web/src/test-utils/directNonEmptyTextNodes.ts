/**
 * Direct child TEXT_NODEs with non-whitespace content.
 * Tamagui `Flex` / `View` must not have these (runtime: "Unexpected text node: …").
 */
export function directNonEmptyTextNodes(parent: HTMLElement): Text[] {
  return Array.from(parent.childNodes).filter(
    (n): n is Text => n.nodeType === Node.TEXT_NODE && Boolean(n.textContent?.trim()),
  )
}

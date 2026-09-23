import { POPUP_MAX_WIDTH } from 'components/Popups/constants'

/** Tamagui often applies maxWidth via generated class names, not inline style. */
export function expectPopupShellMaxWidth(root: HTMLElement): void {
  const needle = String(POPUP_MAX_WIDTH)
  const elements = [root, ...Array.from(root.querySelectorAll('*'))] as HTMLElement[]
  const matched = elements.some((el) => {
    const inline = [el.style.maxWidth, el.style.width].join(' ')
    if (inline.includes(needle)) {
      return true
    }
    return el.className.toString().includes(needle)
  })
  expect(matched).toBe(true)
}

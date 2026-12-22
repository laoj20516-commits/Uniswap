import { prettyDocumentFragment, prettyTamaguiWebDocumentFragment } from './prettyDocumentFragment'

describe('prettyDocumentFragment', () => {
  it('should return empty string for null fragment', () => {
    expect(prettyDocumentFragment(null)).toBe('')
  })

  it('should pretty-print cloned fragment children without detaching originals', () => {
    const live = document.createElement('span')
    live.setAttribute('data-testid', 'live')
    live.textContent = 'x'
    const frag = document.createDocumentFragment()
    frag.appendChild(live)

    const out = prettyDocumentFragment(frag)
    expect(out).toContain('data-testid="live"')
    expect(frag.contains(live)).toBe(true)
  })

  it('should support multiple top-level nodes', () => {
    const frag = document.createDocumentFragment()
    const a = document.createElement('span')
    a.textContent = 'a'
    const b = document.createElement('span')
    b.textContent = 'b'
    frag.appendChild(a)
    frag.appendChild(b)
    const out = prettyDocumentFragment(frag)
    expect(out).toMatch(/>\s*a\s*</)
    expect(out).toMatch(/>\s*b\s*</)
  })
})

describe('prettyTamaguiWebDocumentFragment', () => {
  it('should apply Tamagui Web snapshot normalizer to pretty output', () => {
    const frag = document.createDocumentFragment()
    const h2 = document.createElement('h2')
    h2.setAttribute('id', 'title-:rabc:')
    h2.setAttribute('role', 'heading')
    h2.setAttribute('class', '_display-flex is_DialogTitle')
    frag.appendChild(h2)

    const out = prettyTamaguiWebDocumentFragment(frag)
    expect(out).toContain('id="[react-use-id]"')
    expect(out).not.toMatch(/:rabc:/)
  })
})

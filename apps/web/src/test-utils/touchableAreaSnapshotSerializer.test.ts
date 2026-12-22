import type { Config, NewPlugin, Printer, Refs } from 'pretty-format/build/types'
import {
  normalizeTouchableAreaSnapshotString,
  touchableAreaSnapshotSerializer,
} from './touchableAreaSnapshotSerializer'

/** `NewPlugin.serialize` 签名所需的 `Config`（字段与 `pretty-format` 运行时传入对象一致）。 */
const STUB_PRETTY_FORMAT_CONFIG: Config = {
  callToJSON: false,
  compareKeys: undefined,
  colors: {
    comment: { close: '', open: '' },
    content: { close: '', open: '' },
    prop: { close: '', open: '' },
    tag: { close: '', open: '' },
    value: { close: '', open: '' },
  },
  escapeRegex: false,
  escapeString: false,
  indent: '  ',
  maxDepth: Infinity,
  min: false,
  plugins: [],
  printBasicPrototype: false,
  printFunctionName: false,
  spacingInner: ' ',
  spacingOuter: '\n',
}

const noopPrinter: Printer = () => ''

const emptyRefs: Refs = []

function serializeForTest(val: unknown): string {
  const plugin: NewPlugin = touchableAreaSnapshotSerializer
  return plugin.serialize(val, STUB_PRETTY_FORMAT_CONFIG, '', 0, emptyRefs, noopPrinter)
}

describe('normalizeTouchableAreaSnapshotString (MOB-2826)', () => {
  it('should strip transform and will-change from TouchableArea div style regardless of attribute order', () => {
    const input = `<DocumentFragment>
<div
  style="display: flex; transform: matrix(1, 0, 0, 1, 0.0001, 0); opacity: 1;"
  class=" is_TouchableArea  t_group_true"
  role="button"
>
</div>
</DocumentFragment>`
    const out = normalizeTouchableAreaSnapshotString(input)
    expect(out).not.toMatch(/transform:/)
    expect(out).not.toMatch(/will-change:/)
    expect(out).toContain('display: flex')
    expect(out).toContain('opacity: 1')
    expect(out).toContain('is_TouchableArea')
  })

  it('should not mutate divs without is_TouchableArea', () => {
    const input = `<div style="transform: translateX(10px);">x</div>`
    expect(normalizeTouchableAreaSnapshotString(input)).toBe(input)
  })
})

describe('touchableAreaSnapshotSerializer', () => {
  it('should only claim string snapshots that include TouchableArea and style', () => {
    expect(touchableAreaSnapshotSerializer.test('<div class="is_TouchableArea" style="a"></div>')).toBe(true)
    expect(touchableAreaSnapshotSerializer.test('plain')).toBe(false)
    expect(touchableAreaSnapshotSerializer.test('<div class="is_TouchableArea"></div>')).toBe(false)
  })

  it('should serialize normalized string (pretty-format NewPlugin.serialize)', () => {
    const raw = `<div\n  class=" is_TouchableArea  t_group_true"\n  style="opacity: 1; transform: scale(0.99);"\n>`
    expect(serializeForTest(raw)).not.toMatch(/transform:/)
  })

  it('should format DocumentFragment and strip transform (RTL asFragment)', () => {
    const el = document.createElement('div')
    el.setAttribute('class', ' is_TouchableArea  t_group_true')
    el.setAttribute('role', 'button')
    el.setAttribute('style', 'display: flex; transform: matrix(1,0,0,1,0,0); opacity: 1;')
    const frag = document.createDocumentFragment()
    frag.appendChild(el)
    expect(touchableAreaSnapshotSerializer.test(frag)).toBe(true)
    expect(serializeForTest(frag)).not.toMatch(/transform:/)
    expect(serializeForTest(frag)).toContain('is_TouchableArea')
  })
})

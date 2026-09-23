import {
  buildReactNativeSvgImportBlock,
  collectSvgImportSpecifiers,
} from 'ui/src/scripts/componentize-icons.imports'

describe('componentize-icons production import contract', () => {
  it('should always include Svg and only used primitives (path-only icon)', () => {
    expect(collectSvgImportSpecifiers(['svg', 'path', 'path'])).toEqual(['Svg', 'Path'])
  })

  it('should map circle/text to aliased react-native-svg imports', () => {
    expect(collectSvgImportSpecifiers(['svg', 'circle', 'text'])).toEqual([
      'Svg',
      'Text as _Text',
      'Circle as _Circle',
    ])
  })

  it('should ignore unknown tags without inventing imports', () => {
    expect(collectSvgImportSpecifiers(['svg', 'foreignObject', 'path'])).toEqual(['Svg', 'Path'])
  })

  it('should format a single-symbol import on one line like checked-in icons', () => {
    expect(buildReactNativeSvgImportBlock(['Svg'])).toBe("import { Svg } from 'react-native-svg'")
  })

  it('should format multi-symbol imports as a block', () => {
    expect(buildReactNativeSvgImportBlock(['Svg', 'Path'])).toBe(
      "import {\n  Svg,\n  Path,\n} from 'react-native-svg'",
    )
  })
})

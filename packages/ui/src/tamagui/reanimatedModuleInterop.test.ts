import type { ComponentType } from 'react'
import type { ScrollViewProps } from 'react-native'
import ReanimatedDefault, * as ReanimatedNamespace from 'react-native-reanimated'
import {
  getReanimatedScrollViewComponent,
  resolveReanimatedModule,
  type ReanimatedModuleWithOptionalDefault,
} from 'ui/src/tamagui/reanimatedModuleInterop'

type ReanimatedScrollHost = {
  ScrollView?: ComponentType<ScrollViewProps>
}

describe('reanimatedModuleInterop (jest preset shim parity)', () => {
  it('should resolve named-export namespace from moduleNameMapper shim', () => {
    const core = resolveReanimatedModule<ReanimatedScrollHost>(ReanimatedNamespace)
    expect(core.ScrollView).toBeDefined()
    expect(typeof core.ScrollView).toBe('function')
  })

  it('should resolve default import and expose ScrollView', () => {
    const core = resolveReanimatedModule<ReanimatedScrollHost>(ReanimatedDefault)
    expect(core.ScrollView).toBeDefined()
  })

  it('should unwrap nested default when webpack double-wraps the module', () => {
    const inner = {
      ScrollView: resolveReanimatedModule<ReanimatedScrollHost>(ReanimatedNamespace).ScrollView,
    }
    const wrapped: ReanimatedModuleWithOptionalDefault<ReanimatedScrollHost> = { default: inner }
    const core = resolveReanimatedModule<ReanimatedScrollHost>(wrapped)
    expect(core).toBe(inner)
  })

  it('should return a definite ScrollView component via getReanimatedScrollViewComponent', () => {
    const ScrollView = getReanimatedScrollViewComponent(ReanimatedNamespace)
    expect(typeof ScrollView).toBe('function')
    expect(ScrollView).toBe(
      resolveReanimatedModule<ReanimatedScrollHost>(ReanimatedNamespace).ScrollView,
    )
  })

  it('should throw when ScrollView is missing after resolve', () => {
    expect(() =>
      getReanimatedScrollViewComponent({} as { ScrollView?: ComponentType<ScrollViewProps> }),
    ).toThrow(/must expose ScrollView/)
  })
})

import type { AdaptiveWebModalProps } from 'ui'
import {
  MODAL_DEFAULT_ALIGNMENT,
  MODAL_LAYOUT_ALIGNMENTS,
  resolveNativeModalAlignment,
} from 'uniswap/src/components/modals/modalAlignmentConstants'
import type { ModalLayoutAlignment } from 'uniswap/src/components/modals/modalTypes'

type UiAlignment = NonNullable<AdaptiveWebModalProps['alignment']>

describe('modalAlignmentConstants (MOB-2526)', () => {
  it('should expose the same literals as AdaptiveWebModal alignment', () => {
    const uiValues: UiAlignment[] = [...MODAL_LAYOUT_ALIGNMENTS]
    expect(uiValues).toEqual(['center', 'top'])
    expect(MODAL_DEFAULT_ALIGNMENT).toBe('center')
  })

  it('should round-trip ModalLayoutAlignment with AdaptiveWebModal', () => {
    const toModal = (value: UiAlignment): ModalLayoutAlignment => value
    const toUi = (value: ModalLayoutAlignment): UiAlignment => value

    for (const literal of MODAL_LAYOUT_ALIGNMENTS) {
      expect(toModal(literal)).toBe(literal)
      expect(toUi(literal)).toBe(literal)
    }
  })

  it('should default native parity resolver to center when alignment is omitted', () => {
    expect(resolveNativeModalAlignment(undefined)).toBe('center')
    expect(resolveNativeModalAlignment('top')).toBe('top')
  })
})

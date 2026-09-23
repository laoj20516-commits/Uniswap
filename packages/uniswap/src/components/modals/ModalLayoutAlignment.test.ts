import type { AdaptiveWebModalProps } from 'ui'
import type { ModalLayoutAlignment } from 'uniswap/src/components/modals/modalTypes'

type UiAlignment = NonNullable<AdaptiveWebModalProps['alignment']>

/** Compile-time parity between `ModalLayoutAlignment` and `AdaptiveWebModal` (MOB-2526). */
function uiToModal(value: UiAlignment): ModalLayoutAlignment {
  return value
}

function modalToUi(value: ModalLayoutAlignment): UiAlignment {
  return value
}

describe('ModalLayoutAlignment (MOB-2526)', () => {
  it('should round-trip literals with AdaptiveWebModal alignment', () => {
    expect(uiToModal('center')).toBe('center')
    expect(uiToModal('top')).toBe('top')
    expect(modalToUi('center')).toBe('center')
    expect(modalToUi('top')).toBe('top')
  })
})

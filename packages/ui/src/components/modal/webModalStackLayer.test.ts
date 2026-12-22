import {
  getStackedModalZIndexes,
  MODAL_STACK_Z_INDEX_STEP,
  resetWebModalStackLayerForTests,
} from 'ui/src/components/modal/webModalStackLayer'
import { zIndexes } from 'ui/src/theme'

describe('webModalStackLayer', () => {
  beforeEach(() => {
    resetWebModalStackLayerForTests()
  })

  it('should return default z-indexes when stack depth is zero', () => {
    expect(getStackedModalZIndexes(0)).toEqual({
      contentZIndex: zIndexes.modal,
      backdropZIndex: zIndexes.modalBackdrop,
    })
  })

  it('should step content and backdrop z-index for nested modals', () => {
    expect(getStackedModalZIndexes(1)).toEqual({
      contentZIndex: zIndexes.modal,
      backdropZIndex: zIndexes.modal - MODAL_STACK_Z_INDEX_STEP,
    })
    expect(getStackedModalZIndexes(2)).toEqual({
      contentZIndex: zIndexes.modal + MODAL_STACK_Z_INDEX_STEP,
      backdropZIndex: zIndexes.modal,
    })
    expect(getStackedModalZIndexes(3).contentZIndex).toBe(
      zIndexes.modal + 2 * MODAL_STACK_Z_INDEX_STEP,
    )
  })
})

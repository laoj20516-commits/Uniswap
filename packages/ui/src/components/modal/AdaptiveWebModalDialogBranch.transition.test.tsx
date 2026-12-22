/**
 * @jest-environment jsdom
 */
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'

const mockDialogContent = jest.fn(({ children }: { children?: ReactNode }) => <div>{children}</div>)

jest.mock('tamagui', () => {
  const React = require('react')
  return {
    Dialog: {
      Content: (props: { children?: ReactNode }) => mockDialogContent(props),
    },
  }
})

jest.mock('ui/src/components/layout', () => ({
  Flex: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))

jest.mock('ui/src/theme', () => ({
  zIndexes: {
    modal: 100,
  },
}))

import { AdaptiveWebModalDialogBranch } from 'ui/src/components/modal/AdaptiveWebModalDialogBranch'

describe('AdaptiveWebModalDialogBranch transition wiring', () => {
  const baseProps = {
    backgroundColor: '$surface1' as const,
    filteredRest: {},
    gap: '$spacing4' as const,
    isOpen: false,
    isTopAligned: false,
    p: '$spacing16' as const,
    px: undefined,
    py: undefined,
    scrollbarStyles: {},
    shadowProps: {},
    style: undefined,
  }

  beforeEach(() => {
    mockDialogContent.mockClear()
  })

  it('should pass onContentTransitionEnd to Dialog.Content in bottomAttachment branch', () => {
    const onContentTransitionEnd = jest.fn()

    render(
      <AdaptiveWebModalDialogBranch
        {...baseProps}
        bottomAttachment={<div>attachment</div>}
        onContentTransitionEnd={onContentTransitionEnd}
      >
        <div>content</div>
      </AdaptiveWebModalDialogBranch>,
    )

    expect(mockDialogContent).toHaveBeenCalled()
    expect(mockDialogContent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        onTransitionEnd: onContentTransitionEnd,
      }),
    )
  })

  it('should pass onContentTransitionEnd to Dialog.Content in default branch', () => {
    const onContentTransitionEnd = jest.fn()

    render(
      <AdaptiveWebModalDialogBranch
        {...baseProps}
        bottomAttachment={undefined}
        onContentTransitionEnd={onContentTransitionEnd}
      >
        <div>content</div>
      </AdaptiveWebModalDialogBranch>,
    )

    expect(mockDialogContent).toHaveBeenCalled()
    expect(mockDialogContent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        onTransitionEnd: onContentTransitionEnd,
      }),
    )
  })
})

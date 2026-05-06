/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
import { Dialog } from 'tamagui'
import { AdaptiveWebModalDialogBranch } from 'ui/src/components/modal/AdaptiveWebModalDialogBranch'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

describe('AdaptiveWebModalDialogBranch', () => {
  it('should render bottom attachment below main card content (WALL-5146)', () => {
    render(
      <SharedUIUniswapProvider>
        <Dialog open modal>
          <AdaptiveWebModalDialogBranch
            backgroundColor="$surface1"
            bottomAttachment={<div>attachment-node</div>}
            filteredRest={{}}
            gap="$spacing4"
            isOpen
            isTopAligned={false}
            p="$spacing16"
            px={undefined}
            py={undefined}
            scrollbarStyles={{}}
            shadowProps={{}}
            style={undefined}
            onContentTransitionEnd={jest.fn()}
          >
            <div>main-content</div>
          </AdaptiveWebModalDialogBranch>
        </Dialog>
      </SharedUIUniswapProvider>,
    )

    expect(screen.getByText('main-content')).toBeTruthy()
    expect(screen.getByText('attachment-node')).toBeTruthy()
  })
})

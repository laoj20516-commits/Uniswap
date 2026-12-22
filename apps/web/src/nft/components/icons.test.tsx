import { BackArrowIcon } from 'nft/components/iconExports'
import { fireEvent, screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('nft custom svg icons', () => {
  it('maps onPress to onClick and strips onResponder* props', async () => {
    const onPress = jest.fn()
    const onResponderTerminate = jest.fn()

    await renderAndFlush(
      <BackArrowIcon
        data-testid="nft-back-arrow-icon"
        onPress={onPress}
        onResponderTerminate={onResponderTerminate}
        onStartShouldSetResponder={() => true}
      />,
    )

    const svg = screen.getByTestId('nft-back-arrow-icon')
    fireEvent.click(svg)

    expect(onPress).toHaveBeenCalledTimes(1)
    expect(svg).not.toHaveAttribute('onResponderTerminate')
    expect(svg).not.toHaveAttribute('onStartShouldSetResponder')
    expect(svg.outerHTML).not.toContain('onResponderTerminate')
    expect(svg.outerHTML).not.toContain('onStartShouldSetResponder')
  })
})

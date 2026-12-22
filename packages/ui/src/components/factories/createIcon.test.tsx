import { render } from '@testing-library/react-native'
import { Path, Svg } from 'react-native-svg'
import { createIcon } from 'ui/src/components/factories/createIcon'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

describe('createIcon', () => {
  it('should render getIcon output and set displayName on generated icons', () => {
    const [Icon, AnimatedIcon] = createIcon({
      name: 'TestGlyph',
      getIcon: () => (
        <Svg testID="svg-root">
          <Path testID="glyph-path" d="M0 0" />
        </Svg>
      ),
    })

    expect(Icon.displayName).toBe('TestGlyph')
    expect(AnimatedIcon.displayName).toBe('AnimatedTestGlyph')

    const tree = render(
      <SharedUIUniswapProvider>
        <Icon />
      </SharedUIUniswapProvider>,
    )

    expect(tree.getByTestId('svg-root')).toBeTruthy()
    expect(tree.getByTestId('glyph-path')).toBeTruthy()
  })
})

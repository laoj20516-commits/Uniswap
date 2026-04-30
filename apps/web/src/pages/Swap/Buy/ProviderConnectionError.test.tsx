import { ProviderConnectionError } from 'pages/Swap/Buy/ProviderConnectionError'
import { mockServiceProvider } from 'pages/Swap/Buy/test/constants'
import { fireEvent, screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('ProviderConnectionError', () => {
  it('should render the component and call callbacks', async () => {
    const onBack = jest.fn()
    const closeModal = jest.fn()

    const { container } = await renderAndFlush(
      <ProviderConnectionError
        onBack={onBack}
        closeModal={closeModal}
        selectedServiceProvider={mockServiceProvider}
      />,
    )

    expect(container.firstChild).toMatchSnapshot()

    fireEvent.click(screen.getByTestId('ConnectingViewWrapper-close'))
    expect(closeModal).toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('ConnectingViewWrapper-back'))
    expect(onBack).toHaveBeenCalled()

    screen.getByText('Something went wrong connecting with Test Provider.')
  })
})

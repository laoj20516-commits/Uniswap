import Expand from 'components/Expand'
import { fireEvent, screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import noop from 'utilities/src/react/noop'

describe('Expand', () => {
  it('does not render children when closed', async () => {
    await renderAndFlush(
      <Expand
        header={<span>Header</span>}
        isOpen={false}
        onToggle={noop}
        button={<span>Button</span>}
      >
        Body
      </Expand>,
    )
    const bodyElement = screen.getByText('Body')
    expect(bodyElement).toBeInTheDocument()
    expect(bodyElement.parentElement?.offsetHeight).toBe(0)
  })

  it('renders children when open', async () => {
    await renderAndFlush(
      <Expand
        header={<span>Header</span>}
        isOpen={true}
        onToggle={noop}
        button={<span>Button</span>}
      >
        Body
      </Expand>,
    )
    expect(screen.queryByText('Body')).not.toBeNull()
  })

  it('calls `onToggle` when button is pressed', async () => {
    const onToggle = jest.fn()
    await renderAndFlush(
      <Expand
        header={<span>Header</span>}
        isOpen={false}
        onToggle={onToggle}
        button={<span>Button</span>}
      >
        Body
      </Expand>,
    )

    const button = screen.getByText('Button')

    fireEvent.click(button)
    expect(onToggle).toHaveBeenCalled()
  })
})

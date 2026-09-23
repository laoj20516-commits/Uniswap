import Popover from 'components/Popover'
import { renderInterfaceUI, screen } from 'test-utils/renderInterfaceUI'

jest.mock('lib/hooks/useInterval', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.mock('@reach/portal', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="popover-portal">{children}</div>
  ),
}))

jest.mock('react-popper', () => ({
  usePopper: () => ({
    styles: { popper: { position: 'fixed' }, arrow: {} },
    attributes: { popper: { 'data-popper-placement': 'top' }, arrow: {} },
    update: jest.fn(),
  }),
}))

describe('Popover', () => {
  it('should render only inline content when showInline is true', () => {
    renderInterfaceUI(
      <Popover show showInline content={<span data-testid="popover-inline-content">Tip</span>}>
        <button type="button">Anchor</button>
      </Popover>,
    )

    expect(screen.getByTestId('popover-inline-content')).toBeInTheDocument()
    expect(screen.queryByTestId('popover-portal')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Anchor' })).not.toBeInTheDocument()
  })

  it('should render anchor children and portaled content when show is true', () => {
    renderInterfaceUI(
      <Popover show content={<span data-testid="popover-content">Tooltip body</span>}>
        <span data-testid="popover-anchor">Hover me</span>
      </Popover>,
    )

    expect(screen.getByTestId('popover-anchor')).toBeInTheDocument()
    expect(screen.getByTestId('popover-portal')).toBeInTheDocument()
    expect(screen.getByTestId('popover-content')).toBeInTheDocument()
  })

  it('should keep portaled content mounted when show is false', () => {
    renderInterfaceUI(
      <Popover show={false} content={<span data-testid="popover-content">Hidden tip</span>}>
        <span>Anchor</span>
      </Popover>,
    )

    expect(screen.getByTestId('popover-portal')).toBeInTheDocument()
    expect(screen.getByTestId('popover-content')).toBeInTheDocument()
  })

  it('should omit arrow element when hideArrow is true', () => {
    const { container } = renderInterfaceUI(
      <Popover show hideArrow content={<span>Body</span>}>
        <span>Anchor</span>
      </Popover>,
    )

    expect(container.querySelector('.arrow-top, .arrow-bottom, .arrow-left, .arrow-right')).toBeNull()
  })
})

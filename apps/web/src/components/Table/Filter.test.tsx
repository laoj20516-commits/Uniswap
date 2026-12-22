import { Filter } from 'components/Table/Filter'
import { fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useCallback, useRef, useState } from 'react'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

type TestFilter = 'alpha' | 'beta' | 'gamma'

function FilterHarness({
  initialOpen = true,
  initialActive = [] as TestFilter[],
  allFilters = ['alpha', 'beta', 'gamma'] as TestFilter[],
  onSetFilters,
  onToggleModal,
}: {
  initialOpen?: boolean
  initialActive?: TestFilter[]
  allFilters?: TestFilter[]
  onSetFilters?: (next: TestFilter[]) => void
  onToggleModal?: () => void
}) {
  const anchorRef = useRef<HTMLButtonElement>(null)
  const [isOpen, setIsOpen] = useState(initialOpen)
  const [activeFilter, setActiveFilter] = useState<TestFilter[]>(initialActive)

  const setFilters = useCallback(
    (next: TestFilter[]) => {
      onSetFilters?.(next)
      setActiveFilter(next)
    },
    [onSetFilters],
  )

  const toggleFilterModal = useCallback(() => {
    onToggleModal?.()
    setIsOpen(false)
  }, [onToggleModal])

  return (
    <div>
      <button type="button" ref={anchorRef} data-testid="filter-anchor">
        Anchor
      </button>
      <Filter<TestFilter>
        allFilters={allFilters}
        activeFilter={activeFilter}
        setFilters={setFilters}
        isOpen={isOpen}
        toggleFilterModal={toggleFilterModal}
        anchorRef={anchorRef}
      />
    </div>
  )
}

describe('Filter', () => {
  it('renders nothing from the filter dropdown when isOpen is false', async () => {
    await renderAndFlush(
      <FilterHarness initialOpen={false} allFilters={['alpha', 'beta'] as TestFilter[]} />,
    )
    expect(screen.queryByText('alpha')).not.toBeInTheDocument()
    expect(screen.queryByText('beta')).not.toBeInTheDocument()
  })

  it('renders all filter options in a portal when open and anchor is mounted', async () => {
    await renderAndFlush(
      <FilterHarness initialOpen initialActive={[]} allFilters={['alpha', 'beta', 'gamma']} />,
    )
    expect(screen.getByTestId('filter-anchor')).toBeInTheDocument()
    expect(screen.getByText('alpha')).toBeInTheDocument()
    expect(screen.getByText('beta')).toBeInTheDocument()
    expect(screen.getByText('gamma')).toBeInTheDocument()
  })

  it('toggles an active filter when a row is activated', async () => {
    const user = userEvent.setup()
    await renderAndFlush(<FilterHarness initialOpen initialActive={[]} />)

    await user.click(screen.getByText('alpha'))
    const checkboxes = screen.getAllByRole('checkbox')
    const alphaRowCheckbox = checkboxes[0]
    expect(alphaRowCheckbox).toBeChecked()

    await user.click(screen.getByText('alpha'))
    expect(alphaRowCheckbox).not.toBeChecked()
  })

  it('passes the next selection to setFilters when adding a filter', async () => {
    const user = userEvent.setup()
    const onSetFilters = jest.fn()
    await renderAndFlush(
      <FilterHarness initialOpen initialActive={[]} onSetFilters={onSetFilters} />,
    )

    await user.click(screen.getByText('beta'))
    expect(onSetFilters).toHaveBeenCalledWith(['beta'])
  })

  it('calls toggleFilterModal when clicking outside the dropdown (real useOnClickOutside path)', async () => {
    const onToggleModal = jest.fn()
    await renderAndFlush(<FilterHarness initialOpen onToggleModal={onToggleModal} />)

    expect(screen.getByText('alpha')).toBeInTheDocument()
    // useOnClickOutside listens for `mousedown` on `document`
    fireEvent.mouseDown(document.body, { clientX: 0, clientY: 0 })
    expect(onToggleModal).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('alpha')).not.toBeInTheDocument()
  })

  it('positions dropdown using anchor rect + offset + scrollY on desktop, or mobile sheet layout when md', async () => {
    const original = HTMLElement.prototype.getBoundingClientRect
    const anchorSpy = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('data-testid') === 'filter-anchor') {
        return {
          x: 10,
          y: 20,
          width: 100,
          height: 32,
          top: 20,
          left: 10,
          right: 110,
          bottom: 52,
          toJSON: () => ({}),
        } as DOMRect
      }
      return original.call(this)
    })

    try {
      await renderAndFlush(<FilterHarness initialOpen initialActive={[]} />)
      expect(screen.getByText('alpha')).toBeInTheDocument()
      const html = document.body.innerHTML
      const desktopTop = html.includes('62px') || html.includes('top:62') || html.includes('top: 62')
      const mobileSheet = html.includes('unset')
      expect(desktopTop || mobileSheet).toBe(true)
    } finally {
      anchorSpy.mockRestore()
    }
  })
})

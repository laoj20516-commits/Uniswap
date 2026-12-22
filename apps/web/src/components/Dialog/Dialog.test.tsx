import '@testing-library/jest-dom'
import { Dialog, DialogButtonType } from 'components/Dialog/Dialog'
import { fireEvent, screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { Gap } from 'theme'

const mockIcon = <>Mock Icon</>
const mockTitle = <>Mock Title</>
const mockDescription = <>Mock Description</>
const mockBody = <>Mock Body</>

const mockOnCancel = jest.fn()
const mockLeftClick = jest.fn()
const mockRightClick = jest.fn()

const mockButtonsConfig = {
  left: {
    title: <>Left Button</>,
    onClick: mockLeftClick,
  },
  right: {
    title: <>Right Button</>,
    onClick: mockRightClick,
  },
  gap: 'md' as Gap,
}

describe('<Dialog />', () => {
  it('renders the Dialog component correctly', async () => {
    await renderAndFlush(
      <Dialog
        isVisible={true}
        icon={mockIcon}
        title={mockTitle}
        description={mockDescription}
        body={mockBody}
        onCancel={mockOnCancel}
        buttonsConfig={mockButtonsConfig}
      />,
    )

    expect(document.body).toMatchSnapshot()

    expect(screen.getByText('Mock Icon')).toBeInTheDocument()
    expect(screen.getByText('Mock Title')).toBeInTheDocument()
    expect(screen.getByText('Mock Description')).toBeInTheDocument()
    expect(screen.getByText('Mock Body')).toBeInTheDocument()
    expect(screen.getByText('Left Button')).toBeInTheDocument()
    expect(screen.getByText('Right Button')).toBeInTheDocument()
  })

  it('handles cancel button click', async () => {
    await renderAndFlush(
      <Dialog
        isVisible={true}
        icon={mockIcon}
        title={mockTitle}
        description={mockDescription}
        body={mockBody}
        onCancel={mockOnCancel}
        buttonsConfig={mockButtonsConfig}
      />,
    )

    fireEvent.click(screen.getByTestId('Dialog-closeButton'))
    expect(mockOnCancel).toHaveBeenCalled()
  })

  it('handles left button click', async () => {
    await renderAndFlush(
      <Dialog
        isVisible={true}
        icon={mockIcon}
        title={mockTitle}
        description={mockDescription}
        body={mockBody}
        onCancel={mockOnCancel}
        buttonsConfig={mockButtonsConfig}
      />,
    )

    fireEvent.click(screen.getByText('Left Button'))
    expect(mockLeftClick).toHaveBeenCalled()
  })

  it('handles right button click', async () => {
    await renderAndFlush(
      <Dialog
        isVisible={true}
        icon={mockIcon}
        title={mockTitle}
        description={mockDescription}
        body={mockBody}
        onCancel={mockOnCancel}
        buttonsConfig={mockButtonsConfig}
      />,
    )

    fireEvent.click(screen.getByText('Right Button'))
    expect(mockRightClick).toHaveBeenCalled()
  })

  it('renders no buttons if not provided', async () => {
    await renderAndFlush(
      <Dialog
        isVisible={true}
        buttonsConfig={{}}
        icon={mockIcon}
        title={mockTitle}
        description={mockDescription}
        body={mockBody}
        onCancel={mockOnCancel}
      />,
    )
    expect(screen.queryByText('Left Button')).not.toBeInTheDocument()
    expect(screen.queryByText('Right Button')).not.toBeInTheDocument()
  })

  it('renders different button types', async () => {
    await renderAndFlush(
      <Dialog
        isVisible={true}
        buttonsConfig={{
          left: {
            ...mockButtonsConfig.left,
            disabled: true,
          },
          right: {
            ...mockButtonsConfig.right,
            type: DialogButtonType.Error,
          },
        }}
        icon={mockIcon}
        title={mockTitle}
        description={mockDescription}
        body={mockBody}
        onCancel={mockOnCancel}
      />,
    )

    expect(document.body).toMatchSnapshot()

    expect(screen.queryByText('Left Button')).toBeInTheDocument()
    expect(screen.queryByText('Right Button')).toBeInTheDocument()
  })
})

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PoolOutOfSyncError } from 'pages/Pool/Positions/create/PoolOutOfSyncError'

const refetchPoolData = jest.fn()

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

jest.mock('components/ErrorCallout', () => ({
  ErrorCallout: ({
    onPress,
    action,
  }: {
    onPress?: () => void
    action?: string
  }) => (
    <button type="button" onClick={onPress}>
      {action}
    </button>
  ),
}))

jest.mock('pages/Pool/Positions/create/CreatePositionContext', () => ({
  useCreatePositionContext: () => ({
    derivedPositionInfo: {
      isPoolOutOfSync: true,
      refetchPoolData,
    },
  }),
}))

describe('PoolOutOfSyncError', () => {
  beforeEach(() => {
    refetchPoolData.mockClear()
  })

  it('should call refetchPoolData when refresh prices is pressed', async () => {
    const user = userEvent.setup()
    render(<PoolOutOfSyncError />)

    await user.click(screen.getByRole('button', { name: 'pool.refresh.prices' }))

    expect(refetchPoolData).toHaveBeenCalledTimes(1)
  })
})

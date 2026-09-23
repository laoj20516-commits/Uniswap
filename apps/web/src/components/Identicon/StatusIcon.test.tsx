import StatusIcon from 'components/Identicon/StatusIcon'
import { useAccount } from 'hooks/useAccount'
import {
  createMockAppAccountConnected,
  createMockAppAccountDisconnected,
} from 'test-utils/appAccountTestDoubles'
import { mocked } from 'test-utils/mocked'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { getAddress } from 'viem'
import type { Connector } from 'wagmi'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const ACCOUNT = getAddress('0x0000000000000000000000000000000000000001')

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))
jest.mock('uniswap/src/features/unitags/hooks', () => ({
  useUnitagByAddress: () => ({ unitag: undefined, loading: false }),
}))

jest.mock('../../hooks/useSocksBalance', () => ({
  useHasSocks: () => true,
}))

describe('StatusIcon', () => {
  describe('with no account', () => {
    it('renders children in correct order', async () => {
      mocked(useAccount).mockReturnValue(createMockAppAccountDisconnected())
      const component = await renderAndFlush(<StatusIcon />)
      expect(component.getByTestId(TestID.StatusIconRoot)).toMatchSnapshot()
      expect(component.queryByTestId('MiniIcon')).not.toBeInTheDocument()
    })
  })

  describe('with account', () => {
    it('renders children in correct order', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => null)
      mocked(useAccount).mockReturnValue(
        createMockAppAccountConnected({
          address: ACCOUNT,
          chainId: 1,
          connector: { id: 'io.metamask' } as Connector,
        }),
      )

      const component = await renderAndFlush(<StatusIcon />)
      expect(component.getByTestId(TestID.StatusIconRoot)).toMatchSnapshot()
      expect(component.getByTestId('MiniIcon')).toBeInTheDocument()
    })
  })

  it('renders without mini icons', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: ACCOUNT,
        chainId: 1,
        connector: { id: 'io.metamask' } as Connector,
      }),
    )

    const component = await renderAndFlush(<StatusIcon showMiniIcons={false} />)
    expect(component.queryByTestId('MiniIcon')).not.toBeInTheDocument()
  })
})

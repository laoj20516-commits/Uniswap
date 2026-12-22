import UniswapXRouterLabel from 'components/RouterLabel/UniswapXRouterLabel'
import { mocked } from 'test-utils/mocked'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { v4 as uuid } from 'uuid'

jest.mock('uuid', () => ({
  v4: jest.fn(),
}))

describe('UniswapXRouterLabel', () => {
  it('matches snapshot', async () => {
    mocked(uuid).mockReturnValue('test-id')
    const { asFragment } = await renderAndFlush(<UniswapXRouterLabel>test router label</UniswapXRouterLabel>)
    expect(screen.getByText('test router label')).toBeInTheDocument()
    expect(asFragment()).toMatchSnapshot()
  })
})

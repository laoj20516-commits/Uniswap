import { ErrorCallout } from 'components/ErrorCallout'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('ErrorCallout', () => {
  it('should render defaults', async () => {
    const { asFragment, getByText } = await renderAndFlush(
      <ErrorCallout errorMessage="test" onPress={() => {}} />,
    )

    expect(getByText('Something went wrong')).toBeInTheDocument()
    expect(
      getByText('There was an error fetching data required for your transaction.'),
    ).toBeInTheDocument()
    expect(getByText('Try again')).toBeInTheDocument()
    expect(asFragment()).toMatchSnapshot()
  })

  it('should not render errorMessage if true', async () => {
    const { asFragment, queryByText } = await renderAndFlush(<ErrorCallout errorMessage={true} />)

    expect(queryByText('Error:')).not.toBeInTheDocument()
    expect(asFragment()).toMatchSnapshot()
  })
})

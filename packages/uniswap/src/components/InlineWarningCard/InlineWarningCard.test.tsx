import { InlineWarningCard } from 'uniswap/src/components/InlineWarningCard/InlineWarningCard'
import { WarningSeverity } from 'uniswap/src/components/modals/WarningModal/types'
import { render } from 'uniswap/src/test/test-utils'

describe('InlineWarningCard', () => {
  it('should render description when heading is omitted', async () => {
    const { getByText } = await render(
      <InlineWarningCard severity={WarningSeverity.Medium} description="Token is risky" />,
    )

    expect(getByText('Token is risky')).toBeTruthy()
  })

  it('should render heading text when provided', async () => {
    const { getByText } = await render(
      <InlineWarningCard
        severity={WarningSeverity.Medium}
        heading="Warning title"
        description="Details"
      />,
    )

    expect(getByText('Warning title')).toBeTruthy()
  })

  it('should not render heading when heading is empty or whitespace', async () => {
    const { queryByTestId, getByText } = await render(
      <InlineWarningCard
        severity={WarningSeverity.Medium}
        description="Details only"
        heading="   "
        headingTestId="warning-heading"
      />,
    )

    expect(getByText('Details only')).toBeTruthy()
    expect(queryByTestId('warning-heading')).toBeNull()
  })

  it('should expose heading test id when heading is present', async () => {
    const { getByTestId } = await render(
      <InlineWarningCard
        severity={WarningSeverity.Medium}
        description="Details"
        heading="Warning title"
        headingTestId="warning-heading"
      />,
    )

    expect(getByTestId('warning-heading')).toBeTruthy()
  })

  it('should return null for None severity', async () => {
    const { queryByText } = await render(
      <InlineWarningCard severity={WarningSeverity.None} description="Ignored" />,
    )

    expect(queryByText('Ignored')).toBeNull()
  })
})

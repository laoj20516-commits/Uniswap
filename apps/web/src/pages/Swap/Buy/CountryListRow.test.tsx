import { CountryListRow } from 'pages/Swap/Buy/CountryListRow'
import { US } from 'test-utils/constants'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('CountryListRow', () => {
  it('should render', async () => {
    const clickHandler = jest.fn()
    const { container } = await renderAndFlush(
      <CountryListRow country={US} selectedCountry={undefined} onClick={clickHandler} style={{}} />,
    )
    screen.getByText('United States').click()
    expect(clickHandler).toHaveBeenCalledTimes(1)

    expect(container.firstChild).toMatchSnapshot()
  })

  it('should render selected country', async () => {
    const clickHandler = jest.fn()
    const { container } = await renderAndFlush(
      <CountryListRow country={US} selectedCountry={US} onClick={clickHandler} style={{}} />,
    )
    screen.getByText('United States').click()
    expect(clickHandler).toHaveBeenCalledTimes(1)

    expect(container.firstChild).toMatchSnapshot()
  })
})

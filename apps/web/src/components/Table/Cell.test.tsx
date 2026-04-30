import { Cell } from 'components/Table/Cell'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('Table Cell', () => {
  it('shows loading bubble', async () => {
    await renderAndFlush(<Cell loading>TestData</Cell>)
    const testDataElements = screen.queryAllByText('TestData')
    expect(testDataElements.length).toBe(0)
  })

  it('shows data', async () => {
    await renderAndFlush(<Cell>TestData</Cell>)
    const testDataElements = screen.queryAllByText('TestData')
    expect(testDataElements.length).toBeGreaterThan(0)
  })
})

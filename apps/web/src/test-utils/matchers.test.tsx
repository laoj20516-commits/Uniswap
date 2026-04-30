import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('matchers', () => {
  describe('toBeVisible', () => {
    it('should return true if element is visible', async () => {
      await renderAndFlush(<>test</>)
      expect(screen.getByText('test')).toBeVisible()
    })
    it('should return false if element is hidden', async () => {
      await renderAndFlush(<div style={{ height: 0 }}>test</div>)
      expect(screen.getByText('test')).not.toBeVisible()
    })
    it('should return false if parent element is hidden', async () => {
      await renderAndFlush(
        <div style={{ height: 0 }}>
          <>test</>
        </div>,
      )
      expect(screen.getByText('test')).not.toBeVisible()
    })
  })
})

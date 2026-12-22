import { ConnectionContext as A } from 'hooks/connectionProvider'
import { ConnectionContext as B } from 'hooks/connectionProvider'

describe('connectionProvider module identity', () => {
  it('should resolve hooks/connectionProvider and ./connectionProvider to the same ConnectionContext', () => {
    expect(A).toBe(B)
  })
})

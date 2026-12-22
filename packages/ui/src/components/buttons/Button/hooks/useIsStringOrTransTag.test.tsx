import { renderHook } from '@testing-library/react-hooks'
import type { ReactNode } from 'react'
import { useIsStringOrTransTag } from 'ui/src/components/buttons/Button/hooks/useIsStringOrTransTag'
import { Flex } from 'ui/src/components/layout'

function TransStub({ children }: { children?: ReactNode }): ReactNode {
  return children ?? null
}
TransStub.displayName = 'Trans'

describe('useIsStringOrTransTag', () => {
  it('should return true when children is a string', () => {
    const { result } = renderHook(() => useIsStringOrTransTag('Swap'))
    expect(result.current).toBe(true)
  })

  it('should return true when the only child is a Trans-tagged component', () => {
    const { result } = renderHook(() => useIsStringOrTransTag(<TransStub>Swap</TransStub>))
    expect(result.current).toBe(true)
  })

  it('should return false when the only child is Flex', () => {
    const { result } = renderHook(() =>
      useIsStringOrTransTag(
        <Flex>
          <TransStub>Swap</TransStub>
        </Flex>,
      ),
    )
    expect(result.current).toBe(false)
  })
})

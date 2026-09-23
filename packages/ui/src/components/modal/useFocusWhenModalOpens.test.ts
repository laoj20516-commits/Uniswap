import { act, renderHook } from '@testing-library/react'
import { createRef } from 'react'

import { useFocusWhenModalOpens } from 'ui/src/components/modal/useFocusWhenModalOpens'

describe('useFocusWhenModalOpens', () => {
  it('should focus first focusable in root when modal opens', () => {
    const root = document.createElement('motion.div')
    const input = document.createElement('input')
    const button = document.createElement('button')
    root.appendChild(button)
    root.appendChild(input)
    document.body.appendChild(root)

    const rootRef = createRef<HTMLElement>()
    Object.defineProperty(rootRef, 'current', { value: root, writable: true })

    renderHook(() => useFocusWhenModalOpens(true, rootRef))

    act(() => {
      // requestAnimationFrame
    })

    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        expect(document.activeElement).toBe(button)
        root.remove()
        resolve()
      })
    })
  })

  it('should prefer initialFocusRef when provided', () => {
    const root = document.createElement('motion.div')
    const button = document.createElement('button')
    const input = document.createElement('input')
    root.appendChild(button)
    root.appendChild(input)
    document.body.appendChild(root)

    const rootRef = createRef<HTMLElement>()
    Object.defineProperty(rootRef, 'current', { value: root, writable: true })
    const initialFocusRef = createRef<HTMLElement>()
    Object.defineProperty(initialFocusRef, 'current', { value: input, writable: true })

    renderHook(() => useFocusWhenModalOpens(true, rootRef, initialFocusRef))

    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        expect(document.activeElement).toBe(input)
        root.remove()
        resolve()
      })
    })
  })
})

import { renderHook } from '@testing-library/react-hooks'
import { act } from 'react-test-renderer'
import { useKeyboardLayout } from 'uniswap/src/utils/useKeyboardLayout'

const WINDOW_HEIGHT = 844
const KEYBOARD_HEIGHT = 300
const HIDDEN_KEYBOARD_Y = WINDOW_HEIGHT
const SHOWN_KEYBOARD_Y = WINDOW_HEIGHT - KEYBOARD_HEIGHT

const KEYBOARD_HANDLERS_KEY = '__useKeyboardLayoutIosTestHandlers'

// Native hook listens via Keyboard.addListener('keyboardWillChangeFrame', …) and useWindowDimensions().
jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native')
  const windowDims = { width: 390, height: WINDOW_HEIGHT, scale: 2, fontScale: 1 }
  return {
    ...RN,
    Keyboard: {
      ...RN.Keyboard,
      addListener: jest.fn(
        (eventName: string, callback: (e: { endCoordinates: { screenY: number } }) => void) => {
          if (eventName === 'keyboardWillChangeFrame') {
            const g = globalThis as Record<string, unknown>
            const list = (g[KEYBOARD_HANDLERS_KEY] as (typeof callback)[] | undefined) ?? []
            list.push(callback)
            g[KEYBOARD_HANDLERS_KEY] = list
          }
          return { remove: jest.fn() }
        },
      ),
    },
    useWindowDimensions: jest.fn(() => windowDims),
    Dimensions: {
      ...RN.Dimensions,
      get: jest.fn(() => ({ ...windowDims })),
    },
  }
})

jest.mock('uniswap/src/utils/useKeyboardLayout', () => {
  return jest.requireActual('uniswap/src/utils/useKeyboardLayout.native.ts')
})

jest.mock('react-native/Libraries/Utilities/Platform', () => {
  const actual = jest.requireActual<typeof import('react-native/Libraries/Utilities/Platform')>(
    'react-native/Libraries/Utilities/Platform',
  )
  return { ...actual, OS: 'ios' }
})

function getKeyboardHandlers(): Array<(e: { endCoordinates: { screenY: number } }) => void> {
  const g = globalThis as Record<string, unknown>
  return (
    (g[KEYBOARD_HANDLERS_KEY] as Array<(e: { endCoordinates: { screenY: number } }) => void>) ?? []
  )
}

const showKeyboard = async (): Promise<void> => {
  await act(async () => {
    for (const handler of getKeyboardHandlers()) {
      handler({
        endCoordinates: {
          screenY: SHOWN_KEYBOARD_Y,
        },
      })
    }
  })
}

const hideKeyboard = async (): Promise<void> => {
  await act(async () => {
    for (const handler of getKeyboardHandlers()) {
      handler({
        endCoordinates: {
          screenY: HIDDEN_KEYBOARD_Y,
        },
      })
    }
  })
}

describe(useKeyboardLayout, () => {
  beforeEach(() => {
    const store = globalThis as Record<string, unknown>
    store[KEYBOARD_HANDLERS_KEY] = []
  })

  it('returns isVisible as false if keyboard is not visible', () => {
    const { result } = renderHook(() => useKeyboardLayout())

    expect(result.current.isVisible).toBe(false)
  })

  it('returns isVisible value', async () => {
    const { result } = renderHook(() => useKeyboardLayout())

    await showKeyboard()

    expect(result.current.isVisible).toBe(true)

    await hideKeyboard()

    expect(result.current.isVisible).toBe(false)
  })

  it('returns correct containerHeight', async () => {
    const { result } = renderHook(() => useKeyboardLayout())

    await showKeyboard()

    expect(result.current.containerHeight).toBe(SHOWN_KEYBOARD_Y)

    await hideKeyboard()

    expect(result.current.containerHeight).toBe(HIDDEN_KEYBOARD_Y)
  })
})

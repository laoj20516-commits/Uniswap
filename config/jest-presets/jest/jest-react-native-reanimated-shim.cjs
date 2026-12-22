/* eslint-env node */
/**
 * Jest stub for `react-native-reanimated`. Wired only via `moduleNameMapper` (jest-preset + apps/web craco/jest.config).
 * Covers nested installs (e.g. `packages/ui/node_modules/react-native-reanimated`). Do not pair with
 * `jest.mock('react-native-reanimated', () => require(thisShim))` — that recurses with the mapper.
 */
'use strict'

/** Lazy so Jest can run `react-native/jest/setup` before this module touches `NativeModules`. */
function getRN() {
  return require('react-native')
}

const Extrapolate = {
  CLAMP: 'clamp',
  EXTEND: 'extend',
  IDENTITY: 'identity',
}

/**
 * Shared values drive `useAnimatedReaction` from the UI thread in the real library — no React render is
 * involved — so mutables notify registered reactions when their value changes.
 */
const animatedReactions = new Set()
let isNotifyingReactions = false

function notifyAnimatedReactions() {
  if (isNotifyingReactions) {
    return
  }

  isNotifyingReactions = true
  try {
    for (const reaction of [...animatedReactions]) {
      reaction.run()
    }
  } finally {
    isNotifyingReactions = false
  }
}

function makeMutable(initial) {
  let current = initial

  const mutable = {
    get value() {
      return current
    },
    set value(next) {
      if (Object.is(current, next)) {
        return
      }
      current = next
      notifyAnimatedReactions()
    },
    get: () => current,
    set: (next) => {
      mutable.value = next
    },
    modify: (modifier) => {
      mutable.value = typeof modifier === 'function' ? modifier(current) : current
    },
  }

  return mutable
}

/**
 * The real `createAnimatedComponent` applies the values returned by `useAnimatedProps` as props on the
 * wrapped component (that is how `AnimatedText` feeds `text` into a `TextInput`). Returning the
 * component untouched would leave `animatedProps` as an inert nested object.
 */
function canAcceptRef(Component) {
  if (typeof Component !== 'function') {
    return true
  }
  // Class components and `forwardRef` hosts can take a ref; plain function components cannot.
  if (Component.prototype && Component.prototype.isReactComponent) {
    return true
  }
  return Component.$$typeof === Symbol.for('react.forward_ref')
}

function createAnimatedComponent(Component) {
  const React = require('react')

  // Real Reanimated attaches the ref to an animated host class. Passing `ref` through onto a
  // function component (e.g. RNGH `Pressable`) warns: "Function components cannot be given refs".
  class AnimatedHost extends React.Component {
    render() {
      // Jest double, not a published component: props are forwarded through, not validated.
      // eslint-disable-next-line react/prop-types
      const { animatedProps, forwardedRef, ...rest } = this.props
      const innerProps = { ...rest, ...animatedProps }
      if (canAcceptRef(Component) && forwardedRef != null) {
        innerProps.ref = forwardedRef
      }
      return React.createElement(Component, innerProps)
    }
  }

  const AnimatedComponent = React.forwardRef(function AnimatedComponent(props, ref) {
    return React.createElement(AnimatedHost, { ...props, forwardedRef: ref })
  })

  AnimatedComponent.displayName = `Animated(${
    Component?.displayName ?? Component?.name ?? 'Component'
  })`

  return AnimatedComponent
}

// `@gorhom/bottom-sheet` does `require('react-native-reanimated').default.addWhitelistedUIProps(...)`.
const defaultExport = {
  call: () => {},
  createAnimatedComponent,
  addWhitelistedUIProps: jest.fn(),
  addWhitelistedNativeProps: jest.fn(),
  Extrapolate,
  get View() {
    return getRN().View
  },
  get ScrollView() {
    return getRN().ScrollView
  },
  get Text() {
    return getRN().Text
  },
  get Image() {
    return getRN().Image
  },
  get FlatList() {
    return getRN().FlatList
  },
  get ImageBackground() {
    return getRN().ImageBackground
  },
  get TextInput() {
    return getRN().TextInput
  },
}

/**
 * `useAnimatedStyle` resolves synchronously under this shim, so the "current animated style" the real
 * matcher reads from the UI thread is simply the element's flattened `style` prop.
 */
function flattenElementStyle(element) {
  const style = element?.props?.style
  return getRN().StyleSheet.flatten(style) ?? {}
}

function toHaveAnimatedStyle(received, expectedStyle, options = {}) {
  const actualStyle = flattenElementStyle(received)
  const comparedStyle = options.exact
    ? actualStyle
    : Object.fromEntries(Object.keys(expectedStyle).map((key) => [key, actualStyle[key]]))
  const pass = this.equals(comparedStyle, expectedStyle)

  return {
    pass,
    message: () =>
      [
        `expected element ${pass ? 'not ' : ''}to have animated style`,
        this.utils.diff(expectedStyle, comparedStyle) ?? '',
      ].join('\n'),
  }
}

/**
 * Mirrors `react-native-reanimated`'s Jest entry point: registers the animated matchers. Callers in
 * `setupFiles` run before Jest installs `expect`, so `setupReanimatedMatchers.cjs`
 * (`setupFilesAfterEnv`) calls this again once `expect` exists.
 */
function setUpTests() {
  if (typeof expect === 'undefined' || typeof expect.extend !== 'function') {
    return
  }

  expect.extend({ toHaveAnimatedStyle })
}

const Reanimated = {
  __esModule: true,
  default: defaultExport,
  setUpTests,
  createAnimatedComponent,
  /** Stable across renders, like the real hook, so memo deps and reactions keep one identity. */
  useSharedValue: (initial) => {
    const React = require('react')
    const ref = React.useRef(null)
    if (!ref.current) {
      ref.current = makeMutable(initial)
    }
    return ref.current
  },
  /** Named export used by app/tests (`import { makeMutable } from 'react-native-reanimated'`). */
  makeMutable,
  useAnimatedStyle: (updater) => {
    // gorhom/backdrop closes over `Extrapolate` from the reanimated import; provide a local fallback under Jest interop.
    const ExtrapolateLocal = Extrapolate
    try {
      return updater({ Extrapolate: ExtrapolateLocal })
    } catch {
      return updater()
    }
  },
  useDerivedValue: (updater) => ({
    get value() {
      return updater()
    },
    get: () => updater(),
  }),
  useAnimatedProps: (updater) => updater(),
  /** Used by bottom-sheet scrollables; returns a stable ref-like callback/object in Jest. */
  useAnimatedRef: () => {
    const ref = { current: null }
    const cb = (node) => {
      ref.current = node
    }
    cb.current = ref.current
    return cb
  },
  useAnimatedReaction: (prepare, react) => {
    const React = require('react')
    const handlers = React.useRef({ prepare, react })
    handlers.current = { prepare, react }
    const state = React.useRef({ hasRun: false, previous: null })

    React.useEffect(() => {
      const reaction = {
        run() {
          const next = handlers.current.prepare()
          const { hasRun, previous } = state.current
          if (hasRun && Object.is(previous, next)) {
            return
          }

          state.current = { hasRun: true, previous: next }
          handlers.current.react(next, hasRun ? previous : null)
        },
      }

      reaction.run()
      animatedReactions.add(reaction)

      return () => {
        animatedReactions.delete(reaction)
      }
    }, [])
  },
  useAnimatedScrollHandler: jest.fn(),
  useReducedMotion: () => false,
  useEvent: () => () => {},
  withTiming: (value) => value,
  withSpring: (value) => value,
  withDelay: (_delay, value) => value,
  withRepeat: (value) => value,
  withSequence: (...values) => values[values.length - 1],
  cancelAnimation: jest.fn(),
  runOnJS: (fn) => fn,
  runOnUI: (fn) => fn,
  addWhitelistedUIProps: jest.fn(),
  addWhitelistedNativeProps: jest.fn(),
  interpolate: jest.fn((value) => value),
  interpolateColor: jest.fn(() => '#000000'),
  Extrapolate,
  Easing: {
    linear: jest.fn((v) => v),
    ease: jest.fn((v) => v),
    in: jest.fn((v) => v),
    out: jest.fn((v) => v),
    inOut: jest.fn((v) => v),
    bezier: jest.fn(() => jest.fn((v) => v)),
  },
  /** Used by `apps/web/src/index.tsx` / mobile App — harmless no-op in Jest. */
  configureReanimatedLogger: jest.fn(),
}

module.exports = Reanimated
module.exports.Extrapolate = Extrapolate
module.exports.default = defaultExport
defaultExport.Extrapolate = Extrapolate

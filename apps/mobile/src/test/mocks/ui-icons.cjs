'use strict'

/**
 * `ui/src/components/icons` is a barrel over ~200 generated components, so mobile suites map it here to
 * avoid paying for the whole bundle. Exporting a hand-picked subset made every other icon `undefined`,
 * which surfaces as "Element type is invalid" rather than a real render (see `DisplayNameText` →
 * `Unitag`). This proxy keeps icons real by resolving each one from its own module on first access, and
 * falls back to the real barrel for names that share a module (e.g. `AnimatedCaretChange` in `Caret`).
 */
const iconCache = new Map()
let realIconBarrel

function loadFromRealBarrel(name) {
  // `index` (not the mapped bare specifier) so this mock does not resolve back to itself.
  realIconBarrel = realIconBarrel ?? require('ui/src/components/icons/index')
  return realIconBarrel[name]
}

function loadIcon(name) {
  try {
    const iconModule = require(`ui/src/components/icons/${name}`)
    const icon = iconModule[name] ?? iconModule.default
    if (icon) {
      return icon
    }
  } catch {
    // No dedicated module for this name; the barrel below resolves it.
  }

  return loadFromRealBarrel(name)
}

module.exports = new Proxy(
  {},
  {
    get(_target, property) {
      // Reported as CJS so Babel interop reads named icons straight off this object.
      if (typeof property !== 'string' || property === '__esModule') {
        return undefined
      }

      if (!iconCache.has(property)) {
        iconCache.set(property, loadIcon(property))
      }

      return iconCache.get(property)
    },
    has() {
      return true
    },
  },
)

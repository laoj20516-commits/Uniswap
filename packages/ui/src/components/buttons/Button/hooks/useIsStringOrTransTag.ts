import { Children, isValidElement, useMemo, type ReactNode } from 'react'
import { Flex } from 'ui/src/components/layout'

/**
 * `react-i18next` `Trans` identity without importing the package.
 * Tamagui's config extractor (`components: ['ui']`) bundles this graph with esbuild + tsconfig
 * paths (`baseUrl: "."` + `"*": ["src/*"]`); resolving `react-i18next` hits `index.d.mts`
 * (`export * from './index.js'`) which has no sibling `index.js`.
 */
function isTransComponentType(type: unknown): boolean {
  if (typeof type !== 'function' && (typeof type !== 'object' || type === null)) {
    return false
  }
  const named = type as { displayName?: string; name?: string }
  return named.displayName === 'Trans' || named.name === 'Trans'
}

/**
 * Function to check if a child is either a direct Trans component or if it's a function component that resolves to render Trans
 **/
const hasDirectOrResolvedTransChild = (child: ReactNode): boolean => {
  if (!isValidElement(child)) {
    return false // Not a valid React element (e.g., plain text or null)
  }

  // Case 1: Direct match with Trans (displayName / function name — same as react-i18next)
  if (isTransComponentType(child.type)) {
    return true
  }

  // Generic Case 2: We expect `Flex` to be the direct child of `Button`
  if (child.type === Flex) {
    return false
  }

  // Case 3: Everything else
  return true
}

export const useIsStringOrTransTag = (children: ReactNode): boolean => {
  const arrayedChildren = useMemo(() => Children.toArray(children), [children])
  const numberOfArrayedChildren = Children.count(children)
  const firstChild = arrayedChildren[0]

  const isChildrenAString = typeof children === 'string'

  const isStringOrTransTag = useMemo(() => {
    if (isChildrenAString) {
      return true
    }

    return numberOfArrayedChildren === 1 && hasDirectOrResolvedTransChild(firstChild)
  }, [isChildrenAString, numberOfArrayedChildren, firstChild])

  return isStringOrTransTag
}

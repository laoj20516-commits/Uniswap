/**
 * Jest: production `InterfaceApplicationRoot` tree composition (sync only).
 * Full root mount, canonical `<link>`, and landing smoke live in Playwright:
 * @see apps/web/src/pages/App.smoketest.e2e.test.ts
 *
 * `indexEntryPreamble` behavior: `indexEntryPreamble.test.ts`.
 * Do not `import 'index'` — entry runs `createRoot` / `unregisterServiceWorker` side effects.
 */
import { InterfaceApplicationRoot } from 'indexRoot'
import App from 'pages/App'
import Web3Provider from 'components/Web3Provider'
import type { ReactElement, ReactNode } from 'react'
import { StrictMode } from 'react'
import { HelmetProvider } from 'react-helmet-async/lib/index'
import { BrowserRouter, HashRouter } from 'react-router-dom'

describe('InterfaceApplicationRoot (index.tsx root tree)', () => {
  it('should render Web3Provider outside StrictMode (same composition as production entry)', () => {
    const tree = InterfaceApplicationRoot()
    expect(tree.type).toBe(Web3Provider)
    const inner = (tree.props as { children?: ReactNode }).children
    expect(inner).toBeDefined()
    expect((inner as { type?: unknown }).type).toBe(StrictMode)
  })

  it('should nest HelmetProvider, router, and App in the root tree', () => {
    const tree = InterfaceApplicationRoot()
    const strict = (tree.props as { children?: ReactNode }).children as ReactElement
    const helmetProvider = strict.props.children as ReactElement
    expect(helmetProvider.type).toBe(HelmetProvider)

    const routerBranch = findChildByType(helmetProvider, BrowserRouter, HashRouter)
    expect(routerBranch).toBeDefined()

    const appBranch = findChildByType(helmetProvider, App)
    expect(appBranch).toBeDefined()
  })
})

function findChildByType(element: ReactElement, ...types: unknown[]): ReactElement | undefined {
  const { children } = element.props as { children?: ReactNode }
  if (!children) {
    return undefined
  }

  const list = Array.isArray(children) ? children : [children]
  for (const child of list) {
    if (!child || typeof child !== 'object' || !('type' in child)) {
      continue
    }
    const el = child as ReactElement
    if (types.includes(el.type)) {
      return el
    }
    const nested = findChildByType(el, ...types)
    if (nested) {
      return nested
    }
  }
  return undefined
}

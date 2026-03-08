import Loader from 'components/Icons/LoadingSpinner'
import { RouteDefinition, routes, useRouterConfig } from 'pages/RouteDefinitions'
import { Suspense, lazy, memo } from 'react'
import { Route, Routes } from 'react-router-dom'

// AppChrome contains UI shell components (modals, popups, warnings) that are always rendered
// but can be code-split to reduce initial bundle size. Using webpackPreload ensures the chunk
// is loaded in parallel with the parent chunk, making it available quickly when needed.
const AppChrome = lazy(() =>
  import(/* webpackPreload: true */ './Chrome').then((mod) => ({ default: mod.AppChrome })),
)

export const Body = memo(function Body() {
  const routerConfig = useRouterConfig()

  return (
    <>
      <Suspense fallback={<Loader />}>
        <AppChrome />
        <Routes>
          {routes.map((route: RouteDefinition) =>
            route.enabled(routerConfig) ? (
              <Route key={route.path} path={route.path} element={route.getElement(routerConfig)}>
                {route.nestedPaths.map((nestedPath) => (
                  <Route
                    path={nestedPath}
                    element={route.getElement(routerConfig)}
                    key={`${route.path}/${nestedPath}`}
                  />
                ))}
              </Route>
            ) : null,
          )}
        </Routes>
      </Suspense>
    </>
  )
})

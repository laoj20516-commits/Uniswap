/**
 * Integration: exercise `craco.config.cjs` → `webpack.configure` with a minimal CRA-shaped config,
 * without running react-scripts or webpack. Jest loads `craco.config.cjs` when reading `jest.config.cjs`;
 * `configure` is the same function reference (closure uses `NODE_ENV` at first load — typically `test`).
 *
 * Runs under default web Jest (jsdom). Optional lightweight run: `npx jest --config jest.craco-webpack.config.cjs …`.
 */
import { describe, expect, it } from '@jest/globals'
import { IgnorePlugin } from 'webpack'

import { createMinimalCraWebpackConfigForCracoIntegration } from 'craco/cracoWebpackIntegrationMock'

// eslint-disable-next-line @typescript-eslint/no-require-imports -- CJS craco at app root
const { webpack: cracoWebpack } = require('../../craco.config.cjs') as {
  webpack: { configure: (cfg: Record<string, unknown>, ctx: unknown) => Record<string, unknown> }
}

describe('craco webpack.configure (mock webpackConfig integration)', () => {
  it('should run without throwing and apply expected transforms', () => {
    const input = createMinimalCraWebpackConfigForCracoIntegration()
    // `configure` mutates in place; no `structuredClone` — mock config contains functions (e.g. rule.include).
    const out = cracoWebpack.configure(input, {})

    expect(out.output && (out.output as { publicPath?: string }).publicPath).toBe('/')

    const ext = (out.resolve as { extensions: string[] }).extensions
    expect(ext.slice(0, 6)).toEqual([
      '.web-app.js',
      '.web-app.ts',
      '.web-app.tsx',
      '.web.js',
      '.web.ts',
      '.web.tsx',
    ])

    const alias = (out.resolve as { alias: Record<string, string> }).alias
    expect(alias['react-native$']).toBe('react-native-web')
    expect(alias['uniswap/src/i18n$']).toMatch(/[/\\]index\.web-app\.ts$/)

    expect((out.resolve as { extensionAlias: Record<string, string[]> }).extensionAlias['.js']).toEqual([
      '.js',
      '.ts',
      '.tsx',
    ])

    const plugins = (out.plugins || []) as { constructor: { name: string }; options?: unknown }[]
    expect(plugins.some((p) => p?.constructor?.name === 'CaseSensitivePathsPlugin')).toBe(false)
    // CRA's moment IgnorePlugin is stripped; we re-add IgnorePlugins for Node-only `*.node.ts` / undici.
    const ignorePlugins = plugins.filter((p) => p instanceof IgnorePlugin)
    expect(ignorePlugins.length).toBeGreaterThanOrEqual(2)

    const mini = plugins.find((p) => p.constructor.name === 'MiniCssExtractPlugin')
    expect(mini && (mini as { options: { ignoreOrder?: boolean } }).options.ignoreOrder).toBe(true)

    const fork = plugins.find((p) => p.constructor.name === 'ForkTsCheckerWebpackPlugin')
    expect(fork).toBeDefined()
    expect(
      (fork as { options: { typescript: { configOverwrite?: unknown; build?: boolean; memoryLimit?: number } } })
        .options.typescript.configOverwrite,
    ).toBeUndefined()
    expect(
      (fork as { options: { typescript: { build?: boolean } } }).options.typescript.build,
    ).toBe(true)

    const resolveModules = (out.resolve as { modules?: string[] }).modules
    expect(resolveModules?.[0]).toMatch(/[/\\]src$/)
    expect(resolveModules).toContain('node_modules')
    expect(
      (out.resolve as { byDependency?: { esm?: { modules?: string[] } } }).byDependency?.esm?.modules?.[0],
    ).toMatch(/[/\\]src$/)

    const resolvePluginNames = ((out.resolve as { plugins?: { constructor: { name: string } }[] }).plugins || []).map(
      (p) => p.constructor.name,
    )
    expect(resolvePluginNames.some((n) => n === 'ModuleScopePlugin')).toBe(false)

    const oneOf = (
      out.module as { rules: { oneOf?: unknown[] }[] }
    ).rules.find((r) => r && Array.isArray(r.oneOf))?.oneOf
    expect(oneOf && oneOf.length).toBeGreaterThan(1)

    const rules = (out.module as { rules: unknown[] }).rules
    expect(Array.isArray(rules)).toBe(true)
    expect(rules.length).toBeGreaterThan(2)
  })
})

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Project } from 'ts-morph'
import {
  TRADING_API_MODIFY_REQUEST_BASENAMES,
  TRADING_API_MODIFY_RESPONSE_BASENAMES,
  addImport,
  getTradingApiGeneratedModelsDir,
  modifyType,
  rewriteCanonicalChainIdModel,
  rewriteCanonicalRouteHopModels,
  runModifyTradingApiTypes,
} from 'uniswap/src/data/tradingApi/modifyTradingApiTypes.logic'

describe('modifyTradingApiTypes.logic', () => {
  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {})
  })
  afterAll(() => {
    jest.restoreAllMocks()
  })

  describe('getTradingApiGeneratedModelsDir', () => {
    it('should append the generated models path to package root', () => {
      expect(getTradingApiGeneratedModelsDir('/pkg/uniswap')).toBe(
        join('/pkg/uniswap', 'src', 'data', 'tradingApi', '__generated__', 'models'),
      )
    })
  })

  describe('addImport', () => {
    it('should add a new import from ../../types when none exists', () => {
      const project = new Project({ useInMemoryFileSystem: true })
      const file = project.createSourceFile('Foo.ts', `export type Foo = { x: string }\n`)
      addImport(file, 'GasStrategy')
      expect(file.getFullText()).toMatch(/\{\s*GasStrategy\s*\}\s*from\s*['"]\.\.\/\.\.\/types['"]/)
    })

    it('should append a named import when ../../types import already exists', () => {
      const project = new Project({ useInMemoryFileSystem: true })
      const file = project.createSourceFile(
        'Foo.ts',
        `import type { Other } from '../../types'\nexport type Foo = { x: string }\n`,
      )
      addImport(file, 'GasStrategy')
      const decl = file.getImportDeclaration(
        (imp) => imp.getModuleSpecifierValue() === '../../types',
      )
      expect(
        decl
          ?.getNamedImports()
          .map((n) => n.getName())
          .sort(),
      ).toEqual(['GasStrategy', 'Other'])
    })

    it('should not duplicate a named import', () => {
      const project = new Project({ useInMemoryFileSystem: true })
      const file = project.createSourceFile(
        'Foo.ts',
        `import type { GasStrategy } from '../../types'\nexport type Foo = { x: string }\n`,
      )
      addImport(file, 'GasStrategy')
      const decl = file.getImportDeclaration(
        (imp) => imp.getModuleSpecifierValue() === '../../types',
      )
      expect(decl?.getNamedImports().map((n) => n.getName())).toEqual(['GasStrategy'])
    })
  })

  describe('modifyType', () => {
    it('should add optional properties to an object type alias', () => {
      const project = new Project({ useInMemoryFileSystem: true })
      const file = project.createSourceFile(
        'QuoteRequest.ts',
        `export type QuoteRequest = {\n  chainId: number\n}\n`,
      )
      modifyType(file, 'QuoteRequest', [
        { name: 'gasStrategies', type: 'GasStrategy[]', isOptional: true },
      ])
      expect(file.getFullText()).toContain('gasStrategies?: GasStrategy[]')
    })

    it('should not add a property that already exists', () => {
      const project = new Project({ useInMemoryFileSystem: true })
      const file = project.createSourceFile(
        'QuoteRequest.ts',
        `export type QuoteRequest = {\n  gasStrategies?: GasStrategy[]\n}\n`,
      )
      modifyType(file, 'QuoteRequest', [
        { name: 'gasStrategies', type: 'GasStrategy[]', isOptional: true },
      ])
      const matches = file.getFullText().match(/gasStrategies/g)
      expect(matches?.length).toBe(1)
    })
  })

  describe('rewriteCanonicalChainIdModel', () => {
    let dir: string
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'trading-api-chain-id-'))
    })
    afterEach(() => {
      if (dir && existsSync(dir)) {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('should re-export ChainId from types/tradingApiChainId', () => {
      rewriteCanonicalChainIdModel(dir)

      const banner =
        '/* Rewritten by modifyTradingApiTypes.logic.ts (run-add-local-types.cjs) — tradingApiChainId */\n'
      expect(readFileSync(join(dir, 'ChainId.ts'), 'utf8')).toBe(
        `${banner}export { ChainId } from '../../types/tradingApiChainId'\n`,
      )
    })
  })

  describe('rewriteCanonicalRouteHopModels', () => {
    let dir: string
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'trading-api-route-models-'))
    })
    afterEach(() => {
      if (dir && existsSync(dir)) {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('should write re-exports for v2/v3 route types and alias V4PoolInRoute', () => {
      rewriteCanonicalRouteHopModels(dir)

      const banner =
        '/* Rewritten by modifyTradingApiTypes.logic.ts (run-add-local-types.cjs) — @uniswap/trading-api-route-types */\n'
      expect(readFileSync(join(dir, 'TokenInRoute.ts'), 'utf8')).toBe(
        `${banner}export type { TokenInRoute } from '@uniswap/trading-api-route-types'\n`,
      )
      expect(readFileSync(join(dir, 'V4PoolInRoute.ts'), 'utf8')).toBe(
        `${banner}export type { FlatV4PoolInRoute as V4PoolInRoute } from '@uniswap/trading-api-route-types'\n`,
      )
    })
  })

  describe('runModifyTradingApiTypes', () => {
    let pkg: string
    beforeEach(() => {
      pkg = mkdtempSync(join(tmpdir(), 'uniswap-pkg-'))
      const models = join(pkg, 'src', 'data', 'tradingApi', '__generated__', 'models')
      mkdirSync(models, { recursive: true })
      for (const b of TRADING_API_MODIFY_REQUEST_BASENAMES) {
        writeFileSync(
          join(models, `${b}.ts`),
          `export type ${b} = {\n  chainId: number\n}\n`,
          'utf8',
        )
      }
      for (const b of TRADING_API_MODIFY_RESPONSE_BASENAMES) {
        writeFileSync(join(models, `${b}.ts`), `export type ${b} = {\n  ok: boolean\n}\n`, 'utf8')
      }
    })
    afterEach(() => {
      if (pkg && existsSync(pkg)) {
        rmSync(pkg, { recursive: true, force: true })
      }
    })

    it('should add gas fields to request/response models and rewrite route hop files', () => {
      runModifyTradingApiTypes(pkg)

      const models = join(pkg, 'src', 'data', 'tradingApi', '__generated__', 'models')
      const quoteRequest = readFileSync(join(models, 'QuoteRequest.ts'), 'utf8')
      expect(quoteRequest).toContain('GasStrategy')
      expect(quoteRequest).toContain('gasStrategies?: GasStrategy[]')

      const classic = readFileSync(join(models, 'ClassicQuote.ts'), 'utf8')
      expect(classic).toContain('GasEstimate')
      expect(classic).toContain('gasEstimates?: GasEstimate[]')

      expect(readFileSync(join(models, 'V3PoolInRoute.ts'), 'utf8')).toContain(
        '@uniswap/trading-api-route-types',
      )
    })
  })
})

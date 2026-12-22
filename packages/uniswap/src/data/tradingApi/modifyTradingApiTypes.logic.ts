/* eslint-disable no-console -- CLI codegen (run-add-local-types); stdout-style progress for operators */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Project, SourceFile, TypeLiteralNode } from 'ts-morph'

export const TRADING_API_MODIFY_REQUEST_BASENAMES = [
  'ApprovalRequest',
  'CreateSendRequest',
  'CreateSwapRequest',
  'QuoteRequest',
] as const

export const TRADING_API_MODIFY_RESPONSE_BASENAMES = [
  'ApprovalResponse',
  'CreateSwapResponse',
  'CreateSendResponse',
  'ClassicQuote',
] as const

const ROUTE_HOP_MODEL_NAMES = [
  'TokenInRoute',
  'V2Reserve',
  'V2PoolInRoute',
  'V3PoolInRoute',
] as const

const ROUTE_HOP_REWRITE_BANNER =
  '/* Rewritten by modifyTradingApiTypes.logic.ts (run-add-local-types.cjs) — @uniswap/trading-api-route-types */\n'

const CHAIN_ID_REWRITE_BANNER =
  '/* Rewritten by modifyTradingApiTypes.logic.ts (run-add-local-types.cjs) — tradingApiChainId */\n'

export function addImport(file: SourceFile, importName: string): void {
  if (!file.getImportDeclaration((imp) => imp.getModuleSpecifierValue() === '../../types')) {
    file.addImportDeclaration({
      namedImports: [importName],
      moduleSpecifier: '../../types',
    })
  } else {
    const existingImport = file.getImportDeclaration(
      (imp) => imp.getModuleSpecifierValue() === '../../types',
    )
    if (
      existingImport &&
      !existingImport.getNamedImports().some((namedImport) => namedImport.getName() === importName)
    ) {
      existingImport.addNamedImport(importName)
    }
  }
}

export type ModifyTypeProperty = { name: string; type: string; isOptional?: boolean }

export function modifyType(
  file: SourceFile,
  typeName: string,
  newProperties: ModifyTypeProperty[],
): void {
  const typeAlias = file.getTypeAlias(typeName)
  if (typeAlias) {
    const typeNode = typeAlias.getTypeNode()
    if (typeNode && TypeLiteralNode.isTypeLiteral(typeNode)) {
      newProperties.forEach((prop) => {
        const existingProperty = typeNode.getProperty(prop.name)
        if (!existingProperty) {
          typeNode.addProperty({
            name: prop.name,
            type: prop.type,
            hasQuestionToken: prop.isOptional,
          })
          console.log(`Added property ${prop.name} to ${typeName}`)
        } else {
          console.log(`Property ${prop.name} already exists in ${typeName}`)
        }
      })
    } else {
      console.log(`Type ${typeName} is not an object type`)
    }
  } else {
    console.log(`Type ${typeName} not found`)
  }
}

const SLIPPAGE_REWRITE_BANNER =
  '/* Rewritten by modifyTradingApiTypes.logic.ts (run-add-local-types.cjs) — @uniswap/trading-api-route-types */\n'

/**
 * OpenAPI `AutoSlippage` enum — canonical definition in `@uniswap/trading-api-route-types`.
 */
export function rewriteCanonicalAutoSlippageModel(modelsDir: string): void {
  writeFileSync(
    join(modelsDir, 'AutoSlippage.ts'),
    `${SLIPPAGE_REWRITE_BANNER}export { AutoSlippage } from '@uniswap/trading-api-route-types'\n`,
  )
  console.log('AutoSlippage model rewritten to @uniswap/trading-api-route-types')
}

/**
 * Route hop models: re-export from `@uniswap/trading-api-route-types` (aligned with routing-api `schema.ts`).
 */
export function rewriteCanonicalRouteHopModels(modelsDir: string): void {
  for (const name of ROUTE_HOP_MODEL_NAMES) {
    writeFileSync(
      join(modelsDir, `${name}.ts`),
      `${ROUTE_HOP_REWRITE_BANNER}export type { ${name} } from '@uniswap/trading-api-route-types'\n`,
    )
  }
  writeFileSync(
    join(modelsDir, 'V4PoolInRoute.ts'),
    `${ROUTE_HOP_REWRITE_BANNER}export type { FlatV4PoolInRoute as V4PoolInRoute } from '@uniswap/trading-api-route-types'\n`,
  )
  console.log(
    'Route hop models rewritten to @uniswap/trading-api-route-types:',
    [...ROUTE_HOP_MODEL_NAMES, 'V4PoolInRoute (FlatV4PoolInRoute)'].join(', '),
  )
}

/** OpenAPI codegen omits fork-only chain ids; re-export the canonical enum from `types/tradingApiChainId.ts`. */
export function rewriteCanonicalChainIdModel(modelsDir: string): void {
  writeFileSync(
    join(modelsDir, 'ChainId.ts'),
    `${CHAIN_ID_REWRITE_BANNER}export { ChainId } from '../../types/tradingApiChainId'\n`,
  )
  console.log('ChainId model rewritten to ../../types/tradingApiChainId')
}

export function getTradingApiGeneratedModelsDir(packageRoot: string): string {
  return join(packageRoot, 'src', 'data', 'tradingApi', '__generated__', 'models')
}

/**
 * Mutates OpenAPI-generated model files under `packageRoot/src/data/tradingApi/__generated__/models`
 * and rewrites canonical route hop stubs. Intended to run from the `uniswap` package root.
 */
export function runModifyTradingApiTypes(packageRoot: string): void {
  const project = new Project()
  const modelsPath = getTradingApiGeneratedModelsDir(packageRoot)

  const requestFiles = TRADING_API_MODIFY_REQUEST_BASENAMES.map((base) =>
    project.addSourceFileAtPath(join(modelsPath, `${base}.ts`)),
  )
  const responseFiles = TRADING_API_MODIFY_RESPONSE_BASENAMES.map((base) =>
    project.addSourceFileAtPath(join(modelsPath, `${base}.ts`)),
  )

  requestFiles.forEach((file) => {
    addImport(file, 'GasStrategy')
    modifyType(file, file.getBaseName().replace('.ts', ''), [
      { name: 'gasStrategies', type: 'GasStrategy[]', isOptional: true },
    ])
  })

  responseFiles.forEach((file) => {
    addImport(file, 'GasEstimate')
    modifyType(file, file.getBaseName().replace('.ts', ''), [
      { name: 'gasEstimates', type: 'GasEstimate[]', isOptional: true },
    ])
  })

  requestFiles.forEach((file) => {
    file.saveSync()
  })
  responseFiles.forEach((file) => {
    file.saveSync()
  })

  rewriteCanonicalRouteHopModels(modelsPath)
  rewriteCanonicalAutoSlippageModel(modelsPath)
  rewriteCanonicalChainIdModel(modelsPath)

  console.log('Trading API types have been updated')
}

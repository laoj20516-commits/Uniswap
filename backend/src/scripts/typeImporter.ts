/**
 * 智能类型导入工具
 *
 * 功能：
 * 1. 自动从两个来源导入类型定义：
 *    - server/src/types/dataSource.types.ts (后端类型)
 *    - packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts (前端生成的类型)
 * 2. 根据字段需求自动选择最合适的类型
 * 3. 提供类型映射和转换功能
 * 4. 确保类型兼容性
 */

// 使用动态导入，避免类型导入问题
import path from 'path'
import fs from 'fs'
import { createRequire } from 'node:module'
import { getPackagesDir } from '../utils/runtimePaths.js'

// 动态导入类型模块（延迟加载）
let DataSourceTypes: any = null
const BackendChain: any = null
let FrontendTypes: any = null
let FrontendChainEnum: any = null
let hasFrontendTypes = false
let typesLoaded = false

/**
 * 加载所有类型模块
 */
async function loadTypes() {
  if (typesLoaded) {return}

  try {
    // 导入后端类型
    DataSourceTypes = await import('../types/dataSource.types.js')
    // Chain 是类型，不需要作为值导入
    // 如果需要 Chain 枚举值，可以从 DataSourceTypes 获取
  } catch (error) {
    console.warn('⚠️  无法导入后端类型:', error)
  }

  try {
    // 计算前端类型文件的相对路径
    const frontendTypesPath = path.join(
      getPackagesDir(),
      'uniswap',
      'src',
      'data',
      'graphql',
      'uniswap-data-api',
      '__generated__',
      'types-and-hooks.ts'
    )

    // 检查文件是否存在
    if (fs.existsSync(frontendTypesPath)) {
      const resolvedPath = path.resolve(frontendTypesPath)
      const expectedPath = path.resolve(
        getPackagesDir(),
        'uniswap',
        'src',
        'data',
        'graphql',
        'uniswap-data-api',
        '__generated__',
        'types-and-hooks.ts',
      )
      if (resolvedPath !== expectedPath) {
        throw new Error('Refusing dynamic import: frontend types path mismatch')
      }
      const require = createRequire(import.meta.url)
      FrontendTypes = require(resolvedPath)
      FrontendChainEnum = FrontendTypes.Chain
      hasFrontendTypes = true
    }
  } catch (error) {
    // 前端类型文件不存在或无法导入，使用后端类型
    // 静默失败，不输出警告（这是正常情况）
    hasFrontendTypes = false
  }

  typesLoaded = true
}

/**
 * 类型源枚举
 */
export enum TypeSource {
  BACKEND = 'backend',
  FRONTEND = 'frontend',
  AUTO = 'auto', // 自动选择
}

/**
 * 类型导入配置
 */
export interface TypeImportConfig {
  source?: TypeSource
  preferFrontend?: boolean // 是否优先使用前端类型
  fallbackToBackend?: boolean // 如果前端类型不可用，是否回退到后端类型
}

/**
 * 获取类型导入器
 */
export async function getTypeImporter(config: TypeImportConfig = {}) {
  // 确保类型已加载
  await loadTypes()

  const {
    source = TypeSource.AUTO,
    preferFrontend = true,
  } = config

  return {
    /**
     * 获取 Chain 类型
     */
    getChainType(): any {
      if (source === TypeSource.FRONTEND && hasFrontendTypes && FrontendChainEnum) {
        return FrontendChainEnum
      }
      return BackendChain
    },

    /**
     * 获取类型（自动选择最佳来源）
     */
    getType<T = any>(typeName: string): T | null {
      // 优先使用前端类型（如果可用且配置允许）
      if ((source === TypeSource.FRONTEND || (source === TypeSource.AUTO && preferFrontend))
          && hasFrontendTypes && FrontendTypes && typeName in FrontendTypes) {
        return FrontendTypes[typeName] as T
      }

      // 检查后端类型
      if (DataSourceTypes && typeName in DataSourceTypes) {
        return DataSourceTypes[typeName] as T
      }

      // 检查类型映射
      const mappedName = typeMapping[typeName]
      if (mappedName && DataSourceTypes && mappedName in DataSourceTypes) {
        return DataSourceTypes[mappedName] as T
      }

      return null
    },

    /**
     * 检查类型是否可用
     */
    isTypeAvailable(typeName: string, preferredSource?: 'frontend' | 'backend'): boolean {
      if (preferredSource === 'frontend') {
        return hasFrontendTypes && FrontendTypes && typeName in FrontendTypes
      }
      if (preferredSource === 'backend') {
        return (DataSourceTypes && typeName in DataSourceTypes) ||
               (DataSourceTypes && typeMapping[typeName] in DataSourceTypes)
      }

      // 检查两个来源
      const hasFrontend = hasFrontendTypes && FrontendTypes && typeName in FrontendTypes
      const hasBackend = (DataSourceTypes && typeName in DataSourceTypes) ||
                        (DataSourceTypes && typeMapping[typeName] in DataSourceTypes)
      return hasFrontend || hasBackend
    },

    /**
     * 获取所有可用的类型名称
     */
    getAvailableTypes(): {
      backend: string[]
      frontend: string[]
      common: string[] // 两个来源都有的类型
    } {
      const backendTypes: string[] = []
      const frontendTypes: string[] = []
      const commonTypes: string[] = []

      // 获取后端类型
      if (DataSourceTypes) {
        backendTypes.push(...Object.keys(DataSourceTypes))
      }

      // 获取前端类型
      if (hasFrontendTypes && FrontendTypes) {
        frontendTypes.push(...Object.keys(FrontendTypes))
      }

      // 找出共同类型
      const backendSet = new Set(backendTypes)
      for (const type of frontendTypes) {
        if (backendSet.has(type) || backendSet.has(typeMapping[type] || '')) {
          commonTypes.push(type)
        }
      }

      return { backend: backendTypes, frontend: frontendTypes, common: commonTypes }
    },

    /**
     * 获取类型来源信息
     */
    getTypeSource(typeName: string): 'frontend' | 'backend' | 'both' | 'none' {
      const hasFrontend = hasFrontendTypes && FrontendTypes && typeName in FrontendTypes
      const hasBackend = (DataSourceTypes && typeName in DataSourceTypes) ||
                        (DataSourceTypes && typeMapping[typeName] in DataSourceTypes)

      if (hasFrontend && hasBackend) {return 'both'}
      if (hasFrontend) {return 'frontend'}
      if (hasBackend) {return 'backend'}
      return 'none'
    },
  }
}

/**
 * 类型映射：前端类型 -> 后端类型
 */
export const typeMapping: Record<string, string> = {
  // 基础类型
  'Amount': 'Amount',
  'Image': 'Image',
  'Chain': 'Chain',
  'Currency': 'Currency',

  // Token 相关
  'Token': 'LocalTokenDataSource',
  'TokenProject': 'TokenProject',
  'TokenMarket': 'TokenMarket',
  'TokenProjectMarket': 'TokenProjectMarket',

  // Pool 相关
  'V3Pool': 'LocalPoolDataSource',
  'V2Pair': 'LocalPoolDataSource',
  'V4Pool': 'LocalPoolDataSource',
  'IPool': 'LocalPoolDataSource',

  // 其他
  'FeeData': 'FeeData',
  'ProtectionInfo': 'ProtectionInfo',
  'SafetyLevel': 'SafetyLevel',
  'TokenStandard': 'TokenStandard',
}

/**
 * 自动导入所有需要的类型定义
 *
 * @param requiredTypes 需要的类型名称列表
 * @param config 导入配置
 * @returns 类型对象和导入报告
 */
export async function autoImportTypes(
  requiredTypes: string[],
  config: TypeImportConfig = {}
): Promise<{
  types: Record<string, any>
  report: {
    imported: string[]
    failed: string[]
    sources: Record<string, 'frontend' | 'backend' | 'mapped'>
  }
}> {
  const importer = await getTypeImporter(config)
  const importedTypes: Record<string, any> = {}
  const imported: string[] = []
  const failed: string[] = []
  const sources: Record<string, 'frontend' | 'backend' | 'mapped'> = {}

  for (const typeName of requiredTypes) {
    const type = importer.getType(typeName)

    if (type !== null) {
      importedTypes[typeName] = type
      imported.push(typeName)

      // 记录来源
      const source = importer.getTypeSource(typeName)
      if (source === 'frontend' || source === 'both') {
        sources[typeName] = 'frontend'
      } else if (source === 'backend') {
        sources[typeName] = 'backend'
      } else if (typeMapping[typeName]) {
        sources[typeName] = 'mapped'
      }
    } else {
      failed.push(typeName)
    }
  }

  return {
    types: importedTypes,
    report: {
      imported,
      failed,
      sources,
    },
  }
}

/**
 * 获取推荐的类型导入语句
 *
 * @param requiredTypes 需要的类型名称列表
 * @returns 推荐的导入语句
 */
export async function getRecommendedImports(requiredTypes: string[]): Promise<{
  backend: string[]
  frontend: string[]
  auto: string[]
}> {
  const importer = await getTypeImporter()
  const { backend, frontend } = importer.getAvailableTypes()

  const backendImports: string[] = []
  const frontendImports: string[] = []
  const autoImports: string[] = []

  for (const typeName of requiredTypes) {
    const hasBackend = backend.includes(typeName) || backend.includes(typeMapping[typeName] || '')
    const hasFrontend = frontend.includes(typeName)

    if (hasFrontend && hasBackend) {
      autoImports.push(typeName)
    } else if (hasFrontend) {
      frontendImports.push(typeName)
    } else if (hasBackend) {
      backendImports.push(typeName)
    }
  }

  return {
    backend: backendImports,
    frontend: frontendImports,
    auto: autoImports,
  }
}

/**
 * 验证类型兼容性
 *
 * @param typeName 类型名称
 * @param data 数据对象
 * @returns 是否兼容
 */
export async function validateTypeCompatibility(
  typeName: string,
  _data: any
): Promise<{ compatible: boolean; missingFields: string[]; extraFields: string[] }> {
  const importer = await getTypeImporter()
  const type = importer.getType(typeName)

  // 这里可以添加更详细的类型验证逻辑
  // 目前返回基本兼容性检查
  return {
    compatible: type !== null,
    missingFields: [],
    extraFields: [],
  }
}

export default {
  getTypeImporter,
  autoImportTypes,
  getRecommendedImports,
  validateTypeCompatibility,
  typeMapping,
  TypeSource,
}


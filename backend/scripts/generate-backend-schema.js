/**
 * 根据前端 schema.graphql 自动生成后端 schema.ts
 *
 * 这个脚本会：
 * 1. 读取前端的 schema.graphql 文件
 * 2. 解析所有类型、枚举、接口、输入类型等
 * 3. 生成后端的 schema.ts 文件（使用 gql 模板字符串格式）
 * 4. 保留后端特有的类型（如 PriceHighLow, QuotePoolInfo 等）
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { parse, visit, print } from 'graphql'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// 路径配置
const FRONTEND_GRAPHQL_DIR = path.resolve(__dirname, '../../packages/uniswap/src/data/graphql/uniswap-data-api')
const FRONTEND_SCHEMA_FILE = path.join(FRONTEND_GRAPHQL_DIR, 'schema.graphql')
const BACKEND_SCHEMA_FILE = path.resolve(__dirname, '../src/graphql/schema.ts')

// 后端特有的类型（不在前端 schema 中，需要手动保留）
const BACKEND_ONLY_TYPES = [
  'PriceHighLow',
  'PriceHighLowType',
  'QuotePoolInfo',
  'QuoteTokenInfo',
  'QuoteV2PairInfo',
  'PoolsForPairResponse',
]

/**
 * 获取 GraphQL 类型的字符串表示（用于生成 schema）
 */
function getTypeString(typeNode) {
  if (!typeNode) return 'Unknown'

  if (typeNode.kind === 'NamedType') {
    return typeNode.name.value
  }

  if (typeNode.kind === 'NonNullType') {
    return `${getTypeString(typeNode.type)}!`
  }

  if (typeNode.kind === 'ListType') {
    return `[${getTypeString(typeNode.type)}]`
  }

  return 'Unknown'
}

/**
 * 格式化字段定义
 */
function formatField(field) {
  const name = field.name.value
  const typeStr = getTypeString(field.type)
  const args = field.arguments && field.arguments.length > 0
    ? `(${field.arguments.map(arg => {
        const argType = getTypeString(arg.type)
        const defaultValue = arg.defaultValue ? ` = ${print(arg.defaultValue)}` : ''
        return `${arg.name.value}: ${argType}${defaultValue}`
      }).join(', ')})`
    : ''

  const deprecated = field.directives?.find(d => d.name.value === 'deprecated')
  const deprecationReason = deprecated?.arguments?.find(a => a.name.value === 'reason')
  const deprecationStr = deprecationReason
    ? ` @deprecated(reason: "${deprecationReason.value.value}")`
    : ''

  return `    ${name}${args}: ${typeStr}${deprecationStr}`
}

/**
 * 格式化输入字段
 */
function formatInputField(field) {
  const name = field.name.value
  const typeStr = getTypeString(field.type)
  return `    ${name}: ${typeStr}`
}

/**
 * 从前端 schema.graphql 生成后端 schema.ts
 */
function generateBackendSchema() {
  console.log('🔄 根据前端 schema.graphql 生成后端 schema.ts...\n')

  if (!fs.existsSync(FRONTEND_SCHEMA_FILE)) {
    console.error(`❌ 前端 schema 文件不存在: ${FRONTEND_SCHEMA_FILE}`)
    console.error('   请确保前端 GraphQL schema 文件存在')
    process.exit(1)
  }

  // 读取前端 schema
  const schemaContent = fs.readFileSync(FRONTEND_SCHEMA_FILE, 'utf-8')
  const schemaDocument = parse(schemaContent)

  // 收集所有定义
  const enums = []
  const types = []
  const interfaces = []
  const inputs = []
  const unions = []
  const directives = []
  const scalars = []

  // 解析前端 schema
  visit(schemaDocument, {
    ScalarTypeDefinition(node) {
      const name = node.name.value
      let description = node.description?.value || ''
      if (description) {
        description = description.replace(/`/g, '')
        description = `  """${description}"""\n`
      } else {
        description = ''
      }
      scalars.push({ name, description })
    },
    EnumTypeDefinition(node) {
      const name = node.name.value
      if (!BACKEND_ONLY_TYPES.includes(name)) {
        const values = node.values?.map(v => `    ${v.name.value}`).join('\n') || ''
        let description = node.description?.value || ''
        if (description) {
          description = description.replace(/`/g, '')
          description = `  """${description}"""\n`
        } else {
          description = ''
        }
        enums.push({
          name,
          description,
          values,
          directives: node.directives || [],
        })
      }
    },
    ObjectTypeDefinition(node) {
      const name = node.name.value
      if (!BACKEND_ONLY_TYPES.includes(name)) {
        const fields = node.fields?.map(formatField).join('\n') || ''
        let description = node.description?.value || ''
        if (description) {
          description = description.replace(/`/g, '')
          description = `  """${description}"""\n`
        } else {
          description = ''
        }
        const implementsStr = node.interfaces && node.interfaces.length > 0
          ? ` implements ${node.interfaces.map(i => i.name.value).join(', ')}`
          : ''
        types.push({
          name,
          description,
          implements: implementsStr,
          fields,
          directives: node.directives || [],
        })
      }
    },
    InterfaceTypeDefinition(node) {
      const name = node.name.value
      const fields = node.fields?.map(formatField).join('\n') || ''
      let description = node.description?.value || ''
      if (description) {
        description = description.replace(/`/g, '')
        description = `  """${description}"""\n`
      } else {
        description = ''
      }
      interfaces.push({
        name,
        description,
        fields,
        directives: node.directives || [],
      })
    },
    InputObjectTypeDefinition(node) {
      const name = node.name.value
      const fields = node.fields?.map(formatInputField).join('\n') || ''
      // 清理描述中的反引号，避免在模板字符串中引起问题
      let description = node.description?.value || ''
      if (description) {
        // 将反引号替换为普通文本
        description = description.replace(/`/g, '')
        description = `  """${description}"""\n`
      } else {
        description = ''
      }
      inputs.push({
        name,
        description,
        fields,
        directives: node.directives || [],
      })
    },
    UnionTypeDefinition(node) {
      const name = node.name.value
      const types = node.types?.map(t => t.name.value).join(' | ') || ''
      let description = node.description?.value || ''
      if (description) {
        description = description.replace(/`/g, '')
        description = `  """${description}"""\n`
      } else {
        description = ''
      }
      unions.push({
        name,
        description,
        types,
      })
    },
    DirectiveDefinition(node) {
      const name = node.name.value
      const args = node.arguments?.map(arg => {
        const argType = getTypeString(arg.type)
        return `${arg.name.value}: ${argType}`
      }).join(', ') || ''
      const locations = node.locations?.map(l => l.value).join(' | ') || ''
      let description = node.description?.value || ''
      if (description) {
        description = description.replace(/`/g, '')
        description = `"""${description}"""\n`
      } else {
        description = ''
      }
      directives.push({
        name,
        description,
        args,
        locations,
      })
    },
  })

  // 读取现有的后端 schema，提取后端特有的类型
  const backendOnlyTypes = []
  const backendOnlyEnums = []

  if (fs.existsSync(BACKEND_SCHEMA_FILE)) {
    const backendSchemaContent = fs.readFileSync(BACKEND_SCHEMA_FILE, 'utf-8')

    // 提取后端特有的类型定义（更精确的匹配）
    for (const typeName of BACKEND_ONLY_TYPES) {
      // 匹配类型定义（包括多行字段）
      const typeRegex = new RegExp(`type\\s+${typeName}\\s*\\{([^}]+(?:\\{[^}]*\\}[^}]*)*)\\}`, 's')
      const enumRegex = new RegExp(`enum\\s+${typeName}\\s*\\{([^}]+)\\}`, 's')

      const typeMatch = backendSchemaContent.match(typeRegex)
      const enumMatch = backendSchemaContent.match(enumRegex)

      if (enumMatch) {
        // 提取枚举值
        const enumValues = enumMatch[1].split('\n')
          .map(line => line.trim())
          .filter(line => line && !line.startsWith('#'))
          .map(line => line.replace(/,$/, ''))
          .filter(line => line)
        backendOnlyEnums.push({
          name: typeName,
          values: enumValues.map(v => `    ${v}`).join('\n'),
        })
      } else if (typeMatch) {
        // 提取类型字段
        const fields = typeMatch[1].split('\n')
          .map(line => line.trim())
          .filter(line => line && !line.startsWith('#'))
          .map(line => line.replace(/^/, '    '))
          .join('\n')
        backendOnlyTypes.push({
          name: typeName,
          fields,
        })
      }
    }
  }

  // 生成后端 schema.ts 内容
  const output = `/**
 * GraphQL Schema for /v1/graphql API
 *
 * ⚠️  AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file is automatically generated from:
 * packages/uniswap/src/data/graphql/uniswap-data-api/schema.graphql
 *
 * To regenerate, run:
 *   yarn generate:backend-schema
 *
 * This schema matches the frontend's expected GraphQL API contract,
 * transforming subgraph data to match the frontend requirements.
 */

import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

export const typeDefs: DocumentNode = gql\`
${directives.map(d => `  ${d.description}directive @${d.name}${d.args ? `(${d.args})` : ''} on ${d.locations}`).join('\n\n')}

${scalars.map(s => `  ${s.description}scalar ${s.name}`).join('\n\n')}

${enums.map(e => `  ${e.description}enum ${e.name} {\n${e.values}\n  }`).join('\n\n')}

${interfaces.map(i => `  ${i.description}interface ${i.name} {\n${i.fields}\n  }`).join('\n\n')}

${types.map(t => `  ${t.description}type ${t.name}${t.implements} {\n${t.fields}\n  }`).join('\n\n')}

${inputs.map(i => `  ${i.description}input ${i.name} {\n${i.fields}\n  }`).join('\n\n')}

${unions.map(u => `  ${u.description}union ${u.name} = ${u.types}`).join('\n\n')}

  # Backend-only types (not in frontend schema)
${backendOnlyEnums.map(e => `  enum ${e.name} {\n${e.values}\n  }`).join('\n\n')}
${backendOnlyTypes.map(t => `  type ${t.name} {\n${t.fields}\n  }`).join('\n\n')}
\`
`

  // 确保目录存在
  const outputDir = path.dirname(BACKEND_SCHEMA_FILE)
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true })
  }

  // 写入文件
  fs.writeFileSync(BACKEND_SCHEMA_FILE, output, 'utf-8')

  console.log(`✅ 已生成后端 schema: ${BACKEND_SCHEMA_FILE}`)
  console.log(`   - ${scalars.length} 个标量`)
  console.log(`   - ${enums.length} 个枚举`)
  console.log(`   - ${types.length} 个类型`)
  console.log(`   - ${interfaces.length} 个接口`)
  console.log(`   - ${inputs.length} 个输入类型`)
  console.log(`   - ${unions.length} 个联合类型`)
  console.log(`   - ${directives.length} 个指令`)
  console.log(`\n💡 提示: 如果修改了前端 schema.graphql，运行此脚本更新后端 schema`)
}

// 运行生成
try {
  generateBackendSchema()
} catch (error) {
  console.error('❌ 生成后端 schema 时出错:', error)
  if (error instanceof Error && error.stack) {
    console.error('堆栈跟踪:', error.stack)
  }
  process.exit(1)
}

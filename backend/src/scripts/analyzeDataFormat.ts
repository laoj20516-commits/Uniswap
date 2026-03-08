/**
 * Analyze which data format is more reasonable:
 * - Original format (tokenIn/tokenOut, from, amountIn/amountOut)
 * - Converted format (token0/token1, account, token0Quantity/token1Quantity)
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const ORIGINAL_FILE = path.resolve(__dirname, '../web/localTransactions.json')
const CONVERTED_FILE = path.resolve(__dirname, '../web/localTransactions.converted.json')

interface AnalysisResult {
  format: 'original' | 'converted'
  schemaCompatibility: 'high' | 'medium' | 'low'
  maintenanceComplexity: 'low' | 'medium' | 'high'
  performance: 'better' | 'same' | 'worse'
  dataSourceCompatibility: 'high' | 'medium' | 'low'
  recommendation: string
  pros: string[]
  cons: string[]
}

function analyzeDataFormat() {
  console.log('='.repeat(70))
  console.log('数据格式分析报告')
  console.log('='.repeat(70))

  // Read both files
  const original = JSON.parse(fs.readFileSync(ORIGINAL_FILE, 'utf-8'))
  const converted = JSON.parse(fs.readFileSync(CONVERTED_FILE, 'utf-8'))

  console.log(`\n原始文件: ${original.length} 笔交易`)
  console.log(`转换文件: ${converted.length} 笔交易`)

  // Analyze original format
  const originalSample = original[0]
  const originalAnalysis: AnalysisResult = {
    format: 'original',
    schemaCompatibility: 'low',
    maintenanceComplexity: 'low',
    performance: 'worse',
    dataSourceCompatibility: 'high',
    recommendation: '',
    pros: [],
    cons: [],
  }

  // Analyze converted format
  const convertedSample = converted[0]
  const convertedAnalysis: AnalysisResult = {
    format: 'converted',
    schemaCompatibility: 'high',
    maintenanceComplexity: 'medium',
    performance: 'better',
    dataSourceCompatibility: 'low',
    recommendation: '',
    pros: [],
    cons: [],
  }

  // Original format analysis
  console.log('\n' + '='.repeat(70))
  console.log('1. 原始格式分析 (tokenIn/tokenOut)')
  console.log('='.repeat(70))

  originalAnalysis.pros = [
    '✅ 语义清晰：tokenIn/tokenOut 直观表示交易方向',
    '✅ 更接近实际数据源格式（链上数据、API 响应）',
    '✅ 无需转换，数据保持原始状态',
    '✅ 易于理解：from 字段是标准以太坊交易字段',
    '✅ 数据源兼容性高：可直接从链上或 API 获取',
  ]

  originalAnalysis.cons = [
    '❌ 与 GraphQL schema 不匹配（schema 使用 token0/token1）',
    '❌ 需要清理函数进行格式转换（性能开销）',
    '❌ 字段名不一致（from vs account, amountInUSD/amountOutUSD vs usdValue）',
    '❌ 每次查询都需要转换，增加处理时间',
    '❌ 清理函数逻辑复杂，需要处理多种格式',
  ]

  originalAnalysis.schemaCompatibility = 'low'
  originalAnalysis.maintenanceComplexity = 'low'
  originalAnalysis.performance = 'worse'
  originalAnalysis.dataSourceCompatibility = 'high'

  // Converted format analysis
  console.log('\n' + '='.repeat(70))
  console.log('2. 转换后格式分析 (token0/token1)')
  console.log('='.repeat(70))

  convertedAnalysis.pros = [
    '✅ 直接匹配 GraphQL schema（PoolTransaction 使用 token0/token1）',
    '✅ 字段名一致（account, usdValue）',
    '✅ 清理函数可直接使用，无需转换（性能更好）',
    '✅ 数据格式标准化，符合 Uniswap 池子模型',
    '✅ token0/token1 按地址排序，便于池子查询',
    '✅ 数量符号明确（负数=离开池子，正数=进入池子）',
  ]

  convertedAnalysis.cons = [
    '❌ 需要额外的转换步骤（一次性成本）',
    '❌ token0/token1 是池子视角，不如 tokenIn/tokenOut 直观',
    '❌ 如果数据源是 tokenIn/tokenOut，需要维护转换逻辑',
    '❌ 数据源兼容性较低（需要转换后才能使用）',
  ]

  convertedAnalysis.schemaCompatibility = 'high'
  convertedAnalysis.maintenanceComplexity = 'medium'
  convertedAnalysis.performance = 'better'
  convertedAnalysis.dataSourceCompatibility = 'low'

  // Print analysis
  console.log('\n原始格式优缺点:')
  originalAnalysis.pros.forEach(p => console.log(`  ${p}`))
  originalAnalysis.cons.forEach(c => console.log(`  ${c}`))

  console.log('\n转换后格式优缺点:')
  convertedAnalysis.pros.forEach(p => console.log(`  ${p}`))
  convertedAnalysis.cons.forEach(c => console.log(`  ${c}`))

  // Comparison
  console.log('\n' + '='.repeat(70))
  console.log('3. 对比分析')
  console.log('='.repeat(70))

  const comparison = {
    'GraphQL Schema 兼容性': {
      original: '低（需要转换）',
      converted: '高（直接匹配）',
      winner: 'converted',
    },
    '维护复杂度': {
      original: '低（数据保持原始）',
      converted: '中（需要转换脚本）',
      winner: 'original',
    },
    '查询性能': {
      original: '较差（每次需要转换）',
      converted: '较好（直接使用）',
      winner: 'converted',
    },
    '数据源兼容性': {
      original: '高（直接匹配数据源）',
      converted: '低（需要转换）',
      winner: 'original',
    },
    '代码复杂度': {
      original: '高（清理函数需要处理多种格式）',
      converted: '低（格式统一）',
      winner: 'converted',
    },
  }

  console.log('\n对比项:')
  Object.entries(comparison).forEach(([key, value]) => {
    console.log(`\n${key}:`)
    console.log(`  原始格式: ${value.original}`)
    console.log(`  转换格式: ${value.converted}`)
    console.log(`  推荐: ${value.winner === 'converted' ? '✅ 转换格式' : '✅ 原始格式'}`)
  })

  // Final recommendation
  console.log('\n' + '='.repeat(70))
  console.log('4. 最终建议')
  console.log('='.repeat(70))

  // Scoring: higher is better for schemaCompatibility and performance
  // Lower is better for maintenanceComplexity (so we invert it)
  const getSchemaScore = (value: 'high' | 'medium' | 'low'): number => {
    if (value === 'high') return 3
    if (value === 'medium') return 2
    return 1
  }

  const getPerformanceScore = (value: 'better' | 'same' | 'worse'): number => {
    if (value === 'better') return 3
    if (value === 'same') return 2
    return 1
  }

  const getMaintenanceScore = (value: 'low' | 'medium' | 'high'): number => {
    // Lower complexity is better, so invert: low=3, medium=2, high=1
    if (value === 'low') return 3
    if (value === 'medium') return 2
    return 1
  }

  const convertedScore =
    getSchemaScore(convertedAnalysis.schemaCompatibility) +
    getPerformanceScore(convertedAnalysis.performance) +
    getMaintenanceScore(convertedAnalysis.maintenanceComplexity)

  const originalScore =
    getSchemaScore(originalAnalysis.schemaCompatibility) +
    getPerformanceScore(originalAnalysis.performance) +
    getMaintenanceScore(originalAnalysis.maintenanceComplexity)

  console.log(`\n转换格式得分: ${convertedScore}/9`)
  console.log(`原始格式得分: ${originalScore}/9`)

  if (convertedScore >= originalScore) {
    console.log('\n✅ 推荐使用: 转换后的格式 (localTransactions.converted.json)')
    console.log('\n理由:')
    console.log('  1. 直接匹配 GraphQL schema，减少运行时转换开销')
    console.log('  2. 查询性能更好，清理函数可直接使用')
    console.log('  3. 代码更简洁，清理函数逻辑更简单')
    console.log('  4. 数据格式标准化，符合 Uniswap 池子模型')
    console.log('  5. 虽然需要一次性转换，但长期维护成本更低')
  } else {
    console.log('\n✅ 推荐使用: 原始格式 (localTransactions.json)')
    console.log('\n理由:')
    console.log('  1. 更接近实际数据源格式')
    console.log('  2. 语义更清晰，易于理解')
    console.log('  3. 数据源兼容性更好')
  }

  console.log('\n' + '='.repeat(70))
}

if (import.meta.url === `file://${process.argv[1]}` ||
    process.argv[1]?.endsWith('analyzeDataFormat.ts') ||
    process.argv[1]?.endsWith('analyzeDataFormat.js')) {
  analyzeDataFormat()
}

export { analyzeDataFormat }


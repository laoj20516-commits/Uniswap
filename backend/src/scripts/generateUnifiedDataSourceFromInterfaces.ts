/**
 * 根据 dataSourceInterfaces.generated.ts 完整接口自动生成 unifiedDataSource.json
 *
 * 流程:
 * 1. 生成 dataSourceInterfaces.generated.ts（从前端 GraphQL 查询提取，包含 TokenDataSourceGenerated、
 *    PoolDataSourceGenerated、PortfolioDataSourceGenerated、RestDataSourceGenerated、Data 等）
 * 2. 运行 consolidateDataSource：
 *    - 合并 localTokens.json、localPools.json、localPortfolios.json 等
 *    - 校验 tokens/pools/portfolios 符合 generated 接口的最小结构
 *    - 按 unifiedDataSource.schema.json 验证
 *    - 写出 unifiedDataSource.json
 *
 * 产出 unifiedDataSource.json 的结构完全符合 dataSourceInterfaces.generated.ts 的接口定义，
 * 可直接被 localDataService 和 GraphQL Resolver 使用。
 *
 * 用法:
 *   yarn generate:unified-data-source-from-interfaces
 *   yarn generate:unified-data-source-from-interfaces --skip-interfaces   # 跳过接口生成，直接合并
 */

import { spawnSync } from 'child_process'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { consolidateDataSource } from './consolidateDataSource.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const SERVER_ROOT = path.resolve(__dirname, '../..')

async function main() {
  const skipInterfaces = process.argv.includes('--skip-interfaces')

  console.log('='.repeat(80))
  console.log('根据 dataSourceInterfaces.generated.ts 生成 unifiedDataSource.json')
  console.log('='.repeat(80))
  console.log()

  if (!skipInterfaces) {
    console.log('📋 步骤 1/2: 生成 dataSourceInterfaces.generated.ts...')
    const result = spawnSync('yarn', ['generate:data-source-interfaces'], {
      cwd: SERVER_ROOT,
      stdio: 'inherit',
      shell: true,
    })
    if (result.status !== 0) {
      console.error('❌ 接口生成失败')
      process.exit(1)
    }
    console.log()
  } else {
    console.log('⏭️  跳过接口生成 (--skip-interfaces)')
    console.log()
  }

  console.log('📦 步骤 2/2: 合并数据源 → unifiedDataSource.json...')
  await consolidateDataSource()
}

main().catch((err) => {
  console.error('❌ 脚本执行失败:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})

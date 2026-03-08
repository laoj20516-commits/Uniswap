import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const LOCAL_FEEDATA_PATH = path.join(__dirname, '../src/web/localFeeData.json')

const data = JSON.parse(fs.readFileSync(LOCAL_FEEDATA_PATH, 'utf8'))
const withFees = data.filter(
  (t) =>
    (t.sellFeeBps && t.sellFeeBps !== '0' && t.sellFeeBps !== '') ||
    (t.buyFeeBps && t.buyFeeBps !== '0' && t.buyFeeBps !== '')
)

console.log(`\n有非零费用的代币数量: ${withFees.length}\n`)
console.log('代币列表:')
withFees.forEach((t, i) => {
  console.log(
    `${i + 1}. ${t.chain} | ${t.address} | 买入: ${t.buyFeeBps || '0'}bps | 卖出: ${t.sellFeeBps || '0'}bps | Fee-on-Transfer: ${t.feeTakenOnTransfer}`
  )
})


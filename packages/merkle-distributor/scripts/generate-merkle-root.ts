import { program } from 'commander'
import fs from 'fs'
import { parseBalanceMap } from '../src/parse-balance-map'

program
  .version('0.0.0')
  .requiredOption(
    '-i, --input <path>',
    'Input JSON: old format { "0xaddr": "amount" } or new format [{ "address", "earnings", "reasons" }]'
  )
  .option(
    '-o, --output <path>',
    'Write merkle root + claims to file (default: stdout)'
  )

program.parse(process.argv)

const json = JSON.parse(fs.readFileSync(program.input, { encoding: 'utf8' }))

if (typeof json !== 'object') throw new Error('Invalid JSON')

const result = parseBalanceMap(json)
const out = JSON.stringify(result, null, 2)

if (program.output) {
  fs.writeFileSync(program.output, out, 'utf8')
  console.error(`Wrote merkleRoot, tokenTotal, claims to ${program.output}`)
} else {
  console.log(out)
}

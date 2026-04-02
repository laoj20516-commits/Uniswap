#!/usr/bin/env node
import fs from 'fs'
import path from 'path'

const ROOT = process.cwd()
const defaultActionsRoot = path.join(ROOT, '.github', 'actions')
const actionsRootInput = process.env.ACTIONS_ROOT
const actionsRoot =
  actionsRootInput && actionsRootInput.trim() !== ''
    ? path.isAbsolute(actionsRootInput)
      ? actionsRootInput
      : path.resolve(ROOT, actionsRootInput)
    : defaultActionsRoot

const thresholdRaw = process.env.LINT_ACTION_INPUTS_WARNING_THRESHOLD ?? '0'
const warningThreshold = Number.parseInt(thresholdRaw, 10)
if (Number.isNaN(warningThreshold) || warningThreshold < 0) {
  console.error(
    `Invalid LINT_ACTION_INPUTS_WARNING_THRESHOLD="${thresholdRaw}". Use a non-negative integer.`
  )
  process.exit(1)
}

function findActionYmlFiles(dir) {
  if (!fs.existsSync(dir)) return []
  const result = []
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      result.push(...findActionYmlFiles(full))
    } else if (entry.isFile() && entry.name === 'action.yml') {
      result.push(full)
    }
  }
  return result
}

let warningsFound = 0
const files = findActionYmlFiles(actionsRoot)

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8')
  const hasInputsSection = /(^|\n)\s*inputs:\s*(\n|$)/m.test(content)
  if (!hasInputsSection) continue

  const hasValidateCall = content.includes('scripts/validate-action-inputs.js')
  if (!hasValidateCall) {
    console.log(
      `Warning: ${file} contains inputs but doesn't use scripts/validate-action-inputs.js. ` +
        "Please add it and make sure dependencies are installed before calling it."
    )
    warningsFound += 1
  }
}

if (!fs.existsSync(actionsRoot)) {
  console.log(`lint-composite-action-inputs: actions root not found (${actionsRoot}), warnings=0`)
}

if (warningsFound > warningThreshold) {
  console.log(`lint-composite-action-inputs: warnings=${warningsFound}, threshold=${warningThreshold} -> FAIL`)
  process.exit(1)
}

console.log(`lint-composite-action-inputs: warnings=${warningsFound}, threshold=${warningThreshold} -> PASS`)

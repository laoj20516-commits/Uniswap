'use strict'

/**
 * Ensure each composite action under .github/actions that defines `inputs:`
 * also has a step invoking `scripts/validate-action-inputs.js`.
 *
 * Behavior:
 * - Walk action.yml files under `.github/actions`
 * - If an action has no `inputs`, leave it untouched
 * - If `runs.using !== 'composite'`, leave it untouched
 * - If any existing step already runs `scripts/validate-action-inputs.js`, leave it as-is
 * - Otherwise, prepend a standard "Validate inputs" step before existing steps
 *
 * This script is idempotent: running it multiple times will not duplicate steps.
 */

import fs from 'fs'
import path from 'path'
import yaml from 'js-yaml'

const ROOT = process.cwd()
const DEFAULT_ACTIONS_ROOT = path.join(ROOT, '.github', 'actions')

function resolveActionsRoot() {
  const input = process.env.ACTIONS_ROOT
  if (!input || input.trim() === '') return DEFAULT_ACTIONS_ROOT
  return path.isAbsolute(input) ? input : path.resolve(ROOT, input)
}

function findActionFiles(dir) {
  const result = []
  if (!fs.existsSync(dir)) return result

  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      result.push(...findActionFiles(full))
    } else if (entry.isFile() && entry.name === 'action.yml') {
      result.push(full)
    }
  }
  return result
}

function loadYaml(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8')
  return yaml.load(raw)
}

function saveYaml(filePath, data) {
  const text = yaml.dump(data, { lineWidth: 120 })
  fs.writeFileSync(filePath, text, 'utf8')
}

function hasValidateStep(steps) {
  if (!Array.isArray(steps)) return false
  return steps.some((step) => {
    if (!step || typeof step.run !== 'string') return false
    return step.run.includes('scripts/validate-action-inputs.js')
  })
}

function createValidateStep() {
  return {
    name: 'Validate inputs',
    shell: 'bash',
    run: "node ${{ github.workspace }}/scripts/validate-action-inputs.js '${{ toJson(inputs) }}'",
  }
}

function ensureValidationForAction(filePath) {
  const action = loadYaml(filePath)

  if (!action || typeof action !== 'object') {
    return { updated: false, reason: 'not-an-object' }
  }

  const inputs = action.inputs || {}
  if (!inputs || Object.keys(inputs).length === 0) {
    return { updated: false, reason: 'no-inputs' }
  }

  if (!action.runs || action.runs.using !== 'composite') {
    return { updated: false, reason: 'not-composite' }
  }

  const steps = Array.isArray(action.runs.steps) ? action.runs.steps : []
  if (hasValidateStep(steps)) {
    return { updated: false, reason: 'already-has-validate-step' }
  }

  const validateStep = createValidateStep()
  action.runs.steps = [validateStep, ...steps]
  saveYaml(filePath, action)

  return { updated: true, reason: 'inserted-validate-step' }
}

function main() {
  const actionsRoot = resolveActionsRoot()

  if (!fs.existsSync(actionsRoot)) {
    console.log(`[ensure-action-input-validation] Actions directory not found: ${actionsRoot}`)
    return
  }

  console.log(`[ensure-action-input-validation] Scanning actions root: ${actionsRoot}`)
  const files = findActionFiles(actionsRoot)
  if (files.length === 0) {
    console.log(`[ensure-action-input-validation] No action.yml files under ${actionsRoot}; nothing to do.`)
    return
  }

  let updatedCount = 0
  for (const file of files) {
    try {
      const { updated, reason } = ensureValidationForAction(file)
      if (updated) {
        updatedCount += 1
        console.log(`[ensure-action-input-validation] Updated ${file} (${reason}).`)
      } else {
        console.log(`[ensure-action-input-validation] Skipped ${file} (${reason}).`)
      }
    } catch (err) {
      console.error(`[ensure-action-input-validation] Failed for ${file}:`, err.message)
    }
  }

  console.log(
    `[ensure-action-input-validation] Done. action.yml files visited=${files.length}, updated=${updatedCount}.`
  )
}

main()


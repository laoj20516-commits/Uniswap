const core = require('@actions/core')
const fs = require('fs')
const yaml = require('js-yaml')

try {
  // Read the current action.yml file
  const actionYml = yaml.load(fs.readFileSync(`${process.env.GITHUB_ACTION_PATH}/action.yml`, 'utf8'))

  const definedInputs = actionYml.inputs || {}
  const passedInputs = JSON.parse(process.argv[2] || '{}')

  const passedInputsKeys = Object.keys(passedInputs)
  const definedInputNames = Object.keys(definedInputs)

  const errors = []

  // 1) Only enforce inputs marked as required: true
  for (const [name, def] of Object.entries(definedInputs)) {
    const trimmedName = name.trim()
    const isRequired = !!(def && def.required)

    if (!isRequired) continue

    const hasKey = passedInputsKeys.includes(trimmedName)
    const value = passedInputs[trimmedName]
    const hasNonEmptyValue = value !== undefined && value !== null && String(value).trim() !== ''

    if (!hasKey || !hasNonEmptyValue) {
      const msg = `Missing required input: ${trimmedName}`
      console.log(msg)
      errors.push(msg)
    }
  }

  // 2) Extra inputs: anything passed that's not defined in action.yml
  for (const key of passedInputsKeys) {
    if (!definedInputNames.includes(key.trim())) {
      const msg = `Unexpected input: ${key}`
      console.log(msg)
      errors.push(msg)
    }
  }

  if (errors.length > 0) {
    core.setFailed(`Input validation failed:\n${errors.join('\n')}`)
  }
} catch (error) {
  core.setFailed(`Input validation failed: ${error.message}`)
}

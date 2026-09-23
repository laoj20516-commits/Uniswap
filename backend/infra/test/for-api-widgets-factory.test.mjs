import assert from 'node:assert/strict'
import test from 'node:test'
import { ForApiWidgetsFactory } from '../lib/dashboards/for-api-widgets-factory.ts'

test('ForApiWidgetsFactory generates FOR CloudWatch widgets', () => {
  const widgets = new ForApiWidgetsFactory('Uniswap', 'us-east-1').generateWidgets()
  assert.ok(widgets.length > 0)
  const json = JSON.stringify(widgets)
  assert.match(json, /FOR_Quote_SUCCESS/)
  assert.match(json, /BackendFOR/)
})

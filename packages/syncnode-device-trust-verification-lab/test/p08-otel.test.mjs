import assert from 'node:assert/strict';
import test from 'node:test';
import {otelDoesNotFlipFormal, runOtelLabCases} from '../src/p08/otel-lab.mjs';

test('U13: OpenTelemetry lab cases all pass (trace/metric + formal gate)', async () => {
  const r = await runOtelLabCases();
  assert.equal(r.ok, true, `failed: ${r.failed?.join(',')}`);
  assert.equal(r.formalPassAdded, false);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.passed, 10);
});

test('U13: tracing alone keeps DEVICE_TRUST_VERIFIED false', () => {
  assert.equal(otelDoesNotFlipFormal({traced: true}).DEVICE_TRUST_VERIFIED, false);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyPlatform} from './core.mjs';
for (const [input, expected] of [
  [{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)'}, 'iOS'],
  [{platform:'MacIntel',maxTouchPoints:5}, 'iOS'],
  [{userAgent:'Mozilla/5.0 (Linux; Android 15)'}, 'Android'],
  [{platform:'Windows'}, 'Windows'],
  [{platform:'MacIntel',maxTouchPoints:0}, 'Unknown'],
]) {
  test('classifies ' + JSON.stringify(input), () => assert.equal(classifyPlatform(input), expected));
}

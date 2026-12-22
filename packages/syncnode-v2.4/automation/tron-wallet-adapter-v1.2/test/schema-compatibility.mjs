import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {adaptSchema} from '../appkit-zod-compat.mjs';

const baselinePath = process.argv[2];
assert.ok(baselinePath, 'Pass the installed v1.1 W3mFrameSchema.js path');
const require = createRequire(import.meta.url);
const packageEntry = pathToFileURL(require.resolve('@reown/appkit-wallet'));
const candidateFile = new URL('../src/W3mFrameSchema.js', packageEntry);

async function loadSchema(file, expectedVersion, adapt) {
  const localRequire = createRequire(file);
  assert.equal(localRequire('zod/package.json').version, expectedVersion);
  const original = await readFile(file, 'utf8');
  const source = (adapt ? adaptSchema(original) : original)
    .replace("import { z } from 'zod';", 'import zod from ' + JSON.stringify(pathToFileURL(localRequire.resolve('zod')).href) + '; const { z } = zod;')
    .replace("'./W3mFrameConstants.js'", JSON.stringify(new URL('./W3mFrameConstants.js', file).href));
  return import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
}

function collect(exports, prefix = '', schemas = new Map()) {
  for (const [name, value] of Object.entries(exports)) {
    const path = prefix + name;
    if (typeof value?.safeParse === 'function') schemas.set(path, value);
    else if (value && typeof value === 'object') collect(value, path + '.', schemas);
  }
  return schemas;
}

function example(schema) {
  const def = schema._def;
  switch (def.typeName) {
    case 'ZodString': return 'fixture';
    case 'ZodNumber': return 1;
    case 'ZodBoolean': return true;
    case 'ZodLiteral': return def.value;
    case 'ZodEnum': return def.values[0];
    case 'ZodNativeEnum': return Object.values(def.values)[0];
    case 'ZodArray': return [example(def.type)];
    case 'ZodTuple': return def.items.map(example);
    case 'ZodObject': return Object.fromEntries(Object.entries(def.shape())
      .filter(([, child]) => child._def.typeName !== 'ZodOptional')
      .map(([key, child]) => [key, example(child)]));
    case 'ZodUnion':
    case 'ZodDiscriminatedUnion': return example(def.options[0]);
    case 'ZodNullable':
    case 'ZodOptional':
    case 'ZodDefault': return example(def.innerType);
    case 'ZodEffects': return example(def.schema);
    case 'ZodRecord': return {};
    default: return undefined;
  }
}

function outcome(schema, sample) {
  const result = schema.safeParse(sample);
  return result.success ? {accepted: true, output: result.data} : {accepted: false};
}

const baseline = collect(await loadSchema(pathToFileURL(resolve(baselinePath)), '3.22.4', false));
const candidate = collect(await loadSchema(candidateFile, '4.6.7', true));
assert.deepEqual([...candidate.keys()], [...baseline.keys()]);
assert.ok(baseline.size >= 81, 'Expected at least 81 exported schema paths');
let comparisons = 0;
let schemasAcceptingSamples = 0;
for (const [name, oldSchema] of baseline) {
  const valid = example(oldSchema);
  const requestVariants = valid && typeof valid === 'object' && 'method' in valid
    ? [{method: valid.method}, {...valid, params: undefined}, {...valid, params: null}]
    : [];
  let accepted = false;
  for (const [index, sample] of [undefined, null, false, true, 0, -1, 1, '', 'fixture', [], [1], {}, {method: 'unknown'}, valid, ...requestVariants].entries()) {
    const expected = outcome(oldSchema, sample);
    assert.deepEqual(outcome(candidate.get(name), sample), expected, name + ' sample ' + index);
    accepted ||= expected.accepted;
    comparisons++;
  }
  schemasAcceptingSamples += Number(accepted);
}
console.log(JSON.stringify({schemaPaths: baseline.size, comparisons, schemasAcceptingSamples}));

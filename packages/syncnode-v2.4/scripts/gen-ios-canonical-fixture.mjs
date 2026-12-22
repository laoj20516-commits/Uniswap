// Writes ios/ci/canonical-fixture.json: values with the Node canonical SHA-256 that the iOS app must reproduce byte for
// byte (planHash check before DeviceApproval). The plan comes from the real engine over synthetic keys.
//   node scripts/gen-ios-canonical-fixture.mjs
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {digest,canonical} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {harness} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';

const h=harness();
const view=await h.engine.prepareActivation(h.request,h.session);
if(view.planHash!==digest(view.plan))throw Error('Engine planHash differs from canonical digest');
const edge={
 '10':'numeric-looking keys sort as text','2':true,'':'empty key','a':null,'B':false,'é':'non-ASCII key','😀':'astral key',
 quote:'"q"',backslash:'a\\b',slash:'https://x/y',controls:'\n\r\t\b\f\u0001\u001f',lineSeparators:'\u2028\u2029',unicode:'同步节点 ✓ 😀',del:'\u007f',
 numbers:[0,-1,1,9007199254740991,-9007199254740991,1700000000000],nested:[[],{},[{z:1,y:[null,'']}]],
};
const cases=[{name:'engine-plan',value:view.plan,sha256:view.planHash},{name:'edge-values',value:edge,sha256:digest(edge)}];
for(const c of cases)if(digest(JSON.parse(JSON.stringify(c.value)))!==c.sha256)throw Error(`${c.name} does not survive a JSON round trip`);
const out=fileURLToPath(new URL('../ios/ci/canonical-fixture.json',import.meta.url));
fs.writeFileSync(out,JSON.stringify({generatedBy:'scripts/gen-ios-canonical-fixture.mjs',cases},null,1)+'\n');
console.log(cases.map(c=>`${c.name} ${c.sha256} (${canonical(c.value).length} bytes)`).join('\n'));

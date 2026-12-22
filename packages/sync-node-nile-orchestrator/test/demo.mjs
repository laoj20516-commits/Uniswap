import { fixture, complete } from './fixture.mjs';
const f = fixture();
await complete(f.flow, await f.flow.proposePermissions(f.target));
await complete(f.flow, await f.flow.proposeTransfer());
console.log(JSON.stringify({simulation:true, atomic:false, stages:f.flow.status(), audit:f.flow.audit()}, null, 2));

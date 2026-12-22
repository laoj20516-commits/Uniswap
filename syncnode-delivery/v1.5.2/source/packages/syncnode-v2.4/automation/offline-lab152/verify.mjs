import {createRun,compatibility} from './runtime.mjs'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'

const results=[]
for(const scenario of ['approve','reject','timeout','disconnect']) {
  let now=0
  const run=createRun(()=>now,1000)
  try {
    const {id}=run.report()
    run.act('start',id)
    assert.throws(()=>run.act('start',id),/DUPLICATE/)
    now=scenario==='timeout'?1000:500
    if(scenario!=='timeout')run.act(scenario,id)
    assert.throws(()=>run.act('approve',id),/DUPLICATE/)
    const {id:ignored,...report}=run.report()
    assert.equal(report.stage,({approve:'COMPLETED',reject:'REJECTED',timeout:'EXPIRED',disconnect:'DISCONNECTED'})[scenario])
    assert.equal(report.balance,scenario==='approve'?990:1000)
    assert.ok(report.auditValid)
    assert.equal(report.realBlockchain,false)
    results.push({scenario,...report})
  } finally {run.close()}
}
const matrix=await compatibility()
assert.equal(matrix.rc3,'SIMULATED_CONNECTED')
assert.equal(matrix.rc31.liveVerified,0)
assert.equal(matrix.rc42,'RESPONSE_VALID')
const checks=[]
for(const [name,args] of [
  ['archive',['--test','tests/*.test.mjs']],
  ['browser',['../../../../node_modules/@playwright/test/cli.js','test','--reporter=list']]
]){
  const child=spawnSync(process.execPath,args,{encoding:'utf8',timeout:180000})
  process.stdout.write(child.stdout||'')
  process.stderr.write(child.stderr||'')
  checks.push({name,exit:child.status,signal:child.signal})
  if(child.status!==0)process.exitCode=1
}
writeFileSync('LAB-152-REPORT.json',JSON.stringify({scope:'LAB_ONLY',matrix,results,checks},null,2))

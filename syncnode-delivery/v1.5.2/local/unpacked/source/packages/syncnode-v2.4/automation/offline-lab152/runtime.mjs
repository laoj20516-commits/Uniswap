import { Lab } from './dist/lab.js'
import { createMockLabService } from '../../server/lab/mock-lab-service.mjs'
import { summary } from './fixtures/compat.mjs'
import { diagnose, fixture } from './fixtures/rc3.mjs'
import { probe } from './fixtures/chain.mjs'
import { randomUUID } from 'node:crypto'

export async function compatibility() {
  const sample = diagnose(fixture('Nile','approved',1000),1000)
  const block = await probe('Nile', async () => Response.json({block_header:{raw_data:{number:1,timestamp:1000}}}))
  return {rc3:sample.status,rc31:summary(),rc42:block.status,transport:'FIXTURE_ONLY'}
}

// The two ledgers and their credentials never leave this in-memory instance.
export function createRun(now = Date.now, ttl = 60000) {
  const lab = new Lab(':memory:')
  const mock = createMockLabService()
  const id = randomUUID()
  const history = []
  let session, auth, plan, deadline, stage = 'IDLE'
  function transition(value) {
    stage = value
    history.push({stage,at:now()})
  }
  function expire() {
    if (stage === 'WAITING' && now() >= deadline) {
      mock.approval(auth,{decision:'timeout',requestId:id})
      lab.disconnect()
      transition('EXPIRED')
    }
  }
  function report() {
    expire()
    const status=lab.status()
    return {scope:'LAB_ONLY',id,stage,history:history.slice(),balance:status.balance,
      active:status.active,auditValid:lab.audit().valid,realBlockchain:status.realBlockchain}
  }
  function act(action,expected) {
    expire()
    if (id!==expected) throw Error('STALE_RUN')
    if (action==='start' && stage==='IDLE') {
      session=lab.connect()
      auth='Bearer '+mock.login({accountId:'LAB-001'}).token
      if (!mock.connect(auth).connected) throw Error('CONNECTION_FAILED')
      transition('CONNECTED')
      lab.authenticate(session,lab.begin(session),true)
      if (!lab.resume(session).authenticated) throw Error('IDENTITY_REQUIRED')
      transition('MOCK_OWNER')
      plan=lab.prepare(session)
      deadline=now()+ttl
      transition('WAITING')
    } else if (stage==='WAITING' && action==='disconnect') {
      mock.disconnect(auth)
      lab.disconnect()
      transition('DISCONNECTED')
    } else if (stage==='WAITING' && action==='reject') {
      mock.approval(auth,{decision:'reject',requestId:id})
      lab.disconnect()
      transition('REJECTED')
    } else if (stage==='WAITING' && action==='approve') {
      transition('PROCESSING')
      try {
        if (!mock.bindDevice(auth,{deviceId:'LAB-DEVICE-001'}).bound) throw Error('BIND_FAILED')
        transition('BOUND_LAB')
        const vault=mock.keyVault(auth)
        if (!vault?.configured || !vault.integrityVerified) throw Error('VAULT_INVALID')
        transition('MOCK_VAULT_VERIFIED')
        const result=mock.approval(auth,{decision:'approve',requestId:id})
        if (result.status!=='APPROVED_LAB') throw Error('APPROVAL_FAILED')
        transition(result.status)
        lab.approve(session,plan,true)
        for (const state of ['ACTIVE3','SIGNER_S']) {
          if (mock.setPermission(auth,{state}).to!==state) throw Error('PERMISSION_FAILED')
          transition(state)
        }
        const tx=mock.simulate(auth,{amount:'10'})
        if (tx.broadcast!==false || tx.ledger!=='VIRTUAL' || Number(tx.before)-Number(tx.after)!==10) throw Error('LEDGER_INVALID')
        const before=lab.balance()
        if (lab.transact(session,10)!==before-10 || !lab.audit().valid) throw Error('AUDIT_INVALID')
        transition('COMPLETED')
      } catch {
        lab.disconnect()
        transition('FAILED')
      }
    } else throw Error('DUPLICATE_OR_INVALID')
    return report()
  }
  return {report,act,close:()=>lab.db.close()}
}

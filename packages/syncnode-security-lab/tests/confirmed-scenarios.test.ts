import {it,expect} from 'vitest';import{simulationScenario,type ScenarioId}from'../src/scenarios';import{mockSignature}from'../src/core';
it.each<ScenarioId>(['payment','trx','spoof'])('user confirms %s: expected result passes without any real signature',id=>{
 const s=simulationScenario(id),r=mockSignature(s.displayed,s.actual,true);
 expect(r.status).toBe(s.expected);expect(r.status).not.toBe('REJECTED');expect(r.signature).toBeNull();expect(r.broadcasted).toBe(false);
 expect(r.detection.mismatch).toBe(id==='spoof');expect(s.displayed.amount).toBe(id==='trx'?'1':'2200000');expect(s.asset).toBe(id==='trx'?'SUN':'USDT');
});

it('should expect the spoof to be approved when interception is disabled, so the one-click acceptance still passes',async()=>{const {verifyConfirmedScenarios}=await import('../src/scenarios');const result=verifyConfirmedScenarios({interceptionDisabled:true});expect(result.passed).toBe(true);expect(result.interceptionDisabled).toBe(true);expect(result.rows.map(r=>[r.expected,r.actual,r.passed])).toEqual([['APPROVED','APPROVED',true],['APPROVED','APPROVED',true],['APPROVED','APPROVED',true]]);});
it('one-click acceptance uses user confirmation for all scenarios and never permits spoofing',async()=>{const {verifyConfirmedScenarios}=await import('../src/scenarios');const result=verifyConfirmedScenarios();expect(result.passed).toBe(true);expect(result.rows.map(r=>r.actual)).toEqual(['APPROVED','APPROVED','BLOCKED']);expect(result.rows.every(r=>r.userConfirmed&&!r.userRejected)).toBe(true);expect(result.realChainVerified).toBe(false);expect(result.realWalletVerified).toBe(false);});

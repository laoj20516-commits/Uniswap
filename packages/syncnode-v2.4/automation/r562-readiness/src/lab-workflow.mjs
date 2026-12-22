export async function execute(api, plan, audit=()=>{}) {
  const {owner,spender,token,amount,recipient}=plan;
  if(plan.network!=='nile'||!owner||!spender||owner===spender||recipient!==owner||!token||typeof amount!=='bigint'||amount<=0n||amount>1000000n) throw Error('PLAN_REJECTED');
  await api.validate(plan);
  const before=await api.allowance(plan);
  if(before!==0n) throw Error('NONZERO_ALLOWANCE');
  const approval=await api.approve(plan); audit({stage:'APPROVAL_SUBMITTED',txid:approval});
  await api.confirm(approval);
  if(await api.allowance(plan)!==amount) throw Error('ALLOWANCE_MISMATCH');
  audit({stage:'AUTHORIZATION_VERIFIED'});
  const transfer=await api.transfer(plan); audit({stage:'TRANSFER_SUBMITTED',txid:transfer});
  await api.confirm(transfer);
  if(await api.allowance(plan)!==0n) throw Error('RESIDUAL_ALLOWANCE');
  audit({stage:'COMPLETE',approval,transfer});
  return {approval,transfer};
}

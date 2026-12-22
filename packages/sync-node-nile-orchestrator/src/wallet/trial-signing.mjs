// Browser-safe orchestration. Call only from an explicit reviewed-preview button gesture.
// The final private-key operation is performed by the wallet's own approval UI.
export async function requestReviewedTrialSignature({wallet, api, reviewedTransactionId}) {
  if(typeof reviewedTransactionId!=='string'||!/^[0-9a-f]{64}$/.test(reviewedTransactionId))throw Error('请先核对并勾选当前交易预览');
  const state=await api('state');
  if(state.state!=='preview'||state.tx?.txID!==reviewedTransactionId)throw Error('交易预览已变化或签名已请求，请重新核对');
  const context=await wallet.context();
  if(context.network!=='nile'||context.account?.toLowerCase()!==state.owner)throw Error('钱包账户或网络与预览不同');
  let signingStarted=false;
  try {
    const intent=await api('sign-intent',{confirmation:`SIGN ${reviewedTransactionId}`});
    signingStarted=true;
    const signed=await wallet.sign(intent.tx);
    const after=await wallet.context();
    if(after.network!=='nile'||after.account?.toLowerCase()!==state.owner)throw Error('签名期间钱包账户或网络发生变化');
    // acceptSigned verifies protobuf, txID and recovered owner on the local service.
    return await api('signed',{tx:signed});
  } catch(error) {
    if(signingStarted) {
      // No retry of sign. If acceptance actually succeeded but the response was lost,
      // the server refuses to overwrite the signed state; refresh will reveal it.
      try {await api('sign-failed',{txID:reviewedTransactionId,reason:String(error).slice(0,500)});} catch {}
    }
    throw error;
  }
}

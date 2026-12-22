/** Single-flight continuation after explicit custody consent and device approval. */
export function createCustodyContinuation({ isCurrent, isConsented, isApproved, commit }) {
  let pending = null;
  return function continueCustody() {
    if (pending) return pending;
    if (!isCurrent() || !isConsented()) return Promise.resolve(false);
    pending = (async () => {
      if (await isApproved() !== true) return false;
      // Account changes, cancellation and revoked checkbox invalidate a pending read.
      if (!isCurrent() || !isConsented()) return false;
      await commit();
      return true;
    })().finally(() => { pending = null; });
    return pending;
  };
}

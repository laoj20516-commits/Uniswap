// Client-side check before asking the owner to sign approveBase / permitAndActivate: with sponsored
// resources and no TRX, a transaction that runs short of ENERGY or BANDWIDTH fails on chain, so stop first.
import { availableResources, normalizeAccountResources } from './resource-sponsorship-core.mjs';

/** needs: { energy, bandwidth } as non-negative integers. Throws when the owner cannot cover them. */
export async function assertOwnerResources(tw, owner, needs) {
  const account = await tw.trx.getAccount(owner);
  if (!account || typeof account.address !== 'string') throw Error('Owner account not activated: wait for sponsor account creation');
  const resources = normalizeAccountResources(await tw.trx.getAccountResources(owner));
  if (!resources) throw Error('Malformed account resources');
  const have = availableResources(resources);
  const energy = BigInt(needs.energy);
  const bandwidth = BigInt(needs.bandwidth);
  const balance = BigInt(account.balance ?? 0);
  if (have.energy < energy || have.bandwidth < bandwidth) {
    throw Error(`Insufficient resources: energy ${have.energy}/${energy}, bandwidth ${have.bandwidth}/${bandwidth}, TRX balance ${balance} sun; wait for sponsor delegation`);
  }
  return { energy: have.energy, bandwidth: have.bandwidth, balanceSun: balance };
}

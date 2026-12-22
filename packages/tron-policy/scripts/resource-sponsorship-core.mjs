// Pure planning for Stake 2.0 resource sponsorship: a sponsor delegates staked ENERGY/BANDWIDTH to the
// policy owner so the owner can sign approve + permitAndActivate without holding TRX. No network access.

export const SUN_PER_TRX = 1_000_000n;
// Stake 2.0 rejects delegations below 1 TRX.
export const MIN_DELEGATION_SUN = SUN_PER_TRX;
// Bandwidth charged per transaction beyond raw_data: protobuf framing, one 65-byte signature and the
// 64-byte result reserve the node adds per contract.
export const TX_BANDWIDTH_OVERHEAD = 134;

const isNonNegativeInteger = (v) => typeof v === 'bigint' ? v >= 0n : Number.isSafeInteger(v) && v >= 0;
const toBig = (v) => (isNonNegativeInteger(v) ? BigInt(v) : null);

/** Normalizes wallet/getaccountresource output. Missing fields are zero; malformed fields make the result null. */
export function normalizeAccountResources(json) {
  if (!json || typeof json !== 'object') return null;
  const keys = ['freeNetLimit', 'freeNetUsed', 'NetLimit', 'NetUsed', 'EnergyLimit', 'EnergyUsed', 'TotalEnergyLimit', 'TotalEnergyWeight', 'TotalNetLimit', 'TotalNetWeight'];
  const out = {};
  for (const k of keys) {
    const v = json[k] === undefined ? 0 : json[k];
    const b = toBig(v);
    if (b === null) return null;
    out[k] = b;
  }
  return out;
}

const positive = (a, b) => (a > b ? a - b : 0n);

/** Resources the account can spend right now without burning TRX. */
export function availableResources(r) {
  return {
    energy: positive(r.EnergyLimit, r.EnergyUsed),
    bandwidth: positive(r.freeNetLimit, r.freeNetUsed) + positive(r.NetLimit, r.NetUsed),
  };
}

const ceilDiv = (a, b) => (a + b - 1n) / b;

/** Sun of staked TRX whose delegation yields `amount` units, rounded up to whole TRX and the 1 TRX minimum. */
export function sunForResource(amount, totalLimit, totalWeight) {
  const need = toBig(amount);
  const limit = toBig(totalLimit);
  const weight = toBig(totalWeight);
  if (need === null || limit === null || weight === null || limit === 0n || weight === 0n) return null;
  if (need === 0n) return 0n;
  const trx = ceilDiv(need * weight, limit);
  const sun = trx * SUN_PER_TRX;
  return sun < MIN_DELEGATION_SUN ? MIN_DELEGATION_SUN : sun;
}

export function txBandwidth(rawDataBytes) {
  const raw = toBig(rawDataBytes);
  return raw === null ? null : raw + BigInt(TX_BANDWIDTH_OVERHEAD);
}

export function withMargin(amount, marginPercent) {
  const a = toBig(amount);
  const m = toBig(marginPercent);
  if (a === null || m === null) return null;
  return ceilDiv(a * (100n + m), 100n);
}

/**
 * Decides what the sponsor must do so `needs` fit in the owner's free resources.
 * `ownerResources` is null when the owner account does not exist on chain yet; such an account must be
 * created first and is treated as having no free bandwidth.
 */
export function planSponsorship({ ownerExists, ownerResources, totals, needs, sponsorCapacitySun }) {
  if (!totals || !needs) return null;
  const needEnergy = toBig(needs.energy);
  const needBandwidth = toBig(needs.bandwidth);
  if (needEnergy === null || needBandwidth === null) return null;
  const have = ownerExists && ownerResources ? availableResources(ownerResources) : { energy: 0n, bandwidth: 0n };
  const energyShort = positive(needEnergy, have.energy);
  const bandwidthShort = positive(needBandwidth, have.bandwidth);
  const delegateEnergySun = sunForResource(energyShort, totals.TotalEnergyLimit, totals.TotalEnergyWeight);
  const delegateBandwidthSun = sunForResource(bandwidthShort, totals.TotalNetLimit, totals.TotalNetWeight);
  if (delegateEnergySun === null || delegateBandwidthSun === null) return null;
  const capEnergy = toBig(sponsorCapacitySun?.energy ?? 0);
  const capBandwidth = toBig(sponsorCapacitySun?.bandwidth ?? 0);
  if (capEnergy === null || capBandwidth === null) return null;
  return {
    createOwnerAccount: !ownerExists,
    ownerAvailable: have,
    shortfall: { energy: energyShort, bandwidth: bandwidthShort },
    delegateEnergySun,
    delegateBandwidthSun,
    sponsorCanCover: delegateEnergySun <= capEnergy && delegateBandwidthSun <= capBandwidth,
  };
}

/** JSON-safe copy of a plan (bigint to decimal string). */
export function serializePlan(value) {
  return JSON.parse(JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
}

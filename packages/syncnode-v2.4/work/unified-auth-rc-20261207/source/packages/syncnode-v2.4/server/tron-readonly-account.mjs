import {
  accountPermissionSnapshot, contractTypesOfBitmap, FIRST_ACTIVE_PERMISSION_ID, MAX_ACTIVE_PERMISSIONS,
} from '../../sync-node-tron/scripts/native-permission-core.mjs';

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validInteger = value => (typeof value === 'number' ||
  (typeof value === 'string' && /^(0|[1-9]\d{0,15})$/.test(value) && value.trim() === value)) && Number.isSafeInteger(Number(value));
const malformedAuthority = () => Object.assign(Error('节点返回的账户权限格式无效'), {status: 502});

function validateAuthorityPermission(permission, type, typeId, minId, maxId) {
  if (!isRecord(permission) ||
      (Object.hasOwn(permission, 'type') && ![type, typeId, String(typeId)].includes(permission.type)) ||
      (Object.hasOwn(permission, 'permission_name') && typeof permission.permission_name !== 'string') ||
      !validInteger(permission.threshold) || Number(permission.threshold) < 1 ||
      !Array.isArray(permission.keys) || !permission.keys.length ||
      permission.keys.some(key => !isRecord(key) || typeof key.address !== 'string' ||
        !validInteger(key.weight) || Number(key.weight) < 1)) throw malformedAuthority();
  const id = Object.hasOwn(permission, 'id') ? permission.id : type === 'Owner' ? 0 : undefined;
  if (!validInteger(id) || Number(id) < minId || Number(id) > maxId) throw malformedAuthority();
  if (type === 'Active') {
    if (typeof permission.operations !== 'string' || permission.operations.replace(/^0x/i, '').length !== 64) {
      throw malformedAuthority();
    }
    try { contractTypesOfBitmap(permission.operations); }
    catch { throw malformedAuthority(); }
  }
}

function readAuthoritySnapshot(account, address) {
  if (typeof account.address !== 'string' || !/^41[0-9a-f]{40}$/i.test(account.address)) {
    throw malformedAuthority();
  }
  if (Object.hasOwn(account, 'owner_permission')) validateAuthorityPermission(account.owner_permission, 'Owner', 0, 0, 0);
  if (Object.hasOwn(account, 'witness_permission')) validateAuthorityPermission(account.witness_permission, 'Witness', 1, 1, 1);
  if (Object.hasOwn(account, 'active_permission')) {
    const groups = account.active_permission;
    if (!Array.isArray(groups) || groups.length < 1 || groups.length > MAX_ACTIVE_PERMISSIONS) throw malformedAuthority();
    for (const group of groups) {
      validateAuthorityPermission(group, 'Active', 2, FIRST_ACTIVE_PERMISSION_ID,
        FIRST_ACTIVE_PERMISSION_ID + MAX_ACTIVE_PERMISSIONS - 1);
    }
    if (new Set(groups.map(group => Number(group.id))).size !== groups.length) throw malformedAuthority();
  }
  let snapshot;
  try { snapshot = accountPermissionSnapshot(account, address); }
  catch { throw malformedAuthority(); }
  const groups = [snapshot.owner, ...snapshot.actives, ...(snapshot.witness ? [snapshot.witness] : [])];
  for (const group of groups) {
    if (new Set(group.keys.map(key => key.hex41)).size !== group.keys.length ||
        group.keys.reduce((sum, key) => sum + BigInt(key.weight), 0n) < BigInt(group.threshold)) {
      throw malformedAuthority();
    }
  }
  return groups;
}

const malformedAccount = () => Object.assign(Error('节点返回的公开账户数据格式无效'), {status: 502});

function accountQuantity(value = 0) {
  if (!validInteger(value) && !(typeof value === 'string' && /^\d{1,19}$/.test(value) && value.trim() === value)) {
    throw malformedAccount();
  }
  const amount = BigInt(value);
  if (amount < 0n || amount > 9_223_372_036_854_775_807n) throw malformedAccount();
  return amount;
}

function resourceCount(value) {
  const count = accountQuantity(value);
  if (count > BigInt(Number.MAX_SAFE_INTEGER)) throw malformedAccount();
  return Number(count);
}

function projectAccountDetails(account, resources, permissions) {
  const frozen = Object.hasOwn(account, 'frozenV2') ? account.frozenV2 : [];
  if (!Array.isArray(frozen) || !isRecord(resources) ||
      Object.hasOwn(resources, 'Error') || Object.hasOwn(resources, 'code')) throw malformedAccount();
  const stake = {BANDWIDTH: 0n, ENERGY: 0n, TRON_POWER: 0n};
  for (const entry of frozen) {
    if (!isRecord(entry)) throw malformedAccount();
    const type = Object.hasOwn(entry, 'type') ? entry.type : 'BANDWIDTH';
    if (typeof type !== 'string' || !Object.hasOwn(stake, type)) throw malformedAccount();
    stake[type] += accountQuantity(entry.amount);
  }
  const bandwidth = {
    used: resourceCount(resources.NetUsed) + resourceCount(resources.freeNetUsed),
    limit: resourceCount(resources.NetLimit) + resourceCount(resources.freeNetLimit),
  };
  if (!Number.isSafeInteger(bandwidth.used) || !Number.isSafeInteger(bandwidth.limit)) throw malformedAccount();
  return {
    account,
    balanceSun: String(accountQuantity(account.balance)),
    createdAt: resourceCount(account.create_time) || null,
    staked: {
      bandwidthSun: String(stake.BANDWIDTH), energySun: String(stake.ENERGY),
      tronPowerSun: String(stake.TRON_POWER), totalSun: String(stake.BANDWIDTH + stake.ENERGY + stake.TRON_POWER),
    },
    resources: {bandwidth, energy: {used: resourceCount(resources.EnergyUsed), limit: resourceCount(resources.EnergyLimit)}},
    permissions: {
      ownerThreshold: permissions[0].threshold, ownerKeys: permissions[0].keys.length,
      activeGroups: permissions.filter(permission => permission.type === 'Active').length,
    },
  };
}

// The host supplies only public reads, chain verification and address codecs.
export function createReadonlyAccountQueries({verifyNetwork, normalizeAddress, formatAddress, getAccount, getAccountResources}) {
  async function readAuthorityAccount(owner) {
    await verifyNetwork();
    const address = normalizeAddress(owner);
    const account = await getAccount(address);
    if (!isRecord(account) || Object.hasOwn(account, 'Error') || Object.hasOwn(account, 'code')) {
      throw Object.assign(Error('账户权限查询失败'), {status: 502});
    }
    const permissions = Object.keys(account).length ? readAuthoritySnapshot(account, address) : null;
    return {account, address, permissions};
  }
  return {
    async authority(owner) {
      const {permissions: groups} = await readAuthorityAccount(owner);
      if (!groups) return { activated: false, permissions: [] };
      const permissions = groups.map(item => ({
        id: item.id, type: item.type, name: item.name, threshold: item.threshold,
        ...(item.type === 'Active' ? {operations: item.operations} : {}),
        keys: item.keys.map(key => ({ address: formatAddress(key.hex41), weight: key.weight })),
      }));
      return { activated: true, permissions };
    },

    async accountInfo(owner) {
      const {account, address, permissions} = await readAuthorityAccount(owner);
      const base58 = formatAddress(address);
      if (!permissions) return {activated: false, address: base58, permissions: null};
      const resources = await getAccountResources(address);
      return {activated: true, address: base58, ...projectAccountDetails(account, resources, permissions)};
    },
  };
}

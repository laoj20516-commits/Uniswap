/**
 * M04 / M07. Compatibility snapshot.
 * Announced providers are page observations. Catalog rows stay uninstalled unless
 * a matching announcement was actually received.
 */

import { listCatalog } from '../wallet-registry/index.mjs';
import { describeHost } from '../platform-detector/index.mjs';
import { identifyChain } from '../chain-registry/index.mjs';
import { sessionStatus } from '../session-status/index.mjs';
import { diagnose } from '../diagnostics/index.mjs';

export function compatibilitySnapshot({
  host = {},
  announcements = [],
  network = null,
  session = {},
  now = Date.now(),
} = {}) {
  const environment = describeHost(host);
  const announced = Array.isArray(announcements) ? announcements : [];
  const catalog = listCatalog().map((row) => {
    const match = announced.find((item) => item?.rdns && row.rdns && item.rdns === row.rdns);
    return Object.freeze({
      id: row.id,
      name: row.name,
      catalogued: true,
      announced: Boolean(match),
      installedClaim: false,
      observation: match ? 'PROVIDER_ANNOUNCED' : 'CATALOG_ONLY',
    });
  });
  const unknownAnnouncements = announced
    .filter((item) => !catalog.some((row) => row.announced && item.rdns && WALLET_RDNS.has(item.rdns)))
    .map((item) => Object.freeze({
      name: typeof item?.name === 'string' ? item.name : 'unknown',
      rdns: typeof item?.rdns === 'string' ? item.rdns : null,
      announced: true,
      installedClaim: false,
      observation: 'PROVIDER_ANNOUNCED',
    }));
  const chain = identifyChain(network);
  const sessionView = sessionStatus(session, now);
  const notes = [
    diagnose('CATALOG_IS_NOT_INSTALL_PROOF'),
    diagnose('CONNECTION_IS_NOT_AUTHORIZATION'),
    diagnose('HOLDER_APPROVAL_REQUIRED'),
  ];
  if (environment.platform.id === 'ios') notes.push(diagnose('IOS_APP_ENUMERATION_UNSUPPORTED'));
  if (!announced.length) notes.push(diagnose('PROVIDER_NOT_ANNOUNCED'));
  if (sessionView.qrShown && !sessionView.connected) notes.push(diagnose('QR_IS_NOT_CONNECTION'));
  return Object.freeze({
    environment,
    catalog,
    unknownAnnouncements,
    chain,
    session: sessionView,
    notes,
    productionReady: false,
  });
}

const WALLET_RDNS = new Set(listCatalog().map((row) => row.rdns).filter(Boolean));

// Compile-only: the published wallet types must accept the real upstream TronLink adapter and injected provider shapes.
import { TronLinkAdapter } from '@tronweb3/tronwallet-adapter-tronlink';
import type { Tron } from '@tronweb3/tronwallet-adapter-tronlink';
import {
  AdapterSigner,
  CapabilityRegistry,
  ProviderSigner,
  SignerRouter,
  inspectWallet,
  registryKey,
  applyResults,
  createEventVerifier,
  flowPlan,
  requestUserAction,
  FixedEvidenceOrchestrator,
  ResourceProposal,
  FIXED_EVIDENCE_IDS,
  WATCH_ASSET_PARAMS,
  type FlowMode,
  type FlowWallet,
  type WalletAdapterLike,
} from '@syncnode/nile-orchestrator/wallet';

declare const adapter: TronLinkAdapter;
declare const tron: Tron;

const adapterLike: WalletAdapterLike = adapter;
const adapterSigner: FlowWallet = new AdapterSigner(adapterLike);
const report = inspectWallet({ adapter, source: 'adapter' });
const registry = new CapabilityRegistry();
const key = registry.record(report, { network: 'nile' });
const router = new SignerRouter({ registry });
router.register(key, new AdapterSigner(adapter));
const wallet: FlowWallet = router.route(registryKey(report.wallet, 'nile'));
if (tron.tronWeb) new ProviderSigner(tron.tronWeb);

// @ts-expect-error broadcast is not a routable need
router.route(key, 'sendRawTransaction');

const modes: FlowMode[] = flowPlan().map(p => p.mode);
const events = createEventVerifier({ registry });
events.setKey(key);
const pendingConnect = requestUserAction('adapter.connect', { adapter, account: '41' + '0'.repeat(40) })
  .then(result => applyResults(registry, key, [result]));

const evidenceOrchestrator = new FixedEvidenceOrchestrator();
const resourceProposal = new ResourceProposal();
evidenceOrchestrator.broadcast;
resourceProposal.broadcast;

export { adapterSigner, wallet, modes, pendingConnect, evidenceOrchestrator, resourceProposal };

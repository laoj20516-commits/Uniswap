/**
 * Local ops tabletop (read-only / unsigned): readiness + emergency pause plans.
 * Separate from governance:local-drill. Requires localhost RPC when checking live state.
 */
import fs from 'fs';
import path from 'path';
import { Interface, JsonRpcProvider, Network, getAddress, isAddress } from 'ethers';
import {
  inspectOperations,
  loadRuntimeContext,
  writeJson,
} from './common';

const DEFAULT_RPC = 'http://127.0.0.1:8545';
const LOCAL_DEPLOYMENT = path.join(
  process.cwd(),
  'deployments',
  'localhost-deployment.json'
);

const emergencyInterface = new Interface([
  'function emergencyPause()',
]);

interface LocalDeploymentFile {
  chainId?: number;
  spenderFactory?: string;
  spenders?: string[];
}

function resolveRpcUrl(): string {
  const index = process.argv.indexOf('--rpc-url');
  const fromArg = index >= 0 ? process.argv[index + 1] : undefined;
  return fromArg ?? process.env.RPC_URL ?? DEFAULT_RPC;
}

function loadLocalSpenders(): string[] {
  if (!fs.existsSync(LOCAL_DEPLOYMENT)) {
    return [];
  }
  const raw = JSON.parse(
    fs.readFileSync(LOCAL_DEPLOYMENT, 'utf8')
  ) as LocalDeploymentFile;
  return (raw.spenders ?? []).filter(isAddress).map(getAddress);
}

async function probeRpc(
  rpcUrl: string
): Promise<{ ok: boolean; chainId: number | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_chainId',
        params: [],
      }),
      signal: controller.signal,
    });
    const json = (await response.json()) as { result?: string };
    if (!json.result) {
      return { ok: false, chainId: null };
    }
    return { ok: true, chainId: Number.parseInt(json.result, 16) };
  } catch {
    return { ok: false, chainId: null };
  } finally {
    clearTimeout(timer);
  }
}

async function main(): Promise<void> {
  const rpcUrl = resolveRpcUrl();
  const generatedAt = new Date().toISOString();
  const outDir = path.join(process.cwd(), 'results', 'operations');
  fs.mkdirSync(outDir, { recursive: true });

  const probe = await probeRpc(rpcUrl);
  let readiness: unknown = null;
  let readinessError: string | null = null;

  if (probe.ok && probe.chainId === 31337) {
    try {
      const network = Network.from(31337);
      const provider = new JsonRpcProvider(rpcUrl, network, {
        staticNetwork: network,
      });
      const context = await loadRuntimeContext(provider);
      const report = await inspectOperations(context);
      readiness = {
        ...report,
        readOnly: true,
        summary: {
          passed: report.checks.filter(c => c.status === 'pass').length,
          warnings: report.checks.filter(c => c.status === 'warning').length,
          failures: report.checks.filter(c => c.status === 'fail').length,
        },
      };
      provider.destroy();
    } catch (error: unknown) {
      readinessError =
        error instanceof Error ? error.message : String(error);
    }
  } else if (probe.ok) {
    readinessError = `Expected chain 31337, got ${probe.chainId}`;
  } else {
    readinessError = `RPC unreachable at ${rpcUrl}`;
  }

  const spenders = loadLocalSpenders();
  const emergencyPlans = spenders.map(node => ({
    status: 'unsigned',
    broadcast: false,
    authorityModel: 'node-owner-only',
    action: 'pause',
    node,
    transaction: {
      to: node,
      value: '0',
      data: emergencyInterface.encodeFunctionData('emergencyPause'),
    },
    instructions: [
      'Verify node owner off-band before signing.',
      'This tool never broadcasts; sign outside the repository.',
    ],
  }));

  const reportPath = writeJson(
    path.join(outDir, `local-tabletop-${Date.now()}.json`),
    {
      generatedAt,
      line: 'local-ops-tabletop',
      rpcUrl,
      rpcOk: probe.ok,
      chainId: probe.chainId,
      readinessError,
      readiness,
      emergencyPlans,
      notes: [
        'Governance Timelock drill is a separate line: yarn governance:local-drill',
        'Readiness needs deployments/v3/31337.json from a prior local deploy',
        'Emergency plans are unsigned and derived from localhost-deployment.json spenders',
      ],
    }
  );

  console.log(
    JSON.stringify(
      {
        outputPath: reportPath,
        rpcOk: probe.ok,
        chainId: probe.chainId,
        readinessOk: readinessError === null,
        readinessError,
        emergencyPlanCount: emergencyPlans.length,
      },
      null,
      2
    )
  );

  const requireLive = process.argv.includes('--require-live');
  if (requireLive && (!probe.ok || readinessError !== null)) {
    process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

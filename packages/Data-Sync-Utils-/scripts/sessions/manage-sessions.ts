import {
  cleanNodeSessions,
  listNodeSessions,
  type SessionCleanTarget,
  type SessionInventoryItem,
} from './node-session';

function printHelp(): void {
  console.log(`Manage createNode session files under results/sessions.

Usage:
  yarn sessions:list
  yarn sessions:clean -- --dry-run --legacy --completed --corrupt
  yarn sessions:clean -- --force --all

Classifications:
  open       schema v1 with pendingAddresses (may be resumable on the same live chain)
  completed  schema v1 with no pending addresses
  legacy     pre-schema files (not resumable)
  corrupt    unreadable or invalid JSON shape

Cleanup flags:
  --dry-run     show deletions without removing files (default when --force is absent)
  --force       actually delete matched files
  --legacy      remove legacy sessions
  --completed   remove completed sessions
  --corrupt     remove corrupt sessions
  --all         remove every session file
  --dir <path>  override session directory
`);
}

function formatRow(item: SessionInventoryItem): string {
  const id = item.sessionId ?? '(unknown)';
  const chain = item.chainId === undefined ? '-' : String(item.chainId);
  return [
    item.classification.padEnd(10),
    `pending=${item.pendingCount}`.padEnd(12),
    `ok=${item.successCount}`.padEnd(8),
    `fail=${item.failedCount}`.padEnd(10),
    `chain=${chain}`.padEnd(12),
    item.fileName,
    item.reason ? ` // ${item.reason}` : '',
    id !== item.fileName.replace(/\.json$/, '') ? ` id=${id}` : '',
  ].join(' ');
}

function parseArgs(argv: string[]): {
  command: 'list' | 'clean' | 'help';
  dryRun: boolean;
  force: boolean;
  targets: SessionCleanTarget[];
  sessionDir?: string;
} {
  const commandIndex = argv.findIndex(token =>
    token === 'list' ||
    token === 'clean' ||
    token === 'help' ||
    token === '--help' ||
    token === '-h'
  );
  if (commandIndex < 0) {
    return { command: 'help', dryRun: true, force: false, targets: [] };
  }

  const commandToken = argv[commandIndex];
  if (commandToken === 'help' || commandToken === '--help' || commandToken === '-h') {
    return { command: 'help', dryRun: true, force: false, targets: [] };
  }
  if (commandToken !== 'list' && commandToken !== 'clean') {
    throw new Error(`Unknown command: ${commandToken}`);
  }

  const args = argv.slice(commandIndex + 1);
  let dryRun = false;
  let force = false;
  let sessionDir: string | undefined;
  const targets: SessionCleanTarget[] = [];

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (token === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (token === '--force') {
      force = true;
      continue;
    }
    if (token === '--legacy') {
      targets.push('legacy');
      continue;
    }
    if (token === '--completed') {
      targets.push('completed');
      continue;
    }
    if (token === '--corrupt') {
      targets.push('corrupt');
      continue;
    }
    if (token === '--all') {
      targets.push('all');
      continue;
    }
    if (token === '--dir') {
      sessionDir = args[index + 1];
      if (!sessionDir) {
        throw new Error('--dir requires a path');
      }
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${token}`);
  }

  return {
    command: commandToken,
    dryRun,
    force,
    targets,
    sessionDir,
  };
}

function main(): void {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.command === 'help') {
    printHelp();
    return;
  }

  if (parsed.command === 'list') {
    const inventory = listNodeSessions(parsed.sessionDir);
    if (inventory.length === 0) {
      console.log('No session files found.');
      return;
    }
    const counts = inventory.reduce<Record<string, number>>((acc, item) => {
      acc[item.classification] = (acc[item.classification] ?? 0) + 1;
      return acc;
    }, {});
    console.log(
      `Found ${inventory.length} session(s): ` +
        Object.entries(counts)
          .map(([key, value]) => `${key}=${value}`)
          .join(', ')
    );
    for (const item of inventory) {
      console.log(formatRow(item));
    }
    console.log(
      '\nLifecycle: sessions are local resume checkpoints for createNode on one live chain. ' +
        'Hardhat restarts invalidate localhost sessions. Prefer yarn sessions:clean for junk.'
    );
    return;
  }

  if (parsed.targets.length === 0) {
    throw new Error(
      'sessions:clean requires at least one of --legacy --completed --corrupt --all'
    );
  }

  const dryRun = parsed.force ? parsed.dryRun : true;
  if (!parsed.force && !parsed.dryRun) {
    console.log('No --force provided; running dry-run. Re-run with --force to delete.');
  }

  const result = cleanNodeSessions({
    sessionDir: parsed.sessionDir,
    targets: parsed.targets,
    dryRun,
  });

  console.log(
    `${result.dryRun ? 'Would delete' : 'Deleted'} ${result.deleted.length} file(s); ` +
      `kept ${result.skipped.length}.`
  );
  for (const name of result.deleted) {
    console.log(`  - ${name}`);
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

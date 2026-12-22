import {
  cleanLocalLogs,
  listLocalLogs,
  type LogCleanTarget,
  type LogInventoryItem,
} from './local-logs';

function printHelp(): void {
  console.log(`Manage human-readable files under logs/.

Usage:
  yarn logs:list
  yarn logs:clean -- --dry-run --empty --broken --obfuscation
  yarn logs:clean -- --force --empty --broken --obfuscation

Classifications:
  deployment     deployment-*.log
  upgrade        upgrade*.log
  obfuscation    obfuscation-*.json
  app            app.log
  secure-broken  literal secure_\${Date.now().toString(36)} template names
  other          unmatched files

Cleanup flags:
  --dry-run        show deletions without removing files (default when --force is absent)
  --force          actually delete matched files
  --empty          remove 0-byte files
  --broken         remove broken secure template names
  --deployment     remove deployment logs
  --upgrade        remove upgrade logs
  --app            remove app logs
  --obfuscation    remove obfuscation JSON
  --all            remove every file under logs/
  --dir <path>     override logs directory
`);
}

function formatRow(item: LogInventoryItem): string {
  return [
    item.classification.padEnd(14),
    item.empty ? 'empty' : `size=${item.size}`,
    item.fileName,
  ].join('  ');
}

function parseArgs(argv: string[]): {
  command: 'list' | 'clean' | 'help';
  dryRun: boolean;
  force: boolean;
  targets: LogCleanTarget[];
  logsDir?: string;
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
  let logsDir: string | undefined;
  const targets: LogCleanTarget[] = [];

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
    if (token === '--empty') {
      targets.push('empty');
      continue;
    }
    if (token === '--broken') {
      targets.push('broken');
      continue;
    }
    if (token === '--deployment') {
      targets.push('deployment');
      continue;
    }
    if (token === '--upgrade') {
      targets.push('upgrade');
      continue;
    }
    if (token === '--app') {
      targets.push('app');
      continue;
    }
    if (token === '--obfuscation') {
      targets.push('obfuscation');
      continue;
    }
    if (token === '--all') {
      targets.push('all');
      continue;
    }
    if (token === '--dir') {
      logsDir = args[index + 1];
      if (!logsDir) {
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
    logsDir,
  };
}

function main(): void {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.command === 'help') {
    printHelp();
    return;
  }

  if (parsed.command === 'list') {
    const inventory = listLocalLogs(parsed.logsDir);
    if (inventory.length === 0) {
      console.log('No log files found.');
      return;
    }
    const counts = inventory.reduce<Record<string, number>>((acc, item) => {
      acc[item.classification] = (acc[item.classification] ?? 0) + 1;
      return acc;
    }, {});
    console.log(
      `Found ${inventory.length} log file(s): ` +
        Object.entries(counts)
          .map(([key, value]) => `${key}=${value}`)
          .join(', ')
    );
    for (const item of inventory) {
      console.log(formatRow(item));
    }
    return;
  }

  if (parsed.targets.length === 0) {
    throw new Error(
      'logs:clean requires at least one of --empty --broken --deployment --upgrade --app --obfuscation --all'
    );
  }

  const dryRun = parsed.force ? parsed.dryRun : true;
  if (!parsed.force && !parsed.dryRun) {
    console.log('No --force provided; running dry-run. Re-run with --force to delete.');
  }

  const result = cleanLocalLogs({
    logsDir: parsed.logsDir,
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

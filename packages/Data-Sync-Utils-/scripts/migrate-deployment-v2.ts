import * as path from 'path';
import { migrateLegacyDeployment } from '../utils/deployments/index';

function option(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv
    .slice(2)
    .find((argument) => argument.startsWith(prefix))
    ?.slice(prefix.length);
}

function main(): void {
  const source = option('source') ?? 'deployments/localhost-deployment.json';
  const write = process.argv.includes('--write');
  const result = migrateLegacyDeployment(path.resolve(source), {
    dryRun: !write,
    permit2: option('permit2'),
  });

  if (!write) {
    console.log(
      'Dry run only. Re-run with --write after reviewing this manifest.'
    );
  } else {
    console.log(`Manifest written atomically to ${result.writtenPath}`);
  }
  console.log(JSON.stringify(result.manifest, null, 2));
}

main();

import yargs from 'yargs'

import { build, deploy } from './utils/deploy-utils'
import { validateNetwork, validateSubgraphType } from './utils/prepareNetwork'

async function main() {
  const argv = await yargs(process.argv.slice(2))
    .option('network', {
      alias: 'n',
      description: 'Network to build for',
      type: 'string',
      demandOption: true,
    })
    .option('subgraphType', {
      alias: 's',
      description: 'Type of the subgraph (v2 or v2-tokens)',
      type: 'string',
      demandOption: true,
    })
    .option('deploy', {
      alias: 'd',
      description: 'Deploy the subgraph',
      type: 'boolean',
      default: false,
    })
    .help()
    .strict()
    .parse()

  validateNetwork(argv.network as string)
  validateSubgraphType(argv.subgraphType as string)
  await build(argv.network as string, argv.subgraphType as string)
  if (argv.deploy) {
    await deploy(argv.subgraphType as string)
  }
}

main()

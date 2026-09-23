// Re-export CJS config so Hardhat loads test/**/*.ts (requires .ts/.cts config, not .cjs).
import type { HardhatUserConfig } from 'hardhat/config'

// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require('./hardhat.config.cjs') as HardhatUserConfig

export = config

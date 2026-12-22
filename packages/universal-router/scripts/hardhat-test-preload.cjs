#!/usr/bin/env node
/**
 * Node --require preload: register ESM resolve hook before Hardhat/Mocha start.
 * (mocha.require runs too late for extensionless ./shared/planner imports.)
 */
const path = require('path')
const { register } = require('node:module')
const { pathToFileURL } = require('node:url')

const hook = pathToFileURL(path.join(__dirname, '../test/esm-resolve-extensions.mjs')).href
register(hook, pathToFileURL(__filename))

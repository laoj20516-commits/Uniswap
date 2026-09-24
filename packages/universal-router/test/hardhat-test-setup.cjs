const fs = require('fs')
const Module = require('module')
const path = require('path')
const tsConfigPaths = require('tsconfig-paths')

const packageRoot = path.join(__dirname, '..')
const tsconfigTest = path.join(packageRoot, 'tsconfig.test.json')
process.env.TS_NODE_PROJECT = tsconfigTest
process.env.TS_NODE_TRANSPILE_ONLY = 'true'

function readTsconfig(filePath) {
  const { extends: extendsPath, compilerOptions = {}, ...rest } = JSON.parse(
    fs.readFileSync(filePath, 'utf8'),
  )
  if (!extendsPath) {
    return { compilerOptions, ...rest }
  }
  const basePath = path.resolve(path.dirname(filePath), extendsPath)
  const base = readTsconfig(basePath)
  return {
    ...base,
    ...rest,
    compilerOptions: {
      ...base.compilerOptions,
      ...compilerOptions,
      paths: { ...base.compilerOptions?.paths, ...compilerOptions.paths },
    },
  }
}

const { compilerOptions = {} } = readTsconfig(tsconfigTest)
tsConfigPaths.register({
  baseUrl: path.join(packageRoot, compilerOptions.baseUrl || '.'),
  paths: compilerOptions.paths,
})

require('ts-node/register/transpile-only')

const typechainIndex = path.join(packageRoot, 'test', 'typechain.ts')

function resolveExistingFile(base) {
  for (const ext of ['.ts', '.tsx', '.js', '.cjs', '']) {
    const candidate = ext ? `${base}${ext}` : base
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate
    }
  }
  return null
}

/**
 * Node/tsx treat a `.sol` path segment as a file extension and fail to resolve
 * typechain factories under `Foo.sol/Foo__factory`. Resolve via path.resolve + existsSync.
 */
function resolveRelativeModuleFile(request, parent) {
  if (!request.startsWith('.') || !parent?.filename) {
    return null
  }
  const base = path.resolve(path.dirname(parent.filename), request)
  const hit = resolveExistingFile(base)
  if (hit) {
    return hit
  }
  // Alternate Hardhat layout when v4-core was pulled via node_modules instead of lib/
  if (request.includes(`${path.sep}lib${path.sep}v4-periphery${path.sep}lib${path.sep}v4-core${path.sep}`) ||
      request.includes('/lib/v4-periphery/lib/v4-core/')) {
    const alt = base
      .replace(`${path.sep}lib${path.sep}v4-periphery${path.sep}lib${path.sep}v4-core${path.sep}`, `${path.sep}node_modules${path.sep}@uniswap${path.sep}v4-core${path.sep}`)
      .replace('/lib/v4-periphery/lib/v4-core/', '/node_modules/@uniswap/v4-core/')
    return resolveExistingFile(alt)
  }
  return null
}

function installTypechainResolveHook() {
  const previousResolve = Module._resolveFilename
  if (previousResolve.__universalRouterTypechainHook) {
    return
  }
  const wrapped = function (request, parent, isMain, options) {
    if (request === '@universal-router/typechain') {
      return typechainIndex
    }
    if (request.startsWith('@universal-router/typechain/')) {
      const joined = path.join(packageRoot, 'typechain', request.slice('@universal-router/typechain/'.length))
      const resolved = resolveExistingFile(joined) || (fs.existsSync(joined) ? joined : null)
      if (resolved) {
        return resolved
      }
      return joined
    }
    if (request.startsWith('@universal-router/artifacts/')) {
      return path.join(packageRoot, 'artifacts', request.slice('@universal-router/artifacts/'.length))
    }
    if (request.startsWith('@universal-router/src/')) {
      return path.join(packageRoot, 'src', request.slice('@universal-router/src/'.length))
    }
    if (request.startsWith('@universal-router/test/')) {
      return path.join(packageRoot, 'test', request.slice('@universal-router/test/'.length))
    }
    const relativeFile = resolveRelativeModuleFile(request, parent)
    if (relativeFile) {
      return relativeFile
    }
    return previousResolve.call(this, request, parent, isMain, options)
  }
  wrapped.__universalRouterTypechainHook = true
  Module._resolveFilename = wrapped
}

installTypechainResolveHook()
setImmediate(installTypechainResolveHook)

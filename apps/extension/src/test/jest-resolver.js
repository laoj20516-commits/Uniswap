const fs = require('fs')
const path = require('path')

/** NodeNext `./foo.js` → `.ts` for `permit2-sdk` + `utilities` (same as wallet / web Jest). */
const permit2Resolve = require('../../../../packages/wallet/jest-permit2-resolver.cjs')

const platformExtensions = ['native', 'ios', 'android']
const targetExtensions = ['web', '']

module.exports = (request, options) => {
  const resolvedPath = permit2Resolve(request, options)

  const parsedPath = path.parse(resolvedPath)
  const isPlatformSpecific = platformExtensions.some((ext) => parsedPath.name.endsWith(`.${ext}`))

  if (isPlatformSpecific) {
    const index = parsedPath.name.lastIndexOf('.')
    const strippedName = parsedPath.name.slice(0, index)

    for (const targetExt of targetExtensions) {
      const candidatePath = path.format({
        dir: parsedPath.dir,
        name: targetExt ? `${strippedName}.${targetExt}` : strippedName,
        ext: parsedPath.ext,
      })

      if (fs.existsSync(candidatePath)) {
        return candidatePath
      }
    }
  }

  // Return default resolved path if no replacement is found
  return resolvedPath
}

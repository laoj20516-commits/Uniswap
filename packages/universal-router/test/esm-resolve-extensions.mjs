/**
 * ESM resolve hooks: extensionless relative imports → .ts / .tsx / .js
 */
export async function resolve(specifier, context, nextResolve) {
  if (!specifier.startsWith('.')) {
    return nextResolve(specifier, context)
  }

  const candidates = [specifier, `${specifier}.ts`, `${specifier}.tsx`, `${specifier}.js`]
  let lastError
  for (const candidate of candidates) {
    try {
      return await nextResolve(candidate, context)
    } catch (error) {
      if (error?.code !== 'ERR_MODULE_NOT_FOUND' && error?.code !== 'ERR_UNSUPPORTED_DIR_IMPORT') {
        throw error
      }
      lastError = error
    }
  }
  throw lastError
}

// Use a single-locale bundle so Jest does not transform ~70 locale graphs in parallel.
// On Windows, many workers writing the same transform-cache keys caused EPERM on rename
// (see @jest/transform writeCacheFile / cacheWriteErrorSafeToIgnore).
import { faker } from '@faker-js/faker/locale/en'

export const MAX_FIXTURE_TIMESTAMP = 1609459200

const FAKER_SEED = 123

faker.seed(FAKER_SEED)

export { faker }

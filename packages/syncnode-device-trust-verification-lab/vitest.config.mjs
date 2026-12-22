import {defineConfig} from 'vitest/config';

export default defineConfig({
  test: {
    include: ['vitest/**/*.test.mjs'],
    environment: 'node',
    reporters: ['default', 'json', 'junit'],
    outputFile: {
      json: 'evidence/u12-vitest/U12-VITEST-REPORT.json',
      junit: 'evidence/u12-vitest/U12-VITEST-JUNIT.xml',
    },
    testTimeout: 60_000,
  },
});

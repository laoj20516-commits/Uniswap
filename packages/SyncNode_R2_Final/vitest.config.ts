import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // lib/ holds vendored Solidity dependencies whose own (hardhat) test suites must not run here.
    include: ["tests/**/*.test.ts"],
  },
});

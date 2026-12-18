import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";

export default defineConfig({
  extends: [core],
  ignorePatterns: core.ignorePatterns,
  overrides: [
    {
      // A focused or skipped test passes while testing less. Vitest rejects
      // .only only when CI is set, and nothing rejected .skip. Rung 1 (fixed
      // and blocking): there were no violations to allowlist.
      files: ["src/**/*.test.ts", "tests/**/*.ts"],
      plugins: ["vitest"],
      rules: {
        // fast-check's fc.assert is the assertion in a property test.
        "vitest/expect-expect": [
          "warn",
          { assertFunctionNames: ["expect", "fc.assert"] },
        ],
        "vitest/no-disabled-tests": "error",
        "vitest/no-focused-tests": "error",
      },
    },
  ],
});

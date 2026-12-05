// Shared lint config for packages/* and tools/*. apps/web keeps its own Next config.
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "apps/**", "**/*.golden.json"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    // Tests and Node scripts may assert on lookups they just made.
    files: ["**/*.test.ts", "tools/**/*.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
  {
    // Isomorphic packages: no Node built-ins, no Buffer.
    files: ["packages/**/src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: ["node:*", "fs", "path", "crypto", "buffer"] }],
      "no-restricted-globals": ["error", "Buffer", "process", "require"],
    },
  },
);

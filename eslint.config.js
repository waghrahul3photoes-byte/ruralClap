import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";

export default tseslint.config(
  { ignores: ["dist", "isolate", "node_modules", "server", "eslint.config.js", "vite.config.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      // Classic hooks rules only — v7's full recommended bundles the React
      // Compiler lint rules (set-state-in-effect, refs, …) which flag patterns
      // this app intentionally uses (fetch-then-setState in effects).
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      // Only-export-components is not a fit for this app (several modules export
      // components alongside data helpers) — the map engines keep their own
      // boundaries, so keep the rule available but non-blocking.
      "react-refresh/only-export-components": "off",
      // TypeScript's own type checker enforces these far better than ESLint can:
      "no-undef": "off",
      "@typescript-eslint/no-unused-vars": "off",
      // The map editors intentionally use non-null assertions on refs owned by
      // their own closures; keep the rule available but non-blocking.
      "@typescript-eslint/no-non-null-assertion": "off",
      "no-console": ["error", { allow: ["warn", "error"] }],
    },
  }
);

import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "coverage", "playwright-report", "test-results", "test-results-*", "tmp_landing_builder_*", "*.timestamp-*.mjs", "vitest.config.ts.timestamp-*.mjs"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  {
    // The rebuilt interface stands on the logic and the 3D engine, never on the screens it replaces. The pieces named
    // here keep working inside the new farm screen and move under src/app when the old screen goes (plan 5).
    files: ["src/app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{
          regex: "^@/(pages/(?!farm/(SaveState|SaveToAccount|WelcomeNote)$)|components/(?!farm/scene/|brand/|ErrorBoundary|assistant/FarmVoice$|farm/(EnvironmentPicker|RayPhotoDialog|ReferenceCards|SavedSetupsDialog|SkyBar|ViewportTools|sections/SectionPage|sections/sectionContent)$))",
          message: "src/app may not import the old pages or components (docs/superpowers/specs/2026-12-22-frontend-rebuild-design.md, 5.2).",
        }],
      }],
    },
  },
  {
    files: ["src/components/ui/**/*.{ts,tsx}", "src/context/**/*.{ts,tsx}"],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  }
);

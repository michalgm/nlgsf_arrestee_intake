import eslintReact from "@eslint-react/eslint-plugin";
import js from "@eslint/js";
import json from "@eslint/json";
import vitest from "@vitest/eslint-plugin";
import eslintConfigPrettier from "eslint-config-prettier/flat";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";

export default defineConfig([
  globalIgnores(["**/build/", "**/dist/", "**/coverage/", "backend/public/", "backend/data/", "data/"]),
  {
    files: ["**/*.{js,mjs,cjs,jsx}"],
    plugins: { js },
    extends: ["js/recommended"],
    rules: {
      "no-unused-vars": ["error", { args: "after-used", argsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["backend/**/*.{js,mjs,cjs}", "*.{js,mjs,cjs}", "**/*.config.{js,mjs,cjs}"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["frontend/src/**/*.{js,jsx}", "packages/formality/src/**/*.{js,jsx}"],
    languageOptions: { globals: globals.browser },
    extends: [eslintReact.configs.recommended, reactHooks.configs.flat.recommended, jsxA11y.flatConfigs.recommended],
  },
  {
    // Vite fast refresh: component modules should only export components.
    files: ["frontend/src/**/*.jsx"],
    extends: [reactRefresh.configs.vite],
  },
  {
    files: ["**/*.test.{js,jsx}"],
    extends: [vitest.configs.recommended],
  },
  {
    files: ["**/*.json"],
    ignores: ["**/package-lock.json", "**/jsconfig.json"],
    plugins: { json },
    language: "json/json",
    extends: ["json/recommended"],
  },
  eslintConfigPrettier,
]);

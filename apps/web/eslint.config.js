import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config([
  { ignores: ['dist'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    rules: {
      // Sheets have their own open() and close() (lib/sheet.ts). Forget to ask for them and the browser's
      // window.open and window.close answer instead, with no type error.
      'no-restricted-globals': ['error', 'open', 'close'],
    },
  },
  {
    // TanStack Router route files export `Route` beside their components by design; the router
    // plugin splits each route's component into its own chunk and handles fast refresh for it.
    files: ['src/routes/**/*.tsx'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
])

// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // Mobile Wallet Adapter's native module exists only on Android and crashes iOS at load.
    // Shared code imports its types only; values come from `@/platform/wallet`.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.android.{ts,tsx}'],
    settings: {
      // Resolve Metro's platform files (`wallet.ios.tsx`, `wallet.android.tsx`) the way tsconfig's moduleSuffixes does.
      'import/resolver': {
        typescript: { extensions: ['.ios.tsx', '.ios.ts', '.tsx', '.ts', '.d.ts', '.jsx', '.js', '.json'] },
      },
    },
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@wallet-ui/react-native-kit',
              allowTypeImports: true,
              message: 'Import wallet values from @/platform/wallet; this package crashes iOS at load.',
            },
          ],
        },
      ],
    },
  },
])

import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

const sqlite = {
  name: 'node:sqlite',
  message: 'Only src/main/db may use the database driver.',
}

export default tseslint.config(
  { ignores: ['node_modules/', 'out/', 'release/', 'test-results/', 'playwright-report/'] },
  ...tseslint.configs.recommended,
  {
    files: ['src/main/**/*.ts'],
    ignores: ['src/main/db/**'],
    rules: { 'no-restricted-imports': ['error', { paths: [sqlite] }] },
  },
  {
    // Rules stay pure, and the interface reaches the system only through the preload API.
    files: ['src/core/**/*.ts', 'src/shared/**/*.ts', 'src/renderer/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['electron'],
          patterns: [
            { group: ['node:*'], message: 'This code must not depend on Node.js.' },
            { group: ['**/main/**', '**/preload/**'], message: 'Go through the preload API.' },
          ],
        },
      ],
    },
  },
  { files: ['src/renderer/**/*.{ts,tsx}'], ...reactHooks.configs.flat.recommended },
)

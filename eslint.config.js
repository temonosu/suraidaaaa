// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** sim から import してはいけないもの（ADR 0003、structure.md「依存の方向」） */
export const SIM_RESTRICTED_IMPORT_PATTERNS = [
  {
    group: ['three', 'three/*'],
    message: 'sim は three に依存してはいけません（ADR 0003）。',
  },
  {
    group: ['**/render', '**/render/**', '**/ui', '**/ui/**', '**/audio', '**/audio/**'],
    message: 'sim から render / ui / audio を import してはいけません（ADR 0003）。',
  },
  {
    group: ['**/input', '**/input/**', '**/core', '**/core/**', '**/debug', '**/debug/**'],
    message: 'sim から import してよいのは sim と config だけです（structure.md）。',
  },
];

/** sim で使ってはいけないブラウザのグローバル */
export const SIM_RESTRICTED_GLOBALS = [
  'window',
  'document',
  'navigator',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'performance',
  'localStorage',
  'sessionStorage',
].map((name) => ({ name, message: 'sim はブラウザ API に依存してはいけません（ADR 0003）。' }));

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'node_modules/',
      '.wrangler/',
      'test-results/',
      'playwright-report/',
      'coverage/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['scripts/**', 'tests/**', '*.config.ts', '*.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['src/sim/**', 'src/config/**'],
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-imports': ['error', { patterns: SIM_RESTRICTED_IMPORT_PATTERNS }],
      'no-restricted-globals': ['error', ...SIM_RESTRICTED_GLOBALS],
    },
  },
  prettier,
);

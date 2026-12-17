import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

const forbid = (names, message) => ({
  'no-restricted-imports': [
    'error',
    {
      patterns: names.flatMap((name) => [{ group: [`**/${name}`, `**/${name}/**`], message }]),
    },
  ],
});

export default tseslint.config(
  {
    ignores: [
      'node_modules',
      'dist',
      'dist-gas',
      'test-results',
      'playwright-report',
      'android',
      'tests/lint/fixtures/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: { '@typescript-eslint/no-explicit-any': 'error' },
  },
  {
    // Apps Script V8: JS thuần dạng script (không import/export), không có API trình duyệt hay Node.
    files: ['gas/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        ...Object.fromEntries(
          Object.keys({ ...globals.browser, ...globals.node }).map((k) => [k, 'off']),
        ),
        console: 'readonly',
        SpreadsheetApp: 'readonly',
        PropertiesService: 'readonly',
        LockService: 'readonly',
        ContentService: 'readonly',
        Utilities: 'readonly',
        Session: 'readonly',
        HtmlService: 'readonly',
        Logger: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          varsIgnorePattern:
            '^(doGet|doPost|onOpen|onEdit|showConnection|changeWebAppUrl|resetKey|MODULE)$',
        },
      ],
    },
  },
  {
    files: ['src/plan/**'],
    rules: forbid(['finance'], 'plan không được import finance (luật phụ thuộc)'),
  },
  {
    files: ['src/finance/**'],
    rules: forbid(['plan'], 'finance không được import plan (luật phụ thuộc)'),
  },
  {
    files: ['src/core/**'],
    rules: forbid(
      ['plan', 'finance', 'app'],
      'core không được import plan/finance/app (luật phụ thuộc)',
    ),
  },
  prettier,
);

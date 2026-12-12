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
    ignores: ['node_modules', 'dist', 'dist-gas', 'android', 'tests/lint/fixtures/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: { '@typescript-eslint/no-explicit-any': 'error' },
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

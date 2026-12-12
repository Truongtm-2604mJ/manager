import { ESLint } from 'eslint';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const fixtures = resolve(import.meta.dirname, 'fixtures');

async function lint(file: string) {
  const eslint = new ESLint({
    cwd: fixtures,
    overrideConfigFile: resolve(root, 'eslint.config.js'),
    warnIgnored: false,
  });
  const [result] = await eslint.lintFiles([file]);
  return result.messages.filter((m) => m.ruleId === 'no-restricted-imports');
}

test('plan không được import finance', async () => {
  expect((await lint('src/plan/bad.ts')).length).toBeGreaterThan(0);
});
test('finance không được import plan', async () => {
  expect((await lint('src/finance/bad.ts')).length).toBeGreaterThan(0);
});
test('core không được import plan/finance/app', async () => {
  expect((await lint('src/core/bad.ts')).length).toBeGreaterThanOrEqual(2);
});
test('plan import core thì hợp lệ', async () => {
  expect(await lint('src/plan/good.ts')).toHaveLength(0);
});

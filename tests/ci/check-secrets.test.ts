import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';

const script = join(process.cwd(), 'scripts', 'check-secrets.mjs');

function run(dir: string) {
  const r = spawnSync('node', [script, dir], { encoding: 'utf8' });
  return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') };
}

let dir: string;
const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'secrets-'));
  git('init', '-q');
  writeFileSync(join(dir, 'README.md'), 'hello');
  git('add', '.');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('NFR-SEC-03 repo sạch thì thoát 0', () => {
  expect(run(dir).code).toBe(0);
});

test('NFR-SEC-03 có file .keystore được theo dõi thì thoát 1 và in tên file', () => {
  writeFileSync(join(dir, 'release.keystore'), 'x');
  git('add', '-f', 'release.keystore');
  const r = run(dir);
  expect(r.code).toBe(1);
  expect(r.out).toContain('release.keystore');
});

test('NFR-SEC-03 có store' + 'Password "abc" trong build.gradle thì thoát 1', () => {
  mkdirSync(join(dir, 'app'));
  writeFileSync(join(dir, 'app', 'build.gradle'), 'store' + 'Password "abc"\n');
  git('add', '.');
  const r = run(dir);
  expect(r.code).toBe(1);
  expect(r.out).toContain('build.gradle');
});

test('NFR-SEC-03 khóa riêng PEM trong nội dung thì thoát 1', () => {
  writeFileSync(join(dir, 'notes.txt'), '-----BEGIN RSA PRIV' + 'ATE KEY-----\n');
  git('add', '.');
  expect(run(dir).code).toBe(1);
});

test('NFR-SEC-03 khóa riêng trong docs/other.md thì thoát 1', () => {
  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, 'docs', 'other.md'), '-----BEGIN PRIV' + 'ATE KEY-----\n');
  git('add', '.');
  const r = run(dir);
  expect(r.code).toBe(1);
  expect(r.out).toContain('docs/other.md');
});

test('NFR-SEC-03 file .keystore chưa git add thì không tính', () => {
  writeFileSync(join(dir, 'release.keystore'), 'x');
  expect(run(dir).code).toBe(0);
});

test('repo thật hiện tại sạch', () => {
  expect(run(process.cwd()).code).toBe(0);
});

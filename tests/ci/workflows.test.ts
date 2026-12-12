import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { parse } from 'yaml';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Step = {
  name?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
  with?: any;
};

function load(name: string): any {
  return parse(readFileSync(join(process.cwd(), '.github', 'workflows', name), 'utf8'));
}
const steps = (wf: any, job: string): Step[] => wf.jobs[job].steps;
const runs = (s: Step[]) => s.map((x) => x.run ?? '');
const idx = (s: Step[], re: RegExp) => s.findIndex((x) => re.test(x.run ?? ''));

test('test.yml chạy trên push và pull_request, Node 22, các bước theo thứ tự', () => {
  const wf = load('test.yml');
  expect(Object.keys(wf.on)).toEqual(expect.arrayContaining(['push', 'pull_request']));
  const s = steps(wf, Object.keys(wf.jobs)[0]);
  const node = s.find((x) => x.uses?.startsWith('actions/setup-node@'));
  expect(String(node?.with['node-version'])).toBe('22');
  const order = [
    'npm ci',
    'npm run check:secrets',
    'npm run lint',
    'npm run typecheck',
    'npm run format:check',
    'npm test',
    'npm run build',
  ].map((c) => runs(s).findIndex((r) => r.trim() === c));
  expect(order.every((i) => i >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
});

test('pages.yml chỉ chạy trên main, npm test trước build, upload và deploy Pages, VITE_BUILD = run_number', () => {
  const wf = load('pages.yml');
  expect(wf.on.push.branches).toEqual(['main']);
  expect(wf.on.pull_request).toBeUndefined();
  const all = Object.values<any>(wf.jobs).flatMap((j) => j.steps as Step[]);
  expect(all.some((x) => x.uses?.startsWith('actions/upload-pages-artifact@'))).toBe(true);
  expect(all.some((x) => x.uses?.startsWith('actions/deploy-pages@'))).toBe(true);
  const build = steps(wf, 'build');
  expect(idx(build, /npm test/)).toBeGreaterThanOrEqual(0);
  expect(idx(build, /npm test/)).toBeLessThan(idx(build, /npm run build/));
  expect(build[idx(build, /npm run build/)].env?.VITE_BUILD).toBe('${{ github.run_number }}');
  expect(build[idx(build, /npm test/)].env?.VITE_BUILD).toBeUndefined();
});

test('android.yml chạy khi đổi release-trigger trên main hoặc workflow_dispatch', () => {
  const wf = load('android.yml');
  expect(wf.on.push.branches).toEqual(['main']);
  expect(wf.on.push.paths).toContain('android/release-trigger.txt');
  expect(wf.on).toHaveProperty('workflow_dispatch');
});

test('android.yml dùng Java 21 và dừng sớm khi thiếu ANDROID_KEYSTORE_B64', () => {
  const wf = load('android.yml');
  const s = steps(wf, Object.keys(wf.jobs)[0]);
  const java = s.find((x) => x.uses?.startsWith('actions/setup-java@'));
  expect(String(java?.with['java-version'])).toBe('21');
  const check = idx(s, /if \[ -z "\$ANDROID_KEYSTORE_B64" \]/);
  expect(check).toBeGreaterThanOrEqual(0);
  expect(s[check].run).toContain('exit 1');
  expect(check).toBeLessThan(idx(s, /gradlew/));
});

test('NFR-MNT-02 android.yml chạy npm test trước khi dựng, VITE_BUILD chỉ ở bước build', () => {
  const wf = load('android.yml');
  const s = steps(wf, Object.keys(wf.jobs)[0]);
  const t = idx(s, /npm test/);
  const b = idx(s, /npm run build/);
  expect(t).toBeGreaterThanOrEqual(0);
  expect(t).toBeLessThan(b);
  expect(s[t].env?.VITE_BUILD).toBeUndefined();
  expect(s[b].env?.VITE_BUILD).toBe('${{ github.run_number }}');
  expect(wf.env?.VITE_BUILD).toBeUndefined();
});

test('android.yml tạo Release thẻ v2.0.${{ github.run_number }} kèm file .apk', () => {
  const wf = load('android.yml');
  const s = steps(wf, Object.keys(wf.jobs)[0]);
  const rel = s.find((x) => /gh release create/.test(x.run ?? ''));
  expect(rel?.run).toContain('v2.0.${{ github.run_number }}');
  expect(rel?.run).toContain('.apk');
  expect(rel?.env?.GH_TOKEN).toBe('${{ github.token }}');
  expect(wf.permissions.contents).toBe('write');
});

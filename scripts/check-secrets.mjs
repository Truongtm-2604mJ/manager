#!/usr/bin/env node
// NFR-SEC-03: fail if tracked files look like secrets.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const dir = process.argv[2] ?? process.cwd();
const badName = (f) => /\.(keystore|jks|p12|pem)$/i.test(f) || basename(f).startsWith('.env');
const badContent = [
  /(storePassword|keyPassword)\s*[=:]?\s*["'][^"']+["']/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

// Exact paths only (no globs) that legitimately quote the secret patterns.
const contentAllowlist = new Set(['docs/superpowers/plans/2026-12-12-v2-phase0-skeleton.md']);

const files = execFileSync('git', ['ls-files', '-z'], { cwd: dir, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

const hits = [];
for (const f of files) {
  if (badName(f)) {
    hits.push(`${f} (secret file name)`);
    continue;
  }
  let text;
  try {
    text = readFileSync(join(dir, f), 'utf8');
  } catch {
    continue; // deleted or unreadable
  }
  if (text.includes('\0')) continue; // binary
  if (contentAllowlist.has(f)) continue; // exact files that quote the patterns as prose
  if (badContent.some((re) => re.test(text))) hits.push(`${f} (secret content)`);
}

if (hits.length > 0) {
  console.error('Secret check failed:');
  for (const h of hits) console.error(`  ${h}`);
  process.exit(1);
}
console.log(`Secret check passed (${files.length} files).`);

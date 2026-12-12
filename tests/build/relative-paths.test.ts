import { build } from 'vite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('index.html sau build chỉ dùng đường dẫn tương đối', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'manager-build-'));
  try {
    await build({ logLevel: 'silent', build: { outDir, emptyOutDir: true } });
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    expect(html).not.toMatch(/(src|href)="\//);
    expect(html).toMatch(/(src|href)="\.\/assets\//);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}, 60_000);

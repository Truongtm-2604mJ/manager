import { existsSync, readFileSync } from 'node:fs';

/** Kích thước ghi trong phần đầu file PNG. */
const size = (f: string): string => {
  const b = readFileSync(f);
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
};

test('NFR-USE-06 manifest web trỏ tới icon có thật, đúng kích thước', () => {
  const m = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as {
    icons: { src: string; sizes: string }[];
  };
  for (const i of m.icons) {
    expect(existsSync(`public/${i.src}`)).toBe(true);
    expect(size(`public/${i.src}`)).toBe(i.sizes);
  }
  expect(readFileSync('index.html', 'utf8')).toContain('rel="manifest"');
});

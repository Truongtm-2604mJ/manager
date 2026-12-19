import { readFileSync } from 'node:fs';

const css = readFileSync('src/styles.css', 'utf8');

test('NFR-USE-06 CSS còn dùng không bị xóa nhầm: .cap-text và .timeline-card h2', () => {
  expect(css).toMatch(/\.cap-text\s*\{[^}]*font-size: 0\.85em/);
  expect(css).toMatch(/\.timeline-card h2\s*\{[^}]*font-size: 1rem/);
});

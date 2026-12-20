import { readFileSync } from 'node:fs';
import { COLORS } from '../../../src/plan/model/settings';

const css = readFileSync('src/styles.css', 'utf8');

const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const TEXT = [
  { fg: '#1d2421', muted: '#646e6a' },
  { fg: '#e8ece9', muted: '#a3ada8' },
];

test.each(COLORS.filter((c) => c !== 'green'))(
  'NFR-USE-06 màu %s: chữ đạt tương phản 4.5:1 ở cả sáng và tối',
  (color) => {
    const block = new RegExp(`:root\\[data-color='${color}'\\],[^{]*\\{([^}]*)\\}`).exec(css)![1];
    const pick = (name: string, i: number): string =>
      new RegExp(`--${name}: light-dark\\((#\\w{6}), (#\\w{6})\\)`).exec(block)![i + 1];
    for (const i of [0, 1]) {
      const [bg, surface, accent, accentBg] = ['bg', 'surface', 'accent', 'accent-bg'].map((n) =>
        pick(n, i),
      );
      for (const back of [bg, surface]) {
        expect(contrast(TEXT[i].fg, back)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(TEXT[i].muted, back)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(accent, back)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(accent, accentBg)).toBeGreaterThanOrEqual(4.5);
    }
  },
);

import { en } from '../../../src/core/i18n/en';
import { initialLang, interpolate, lang, setLang, t } from '../../../src/core/i18n/i18n';
import { vi as viMessages } from '../../../src/core/i18n/vi';

beforeEach(() => {
  localStorage.clear();
  lang.value = 'vi';
});

function leaves(tree: object, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [prefix + k] : leaves(v as object, `${prefix}${k}.`),
  );
}

test('FR-SET-04 t trả chữ tiếng Việt mặc định', () => {
  expect(t('app.module.plan')).toBe('Kế hoạch');
});
test('FR-SET-04 t trả chữ tiếng Anh khi đổi ngôn ngữ và ghi nhớ', () => {
  setLang('en');
  expect(t('app.module.plan')).toBe('Plan');
  expect(localStorage.getItem('manager.lang')).toBe('en');
});
test('FR-SET-04 t thay tham số {n}', () => {
  expect(interpolate('Có {n} việc', { n: 3 })).toBe('Có 3 việc');
  expect(t('app.module.plan', { n: 3 })).toBe('Kế hoạch');
});
test('FR-SET-04 thiếu tham số giữ nguyên {n}', () => {
  expect(interpolate('Có {n} việc', {})).toBe('Có {n} việc');
  expect(interpolate('Có {n} việc')).toBe('Có {n} việc');
});
test('FR-SET-04 en có đủ mọi khóa của vi', () => {
  expect(leaves(en).sort()).toEqual(leaves(viMessages).sort());
});
test('FR-SET-04 giá trị lạ trong manager.lang thì dùng tiếng Việt', () => {
  localStorage.setItem('manager.lang', 'xx');
  expect(initialLang()).toBe('vi');
  localStorage.setItem('manager.lang', 'en');
  expect(initialLang()).toBe('en');
});
test('FR-SET-04 đổi ngôn ngữ cập nhật thuộc tính lang của html', () => {
  setLang('en');
  expect(document.documentElement.lang).toBe('en');
  setLang('vi');
  expect(document.documentElement.lang).toBe('vi');
});
test('FR-SET-04 khóa lạ bị kiểu từ chối', () => {
  // @ts-expect-error unknown key must not satisfy MessageKey
  expect(() => t('no.such.key')).toThrow();
});

import { AppError } from '../../../src/core/errors';
import { lang } from '../../../src/core/i18n/i18n';
import { applyTheme } from '../../../src/plan/ui/theme';
import { errorText } from '../../../src/plan/ui/errors';

beforeEach(() => {
  lang.value = 'vi';
});

test('NFR-USE-05 errorText: mã đã biết ra câu dễ hiểu, mã lạ ra câu chung kèm mã', () => {
  const known = errorText(new AppError('sync.wrong_service'));
  expect(known.message).not.toContain('sync.wrong_service');
  expect(known.message.length).toBeGreaterThan(20);
  expect(known.code).toBeUndefined();
  const unknown = errorText(new AppError('zzz.khong_co'));
  expect(unknown.message).toBe('Đã có lỗi. Hãy thử lại.');
  expect(unknown.code).toBe('zzz.khong_co');
  expect(errorText(new Error('x')).message).toBe('Đã có lỗi. Hãy thử lại.');
  lang.value = 'en';
  expect(errorText(new AppError('plan.sample.present')).message).toMatch(/sample/i);
});

test('FR-SET-05 applyTheme đặt data-theme và cỡ chữ', () => {
  applyTheme({ theme: 'dark', color: 'blue', fontScale: 1.25 });
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(document.documentElement.dataset.color).toBe('blue');
  expect(document.documentElement.style.fontSize).toBe('125%');
  applyTheme({ theme: 'system', color: 'green', fontScale: 1 });
  expect(document.documentElement.dataset.theme).toBe('system');
  expect(document.documentElement.style.fontSize).toBe('100%');
});

test('FR-LIFE-02 errorText điền số mục tiêu vào câu, cả vi và en', () => {
  const e = new AppError('plan.milestone.in_use', 'ms1', { count: 3 });
  expect(errorText(e).message).toContain('3 mục tiêu trung hạn');
  lang.value = 'en';
  expect(errorText(e).message).toContain('3 mid-term goals');
});

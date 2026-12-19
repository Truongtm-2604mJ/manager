import { versionLabel } from '../../src/core/version';

test('versionLabel dùng số bản dựng truyền vào', () => expect(versionLabel('17')).toBe('v2.0.17'));
test('versionLabel mặc định là dev khi không có VITE_BUILD', () =>
  expect(versionLabel()).toBe('v2.0.dev'));
test('versionLabel coi chuỗi rỗng như chưa có số bản dựng', () =>
  expect(versionLabel('')).toBe('v2.0.dev'));

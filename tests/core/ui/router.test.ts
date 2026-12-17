import { waitFor } from '@testing-library/preact';
import { navigate, route } from '../../../src/core/ui/router';

const go = async (hash: string) => {
  location.hash = hash;
  await waitFor(() => expect(route.value).toBe(location.hash.slice(1)));
};

test('4a-định tuyến đường lạ hoặc trống mở #/plan/today; nút Back theo lịch sử', async () => {
  location.hash = '#/xyz';
  await waitFor(() => expect(location.hash).toBe('#/plan/today'));
  expect(route.value).toBe('/plan/today');

  location.hash = '';
  await waitFor(() => expect(location.hash).toBe('#/plan/today'));
  expect(route.value).toBe('/plan/today');

  await go('#/plan/day/2026-12-17/plan');
  navigate('/plan/settings');
  expect(route.value).toBe('/plan/settings');
  expect(location.hash).toBe('#/plan/settings');
  history.back();
  await waitFor(() => expect(route.value).toBe('/plan/day/2026-12-17/plan'));
  await go('#/finance');
  await go('#/plan/day/2026-12-17/review');
  location.hash = '#/plan/day/abc/review';
  await waitFor(() => expect(location.hash).toBe('#/plan/today'));
  expect(route.value).toBe('/plan/today');
});

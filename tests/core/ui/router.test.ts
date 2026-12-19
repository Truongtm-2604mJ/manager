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

test('4b-định tuyến nhận mọi đường mới, tuần ngoài 1–13 về Hôm nay (tuần 13 không có tổng kết tuần)', async () => {
  for (const p of [
    '/plan/week',
    '/plan/week/demo-cycle/3',
    '/plan/week/demo-cycle/12/review',
    '/plan/week/demo-cycle/13',
    '/plan/cycles',
    '/plan/cycle/demo-cycle',
    '/plan/cycle/demo-cycle/review',
    '/plan/goal/demo-goal-1',
    '/plan/tactic/demo-tactic-w1',
    '/plan/life',
    '/plan/longgoal/demo-lg-work',
    '/plan/diary',
    '/plan/diary/2026-12-17',
  ]) {
    await go('#' + p);
    expect(route.value).toBe(p);
  }
  for (const bad of [
    '/plan/week/demo-cycle/0',
    '/plan/week/demo-cycle/13/review',
    '/plan/week/demo-cycle/14',
    '/plan/week/demo-cycle/abc',
    '/plan/diary/abc',
    '/plan/goal',
  ]) {
    location.hash = '#' + bad;
    await waitFor(() => expect(location.hash).toBe('#/plan/today'));
    expect(route.value).toBe('/plan/today');
  }
});

test('định tuyến nhận /plan/today/<ngày>; navigate replace đổi đường mà không đổi độ sâu Back', async () => {
  const { canGoBack } = await import('../../../src/core/ui/router');
  await go('#/plan/today');
  while (canGoBack()) window.dispatchEvent(new HashChangeEvent('hashchange'));
  const len = history.length;
  navigate('/plan/today/2026-12-18', { replace: true });
  expect(route.value).toBe('/plan/today/2026-12-18');
  expect(location.hash).toBe('#/plan/today/2026-12-18');
  expect(history.length).toBe(len);
  expect(canGoBack()).toBe(false);
  navigate('/plan/today/2026-12-17', { replace: true });
  expect(canGoBack()).toBe(false);
  navigate('/plan/settings');
  expect(canGoBack()).toBe(true);
  navigate('/plan/today', { replace: true });
  expect(route.value).toBe('/plan/today');
  expect(canGoBack()).toBe(true);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  navigate('/xyz', { replace: true });
  expect(route.value).toBe('/plan/today');
});

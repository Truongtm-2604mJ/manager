import { readFileSync } from 'node:fs';
import { cleanup, render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate, route } from '../../../src/core/ui/router';
import type { Goal, LongGoal, Tactic, WeekTask } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { ChainNav } from '../../../src/plan/ui/ChainNav';
import { PlanServicesContext } from '../../../src/plan/ui/plan-context';
import { signal } from '@preact/signals';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function mount(table: Parameters<typeof ChainNav>[0]['table'], id: string) {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  await services.ctx.store.put<LongGoal>('longGoals', {
    id: 'demo-lg-parent',
    areaId: 'ar-su-nghiep',
    milestoneId: 'ms-5-nam',
    name: 'Mẫu: Cha',
    why: '',
    status: 'active',
  });
  const lg = services.ctx.store.get<LongGoal>('longGoals', 'demo-lg-work')!;
  await services.ctx.store.put<LongGoal>('longGoals', { ...lg, parentId: 'demo-lg-parent' });
  const view = render(
    <PlanServicesContext.Provider value={{ ...services, version: signal(0) }}>
      <ChainNav table={table} id={id} />
    </PlanServicesContext.Provider>,
  );
  void view;
  return services;
}

test('FR-NAV-01 từ việc ngày đi lên tới mục tiêu trung hạn, mỗi cấp một chạm', async () => {
  await mount('dayTasks', 'demo-dt-1');
  const up = screen.getByRole('navigation', { name: 'Thuộc về' });
  const names = within(up)
    .getAllByRole('link')
    .map((a) => a.textContent);
  expect(names).toEqual([
    'Sự nghiệp', // lĩnh vực đứng đầu chuỗi
    'Mẫu: Cha',
    'Mẫu: Trở thành trưởng nhóm',
    expect.any(String), // mục tiêu
    expect.any(String), // nhiệm vụ
    expect.any(String), // việc tuần
  ]);
  const links = within(up).getAllByRole('link');
  expect(links[0]).toHaveAttribute('href', '#/plan/life');
  expect(links[1]).toHaveAttribute('href', '#/plan/longgoal/demo-lg-parent');
  expect(links[3]).toHaveAttribute('href', '#/plan/goal/demo-goal-1');
  expect(links[4]).toHaveAttribute('href', '#/plan/tactic/demo-tactic-w1');
  expect(links[5]).toHaveAttribute('href', '#/plan/week/demo-cycle/3');
  await userEvent.click(links[2]);
  expect(route.value).toBe('/plan/longgoal/demo-lg-work');
});

test('FR-NAV-01 đi xuống các mục con', async () => {
  const services = await mount('goals', 'demo-goal-1');
  const down = screen.getByRole('navigation', { name: 'Mục con' });
  const links = within(down).getAllByRole('link');
  expect(links.map((a) => a.getAttribute('href'))).toEqual(
    services.ctx.store
      .all<Tactic>('tactics')
      .filter((x) => x.goalId === 'demo-goal-1')
      .map((x) => `#/plan/tactic/${x.id}`),
  );
  expect(links.length).toBeGreaterThan(0);
  await userEvent.click(links[0]);
  expect(route.value).toMatch(/^\/plan\/tactic\//);
});

test('FR-NAV-01 việc tuần dẫn tới việc ngày: hôm nay mở Hôm nay, ngày khác mở màn lập kế hoạch', async () => {
  await mount('weekTasks', 'demo-wt-w1');
  const hrefs = within(screen.getByRole('navigation', { name: 'Mục con' }))
    .getAllByRole('link')
    .map((a) => a.getAttribute('href'));
  expect(hrefs).toContain('#/plan/today');
  expect(hrefs.some((h) => /^#\/plan\/day\/\d{4}-\d{2}-\d{2}\/plan$/.test(h ?? ''))).toBe(true);
});

test('NFR-USE-03 thẻ con năm mục theo thứ tự, mỗi mục có nhãn chữ và ≥ 44 px', async () => {
  const services = await memoryServices(now);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  const bar = screen.getByRole('navigation', { name: 'Kế hoạch' });
  expect(
    within(bar)
      .getAllByRole('link')
      .map((a) => a.textContent),
  ).toEqual(['Hôm nay', 'Tuần', '12 tuần', 'Cuộc sống', 'Nhật ký']);
  const css = readFileSync('src/styles.css', 'utf8');
  const blocks = [...css.matchAll(/\.subtab\s*\{([^}]*)\}/g)].map((m) => m[1]).join('\n');
  expect(blocks).toMatch(/min-height:\s*44px/);
  expect(blocks).toMatch(/min-width:\s*0/);
  await userEvent.click(within(bar).getByRole('link', { name: 'Nhật ký' }));
  expect(await screen.findByRole('heading', { name: 'Nhật ký' })).toBeInTheDocument();
  expect(within(bar).getByRole('link', { name: 'Nhật ký' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('FR-NAV-01 nhãn cấp đi kèm mỗi liên kết; việc tuần mồ côi (thiếu mục tiêu) là chữ thường, không sập', async () => {
  const services = await mount('dayTasks', 'demo-dt-1');
  const up = screen.getByRole('navigation', { name: 'Thuộc về' });
  for (const k of ['Lĩnh vực:', 'Mục tiêu trung hạn:', 'Mục tiêu:', 'Nhiệm vụ:', 'Việc tuần:'])
    expect(within(up).getAllByText(k).length).toBeGreaterThan(0);
  cleanup();
  await services.ctx.store.remove('goals', 'demo-goal-1');
  render(
    <PlanServicesContext.Provider value={{ ...services, version: signal(0) }}>
      <ChainNav table="dayTasks" id="demo-dt-1" />
    </PlanServicesContext.Provider>,
  );
  const nav = screen.getByRole('navigation', { name: 'Thuộc về' });
  expect(within(nav).getByText('Việc tuần:')).toBeInTheDocument();
  const li = within(nav).getByText('Việc tuần:').closest('li')!;
  expect(li.querySelector('a')).toBeNull();
  expect(li.textContent).toContain(
    services.ctx.store.get<WeekTask>('weekTasks', 'demo-wt-w1')!.name,
  );
});

test('FR-NAV-01 mục tiêu gắn thẳng một lĩnh vực (chưa gắn kế hoạch): chuỗi bắt đầu bằng lĩnh vực đó; chưa có lĩnh vực thì không có nút lĩnh vực', async () => {
  const services = await mount('goals', 'demo-goal-4');
  const goal = services.ctx.store.get<Goal>('goals', 'demo-goal-4')!;
  expect(goal.longGoalId).toBeUndefined();
  expect(screen.queryByText('Lĩnh vực:')).toBeNull();
  cleanup();
  await services.ctx.store.put<Goal>('goals', { ...goal, areaId: 'ar-tri-tue' });
  render(
    <PlanServicesContext.Provider value={{ ...services, version: signal(0) }}>
      <ChainNav table="goals" id="demo-goal-4" />
    </PlanServicesContext.Provider>,
  );
  const up = screen.getByRole('navigation', { name: 'Thuộc về' });
  expect(
    within(up)
      .getAllByRole('link')
      .map((a) => a.textContent),
  ).toEqual(['Trí tuệ']);
});

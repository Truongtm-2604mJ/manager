import { signal } from '@preact/signals';
import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { lang } from '../../../src/core/i18n/i18n';
import type { DayTask, Step, WeekTask } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { saveStep } from '../../../src/plan/service/step';
import { PlanServicesContext } from '../../../src/plan/ui/plan-context';
import { TaskForm } from '../../../src/plan/ui/TaskForm';
import { WeekTaskForm } from '../../../src/plan/ui/week/WeekTaskForm';
import { memoryServices } from '../../helpers/plan-app';

// 17/06/2026 là thứ Tư, tuần 3 của chu kỳ mẫu.
const now = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  lang.value = 'vi';
});

async function services() {
  const s = await memoryServices(now);
  await loadSampleData(s.ctx);
  return s;
}

function wrap(s: Awaited<ReturnType<typeof services>>, child: preact.ComponentChild) {
  return render(
    <PlanServicesContext.Provider value={{ ...s, version: signal(0) }}>
      {child}
    </PlanServicesContext.Provider>,
  );
}

const tactic = (s: Awaited<ReturnType<typeof services>>, key = 'w1') => `demo-tactic-${key}`;

test('FR-STEP-26 WeekTaskForm tuần 4: checkbox theo thứ tự, nhãn còn dở; chọn 2 rồi lưu', async () => {
  const user = userEvent.setup();
  const s = await services();
  await saveStep(s.ctx, { tacticId: tactic(s), name: 'Bước chưa xếp' });
  wrap(
    s,
    <WeekTaskForm cycleId="demo-cycle" week={4} defaultTacticId={tactic(s)} onDone={() => {}} />,
  );
  const box = document.querySelector<HTMLElement>('.week-task-form')!;
  const group = within(box).getByRole('group', { name: 'Bước của tuần này' });
  const boxes = within(group).getAllByRole('checkbox');
  expect(boxes.map((b) => b.getAttribute('aria-label'))).toEqual([
    'Bước chưa xếp',
    'Làm không gián đoạn',
    'Ghi lại kết quả',
  ]);
  expect(within(group).getAllByText('còn dở')).toHaveLength(2);
  expect(within(group).getAllByText('Tuần 3')).toHaveLength(2);
  await user.click(boxes[0]);
  await user.click(boxes[2]);
  await user.click(within(box).getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(s.ctx.store.all<WeekTask>('weekTasks').find((w) => w.week === 4)?.steps).toEqual([
      'Bước chưa xếp',
      'Ghi lại kết quả',
    ]),
  );
});

test('FR-STEP-27 ＋ Bước mới tạo bước trong nhiệm vụ và tự chọn', async () => {
  const user = userEvent.setup();
  const s = await services();
  wrap(
    s,
    <WeekTaskForm cycleId="demo-cycle" week={4} defaultTacticId={tactic(s)} onDone={() => {}} />,
  );
  const box = document.querySelector<HTMLElement>('.week-task-form')!;
  await user.type(within(box).getByLabelText('Bước mới'), 'Soát lại{Enter}');
  const group = within(box).getByRole('group', { name: 'Bước của tuần này' });
  await waitFor(() =>
    expect(within(group).getByRole('checkbox', { name: 'Soát lại' })).toBeChecked(),
  );
  expect(
    s.ctx.store.all<Step>('steps').filter((x) => x.name === 'Soát lại' && x.tacticId === tactic(s)),
  ).toHaveLength(1);
  // Enter trong ô thêm bước không lưu việc tuần.
  expect(s.ctx.store.all<WeekTask>('weekTasks').filter((w) => w.week === 4)).toHaveLength(0);
});

test('FR-STEP-28 TaskForm chỉ liệt kê bước của việc tuần đã chọn; lưu → DayTask.steps; đổi việc tuần xóa chọn', async () => {
  const user = userEvent.setup();
  const s = await services();
  const done = vi.fn();
  wrap(s, <TaskForm date="2026-06-17" defaultWeekTaskId="demo-wt-w1" onDone={done} />);
  const form = document.querySelector<HTMLElement>('.task-form')!;
  const group = within(form).getByRole('group', { name: 'Bước của ngày' });
  expect(
    within(group)
      .getAllByRole('checkbox')
      .map((b) => b.getAttribute('aria-label')),
  ).toEqual(['Làm không gián đoạn', 'Ghi lại kết quả', 'Chọn việc quan trọng nhất']);
  expect(within(form).queryByLabelText('Bước mới')).toBeNull();
  await user.click(within(group).getByRole('checkbox', { name: 'Ghi lại kết quả' }));
  await user.click(within(form).getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  const saved = s.ctx.store
    .all<DayTask>('dayTasks')
    .filter((d) => d.weekTaskId === 'demo-wt-w1' && d.date === '2026-06-17')
    .flatMap((d) => d.steps ?? []);
  expect(saved).toContain('Ghi lại kết quả');
});

test('FR-STEP-28 đổi việc tuần xóa lựa chọn bước', async () => {
  const user = userEvent.setup();
  const s = await services();
  wrap(s, <TaskForm date="2026-06-17" defaultWeekTaskId="demo-wt-w1" onDone={() => {}} />);
  const form = document.querySelector<HTMLElement>('.task-form')!;
  await user.click(within(form).getByRole('checkbox', { name: 'Ghi lại kết quả' }));
  await user.selectOptions(within(form).getByLabelText('Việc tuần'), 'demo-wt-s1');
  expect(within(form).queryByRole('group', { name: 'Bước của ngày' })).toBeNull();
  await user.selectOptions(within(form).getByLabelText('Việc tuần'), 'demo-wt-w1');
  expect(within(form).getByRole('checkbox', { name: 'Ghi lại kết quả' })).not.toBeChecked();
});

test('FR-STEP-29 nhiệm vụ không có bước → TaskForm không hiện picker', async () => {
  const s = await services();
  wrap(s, <TaskForm date="2026-06-17" defaultWeekTaskId="demo-wt-s1" onDone={() => {}} />);
  expect(screen.queryByRole('group', { name: 'Bước của ngày' })).toBeNull();
});

test('FR-STEP-27 thêm hai bước mới liên tiếp (bước đầu lưu chậm): cả hai đều được chọn', async () => {
  const user = userEvent.setup();
  const s = await services();
  const real = s.ctx.store.batch.bind(s.ctx.store);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let first = true;
  s.ctx.store.batch = (async (fn: Parameters<typeof real>[0]) => {
    if (first) {
      first = false;
      await gate;
    }
    return real(fn);
  }) as typeof real;
  wrap(
    s,
    <WeekTaskForm cycleId="demo-cycle" week={4} defaultTacticId={tactic(s)} onDone={() => {}} />,
  );
  const box = document.querySelector<HTMLElement>('.week-task-form')!;
  const input = within(box).getByLabelText('Bước mới');
  await user.type(input, 'Bước A{Enter}');
  await user.clear(input);
  await user.type(input, 'Bước B{Enter}');
  const group = within(box).getByRole('group', { name: 'Bước của tuần này' });
  await waitFor(() =>
    expect(within(group).getByRole('checkbox', { name: 'Bước B' })).toBeChecked(),
  );
  release();
  await waitFor(() =>
    expect(within(group).getByRole('checkbox', { name: 'Bước A' })).toBeChecked(),
  );
  expect(within(group).getByRole('checkbox', { name: 'Bước B' })).toBeChecked();
});

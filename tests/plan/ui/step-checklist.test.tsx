import { signal } from '@preact/signals';
import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { DayTask, Step } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { PlanServicesContext } from '../../../src/plan/ui/plan-context';
import { StepChecklist } from '../../../src/plan/ui/steps/StepChecklist';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

const stepOf = (s: Awaited<ReturnType<typeof memoryServices>>, name: string) =>
  s.ctx.store.all<Step>('steps').find((x) => x.name === name)!;

test('FR-STEP-30 thẻ việc tuần hiện các bước đã xếp; tích một → bước gốc xong, trang nhiệm vụ gạch ngang', async () => {
  const user = userEvent.setup();
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/week');
  const li = await screen.findByTestId('week-task-demo-wt-w1');
  expect(within(li).getByText('1/3 bước')).toBeInTheDocument();
  const list = within(li).getByRole('list', { name: 'Các bước của Mẫu: Làm việc sâu' });
  expect(within(list).getAllByRole('checkbox')).toHaveLength(3);
  await user.click(within(li).getByRole('checkbox', { name: 'Xong: Làm không gián đoạn' }));
  await waitFor(() => expect(stepOf(services, 'Làm không gián đoạn').done).toBe(true));
  await waitFor(() => expect(within(li).getByText('2/3 bước')).toBeInTheDocument());
  expect(within(li).getByText('Làm không gián đoạn', { selector: 's' })).toBeInTheDocument();
  navigate('/plan/tactic/demo-tactic-w1');
  const card = (await screen.findByRole('heading', { level: 2, name: 'Các bước' })).closest(
    'section',
  ) as HTMLElement;
  expect(within(card).getByText('Làm không gián đoạn', { selector: 's' })).toBeInTheDocument();
});

test('FR-STEP-30 tên không còn bước sống thì không hiện; không còn tên nào → không có danh sách', async () => {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(
    <PlanServicesContext.Provider value={{ ...services, version: signal(0) }}>
      <StepChecklist tacticId="demo-tactic-w1" names={['Không tồn tại']} label="Nhãn" />
    </PlanServicesContext.Provider>,
  );
  expect(screen.queryByRole('list')).toBeNull();
});

test('FR-STEP-31 TaskSheet việc ngày steps [A]: tích A → đánh giá hiện 100%', async () => {
  const user = userEvent.setup();
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  const task = services.ctx.store.get<DayTask>('dayTasks', 'demo-dt-1')!;
  expect(task.percent ?? null).toBeNull();
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  await user.click(await screen.findByRole('button', { name: 'Mẫu: Làm việc sâu' }));
  const dlg = await screen.findByRole('dialog');
  expect(within(dlg).getByRole('button', { name: 'Đánh giá Mẫu: Làm việc sâu' })).toHaveTextContent(
    '○',
  );
  await user.click(within(dlg).getByRole('checkbox', { name: 'Xong: Làm không gián đoạn' }));
  await waitFor(() =>
    expect(
      within(dlg).getByRole('button', { name: 'Đánh giá Mẫu: Làm việc sâu' }),
    ).toHaveTextContent('100%'),
  );
});

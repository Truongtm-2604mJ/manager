import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Step, WeekTask } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

let tick = 0;
const now = () => new Date(2026, 5, 17, 9, 30, 0, tick++ % 900);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(tactic: string) {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(`/plan/tactic/demo-tactic-${tactic}`);
  const card = (await screen.findByRole('heading', { level: 2, name: 'Các bước' })).closest(
    'section',
  ) as HTMLElement;
  return { services, card };
}

test('FR-STEP-22 thêm 2 bước qua ô nhập: ô vẫn mở, 2 dòng theo thứ tự', async () => {
  const { card } = await open('w2');
  await userEvent.click(within(card).getByRole('button', { name: 'Thêm bước' }));
  const input = within(card).getByLabelText('Tên bước');
  await userEvent.type(input, 'Bước một{Enter}');
  await waitFor(() => expect(within(card).getAllByRole('listitem')).toHaveLength(1));
  await userEvent.type(within(card).getByLabelText('Tên bước'), 'Bước hai{Enter}');
  await waitFor(() => expect(within(card).getAllByRole('listitem')).toHaveLength(2));
  const rows = within(card).getAllByRole('listitem');
  expect(rows[0].textContent).toContain('Bước một');
  expect(rows[1].textContent).toContain('Bước hai');
  expect(within(card).getByLabelText('Tên bước')).toBeTruthy();
  await userEvent.click(within(card).getByRole('button', { name: 'Hủy' }));
  expect(within(card).queryByLabelText('Tên bước')).toBeNull();
});

test('FR-STEP-23 tích xong: tên gạch ngang vẫn hiện; lọc Chưa xong ẩn rồi hiện lại', async () => {
  const { services, card } = await open('w1');
  const box = within(card).getByRole('checkbox', { name: 'Xong: Làm không gián đoạn' });
  await userEvent.click(box);
  await waitFor(() =>
    expect(within(card).getByText('Làm không gián đoạn', { selector: 's' })).toBeTruthy(),
  );
  expect(
    services.ctx.store.all<Step>('steps').find((s) => s.name === 'Làm không gián đoạn')?.done,
  ).toBe(true);
  const filter = within(card).getByRole('button', { name: 'Chưa xong' });
  expect(filter.getAttribute('aria-pressed')).toBe('false');
  await userEvent.click(filter);
  expect(filter.getAttribute('aria-pressed')).toBe('true');
  expect(within(card).queryByText('Làm không gián đoạn', { selector: 's' })).toBeNull();
  expect(within(card).getAllByRole('listitem')).toHaveLength(1);
  await userEvent.click(filter);
  expect(within(card).getAllByRole('listitem')).toHaveLength(3);
});

test('FR-STEP-24 dòng hiện tuần đã xếp hoặc Chưa xếp', async () => {
  const { services, card } = await open('w1');
  await services.ctx.store.batch((tx) =>
    tx.put<WeekTask>('weekTasks', {
      id: 'wt-extra',
      tacticId: 'demo-tactic-w1',
      week: 4,
      name: 'Tuần 4',
      desc: '',
      priority: 'high',
      steps: ['Ghi lại kết quả'],
      days: [],
    }),
  );
  await waitFor(() => expect(within(card).getByText('Tuần 3, 4')).toBeTruthy());
  expect(within(card).getAllByText('Tuần 3')).toHaveLength(2);
  const { card: c2 } = { card };
  await userEvent.click(within(c2).getByRole('button', { name: 'Thêm bước' }));
  await userEvent.type(within(c2).getByLabelText('Tên bước'), 'Mới{Enter}');
  await waitFor(() => expect(within(c2).getByText('Chưa xếp')).toBeTruthy());
});

test('FR-STEP-25 xóa cần xác nhận; đổi tên trùng hiện lỗi; mọi nút có title', async () => {
  const { services, card } = await open('w1');
  for (const b of within(card).getAllByRole('button')) {
    expect(b.getAttribute('title')).toBeTruthy();
  }
  const del = 'Xóa bước Ghi lại kết quả';
  await userEvent.click(within(card).getByRole('button', { name: del }));
  expect(within(card).getAllByRole('listitem')).toHaveLength(3);
  await userEvent.click(
    within(card).getByRole('button', { name: 'Xóa bước "Ghi lại kết quả"? Tiến độ sẽ thay đổi.' }),
  );
  await waitFor(() => expect(within(card).getAllByRole('listitem')).toHaveLength(2));
  expect(services.ctx.store.all<Step>('steps').some((s) => s.name === 'Ghi lại kết quả')).toBe(
    false,
  );

  await userEvent.click(
    within(card).getByRole('button', { name: 'Đổi tên bước Làm không gián đoạn' }),
  );
  const edit = within(card).getByLabelText('Tên bước');
  await userEvent.clear(edit);
  await userEvent.type(edit, 'Chọn việc quan trọng nhất{Enter}');
  expect((await within(card).findByRole('alert')).textContent).toContain(
    'Nhiệm vụ đã có bước "Chọn việc quan trọng nhất"',
  );
});

test('NFR-USE-03 ô tích bước nằm trong vùng chạm .step-check, vẫn tìm được bằng aria-label', async () => {
  const { card } = await open('w1');
  const box = within(card).getByRole('checkbox', { name: 'Xong: Ghi lại kết quả' });
  const wrap = box.closest('label');
  expect(wrap?.classList.contains('step-check')).toBe(true);
  expect(wrap?.textContent).toBe('');
});

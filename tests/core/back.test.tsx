import { render, screen } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { lang } from '../../src/core/i18n/i18n';
import { handleBack, useEscape } from '../../src/core/ui/back';
import { navigate, route } from '../../src/core/ui/router';

const homeOf = (p: string): string => (p.startsWith('/finance') ? '/finance' : '/plan/today');

beforeEach(() => {
  lang.value = 'vi';
});

test('NFR-BACK trang đã cuộn: Trở về cuộn lên đầu trước', () => {
  const el = document.scrollingElement ?? document.documentElement;
  el.scrollTo = vi.fn();
  Object.defineProperty(el, 'scrollTop', { configurable: true, value: 300 });
  const leave = vi.fn();
  expect(handleBack({ homeOf, leave, canBack: () => false })).toBe('top');
  expect(el.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  // Bỏ giá trị giả, trở lại thuộc tính gốc (0).
  Reflect.deleteProperty(el, 'scrollTop');
  expect(leave).not.toHaveBeenCalled();
});

test('NFR-BACK có trang trước thì lùi; hết lịch sử thì về trang chính, rồi thu nhỏ app', () => {
  const back = vi.fn();
  const leave = vi.fn();
  navigate('/finance/funds', { replace: true });
  expect(handleBack({ homeOf, leave, back, canBack: () => true })).toBe('history');
  expect(back).toHaveBeenCalled();
  expect(handleBack({ homeOf, leave, back, canBack: () => false })).toBe('home');
  expect(route.value).toBe('/finance');
  expect(handleBack({ homeOf, leave, back, canBack: () => false })).toBe('leave');
  expect(leave).toHaveBeenCalledTimes(1);
});

function Sheet({ onClose }: { onClose: () => void }) {
  useEscape(onClose);
  return (
    <div role="dialog" aria-label="Sửa">
      x
    </div>
  );
}

test('NFR-BACK có hộp đang mở: Trở về đóng hộp, không đổi trang', async () => {
  const onClose = vi.fn();
  navigate('/finance/stats', { replace: true });
  render(<Sheet onClose={onClose} />);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(handleBack({ homeOf, leave: vi.fn(), canBack: () => false })).toBe('dialog');
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(route.value).toBe('/finance/stats');
  await userEvent.setup().keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledTimes(2);
});

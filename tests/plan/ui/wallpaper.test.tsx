import { act, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { signal } from '@preact/signals';
import { App } from '../../../src/app/App';
import { exportBackup } from '../../../src/core/backup/backup';
import { AppError } from '../../../src/core/errors';
import { lang } from '../../../src/core/i18n/i18n';
import { memoryKv } from '../../../src/core/storage/kv';
import { navigate } from '../../../src/core/ui/router';
import { getSettings, PLAN_BACKUP, saveSettings } from '../../../src/plan/store';
import { DIM, openWallpaper } from '../../../src/plan/ui/wallpaper';
import { memoryServices } from '../../helpers/plan-app';

const IMG = 'data:image/jpeg;base64,AAAA';
const file = new File(['x'], 'a.png', { type: 'image/png' });

beforeEach(() => {
  lang.value = 'vi';
});

test('FR-SET-05 ảnh nền và độ phủ còn nguyên sau khi mở lại; bỏ ảnh giữ độ phủ', async () => {
  const kv = memoryKv();
  const a = await openWallpaper(kv, async () => IMG);
  expect(a.state.value).toEqual({ image: null, dim: DIM.initial });
  await a.setImage(file);
  await a.setDim(60);
  const b = await openWallpaper(kv);
  expect(b.state.value).toEqual({ image: IMG, dim: 60 });
  await b.clear();
  expect((await openWallpaper(kv)).state.value).toEqual({ image: null, dim: 60 });
});

test('FR-SET-05 kéo thử không lưu; độ phủ luôn trong khoảng cho phép', async () => {
  const kv = memoryKv();
  const w = await openWallpaper(kv);
  await w.setDim(50, false);
  expect(w.state.value.dim).toBe(50);
  expect((await openWallpaper(kv)).state.value.dim).toBe(DIM.initial);
  await w.setDim(0);
  expect(w.state.value.dim).toBe(DIM.min);
});

test('FR-SET-05 ảnh hỏng: báo lỗi và giữ ảnh cũ; kho lỗi vẫn mở được', async () => {
  const kv = memoryKv();
  await (await openWallpaper(kv, async () => IMG)).setImage(file);
  const w = await openWallpaper(kv, async () => {
    throw new AppError('wallpaper.bad_image');
  });
  await expect(w.setImage(file)).rejects.toThrow();
  expect(w.state.value.image).toBe(IMG);
  const broken = { ...kv, get: () => Promise.reject(new Error('hỏng')) };
  expect((await openWallpaper(broken)).state.value.image).toBeNull();
});

test('FR-SET-05 Cài đặt: đổi màu, hiện lớp ảnh nền, kéo độ phủ, bỏ ảnh; ảnh không vào sao lưu', async () => {
  const services = await memoryServices();
  const state = signal({ image: IMG as string | null, dim: 75 });
  services.wallpaper = {
    state,
    setImage: vi.fn(async () => {
      throw new AppError('wallpaper.bad_image');
    }),
    setDim: vi.fn(async (dim: number) => {
      state.value = { ...state.value, dim };
    }),
    clear: vi.fn(async () => {
      state.value = { ...state.value, image: null };
    }),
  };
  navigate('/plan/settings');
  const { container } = render(<App services={Promise.resolve(services)} />);

  expect(await screen.findByRole('radio', { name: 'Xanh lá' })).toBeChecked();
  // Đợi hiệu ứng của Preact để PlanApp kịp đăng ký theo dõi kho dữ liệu (như settings.test).
  await act(() => new Promise<void>((r) => setTimeout(r, 120)));
  fireEvent.click(screen.getByRole('radio', { name: 'Tím' }));
  await waitFor(() => expect(getSettings(services.ctx.store).color).toBe('purple'));
  await waitFor(() => expect(document.documentElement.dataset.color).toBe('purple'));

  expect(container.querySelector('.wall')).not.toBeNull();
  fireEvent.input(screen.getByRole('slider', { name: 'Độ phủ: 75%' }), { target: { value: '50' } });
  await screen.findByRole('slider', { name: 'Độ phủ: 50%' });
  expect(container.querySelector<HTMLElement>('.wall-dim')!.style.opacity).toBe('0.5');

  fireEvent.change(screen.getByLabelText('Đổi ảnh'), { target: { files: [file] } });
  expect(await screen.findByText(/Không đọc được ảnh này/)).toBeVisible();

  const backup = exportBackup(services.ctx.store, {
    format: PLAN_BACKUP.format,
    app: PLAN_BACKUP.app,
  });
  expect(backup).not.toContain('data:image');

  const remove = screen.getByRole('button', { name: 'Bỏ ảnh nền' });
  await waitFor(() => expect(remove).toBeEnabled());
  fireEvent.click(remove);
  await waitFor(() => expect(container.querySelector('.wall')).toBeNull());
  services.stop();
});

test('FR-SET-05 màu lạ bị từ chối', async () => {
  const services = await memoryServices();
  await expect(saveSettings(services.ctx.store, { color: 'neon' as never })).rejects.toMatchObject({
    code: 'plan.settings.invalid',
  });
  services.stop();
});

test('FR-SET-05 hai lần lưu cài đặt liền nhau không ghi đè nhau', async () => {
  const services = await memoryServices();
  const { store } = services.ctx;
  await Promise.all([
    saveSettings(store, { color: 'pink' }),
    saveSettings(store, { theme: 'dark' }),
  ]);
  expect(getSettings(store)).toMatchObject({ color: 'pink', theme: 'dark' });
  // Một lần lưu bị từ chối không chặn lần sau.
  await Promise.allSettled([
    saveSettings(store, { slotMinutes: 7 as never }),
    saveSettings(store, { color: 'gray' }),
  ]);
  expect(getSettings(store).color).toBe('gray');
  services.stop();
});

import { expect, test, type Page } from '@playwright/test';

// Thứ tư 2026-12-16 08:00: ngày mai (thứ năm) có đề xuất, việc hôm nay chưa quá giờ.
const NOW = new Date('2026-12-16T08:00:00');

async function openWithSample(page: Page): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('/#/plan/settings');
  await page.getByRole('button', { name: 'Nạp dữ liệu mẫu' }).click();
  await expect(page.getByRole('button', { name: 'Xóa dữ liệu mẫu' })).toBeVisible();
  await page.goto('/#/plan/today');
  await expect(page.getByRole('heading', { name: 'Hôm nay' })).toBeVisible();
}

test('NFR-USE-02 đánh giá việc từ Hôm nay', async ({ page }) => {
  await openWithSample(page);
  const trigger = page.getByRole('button', { name: /Đánh giá Mẫu: Làm việc sâu/ });
  await expect(trigger).toHaveText('Chưa đánh giá');
  await trigger.click();
  await page.getByRole('button', { name: '75%', exact: true }).click();
  await expect(page.getByRole('button', { name: /Đánh giá Mẫu: Làm việc sâu/ })).toHaveText('75%');
});

test('NFR-USE-01 lên kế hoạch ngày mai từ đề xuất', async ({ page }) => {
  await openWithSample(page);
  await page.getByRole('link', { name: 'Lên kế hoạch ngày mai' }).click();
  await expect(page).toHaveURL(/#\/plan\/day\/2026-12-17\/plan$/);
  const rows = page.locator('label.suggestion');
  await expect(rows.first()).toBeVisible();
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) await expect(rows.nth(i).getByRole('checkbox')).toBeChecked();
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByRole('status')).toContainText(String(count));
});

test('FR-REV-02 hoàn tất tổng kết ngày', async ({ page }) => {
  await openWithSample(page);
  await page.getByRole('link', { name: 'Tổng kết ngày' }).click();
  await expect(page).toHaveURL(/\/review$/);
  await page.getByLabel('Điều biết ơn').fill('Sức khỏe');
  await page.getByLabel('Một câu về hôm nay').fill('Một ngày ổn');
  await page.getByLabel('Ghi chú').fill('Không có');
  await page.getByRole('button', { name: 'Hoàn tất' }).click();
  await expect(page.getByRole('status')).toHaveText('Đã tổng kết');
  await page.getByRole('link', { name: 'Hôm nay', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Đã tổng kết' })).toBeVisible();
});

test('4a-khóa tab: trang thứ hai cùng trình duyệt thấy thông báo, đóng trang đầu thì trang hai mở', async ({
  context,
}) => {
  const first = await context.newPage();
  await first.goto('/#/plan/today');
  await expect(first.getByRole('heading', { name: 'Hôm nay' })).toBeVisible();
  const second = await context.newPage();
  await second.goto('/#/plan/today');
  await expect(second.getByText('Manager đang mở ở tab khác')).toBeVisible();
  await expect(second.getByRole('heading', { name: 'Hôm nay' })).toHaveCount(0);
  await first.close();
  await expect(second.getByRole('heading', { name: 'Hôm nay' })).toBeVisible();
});

test('NFR-USE-03 không có vùng chạm nào nhỏ hơn 44 px trên Hôm nay, Lên kế hoạch, Tổng kết, Cài đặt', async ({
  page,
}) => {
  await openWithSample(page);
  const routes: { path: string; ready: RegExp; min: number; open?: string }[] = [
    { path: '#/plan/today', ready: /^Hôm nay$/, min: 6 },
    { path: '#/plan/day/2026-12-17/plan', ready: /^Lên kế hoạch/, min: 6, open: 'Thêm việc' },
    { path: '#/plan/day/2026-12-16/review', ready: /^Tổng kết ngày$/, min: 5 },
    { path: '#/plan/settings', ready: /^Cài đặt$/, min: 6 },
  ];
  for (const { path, ready, min, open } of routes) {
    await page.goto('/' + path);
    await expect(page.getByRole('heading', { level: 1, name: ready })).toBeVisible();
    if (open) {
      await page.getByRole('button', { name: open, exact: true }).click();
      await expect(page.getByRole('combobox', { name: /^Việc tuần/ })).toBeVisible();
    }
    const { small, measured } = await page.evaluate(() => {
      const out: string[] = [];
      let measured = 0;
      const sel = 'button, a[href], input, textarea, select, [role="button"]';
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
        const type = (el as HTMLInputElement).type;
        const wrapped = ['checkbox', 'radio', 'file'].includes(type) ? el.closest('label') : null;
        const target = wrapped ?? el;
        const r = target.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        if (r.width === 0 && r.height === 0) continue;
        measured++;
        if (r.height < 43.5 || r.width < 43.5) {
          out.push(
            `${el.tagName}[${type ?? ''}] "${(el.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`,
          );
        }
      }
      return { small: out, measured };
    });
    expect(measured, path).toBeGreaterThanOrEqual(min);
    expect(small, path).toEqual([]);
  }
});

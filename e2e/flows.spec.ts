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

for (const scheme of ['light', 'dark'] as const) {
  test(`NFR-USE-06 nút thường và nút xóa đạt tương phản AA ở chế độ sáng và tối (${scheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openWithSample(page);

    const measure = (scope: string) =>
      page.evaluate((root) => {
        const parse = (c: string): [number, number, number, number] => {
          const m = c.match(/[\d.]+/g)!.map(Number);
          return [m[0], m[1], m[2], m[3] ?? 1];
        };
        const lum = ([r, g, b]: number[]) => {
          const f = (v: number) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const backdrop = (el: Element | null): number[] => {
          for (let e = el; e; e = e.parentElement) {
            const c = parse(getComputedStyle(e).backgroundColor);
            if (c[3] > 0.99) return c;
          }
          return parse(getComputedStyle(document.body).backgroundColor);
        };
        const bad: string[] = [];
        let danger = 0;
        let measured = 0;
        const buttons = document.querySelectorAll<HTMLButtonElement>(`${root} button`);
        for (const b of Array.from(buttons)) {
          if (b.disabled || b.getBoundingClientRect().width === 0) continue;
          const st = getComputedStyle(b);
          const fg = parse(st.color);
          const bg = parse(st.backgroundColor);
          const base = bg[3] > 0.99 ? bg : backdrop(b.parentElement);
          const l1 = lum(fg);
          const l2 = lum(base);
          const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          measured++;
          if (b.classList.contains('danger')) danger++;
          if (ratio < 4.5)
            bad.push(
              `"${(b.textContent ?? '').trim()}" ${ratio.toFixed(2)} ${st.color} on ${st.backgroundColor}`,
            );
        }
        return { bad, danger, measured };
      }, scope);

    await page.goto('/#/plan/settings');
    await expect(page.getByRole('heading', { level: 1, name: /^Cài đặt$/ })).toBeVisible();
    const settings = await measure('main, body');
    expect(settings.measured).toBeGreaterThan(3);
    expect(settings.danger).toBeGreaterThan(0);
    expect(settings.bad).toEqual([]);

    await page.goto('/#/plan/today');
    await page.locator('button.task-name').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const sheet = await measure('[role="dialog"]');
    expect(sheet.measured).toBeGreaterThan(1);
    expect(sheet.danger).toBeGreaterThan(0);
    expect(sheet.bad).toEqual([]);
  });
}

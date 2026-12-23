import { expect, test as base } from '@playwright/test';

// Hỏng nếu trình duyệt ghi console.error hoặc ném pageerror.
const test = base.extend({
  context: async ({ context }, use) => {
    const problems: string[] = [];
    context.on('page', (p) => {
      p.on('console', (m) => {
        if (m.type() === 'error') problems.push(`console.error: ${m.text()}`);
      });
      p.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    });
    await use(context);
    expect(problems).toEqual([]);
  },
});

test('FIN-ENTRY-UI ghi, sửa, xóa, hoàn tác rồi xem Số dư', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-16T08:00:00'));
  await page.goto('/#/plan/today');
  await page
    .getByRole('navigation', { name: 'Module' })
    .getByRole('link', { name: /Chi tiêu/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nhập' })).toBeVisible();

  const amount = page.getByRole('textbox', { name: 'Số tiền (nghìn đồng)' });
  await amount.fill('45');
  await expect(page.getByText('= 45.000 đ')).toBeVisible();
  await page.getByRole('button', { name: 'Ăn trưa' }).click();
  await page.getByRole('button', { name: 'Lưu' }).click();
  const recent = page.locator('section.recent');
  const row = recent.getByRole('button', { name: /Ăn trưa/ });
  await expect(row).toContainText('−45');

  await row.click();
  const dlg = page.getByRole('dialog', { name: 'Sửa khoản' });
  await dlg.getByRole('textbox', { name: 'Số tiền (nghìn đồng)' }).fill('60');
  await dlg.getByRole('button', { name: 'Lưu' }).click();
  await expect(row).toContainText('−60');

  await row.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xóa' }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(row).toContainText('−60');

  await page
    .getByRole('navigation', { name: 'Chi tiêu' })
    .getByRole('link', { name: 'Số dư' })
    .click();
  await expect(page.getByText(/^Kỳ 2026-12 · 7\/12 – 3\/1 · Tuần 2\/4$/)).toBeVisible();
  const jar1 = page.locator('li.jar', { hasText: 'Lọ 1 Cần thiết' });
  await expect(jar1).toContainText('−60');
  await expect(jar1).toContainText('Âm');

  // Dữ liệu còn sau khi tải lại trang (IndexedDB manager-finance).
  await page.reload();
  await expect(page.locator('li.jar', { hasText: 'Lọ 1 Cần thiết' })).toContainText('−60');
});

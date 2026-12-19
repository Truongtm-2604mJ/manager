import { expect, test, type Page } from '@playwright/test';

// Thứ tư 2026-12-16 08:00, cùng mốc với flows.spec.ts.
const NOW = new Date('2026-12-16T08:00:00');

async function openWithSample(page: Page): Promise<void> {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.clock.setFixedTime(NOW);
  await page.goto('/#/plan/settings');
  await page.getByRole('button', { name: 'Nạp dữ liệu mẫu' }).click();
  await expect(page.getByRole('button', { name: 'Xóa dữ liệu mẫu' })).toBeVisible();
}

const noOverflow = async (page: Page): Promise<void> => {
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(sw).toBeLessThanOrEqual(cw);
};

test('FR-STEP-32 tích bước ở thẻ việc tuần → trang nhiệm vụ gạch ngang, 360 px không tràn', async ({
  page,
}) => {
  await openWithSample(page);
  await page.goto('/#/plan/tactic/demo-tactic-w1');
  const card = page.locator('section.step-card');
  await expect(card.getByRole('checkbox')).toHaveCount(3);
  await expect(card.getByText('Chọn việc quan trọng nhất')).toBeVisible();
  await noOverflow(page);

  await page.goto('/#/plan/week');
  const week = page.getByTestId('week-task-demo-wt-w1');
  await expect(week.getByRole('checkbox')).toHaveCount(3);
  const box = week.getByRole('checkbox', { name: 'Xong: Làm không gián đoạn' });
  await box.click();
  await expect(box).toBeChecked();
  await expect(week.locator('s', { hasText: 'Làm không gián đoạn' })).toBeVisible();
  await noOverflow(page);

  await page.goto('/#/plan/tactic/demo-tactic-w1');
  await expect(
    page.locator('section.step-card').locator('s', { hasText: 'Làm không gián đoạn' }),
  ).toBeVisible();
  await noOverflow(page);
});

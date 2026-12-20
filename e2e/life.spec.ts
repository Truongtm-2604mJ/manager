import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Dữ liệu bịa do app v2.0.4 (kho kiểu 1) tạo ra: lĩnh vực và tầm nhìn theo nhóm, chưa có 7 lĩnh vực.
const OLD = JSON.parse(
  readFileSync(new URL('./fixtures/plan-v1.json', import.meta.url), 'utf8'),
) as Record<string, unknown>;

test.use({ viewport: { width: 360, height: 760 } });

/** Ghi kho kiểu 1 vào IndexedDB khi app chưa chạy (đứng ở một tệp tĩnh cùng địa chỉ). */
async function seedV1(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-16T08:00:00'));
  await page.goto('/manifest.webmanifest');
  await page.evaluate(
    (data) =>
      new Promise<void>((ok, fail) => {
        const req = indexedDB.open('manager-plan', 1);
        req.onupgradeneeded = () => {
          for (const [name, rows] of Object.entries(data)) {
            if (name === '_v') continue;
            const os = req.result.createObjectStore(name, { keyPath: 'id' });
            for (const r of rows as object[]) os.put(r);
          }
          req.result.createObjectStore('_meta').put(1, 'schemaVersion');
        };
        req.onerror = () => fail(req.error);
        req.onsuccess = () => {
          req.result.close();
          ok();
        };
      }),
    OLD,
  );
}

const areaCard = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('nâng cấp từ dữ liệu kiểu cũ: mong muốn, liên kết và điểm số còn nguyên', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await seedV1(page);
  await page.goto('/#/plan/life');
  await expect(page.getByRole('heading', { level: 1, name: 'Cuộc sống' })).toBeVisible();
  const wish = (name: string) => page.getByLabel(`Khát vọng: ${name}`, { exact: true });
  await expect(wish('Sự nghiệp')).toHaveValue('Làm việc có ý nghĩa, đúng hạn');
  await expect(wish('Cá nhân')).toHaveValue('Sống khỏe, nhiều thời gian cho gia đình');
  // Lĩnh vực cũ trùng tên lĩnh vực thì nhập vào lĩnh vực đó; tên khác thành lĩnh vực riêng.
  await expect(areaCard(page, 'Sự nghiệp').getByRole('link')).toHaveText([
    'Trở thành trưởng nhóm',
    /^2 mục tiêu 12 tuần/,
  ]);
  await expect(areaCard(page, 'Sức khỏe').getByRole('link').first()).toHaveText(
    'Duy trì thể lực tốt',
  );
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // Các con số dưới đây đọc từ app v2.0.4 với đúng dữ liệu này.
  await page.goto('/#/plan/week');
  const chips = page.locator('.score-chips').first();
  await expect(chips).toContainText('1/2 · 50% (ngưỡng 85%)');
  await expect(chips).toContainText('0/2 · 0% (ngưỡng 85%)');
  await page.goto('/#/plan/cycle/cu-cycle');
  await expect(page.locator('[aria-label^="Tuần 3, 14/12: Work 50%; Personal 0%"]')).toBeVisible();

  // Mở lại: không chuyển lần nữa, bản sao trước nâng cấp tải được.
  await page.goto('/#/plan/settings');
  await page.reload();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tải bản sao trước nâng cấp' }).click();
  const copy = JSON.parse(readFileSync(await (await download).path(), 'utf8')) as {
    schemaVersion: number;
  };
  expect(copy.schemaVersion).toBe(1);
  expect(errors).toEqual([]);
});

test('từ khát vọng tới 12 tuần: tạo mục tiêu trung hạn lập mục tiêu 12 tuần ở trang của nó, tab 12 tuần ghi lý do', async ({
  page,
}) => {
  await seedV1(page);
  await page.goto('/#/plan/life');
  await page.getByRole('button', { name: 'Thêm mục tiêu trung hạn' }).click();
  await page.locator('.goal-form select').first().selectOption({ label: 'Thể chất' });
  await page.getByLabel('Mục tiêu', { exact: true }).fill('Chạy 10 km dưới 60 phút');
  await page.getByLabel('Lý do').fill('Đủ sức chơi với con');
  await page.getByRole('radio', { name: '1 năm' }).click();
  await page.getByRole('button', { name: 'Tạo mục tiêu' }).click();
  const group = areaCard(page, 'Thể chất');
  await expect(group.getByRole('link', { name: 'Chạy 10 km dưới 60 phút' })).toBeVisible();
  await expect(group.getByRole('meter', { name: 'Thời gian' }).first()).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await group.getByRole('link', { name: 'Chạy 10 km dưới 60 phút' }).click();
  await page
    .getByRole('button', { name: 'Lập mục tiêu 12 tuần cho Chạy 10 km dưới 60 phút' })
    .click();
  await expect(page.getByLabel('Lý do')).toHaveValue('Đủ sức chơi với con');
  await page.getByLabel('Tên mục tiêu').fill('Chạy 5 km không nghỉ');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Tạo mục tiêu' }).click();
  await page.getByRole('link', { name: 'Chạy 5 km không nghỉ' }).first().waitFor();
  await page.getByRole('link', { name: '12 tuần', exact: true }).click();
  const row = page.getByRole('button', { name: /^Chạy 5 km không nghỉ/ });
  await row.click();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole('link', { name: /^Phục vụ: Chạy 10 km dưới 60 phút/ }).click();
  await expect(page).toHaveURL(/#\/plan\/life\//);
  await expect(page.locator('.mid-goal[aria-current]')).toBeInViewport();
  await page.goBack();
  await row.click();
  await page.getByRole('link', { name: 'Xem đầy đủ' }).click();
  await expect(
    page
      .getByRole('navigation', { name: 'Thuộc về' })
      .getByRole('link', { name: 'Chạy 10 km dưới 60 phút' }),
  ).toBeVisible();
});

test('UI-KBD-01 bàn phím mở khi có ảnh nền: ảnh không đổi cỡ, thanh dưới ẩn rồi hiện lại', async ({
  page,
}) => {
  await page.goto('/#/plan/settings');
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  await page
    .locator('.wall-field input[type=file]')
    .setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png });
  const wall = page.locator('.wall');
  await expect(wall).toHaveCount(1);
  await page.goto('/#/plan/life');
  const before = await wall.boundingBox();
  await page.getByLabel('Khát vọng: Thể chất').click();
  await page.setViewportSize({ width: 360, height: 430 });
  await expect(page.locator('.bottom-bar')).toBeHidden();
  expect(await wall.boundingBox()).toEqual(before);
  await page.setViewportSize({ width: 360, height: 760 });
  await expect(page.locator('.bottom-bar')).toBeVisible();
});

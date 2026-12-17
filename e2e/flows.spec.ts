import { expect, test as base, type Page } from '@playwright/test';

// Mọi test đều hỏng nếu trình duyệt ghi console.error hoặc ném pageerror (kể cả ở trang mở thêm).
// Cảnh báo khóa trùng của Preact chỉ lộ ở trình duyệt thật, nên kiểm ở đây thay vì ở test đơn vị.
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

async function openCalendar(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Lịch', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Lịch', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}

async function openFirstGoal(page: Page): Promise<void> {
  await page.locator('a[href^="#/plan/goal/"]').first().click();
  await expect(page).toHaveURL(/#\/plan\/goal\//);
  await expect(page.getByRole('heading', { level: 1, name: /^Mẫu: / })).toBeVisible();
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
  const routes: {
    path: string;
    ready: RegExp;
    min: number;
    open?: string;
    go?: (page: Page) => Promise<void>;
  }[] = [
    { path: '#/plan/today', ready: /^Hôm nay$/, min: 6 },
    { path: '#/plan/day/2026-12-17/plan', ready: /^Lên kế hoạch/, min: 6, open: 'Thêm việc' },
    { path: '#/plan/day/2026-12-16/review', ready: /^Tổng kết ngày$/, min: 5 },
    { path: '#/plan/settings', ready: /^Cài đặt$/, min: 6 },
    { path: '#/plan/week', ready: /^Tuần$/, min: 8 },
    { path: '#/plan/week', ready: /^Tuần$/, min: 8, go: openCalendar },
    { path: '#/plan/cycles', ready: /^Chu kỳ$/, min: 6 },
    { path: '#/plan/cycle/demo-cycle', ready: /^Mẫu: Chu kỳ 12 tuần$/, min: 8 },
    { path: '#/plan/cycle/demo-cycle', ready: /^Mẫu: /, min: 5, go: openFirstGoal },
    { path: '#/plan/life', ready: /^Cuộc sống$/, min: 8 },
    { path: '#/plan/diary', ready: /^Nhật ký$/, min: 6 },
  ];
  for (const { path, ready, min, open, go } of routes) {
    await page.goto('/' + path);
    await expect(page.getByRole('heading', { level: 1, name: ready })).toBeVisible();
    if (go) await go(page);
    if (open) {
      await page.getByRole('button', { name: open, exact: true }).click();
      await expect(page.getByRole('combobox', { name: /^Việc tuần/ })).toBeVisible();
    }
    const { small, measured } = await page.evaluate(() => {
      const out: string[] = [];
      let measured = 0;
      const sel = 'button, a[href], input, textarea, select, [role="button"]';
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
        // Ngoại lệ có chủ ý (Tác vụ 5): ô việc ngắn trong lịch tuần (.cal-task) có thể thấp hơn
        // 44 px vì kích thước theo độ dài giờ; cùng việc đó mở TaskSheet đủ cỡ ở dạng danh sách.
        if (el.closest('.cal-task')) continue;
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
    expect(measured, `${path} ${go?.name ?? ''}`).toBeGreaterThanOrEqual(min);
    expect(small, `${path} ${go?.name ?? ''}`).toEqual([]);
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

    const pages: { path: string; ready: RegExp; min: number; go?: (p: Page) => Promise<void> }[] = [
      { path: '#/plan/week', ready: /^Tuần$/, min: 5 },
      { path: '#/plan/week', ready: /^Tuần$/, min: 5, go: openCalendar },
      { path: '#/plan/cycles', ready: /^Chu kỳ$/, min: 1 },
      { path: '#/plan/cycle/demo-cycle', ready: /^Mẫu: Chu kỳ 12 tuần$/, min: 3 },
      { path: '#/plan/cycle/demo-cycle', ready: /^Mẫu: /, min: 2, go: openFirstGoal },
      { path: '#/plan/life', ready: /^Cuộc sống$/, min: 2 },
      { path: '#/plan/diary', ready: /^Nhật ký$/, min: 2 },
    ];
    for (const { path, ready, min, go } of pages) {
      await page.goto('/' + path);
      await expect(page.getByRole('heading', { level: 1, name: ready })).toBeVisible();
      if (go) await go(page);
      const m = await measure('main, body');
      expect(m.measured, path).toBeGreaterThanOrEqual(min);
      expect(m.bad, path).toEqual([]);
    }

    await page.goto('/#/plan/today');
    await page.locator('button.task-name').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const sheet = await measure('[role="dialog"]');
    expect(sheet.measured).toBeGreaterThan(1);
    expect(sheet.danger).toBeGreaterThan(0);
    expect(sheet.bad).toEqual([]);
  });
}

test('FR-WEEK-01 lên kế hoạch tuần từ đề xuất', async ({ page }) => {
  await openWithSample(page);
  await page.goto('/#/plan/week');
  await expect(page.getByRole('heading', { level: 1, name: 'Tuần' })).toBeVisible();
  await page.getByRole('button', { name: 'Tuần sau', exact: true }).click();
  await expect(page.getByText('Tuần 4/12')).toBeVisible();
  await expect(page.getByText('Tuần này chưa có việc tuần.')).toBeVisible();
  await page.getByRole('button', { name: 'Lên kế hoạch tuần', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Lên kế hoạch tuần 4' });
  await expect(panel).toBeVisible();
  const boxes = panel.getByRole('checkbox', { name: /^Giữ «/ });
  await expect(boxes.first()).toBeVisible();
  const count = await boxes.count();
  expect(count).toBeGreaterThan(0);
  await panel.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByRole('status')).toContainText(`Đã lưu ${count} việc tuần.`);
  await expect(page.getByText('Tuần này chưa có việc tuần.')).toHaveCount(0);
  await expect(page.locator('ul.week-tasks > li')).toHaveCount(count);
});

test('FR-REV-03 tổng kết tuần dẫn sang kế hoạch tuần sau', async ({ page }) => {
  await openWithSample(page);
  await page.goto('/#/plan/week');
  await expect(page.getByRole('heading', { level: 1, name: 'Tuần' })).toBeVisible();
  await page.getByRole('link', { name: 'Tổng kết tuần', exact: true }).click();
  await expect(page).toHaveURL(/#\/plan\/week\/demo-cycle\/3\/review$/);
  await page.getByLabel('Điều làm tốt').fill('Giữ nhịp tốt');
  await page.getByRole('button', { name: 'Hoàn tất' }).click();
  await expect(page).toHaveURL(/#\/plan\/week\/demo-cycle\/4$/);
  await expect(page.getByRole('region', { name: 'Lên kế hoạch tuần 4' })).toBeVisible();
});

test('FR-CYC-01 tạo chu kỳ, một mục tiêu, một nhiệm vụ', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('/#/plan/cycles');
  await expect(page.getByRole('heading', { level: 1, name: 'Chu kỳ' })).toBeVisible();
  await page.getByRole('button', { name: 'Thêm chu kỳ', exact: true }).click();
  await page.getByLabel('Tên chu kỳ').fill('Chu kỳ thử');
  await page.getByRole('button', { name: 'Tạo chu kỳ', exact: true }).click();
  // Hôm nay là thứ tư, không phải đầu tuần: màn hỏi giữ hay lùi về đầu tuần.
  await page.getByRole('button', { name: 'Lùi về đầu tuần', exact: true }).click();
  await expect(page).toHaveURL(/#\/plan\/cycle\//);
  await expect(page.getByRole('heading', { level: 1, name: 'Chu kỳ thử' })).toBeVisible();
  await page.getByRole('button', { name: 'Thêm mục tiêu', exact: true }).first().click();
  await page.getByLabel('Tên mục tiêu').fill('Mục tiêu thử');
  await page.getByRole('button', { name: 'Tạo mục tiêu', exact: true }).click();
  await expect(page).toHaveURL(/#\/plan\/goal\//);
  await expect(page.getByRole('heading', { level: 1, name: 'Mục tiêu thử' })).toBeVisible();
  await page.getByRole('button', { name: 'Thêm nhiệm vụ', exact: true }).click();
  await page.getByLabel('Tên nhiệm vụ').fill('Nhiệm vụ thử');
  await page.getByRole('button', { name: 'Tạo nhiệm vụ', exact: true }).click();
  await expect(page).toHaveURL(/#\/plan\/tactic\//);
  await expect(page.getByRole('heading', { level: 1, name: 'Nhiệm vụ thử' })).toBeVisible();
});

test('FR-DIARY-02 viết rồi tìm nhật ký không dấu', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('/#/plan/diary');
  await expect(page.getByRole('heading', { level: 1, name: 'Nhật ký' })).toBeVisible();
  await page.getByRole('link', { name: 'Viết hôm nay', exact: true }).click();
  await expect(page).toHaveURL(/#\/plan\/diary\/2026-12-16$/);
  await page.getByLabel('Tiêu đề').fill('Nhật ký thử');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Đã lưu nhật ký.');
  await page.getByRole('link', { name: 'Về danh sách', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nhật ký' })).toBeVisible();
  await page.getByLabel('Tìm trong nhật ký').fill('nhat ky thu');
  await expect(
    page.getByRole('region', { name: 'Kết quả tìm kiếm' }).getByText('Nhật ký thử'),
  ).toBeVisible();
});

test('FR-NAV-01 từ việc ngày đi lên mục tiêu dài hạn', async ({ page }) => {
  await openWithSample(page);
  await page.locator('button.task-name').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole('navigation', { name: 'Thuộc về' })
    .getByRole('link', { name: 'Mẫu: Trở thành trưởng nhóm' })
    .click();
  await expect(page).toHaveURL(/#\/plan\/longgoal\/demo-lg-work$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Mẫu: Trở thành trưởng nhóm' }),
  ).toBeVisible();
});

for (const width of [320, 360]) {
  test(`FR-NOTI-04 ô giờ nhắc đủ rộng, không tràn ngang ở ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto('/#/plan/settings');
    await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible();
    for (const name of [
      'Tổng kết ngày',
      'Tổng kết tuần',
      'Tổng kết chu kỳ',
      'Lên kế hoạch cho ngày mai',
    ]) {
      const box = await page.getByLabel(`Giờ nhắc: ${name}`).boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(130);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

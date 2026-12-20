import { chromium, expect, firefox, test as base, type Browser, type Page } from '@playwright/test';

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
  await expect(page.getByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ })).toBeVisible();
}

async function openCalendar(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Lịch', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Lịch', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}

async function openFirstGoal(page: Page): Promise<void> {
  await page.locator('.goal-card .expand-row').first().click();
  await page.locator('a[href^="#/plan/goal/"]').first().click();
  await expect(page).toHaveURL(/#\/plan\/goal\//);
  await expect(page.getByRole('heading', { level: 1, name: /^Mẫu: / })).toBeVisible();
}

test('NFR-USE-02 đánh giá việc từ Hôm nay', async ({ page }) => {
  await openWithSample(page);
  const trigger = page.getByRole('button', { name: /Đánh giá Mẫu: Làm việc sâu/ });
  await expect(trigger).toHaveText('○');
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
  await page
    .getByRole('navigation', { name: 'Kế hoạch' })
    .getByRole('link', { name: 'Hôm nay', exact: true })
    .click();
  await expect(page.getByRole('link', { name: 'Đã tổng kết' })).toBeVisible();
});

test('FR-NAV-02 chuyển Chi tiêu / Kế hoạch một chạm; ⚙ mở Cài đặt; đường dẫn sâu vẫn tới được', async ({
  page,
}) => {
  await openWithSample(page);
  const bar = page.getByRole('navigation', { name: 'Module' });
  await bar.getByRole('link', { name: /Chi tiêu/ }).click();
  await expect(page).toHaveURL(/#\/finance$/);
  await bar.getByRole('link', { name: /Kế hoạch/ }).click();
  await expect(page).toHaveURL(/#\/plan\/today$/);
  await page.getByRole('button', { name: 'Cài đặt', exact: true }).click();
  await expect(page).toHaveURL(/#\/plan\/settings$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
  await page.goto('/#/plan/week/demo-cycle/13');
  await expect(page.getByText('Tuần 13 · Tổng kết').first()).toBeVisible();
  const pills = page.getByRole('navigation', { name: 'Kế hoạch' });
  await expect(pills.getByRole('link', { name: 'Tuần', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await pills.getByRole('link', { name: '12 tuần' }).click();
  await expect(page).toHaveURL(/#\/plan\/cycles$/);
});

test('NFR-USE-02 năm thẻ con vừa màn ở 320 px, trang không tràn, thanh dưới không che nội dung', async ({
  page,
}) => {
  await openWithSample(page);
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['#/plan/today', '#/plan/week', '#/plan/diary']) {
    await page.goto('/' + path);
    await expect(page.getByRole('navigation', { name: 'Kế hoạch' })).toBeVisible();
    const m = await page.evaluate(() => {
      const strip = document.querySelector('.subtabs') as HTMLElement;
      const bar = document.querySelector('.bottom-bar') as HTMLElement;
      const last = document.querySelector('.version') as HTMLElement;
      return {
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        scrolls: strip.scrollWidth > strip.clientWidth,
        barTop: bar.getBoundingClientRect().top,
        lastBottom:
          (window.scrollTo(0, document.body.scrollHeight),
          last.getBoundingClientRect().bottom - parseFloat(getComputedStyle(last).paddingBottom)),
      };
    });
    expect(m.page).toBeLessThanOrEqual(0);
    expect(m.scrolls).toBe(false);
    expect(m.lastBottom).toBeLessThanOrEqual(m.barTop + 0.5);
  }
});

test('4a-khóa tab: trang thứ hai cùng trình duyệt thấy thông báo, đóng trang đầu thì trang hai mở', async ({
  context,
}) => {
  const first = await context.newPage();
  await first.goto('/#/plan/today');
  await expect(first.getByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ })).toBeVisible();
  const second = await context.newPage();
  await second.goto('/#/plan/today');
  await expect(second.getByText('Manager đang mở ở tab khác')).toBeVisible();
  await expect(second.getByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ })).toHaveCount(
    0,
  );
  await first.close();
  await expect(
    second.getByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ }),
  ).toBeVisible();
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
    { path: '#/plan/today', ready: /\d{2}\/\d{2}\/\d{4}/, min: 6 },
    { path: '#/plan/day/2026-12-17/plan', ready: /^Lên kế hoạch/, min: 6, open: 'Thêm việc' },
    { path: '#/plan/day/2026-12-16/review', ready: /^Tổng kết ngày$/, min: 5 },
    { path: '#/plan/settings', ready: /^Cài đặt$/, min: 6 },
    { path: '#/plan/week', ready: /^Tuần \d/, min: 8 },
    { path: '#/plan/week', ready: /^Tuần \d/, min: 8, go: openCalendar },
    { path: '#/plan/cycles', ready: /^Các chu kỳ 12 tuần$/, min: 6 },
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
      { path: '#/plan/week', ready: /^Tuần \d/, min: 5 },
      { path: '#/plan/week', ready: /^Tuần \d/, min: 5, go: openCalendar },
      { path: '#/plan/cycles', ready: /^Các chu kỳ 12 tuần$/, min: 1 },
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

for (const scheme of ['light', 'dark'] as const) {
  test(`NFR-USE-06 màu nhóm đạt AA ở chế độ sáng và tối (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openWithSample(page);
    const check = async (path: string, selector: string) => {
      await page.goto('/' + path);
      await expect(page.locator(selector).first()).toBeVisible();
      return page.evaluate((sel) => {
        type C = [number, number, number, number];
        const parse = (c: string): C => {
          const m = c.match(/[\d.]+/g)!.map(Number);
          return [m[0], m[1], m[2], m[3] ?? 1];
        };
        const over = (top: C, base: C): C => [
          top[0] * top[3] + base[0] * (1 - top[3]),
          top[1] * top[3] + base[1] * (1 - top[3]),
          top[2] * top[3] + base[2] * (1 - top[3]),
          1,
        ];
        const lum = ([r, g, b]: number[]) => {
          const f = (v: number) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        // Nền hiệu dụng: chồng các lớp nền từ gốc đến phần tử.
        const backdrop = (el: Element): C => {
          const chain: Element[] = [];
          for (let e: Element | null = el; e; e = e.parentElement) chain.unshift(e);
          let acc: C = [255, 255, 255, 1];
          for (const e of chain) acc = over(parse(getComputedStyle(e).backgroundColor), acc);
          return acc;
        };
        const bad: string[] = [];
        const groups = new Set<string>();
        for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
          const frame = el.closest('.g-work, .g-self');
          if (!frame) continue;
          groups.add(frame.classList.contains('g-work') ? 'work' : 'self');
          const fg = over(parse(getComputedStyle(el).color), backdrop(el));
          const l1 = lum(fg);
          const l2 = lum(backdrop(el));
          const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          if (ratio < 4.5) bad.push(`${frame.className} "${el.textContent}" ${ratio.toFixed(2)}`);
        }
        return { bad, groups: [...groups].sort() };
      }, selector);
    };
    const today = await check(
      '#/plan/today',
      '.group-name, .task-group, .task-time, .badge, .chip',
    );
    expect(today.groups).toEqual(['self', 'work']);
    expect(today.bad).toEqual([]);
    const week = await check(
      '#/plan/week',
      '.group-name, .task-group, .task-time, .badge, .chip, .progress-tag',
    );
    await expect(page.locator('.progress-tag').first()).toBeVisible();
    expect(week.groups).toEqual(['self', 'work']);
    expect(week.bad).toEqual([]);

    // --muted (chữ phụ) phải đạt AA trên nền trang và nền thẻ; khung nhóm giữ viền màu nhóm.
    await page.goto('/#/plan/today');
    await expect(page.locator('.frame.g-work').first()).toBeVisible();
    const probe = await page.evaluate(() => {
      const lum = (c: number[]) => {
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
      };
      const rgb = (c: string) =>
        c
          .match(/[\d.]+/g)!
          .slice(0, 3)
          .map(Number);
      const cr = (a: number[], b: number[]) => {
        const x = lum(a);
        const y = lum(b);
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      };
      const swatch = (v: string, prop: 'color' | 'backgroundColor') => {
        const d = document.createElement('div');
        d.style[prop] = `var(${v})`;
        document.body.append(d);
        const c = getComputedStyle(d)[prop];
        d.remove();
        return rgb(c);
      };
      const muted = swatch('--muted', 'color');
      const border = (sel: string) => getComputedStyle(document.querySelector(sel)!).borderTopColor;
      return {
        onBg: cr(muted, rgb(getComputedStyle(document.body).backgroundColor)),
        onSurface: cr(muted, swatch('--surface', 'backgroundColor')),
        workBorder: border('.frame.g-work'),
        selfBorder: border('.frame.g-self'),
      };
    });
    await page.goto('/#/plan/week');
    const wtBorder = await page
      .locator('section.frame')
      .filter({ has: page.locator('li.week-task') })
      .first()
      .evaluate((el) => getComputedStyle(el).borderTopColor);
    expect(wtBorder).not.toMatch(/^rgb\(\d+, \d+, \d+\)$/);
    expect(probe.onBg).toBeGreaterThanOrEqual(4.5);
    expect(probe.onSurface).toBeGreaterThanOrEqual(4.5);
    expect(probe.workBorder).not.toBe(probe.selfBorder);
    expect(probe.workBorder).not.toMatch(/^rgb\(\d+, \d+, \d+\)$/); // có độ trong suốt = màu nhóm, không phải --border
  });
}

// Chế độ hệ thống × cài đặt giao diện chọn tay: cài đặt phải thắng chế độ hệ thống.
const themeCombos = [
  ['light', 'system', 'light'],
  ['dark', 'system', 'dark'],
  ['light', 'dark', 'dark'],
  ['dark', 'light', 'light'],
] as const;
for (const [scheme, theme, effective] of themeCombos) {
  test(`NFR-USE-06 chữ trên nửa ô lưới đạt AA ở bốn tông good / warn / bad / neutral (hệ thống ${scheme}, giao diện ${theme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openWithSample(page);
    await page.goto('/#/plan/cycle/demo-cycle');
    await expect(page.locator('.period-grid a').first()).toBeVisible();
    const res = await page.evaluate(
      ([themeAttr]) => {
        if (themeAttr !== 'system') document.documentElement.dataset.theme = themeAttr;
        type C = [number, number, number];
        const rgb = (c: string): C => {
          const m = c.match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number);
          // color-mix() trả về color(srgb r g b) với thành phần 0–1.
          return c.startsWith('color(') ? [m[0] * 255, m[1] * 255, m[2] * 255] : [m[0], m[1], m[2]];
        };
        const mix = (a: C, b: C, k: number): C => [
          a[0] * k + b[0] * (1 - k),
          a[1] * k + b[1] * (1 - k),
          a[2] * k + b[2] * (1 - k),
        ];
        const lum = ([r, g, b]: number[]) => {
          const f = (v: number) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const ratio = (a: C, b: C) => {
          const x = lum(a);
          const y = lum(b);
          return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
        };
        // Mẫu dữ liệu không đủ bốn tông nên chèn một ô cho mỗi tông (cả nửa thường và nửa mờ).
        const tones = ['good', 'warn', 'bad', 'neutral'];
        const probe = document.createElement('div');
        probe.className = 'period-grid';
        probe.innerHTML = tones
          .flatMap((k) => [
            `<a><span class="pg-band g-work tone-${k}" style="--p:50"><span class="pg-fill"></span><span class="pg-text">50% Đạt</span></span></a>`,
            `<a><span class="pg-band g-self tone-${k} pg-muted" style="--p:50"><span class="pg-fill"></span><span class="pg-text">50% Đạt</span></span></a>`,
          ])
          .join('');
        document.body.append(probe);
        const bad: string[] = [];
        const seen = new Set<string>();
        const lows: Record<string, number> = {};
        for (const band of Array.from(probe.querySelectorAll<HTMLElement>('.pg-band'))) {
          const tone = tones.find((k) => band.classList.contains(`tone-${k}`))!;
          const muted = band.classList.contains('pg-muted');
          const fill = band.querySelector<HTMLElement>('.pg-fill')!;
          const text = band.querySelector<HTMLElement>('.pg-text')!;
          const track = rgb(getComputedStyle(band).backgroundColor);
          const fillC = rgb(getComputedStyle(fill).backgroundColor);
          const fillEff = muted ? mix(fillC, track, Number(getComputedStyle(fill).opacity)) : fillC;
          const fg = rgb(getComputedStyle(text).color);
          seen.add(tone);
          for (const [where, bg] of [
            ['fill', fillEff],
            ['track', track],
          ] as [string, C][]) {
            const r = ratio(fg, bg);
            const key = `${tone}${muted ? '-muted' : ''}-${where}`;
            lows[key] = Math.round(r * 100) / 100;
            if (r < 4.5) bad.push(`${key} ${r.toFixed(2)}`);
          }
        }
        probe.remove();
        return {
          bad,
          seen: [...seen].sort(),
          lows,
          scheme: getComputedStyle(document.documentElement).colorScheme,
        };
      },
      [theme],
    );
    expect(res.scheme).toBe(effective);
    expect(res.seen).toEqual(['bad', 'good', 'neutral', 'warn']);
    expect(res.bad).toEqual([]);
  });
}

test('FR-WEEK-01 lên kế hoạch tuần từ đề xuất', async ({ page }) => {
  await openWithSample(page);
  await page.goto('/#/plan/week');
  await expect(page.getByRole('heading', { level: 1, name: /^Tuần \d/ })).toBeVisible();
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
  await expect(page.locator('li.week-task')).toHaveCount(count);
});

test('FR-REV-03 tổng kết tuần dẫn sang kế hoạch tuần sau', async ({ page }) => {
  await openWithSample(page);
  await page.goto('/#/plan/week');
  await expect(page.getByRole('heading', { level: 1, name: /^Tuần \d/ })).toBeVisible();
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
  await page.getByRole('button', { name: 'Thêm mục tiêu', exact: true }).click();
  await page.getByLabel('Tên mục tiêu').fill('Mục tiêu thử');
  await page.getByRole('button', { name: 'Tạo mục tiêu', exact: true }).click();
  await page.getByRole('button', { name: /^Mục tiêu thử/ }).click();
  await page.getByRole('button', { name: 'Thêm nhiệm vụ cho Mục tiêu thử', exact: true }).click();
  await page.getByLabel('Tên nhiệm vụ').fill('Nhiệm vụ thử');
  await page.getByRole('button', { name: 'Tạo nhiệm vụ', exact: true }).click();
  await expect(page).toHaveURL(/#\/plan\/tactic\//);
  await expect(page.getByRole('heading', { level: 1, name: 'Nhiệm vụ thử' })).toBeVisible();
});

test('FR-DIARY-02 viết rồi tìm nhật ký không dấu', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('/#/plan/diary');
  await expect(page.getByRole('heading', { level: 1, name: 'Nhật ký' })).toBeVisible();
  await page.getByRole('button', { name: 'Viết hôm nay', exact: true }).click();
  await expect(page).toHaveURL(/#\/plan\/diary\/2026-12-16$/);
  await page.getByLabel('Tiêu đề').fill('Nhật ký thử');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Đã lưu nhật ký.');
  await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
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
  await page.getByRole('dialog').getByText('Xem cả chuỗi').click();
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

// Kiểm đích danh các điều khiển của mục «Nhắc việc» (kiểm 44 px chung ở trên đo cả trang; đây bảo
// đảm từng nút/ô của mục này có lĩnh vực và đủ cỡ). Đầu trang không cấp quyền: Firefox báo «chưa cho
// phép» (có nút «Cho phép thông báo»), Chromium headless báo «bị chặn» (không có nút đó).
test('NFR-USE-03 điều khiển mục Nhắc việc đủ 44 px', async ({ page, browserName }) => {
  await page.goto('/#/plan/settings');
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible();
  const section = page.getByRole('region', { name: 'Nhắc việc' });
  const targets = [
    section.getByLabel('Báo trước'),
    section.getByLabel('Ngày nhắc tổng kết tuần'),
    section.getByRole('switch', { name: 'Nhắc việc nhóm Work' }),
    section.getByRole('switch', { name: 'Tổng kết ngày' }),
    section.getByRole('switch', { name: 'Sáng màn hình' }),
    section.getByLabel('Giờ nhắc: Tổng kết ngày'),
    section.getByRole('button', { name: 'Gửi thử' }),
  ];
  if (browserName === 'firefox') {
    targets.push(section.getByRole('button', { name: 'Cho phép thông báo' }));
  }
  for (const el of targets) {
    await el.scrollIntoViewIfNeeded();
    // Công tắc nằm trong nhãn: đo cả nhãn, như kiểm chung.
    const box = await el.evaluate((n) => {
      const t = n.matches('input[type="checkbox"]') ? (n.closest('label') ?? n) : n;
      const r = t.getBoundingClientRect();
      return { w: r.width, h: r.height, name: n.getAttribute('aria-label') ?? n.textContent };
    });
    expect(box.h, String(box.name)).toBeGreaterThanOrEqual(43.5);
    expect(box.w, String(box.name)).toBeGreaterThanOrEqual(43.5);
  }
});

// Chromium cấp được quyền bằng grantPermissions. Bản headless-shell mặc định của Playwright vẫn trả
// Notification.permission = 'denied' sau khi cấp (lỗi của chế độ headless cũ), nên test tự mở
// Chromium đầy đủ (channel 'chromium', headless mới) để quyền hiện đúng 'granted'.
test('FR-NOTI-07 gửi thử báo thành công', async ({ baseURL, browserName }) => {
  test.skip(
    browserName !== 'chromium',
    'chỉ Chromium cho cấp quyền thông báo bằng grantPermissions',
  );
  const browser = await chromium.launch({ channel: 'chromium' });
  try {
    const context = await browser.newContext({ baseURL, viewport: { width: 360, height: 740 } });
    const problems: string[] = [];
    const page = await context.newPage();
    page.on('console', (m) => {
      // Chromium đầy đủ tự xin /favicon.ico (app chưa có), bản headless-shell thì không.
      if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) {
        problems.push(m.text());
      }
    });
    page.on('pageerror', (e) => problems.push(e.message));
    await context.grantPermissions(['notifications']);
    await page.goto('/#/plan/settings');
    await expect(page.getByText('Quyền thông báo: đã cho phép.')).toBeVisible();
    await page.getByRole('button', { name: 'Gửi thử' }).click();
    await expect(page.getByText('Đã gửi thông báo thử.')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(problems).toEqual([]);
  } finally {
    await browser.close();
  }
});

// Firefox headless không có hộp thoại nên requestPermission() treo mãi (không bao giờ trả lời),
// không thể kiểm lối «hỏi rồi bị từ chối». Thay vào đó đặt mặc định của Firefox là chặn thông báo
// (permissions.default.desktop-notification = 2), giống người dùng đã chặn; Chromium headless
// không cấp quyền cũng báo «bị chặn», nên chạy được ở cả hai.
test('FR-NOTI-07 bị chặn thì nói rõ lý do (trình duyệt)', async ({
  page,
  browserName,
  baseURL,
}) => {
  let target = page;
  let own: Browser | undefined;
  if (browserName === 'firefox') {
    own = await firefox.launch({
      firefoxUserPrefs: { 'permissions.default.desktop-notification': 2 },
    });
    const ctx = await own.newContext({ baseURL, viewport: { width: 360, height: 740 } });
    const problems: string[] = [];
    target = await ctx.newPage();
    target.on('console', (m) => {
      if (m.type() === 'error') problems.push(m.text());
    });
    target.on('pageerror', (e) => problems.push(e.message));
    try {
      await runBlocked(target);
      expect(problems).toEqual([]);
    } finally {
      await own.close();
    }
    return;
  }
  await runBlocked(target);
});

async function runBlocked(page: Page): Promise<void> {
  await page.goto('/#/plan/settings');
  await expect(page.getByText('Quyền thông báo: bị chặn.')).toBeVisible();
  await page.getByRole('button', { name: 'Gửi thử' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Thông báo đang bị chặn' })).toBeVisible();
  await expect(page.getByText('Đã gửi thông báo thử.')).toHaveCount(0);
}

test('FR-REV-04 từ tuần 13 vào tổng kết chu kỳ', async ({ page }) => {
  await openWithSample(page);
  await page.goto('/#/plan/week/demo-cycle/13');
  await expect(page.getByText('Tuần 13 · Tổng kết').first()).toBeVisible();
  await expect(page.getByText('Tuần 13/12')).toHaveCount(0);
  await page.getByRole('button', { name: 'Lên kế hoạch tuần' }).click();
  const panel = page.getByRole('region', { name: 'Lên kế hoạch tuần 13' });
  await expect(panel).toBeVisible();
  await panel.getByRole('combobox', { name: 'Nhiệm vụ 12 tuần' }).selectOption({ index: 1 });
  await panel.getByRole('button', { name: 'Thêm vào danh sách' }).click();
  await panel.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByText('Đã lưu 1 việc tuần.')).toBeVisible();
  await page.getByRole('link', { name: 'Tổng kết chu kỳ' }).click();
  await expect(page).toHaveURL(/#\/plan\/cycle\/demo-cycle\/review$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tổng kết chu kỳ' })).toBeVisible();
});

test('UI-ROW-01 hàng việc tuần và hàng mục tiêu ở 360 px: nhãn tiến độ nằm dưới tên, không tràn ngang', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await openWithSample(page);
  for (const [route, rowSel] of [
    ['/#/plan/week', '.week-task .expand-row'],
    ['/#/plan/cycle/demo-cycle', '.expand-row'],
  ] as const) {
    await page.goto(route);
    const rows = page.locator(rowSel);
    await expect(rows.first()).toBeVisible();
    const n = await rows.count();
    for (let i = 0; i < n; i++) {
      const row = rows.nth(i);
      const name = (await row.locator('.expand-name').boundingBox())!;
      const tag = (await row.locator('.progress-tag').boundingBox())!;
      expect(tag.y).toBeGreaterThanOrEqual(name.y + name.height - 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  }
});

test('FR-WEEK-05 dải 7 ngày ở 360 px: ô ≥ 44 px, không tràn; chạm ngày rồi mở trên Hôm nay', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWithSample(page);
  await page.goto('/#/plan/week');
  const strip = page.getByRole('group', { name: 'Điểm từng ngày trong tuần' });
  const cells = strip.getByRole('button');
  await expect(cells).toHaveCount(7);
  for (let i = 0; i < 7; i++) {
    const box = (await cells.nth(i).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await expect(page.locator('.day-panel')).toHaveCount(0);
  await cells.nth(3).click();
  await expect(cells.nth(3)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.day-panel')).toBeVisible();
  await cells.nth(3).click();
  await expect(page.locator('.day-panel')).toHaveCount(0);
  await cells.nth(3).click();
  await page.getByRole('link', { name: /^Mở ngày \d/ }).click();
  await expect(page).toHaveURL(/#\/plan\/today\/\d{4}-\d{2}-\d{2}$/);
});

test('NFR-USE-03 tên nhóm dài (30 ký tự) ở 360 px: Hôm nay và Tuần không tràn ngang', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWithSample(page);
  await page.goto('/#/plan/settings');
  await page.getByLabel('Tên nhóm công việc').fill('Công ty rất rất dài tên nhóm số 1');
  await page.getByLabel('Tên nhóm bản thân').fill('Cá nhân rất rất dài tên nhóm số 2');
  for (const path of ['#/plan/today', '#/plan/week']) {
    await page.goto('/' + path);
    await expect(page.locator('.score-bar .chip')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  }
});

test('NFR-USE-03 360 px: cả năm thẻ nằm gọn trong màn hình, không cắt chữ, không tràn ngang; giờ nowrap', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWithSample(page);
  for (const path of ['#/plan/today', '#/plan/week', '#/plan/cycles', '#/plan/settings']) {
    await page.goto('/' + path);
    const tabs = page.locator('.subtab');
    await expect(tabs).toHaveCount(5);
    for (let i = 0; i < 5; i++) {
      const box = (await tabs.nth(i).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    const clipped = await tabs.evaluateAll(
      (els) => els.filter((e) => e.scrollWidth > e.clientWidth).length,
    );
    expect(clipped).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  }
  // Dải 7 ngày: chọn một ngày để hiện bảng ngày (có ＋ việc ngày); thẻ việc tuần cũng có ＋ việc ngày.
  await page.goto('/#/plan/week');
  await page.locator('.week-strip button').nth(2).click();
  await expect(page.getByRole('button', { name: 'Thêm việc ngày', exact: true })).toBeVisible();
  await page.locator('li.week-task .expand-row').first().click();
  await expect(page.getByRole('button', { name: /^Thêm việc ngày cho / }).first()).toBeVisible();
  const over = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    heads: [...document.querySelectorAll('.task-head, .day-panel-head')].filter(
      (e) => e.scrollWidth > e.clientWidth,
    ).length,
  }));
  expect(over.doc).toBeLessThanOrEqual(360);
  expect(over.heads).toBe(0);
  const ws = await page
    .locator('.time-range')
    .first()
    .evaluate((e) => getComputedStyle(e).whiteSpace);
  expect(ws).toBe('nowrap');
});

test('NFR-USE-03 tên chu kỳ 60 ký tự ở 360 px: tiêu đề Tuần không tràn, tên bị cắt bằng dấu ba chấm', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.clock.setFixedTime(NOW);
  await page.goto('/#/plan/cycles');
  await page.getByRole('button', { name: 'Thêm chu kỳ', exact: true }).click();
  await page.getByLabel('Tên chu kỳ').fill('Chu kỳ rất rất dài '.repeat(4).slice(0, 60));
  await page.getByRole('button', { name: 'Tạo chu kỳ', exact: true }).click();
  await page.getByRole('button', { name: 'Lùi về đầu tuần', exact: true }).click();
  await expect(page).toHaveURL(/#\/plan\/cycle\//);
  await page.goto('/#/plan/week');
  const cycle = page.locator('.sub-cycle');
  await expect(cycle).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const w = await cycle.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth }));
  expect(w.sw).toBeGreaterThan(w.cw);
});

// Nhãn điểm và danh sách tuần của tab 12 tuần: chữ đạt AA ở chế độ hệ thống × giao diện chọn tay.
for (const [scheme, theme, effective] of themeCombos) {
  test(`NFR-USE-06 nhãn điểm và danh sách tuần ở tab 12 tuần đạt AA (hệ thống ${scheme}, giao diện ${theme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openWithSample(page);
    await page.goto('/#/plan/cycles');
    await expect(page.locator('.week-row')).toHaveCount(13);
    const res = await page.evaluate((themeAttr) => {
      if (themeAttr !== 'system') document.documentElement.dataset.theme = themeAttr;
      type C = [number, number, number, number];
      const parse = (c: string): C => {
        const m = c.match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number);
        const k = c.startsWith('color(') ? 255 : 1;
        return [m[0] * k, m[1] * k, m[2] * k, m[3] ?? 1];
      };
      const over = (top: C, base: C): C => [
        top[0] * top[3] + base[0] * (1 - top[3]),
        top[1] * top[3] + base[1] * (1 - top[3]),
        top[2] * top[3] + base[2] * (1 - top[3]),
        1,
      ];
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const backdrop = (el: Element): C => {
        const chain: Element[] = [];
        for (let e: Element | null = el; e; e = e.parentElement) chain.unshift(e);
        let acc: C = [255, 255, 255, 1];
        for (const e of chain) acc = over(parse(getComputedStyle(e).backgroundColor), acc);
        return acc;
      };
      const bad: string[] = [];
      const seen = { chip: new Set<string>(), text: 0, note: 0, task: 0 };
      const leaves = Array.from(
        document.querySelectorAll<HTMLElement>('.week-row *, .week-row'),
      ).filter(
        (el) =>
          !el.closest('.sr-only') &&
          Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim() !== ''),
      );
      for (const el of leaves) {
        const bg = backdrop(el);
        const ratio =
          (Math.max(lum(over(parse(getComputedStyle(el).color), bg)), lum(bg)) + 0.05) /
          (Math.min(lum(over(parse(getComputedStyle(el).color), bg)), lum(bg)) + 0.05);
        const chip = el.closest('.chip');
        if (chip) seen.chip.add(chip.classList.contains('g-work') ? 'work' : 'self');
        if (el.matches('.week-none')) seen.note++;
        if (el.closest('.week-list-task')) seen.task++;
        seen.text++;
        if (ratio < 4.5) bad.push(`"${el.textContent}" ${ratio.toFixed(2)}`);
      }
      return {
        bad,
        chips: [...seen.chip].sort(),
        note: seen.note,
        task: seen.task,
        text: seen.text,
      };
    }, theme);
    expect(effective).toMatch(/light|dark/);
    expect(res.chips).toEqual(['self', 'work']);
    expect(res.note).toBeGreaterThan(0);
    expect(res.task).toBeGreaterThan(0);
    expect(res.bad).toEqual([]);
  });
}

test('NFR-USE-03 tab 12 tuần ở 360 px: 13 hàng tóm tắt, hàng tuần hiện tại đánh dấu, không tràn ngang, đích chạm ≥ 44 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWithSample(page);
  await page.goto('/#/plan/cycles');
  const rows = page.locator('.week-list .week-row');
  await expect(rows).toHaveCount(13);
  await expect(page.locator('.week-row[aria-current]')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const box = (await rows
    .first()
    .getByRole('link', { name: /Mở tuần/ })
    .boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
});

test('FR-ADD-02 thêm việc tuần bằng ＋ rồi thêm việc ngày từ thẻ việc tuần', async ({ page }) => {
  await openWithSample(page);
  await page.goto('/#/plan/week');
  await expect(page.getByRole('heading', { level: 1, name: /^Tuần \d/ })).toBeVisible();
  await page.getByRole('button', { name: 'Thêm việc tuần', exact: true }).click();
  const form = page.locator('.week-task-form');
  await form.getByLabel('Nhiệm vụ 12 tuần').selectOption({ label: 'Mẫu: Làm việc sâu' });
  await form.getByLabel('Tên việc tuần').fill('Đọc sách ABC');
  await form.getByLabel('Hoạt động').fill('Chương 3');
  await form.getByRole('button', { name: 'Lưu', exact: true }).click();
  const item = page.locator('li.week-task', { hasText: 'Đọc sách ABC' });
  await expect(item).toBeVisible();
  await item.locator('.expand-row').click();
  await item.getByRole('button', { name: 'Thêm việc ngày cho Đọc sách ABC' }).click();
  await expect(item.getByLabel('Tên riêng (tùy chọn)')).toHaveValue('Đọc sách ABC');
  await item.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(item.getByLabel('Tên riêng (tùy chọn)')).toHaveCount(0);
});

test('FR-ADD-10 FR-ADD-11 Hôm nay ＋ tạo việc tuần và nhiệm vụ lồng, rồi việc ngày hiện ở Hôm nay', async ({
  page,
}) => {
  await openWithSample(page);
  await page.getByRole('button', { name: 'Thêm việc ngày' }).click();
  const outer = page.locator('.task-form');
  await outer.locator('select').first().selectOption('__new');
  const week = page.locator('.week-task-form');
  await week.getByLabel('Nhiệm vụ 12 tuần').selectOption('__new');
  const tactic = page.locator('form.tactic-form');
  await tactic.getByLabel('Thuộc mục tiêu').selectOption({ index: 0 });
  await tactic.getByLabel('Tên nhiệm vụ').fill('Đọc 2 quyển sách');
  await tactic.getByRole('button', { name: 'Tạo nhiệm vụ' }).click();
  await expect(week.getByLabel('Nhiệm vụ 12 tuần')).toHaveValue(/.+/);
  await week.getByLabel('Tên việc tuần').fill('Đọc sách ABC');
  await week.getByRole('button', { name: 'Lưu' }).click();
  await expect(page.locator('.week-task-form')).toHaveCount(0);
  await outer.getByLabel('Tên riêng (tùy chọn)').fill('Đọc sách ABC chương 3');
  await outer.getByRole('button', { name: 'Lưu' }).click();
  await expect(page.getByText('Đọc sách ABC chương 3').first()).toBeVisible();
});

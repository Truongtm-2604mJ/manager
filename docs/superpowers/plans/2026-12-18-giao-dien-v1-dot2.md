# UI to match v1, round 2 (‹ › headers, 12-week grid, timelines) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add v1's centered ‹ › date/week headers, the coloured 4-column 12-week grid (plus a week-13 cell), and the read-only summary timelines for day, week and cycle.

**Architecture:** UI only. New presentational components live in `src/plan/ui/` and reuse existing services (`dayAgenda`, `dayReviewView`, `runningCycles`, `weekOf`, `weekScore`, `weekTable`, store reads). No change to services, model, sync or the Sheet.

**Tech Stack:** Preact 11, CSS, Vitest + Testing Library (jsdom), Playwright (Chromium).

**Spec:** `docs/superpowers/specs/2026-12-17-giao-dien-v1-design.md` (round 2 = items 4, 5, 6 of `docs/superpowers/notes/2026-12-17-giao-dien-tu-v1.md`). v1 reference: `../ct02/plan/ui/today.js`, `week.js`, `cycle.js`, `timeline.js`, `components.js`, `../ct02/plan/plan.css` (`.dayhead`, `.strip.w12`, `.scell`, `.tl-*`). Read only those; **never open `../ct02/CLAUDE.local.md`**. Do not modify `../ct02`.

## Subagent

- Each task: `sonnet` implementer, `haiku` task reviewer. Sequential.
- Final review: main model only.

## Global Constraints

- Answer/commit text in Vietnamese with full diacritics; every new string has `vi` and `en` in `src/core/i18n/vi.ts` / `en.ts` (keys type-checked).
- Touch targets ≥ 44 px; every icon-only button (‹ ›) has an `aria-label`.
- Pass/fail is never shown by colour alone: text "Đạt" / "Chưa đạt" (existing keys `plan.week.passed` / `plan.week.notYet`) sits next to the colour.
- Every new colour pair reaches WCAG AA (4.5:1) in light and dark; the `NFR-USE-06` e2e contrast test covers the new grid backgrounds.
- Week 13 (`REVIEW_WEEK`) is shown but never scored; scores use weeks 1–12 only (`PLAN_WEEKS`).
- Timelines are read-only summaries: tapping a bar may navigate or open the existing `TaskSheet`, nothing else.
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build && npm run build:gas` and `npx playwright test --project=chromium`.
- No real user data, Sheet IDs, connection codes or secrets in the repo. Never `git add -f` under `.superpowers`.
- Commit trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01ESGuqsxGcqhkxvXsSqkbCj`.

## Review Focus

1. Today on a date outside every cycle, or before any cycle exists: header still works, no crash, week label "Ngoài chu kỳ".
2. Midnight rollover while Today shows "today": the screen follows the new day; if the user moved to another date, it stays on that date.
3. Current week in the grid is not painted red mid-week (only finished weeks get the pass/fail background).
4. Week 13 cell / column and a cycle that has ended (status `closed`): no current-week outline, all 12 weeks coloured, week 13 never coloured.
5. Day timeline with a task ending at 24:00 or starting before 06:00, and with overlapping tasks: bars stay inside the track and clashes are marked.

---

### Task 1: Centered ‹ › header for Today and Week

**Files:**
- Create: `src/plan/ui/DateHeader.tsx`
- Modify: `src/plan/ui/TodayScreen.tsx`, `src/plan/ui/week/WeekScreen.tsx` (`WeekHeader`), `src/plan/ui/week/WeekCalendar.tsx` (narrow day picker), `src/styles.css`, `src/core/i18n/vi.ts`, `en.ts`
- Test: `tests/plan/ui/date-header.test.tsx`, update `tests/plan/ui/today.test.tsx`, week tests, `e2e/*.spec.ts` that look for the old headings/buttons

**Interfaces:**
- Produces: `DateHeader(props: { title: ComponentChildren; sub?: ComponentChildren; onPrev: () => void; onNext: () => void; prevLabel: string; nextLabel: string; prevDisabled?: boolean; nextDisabled?: boolean; level?: 1 | 2 | 3 }): JSX.Element` — markup `div.dayhead` > `button.nav` "‹" · `div.ttl` (heading `h{level}` default 1 holding `title`, then `p.muted` holding `sub`) · `button.nav` "›".
- Produces: `dateLabel(ymd: Ymd, lang: string): string` in the same file — weekday long + `dd/mm/yyyy`, e.g. vi "Thứ Năm, 18/12/2026"; built with `toLocaleDateString(lang, { weekday: 'long' })` + zero-padded numbers (not locale order).

- [ ] **Step 1: Write the failing tests**
  - `date-header.test.tsx`: renders heading with title; ‹ › have the given `aria-label`s; clicking calls `onPrev`/`onNext`; disabled buttons don't call; `dateLabel('2026-12-18','vi')` === `'Thứ Sáu, 18/12/2026'` (check the weekday against a calendar when writing).
  - `today.test.tsx`: Today shows `h1` = `dateLabel(today)`, sub contains "Hôm nay" and the cycle week label (`Tuần 3/12`, `Tuần 13 · Tổng kết`, or new `plan.today.outOfCycle` "Ngoài chu kỳ" / "Outside any cycle"). Clicking "Ngày sau" shows tomorrow's agenda and score and a "Về hôm nay" button (`plan.today.backToToday`, en "Back to today") that returns. Review Focus 1 and 2 each get a test (fake `now` advanced past midnight with and without prior navigation).
  - Week test: header `h1` is "Tuần 3/12" (week 13 → "Tuần 13 · Tổng kết"); sub has `d/m – d/m · <cycle name>`; ‹ disabled at week 1, › disabled at week 13; labels `plan.week.prev` / `plan.week.next`.
- [ ] **Step 2: Run, verify they fail** — `npx vitest run tests/plan/ui` → FAIL.
- [ ] **Step 3: Implement**
  - `DateHeader` + CSS `.dayhead` (flex, gap 6px, align center), `.dayhead .nav` (min 44×44, border 1px `--border`, radius 10px, font 18px, bg `--surface`), `.dayhead .ttl` (flex 1, centered; heading 18px, margin 0).
  - Today: local `const [picked, setPicked] = useState<Ymd | null>(null)`; `date = picked ?? today` (so rollover follows today while `picked` is null). All existing Today reads (`dayAgenda`, `overlaps`, `dayReviewView`, `runningCycles`, `weekOf`) use `date`. Remove the old `h1 plan.nav.today` and `p.today-date`. Sub: "Hôm nay" when `date === today`, else a `button.link` "Về hôm nay" that sets `picked` null; then " · " + week label of the first running cycle on `date` (none → `plan.today.outOfCycle`). Labels `plan.today.prevDay` "Ngày trước"/"Previous day", `plan.today.nextDay` "Ngày sau"/"Next day".
  - Week: `WeekHeader` uses `DateHeader` (title = existing `weekLabel(week)`, sub = range · cycle name), drops the separate `h1 plan.week.title` and the `.week-picker` row; cycle `<select>` stays (below the header).
  - `WeekCalendar` narrow mode: replace its `.week-picker` with `DateHeader level={3}` (title = weekday + d/m of `dayIdx`), same disabled rules.
- [ ] **Step 4: Run tests and gates** — unit + `npx playwright test --project=chromium` all pass (update e2e selectors that used the old "Hôm nay" heading or "Tuần trước/Tuần sau" text buttons; prefer `getByRole('button', { name: 'Tuần sau' })`, which still matches via aria-label).
- [ ] **Step 5: Commit** — `feat(ui): đầu ngày và đầu tuần ‹ › theo v1`.

### Task 2: Coloured 12-week grid with week-13 cell

**Files:**
- Create: `src/plan/ui/cycle/WeekGrid.tsx`
- Modify: `src/plan/ui/cycle/CycleScreen.tsx` (render grid above the score section), `src/plan/ui/cycle/CyclesScreen.tsx` h1 text via `plan.cycle.title`, `src/styles.css`, `vi.ts`, `en.ts`, `e2e/` contrast test (`NFR-USE-06`)
- Test: `tests/plan/ui/week-grid.test.tsx`

**Interfaces:**
- Consumes: `weekTable(ctx, cycleId)` (12 rows `{ week, work: WeekScore, self: WeekScore }`), `weekOf(cycle, today)`, `cycleStatus(cycle, today, false)`, `settings(ctx).groupNames`, `addDays`.
- Produces: `WeekGrid(props: { cycle: Cycle }): JSX.Element` and pure `cellState(row, week: number, current: number | null, closed: boolean): 'ok' | 'no' | 'none'`, exported for tests.

Rules for `cellState`: a week is *finished* when `closed` or (`current !== null` and `week < current`). Unfinished → `'none'`. Finished: any group `passed === false` → `'no'`; else at least one group `passed === true` → `'ok'`; else `'none'`.

- [ ] **Step 1: Write the failing tests**
  - `cellState` table: finished with work true/self false → 'no'; both true → 'ok'; work true/self null → 'ok'; both null → 'none'; current week with false → 'none' (Review Focus 3); `closed` with false on week 12 → 'no' (Review Focus 4).
  - `WeekGrid` render: `div.week-grid` with 13 links; link n has `href` route `/plan/week/<id>/<n>`; cell text has "Tuần n", start `d/m`, each group's `value%` or "·", and for finished weeks "Đạt"/"Chưa đạt"; class `ok`/`no`; current week cell has `aria-current="true"` (none when closed); weeks after current have class `future`; cell 13 has class `review`, text "Tuần 13 · Tổng kết", no score, never `ok`/`no`. Legend `p.grid-legend` = `plan.cycle.gridLegend` with the group names: vi "{work}: chữ xanh · {self}: chữ cam · nền xanh lá: đạt cả hai · nền hồng: có nhóm chưa đạt", en "{work}: blue text · {self}: orange text · green: both passed · pink: a group missed".
  - Cycles list h1 now reads `plan.cycle.title` = "Các chu kỳ 12 tuần" / "12-week cycles".
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement** — CSS: `.week-grid` grid `repeat(4, 1fr)` gap 5px; `.week-grid a` card-like cell (border 1px `--border`, radius 10px, padding 5px 3px, centered, 12px text, min-height 44px, `--fg` text, no underline); `.ok` bg `--grid-ok-bg` (light `#eaf6ee`), `.no` bg `--grid-no-bg` (light `#fdeeee`), dark variants chosen for AA; `[aria-current]` outline 2px `--accent`; `.future` opacity .55 but its text still AA (opacity on the background only, e.g. via a pseudo-element, or a muted bg instead of opacity); `.review` spans `grid-column: 1 / -1`, dashed border. Work/self value spans use `--group-work-fg` / `--group-self-fg`. Keep `ScoreTable` unchanged below (FR-STAT-02).
- [ ] **Step 4: Run tests + gates** (contrast e2e extended to `.week-grid .ok` / `.no` text in both themes).
- [ ] **Step 5: Commit** — `feat(ui): lưới 12 tuần tô màu theo v1, thêm ô tuần 13`.

### Task 3: Day and week timelines

**Files:**
- Create: `src/plan/ui/timeline/DayTimeline.tsx`, `src/plan/ui/timeline/WeekTimeline.tsx`, `src/plan/ui/timeline/axis.ts`
- Modify: `TodayScreen.tsx` (day timeline under the score, in a `.paper` card, only when `date` is in a cycle), `WeekScreen.tsx` (week timeline under the header, both views), `styles.css`, `vi.ts`, `en.ts`
- Test: `tests/plan/ui/timeline-axis.test.ts`, `tests/plan/ui/timeline.test.tsx`

**Interfaces:**
- Consumes: `dayAgenda(ctx, date)` (`AgendaItem { task: DayTask; cycle; group; now }`), `overlaps(ctx, date)`, blocks from the store (`Block { cycleId, week, days, start, end, color, name }`) for the cycle/week containing `date`, week tasks + day tasks of the week, `TaskSheet` opener already used on Today/Week.
- Produces: `hm(s: Hm): number` (minutes; "24:00" → 1440), `dayRange(items: {start:number,end:number}[]): { lo: number; hi: number }` — lo = min(360, floor-hour of earliest start), hi = max(1320, ceil-hour of latest end), clamp 0..1440; `ticks(lo, hi): number[]` every 60 min if span ≤ 600 else 120. `pct(min, lo, hi): number` (0–100, clamped).
- Produces: `DayTimeline(props: { date: Ymd; nowMin: number | null })`, `WeekTimeline(props: { cycleId: string; week: number })`.

- [ ] **Step 1: Write the failing tests**
  - Axis: `dayRange([])` → `{lo:360,hi:1320}`; item 05:30–07:00 → lo 300; item 22:00–24:00 → hi 1440; `ticks(360,1320)` step 120 starting 360; `pct` clamps below 0 / above 100 (Review Focus 5).
  - `DayTimeline`: heading `h2` "Sơ đồ ngày"/"Day timeline"; one row per day task and per block on that weekday; row label = name + `HH:MM–HH:MM`; bar class `work`/`self`/`block block-<color>`, `done` when percent 100, `clash` when in `overlaps`; now-line `.tl-now` only when `nowMin !== null`; empty text "Ngày này chưa có việc hay khối thời gian nào." / "This day has no items or time blocks yet."; legend lists groups (settings names), "Khối thời gian" if any block, "Viền đỏ: trùng giờ" if any clash. Task bar is a `button` with `aria-label` "name, HH:MM–HH:MM" and opens `TaskSheet`.
  - `WeekTimeline`: heading "Sơ đồ tuần"/"Week timeline"; 7 day columns (T2…CN + d/m, today's column `.tl-today`); one row per week task, a bar in each day cell that has a day task of it (`done` if 100%); one row per block on its days; empty "Tuần này chưa có nhiệm vụ hay khối thời gian nào." / "This week has no tasks or time blocks yet."; week 13 with no tasks shows the empty text.
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement** — port v1 `.tl-*` CSS into `styles.css` with v2 variables (group colours `--group-work`/`--group-self`, bar text white only where AA holds, else dark text; `.tl-now` `--danger`; band/grid lines from `--border`). Rows: `grid-template-columns: 96px 1fr`; track height 26px; `.tl-wk` 7 columns. Block colours reuse the existing `.block-<color>` classes from `WeekCalendar` styles.
- [ ] **Step 4: Run tests + gates.**
- [ ] **Step 5: Commit** — `feat(ui): sơ đồ ngày và sơ đồ tuần theo v1`.

### Task 4: 12-week cycle timeline

**Files:**
- Create: `src/plan/ui/timeline/CycleTimeline.tsx`
- Modify: `CycleScreen.tsx` (under the grid from Task 2), `styles.css`, `vi.ts`, `en.ts`
- Test: `tests/plan/ui/cycle-timeline.test.tsx`

**Interfaces:**
- Consumes: tactics of the cycle (via its goals; `Tactic { fromWeek, toWeek, name, goalId, active }`), week tasks and day tasks per week, `weekOf`, goal group, `navigate`.
- Produces: `CycleTimeline(props: { cycle: Cycle })`, pure `cellOpacity(total: number, done: number): number` = `total === 0 ? 0.18 : 0.35 + 0.65 * done / total`.

- [ ] **Step 1: Write the failing tests**
  - `cellOpacity(0,0)` 0.18; `(4,2)` 0.675; `(3,3)` 1.
  - Render: heading "Sơ đồ 12 tuần"/"12-week timeline"; header row 1…12 plus a 13th column labelled "13" with `title`/`aria-label` "Tuần 13 · Tổng kết", class `review`; current week column `.tl-today` (none when closed). One row per active tactic sorted by group (work first) then `fromWeek`; label = tactic name, small = goal name. Cells `fromWeek..toWeek` (clamped 1..12) are links to `/plan/week/<id>/<n>` with group class and inline opacity from `cellOpacity`; week-13 cell is always empty. Empty text "Chưa có chiến thuật 12 tuần nào." / "No 12-week tactics yet." Tip `plan.cycle.timelineTip`: "Mỗi ô là một tuần. Ô càng đậm thì tuần đó càng nhiều việc đã xong; ô rất nhạt là tuần chưa có việc ngày." / "Each cell is a week. Darker means more done; very light means no day tasks that week."
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement** — `.tl-12` grid `repeat(12, 1fr) minmax(16px, .5fr)` (narrow 13th column, hatched background `repeating-linear-gradient` from `--border`). Links have an `aria-label` "Tuần n: done/total việc xong". Opacity applies to the coloured fill only, never to text.
- [ ] **Step 4: Run tests + gates.**
- [ ] **Step 5: Commit** — `feat(ui): sơ đồ 12 tuần theo v1, cột tuần 13 tổng kết`.

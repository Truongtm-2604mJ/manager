# UI round 4 (one summary grid per level, day strip, dated Today) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace scattered summaries with one shared grid of period cells: 12 week cells (+ week 13) on the cycle page, 7 day cells on the Week page; tapping a day filters the Week list to that day with a link to that day on Today.

**Architecture:** A presentational `PeriodGrid` (generalised from `src/plan/ui/cycle/WeekGrid.tsx`) renders cells; screens compute cell data from existing services (`weekTable`, `weekScore`, `dayScore`, `weekOf`, `cycleStatus`). Today gains an optional date in its route. UI + SRS text only; no service/model/sync/Sheet change.

**Tech Stack:** Preact 11, CSS, Vitest + Testing Library, Playwright (Chromium).

**Spec (user decisions, 2026-12-19):**
- One grid kind for both levels; the summary lives in that grid, not spread over several blocks.
- Cycle page: remove the 12-row score table; the 12-week tactic timeline becomes collapsed (open on tap).
- Week page: a 7-day strip at the top; tapping a day filters the day list to that day; a "Mở ngày này ›" link opens that day on Today. The week timeline becomes collapsed.
- Day selection: default today if in the shown week, else Monday; changing week keeps the same weekday.
- Empty cells show nothing (no "·" placeholders). Only finished periods are coloured (existing rule). Today/current period has the outline.
- SRS: FR-STAT-02 is rewritten to the grid form (version 1.2), keeping "score per group, pass/fail, percent bar with threshold tick".

## Subagent

- Each task: `sonnet` implementer, `haiku` task reviewer. Sequential. Final review: main model only.

## Global Constraints

- Every new string has `vi` and `en`; Vietnamese with full diacritics. Repo text (commits, docs) stays Vietnamese.
- Touch targets ≥ 44 px; pass/fail never by colour alone ("Đạt"/"Chưa đạt" text); AA contrast light and dark (`NFR-USE-06` e2e).
- Week 13 is shown, never scored or coloured.
- Tests scoped with `within(...)`, never loosened to `getAll*`; every `waitFor(expect(...))` has a matcher; real TDD (see the new test fail first).
- No real user data or secrets; never `git add -f` under `.superpowers`; never open `../ct02/CLAUDE.local.md`.
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build && npm run build:gas` and `npx playwright test --project=chromium`.
- Commit trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01ESGuqsxGcqhkxvXsSqkbCj`.

## Review Focus

1. Week shown does not contain today (past/future week, week 13): Monday is selected, the list shows Monday, "Mở ngày này ›" points to Monday's date.
2. Changing week with ‹ › while Thursday is selected keeps Thursday; going into week 13 (7 days, last day = cycle end) still works.
3. `/plan/today/<bad date>` (malformed or impossible like 2026-02-30): falls back to today without crashing.
4. A day cell for a day with tasks in only one group: the other group shows nothing, colour decided by the group that has tasks.
5. Cycle review screen still shows its scores after the score table is removed (it must not lose information it had).

---

### Task 1: `PeriodGrid` and the cycle page

**Files:**
- Create: `src/plan/ui/PeriodGrid.tsx` (move/generalise `cycle/WeekGrid.tsx`; delete WeekGrid or keep it as a thin wrapper — pick one, no duplicate rendering code)
- Modify: `cycle/CycleScreen.tsx`, `cycle/CycleReviewScreen.tsx` (if it renders `ScoreTable`), `timeline/CycleTimeline.tsx` caller, `styles.css`, i18n, `docs/requirements.md`
- Delete: `cycle/ScoreTable.tsx` and its CSS (`.score-table*`, `.cap*` if unused elsewhere — grep first; `GoalScreen.tsx` may use `.cap`)
- Test: `tests/plan/ui/period-grid.test.tsx` (move/extend `week-grid.test.tsx`), `tests/plan/ui/cycle.test.tsx` updates

**Interfaces:**
- Produces:
  ```ts
  export interface PeriodGroup { group: Group; value: number | null; threshold: number }
  export interface PeriodCell {
    key: string; title: string; sub: string;          // "Tuần 3" / "T4", "14/12"
    groups: PeriodGroup[];                              // work then self
    state: 'ok' | 'no' | 'none';                        // colour (only finished periods)
    current: boolean; future: boolean; review?: boolean; // review = week-13 style
    muted?: Group[];                                    // groups not scheduled that period (dim that group's line)
    href?: string; selected?: boolean; onSelect?: () => void;
    label: string;                                      // full accessible name
  }
  export function PeriodGrid(p: { cells: PeriodCell[]; columns: 4 | 7; legend: string; caption: string }): JSX.Element
  export function periodState(groups: PeriodGroup[], finished: boolean): 'ok' | 'no' | 'none'
  ```
  `periodState`: not finished → none; any group with `value !== null && value < threshold` → no; else any group with value !== null → ok; else none (same rule as WeekGrid's `cellState`, now on values).
- Cell markup: `href` → `<a>`; `onSelect` → `<button aria-pressed={selected}>`. Inside: title, sub, then per group with a value one line `p.pg-line.g-<group>`: "{value}%" + "Đạt"/"Chưa đạt" when finished + mini bar `span.cap[role=meter][aria-valuenow][aria-valuemin=0][aria-valuemax=100]` with `.cap-fill` width and `.cap-tick` at threshold. Groups with `value === null` render nothing.

- [ ] **Step 1: Failing tests** — `periodState` table (finished/unfinished × ok/no/null mixes, incl. Review Focus 4); grid renders 4-column cycle cells with links, `aria-current` on current, review cell spanning, no "·" anywhere, mini meter with `aria-valuenow` and tick `style.left` = threshold%; CycleScreen has no `table` and the CycleTimeline sits inside a closed `<details>` whose `<summary>` is "Sơ đồ 12 tuần"; CycleReviewScreen still shows per-week scores (Review Focus 5) — if it used ScoreTable, it now uses `PeriodGrid`.
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement** — keep the current WeekGrid CSS look (renamed `.period-grid`), `grid-template-columns: repeat(var(--cols), 1fr)`; cells min-height 44 px. Remove ScoreTable and unused CSS/i18n keys. SRS `docs/requirements.md`: version 1.2 (19/12/2026), FR-STAT-02 → "Lưới điểm các tuần | Hệ thống phải hiển thị lưới 12 ô tuần của chu kỳ (thêm ô tuần 13 không tính điểm), mỗi ô: điểm từng nhóm, đạt / chưa đạt | Mỗi điểm nhóm có thanh phần trăm nhỏ, có vạch ngưỡng; tuần đã qua tô màu đạt / chưa đạt kèm chữ"; update Q-03 wording to "lưới điểm các tuần"; add a history row "1.2 | 19/12/2026 | FR-STAT-02 đổi từ bảng 12 dòng sang lưới ô tuần".
- [ ] **Step 4: Tests + gates.**
- [ ] **Step 5: Commit** — `feat(ui): lưới ô dùng chung; trang chu kỳ chỉ còn lưới điểm, sơ đồ thu gọn (SRS 1.2)`.

### Task 2: Today with a date in the route

**Files:**
- Modify: `src/plan/ui/PlanApp.tsx` (route `/plan/today/<ymd>` → Today tab), `TodayScreen.tsx`, tests
- Test: `tests/plan/ui/today.test.tsx`

**Interfaces:**
- Produces: route `/plan/today/<YYYY-MM-DD>` (Today pill stays active). `TodayScreen` reads the date from the route; invalid or impossible date → behaves as `/plan/today` (Review Focus 3). No date → follows the live day (existing rollover behaviour).
- ‹ › and "Về hôm nay" navigate to `/plan/today/<ymd>` / `/plan/today` with history replace if the router supports it (check `src/core/ui/router`; if not, add a generic `navigate(path, { replace: true })` in core using `history.replaceState` + route signal update, with a unit test).
- Remove the local `picked` state in favour of the route.

- [ ] **Step 1: Failing tests** — `/plan/today/2026-12-18` shows that date's heading and agenda; ‹ updates the URL to 2026-12-17 without adding a history entry (spy `history.replaceState` or router API); "Về hôm nay" → `/plan/today`; `/plan/today/2026-02-30` and `/plan/today/abc` show today; existing rollover tests still pass.
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Tests + gates.**
- [ ] **Step 5: Commit** — `feat(ui): Hôm nay mở theo ngày trong đường dẫn`.

### Task 3: Week page — 7-day strip filters the list

**Files:**
- Modify: `week/WeekScreen.tsx` (`ListView`, header area), `timeline/WeekTimeline.tsx` caller, `styles.css`, i18n
- Test: `tests/plan/ui/week-days.test.tsx`, updates to week tests and e2e

**Interfaces:**
- Consumes: `PeriodGrid`, `periodState` (Task 1); route `/plan/today/<ymd>` (Task 2); `dayScore(ctx, date, cycleId)`, thresholds from `weekScore(ctx, cycleId, week)[g].threshold`; `settings(ctx).workDays` for `muted: ['work']` on non-work days.
- Day cells: title = short weekday (existing `plan.timeline.wd1..7`), sub = d/m, finished = `date < today`, current = `date === today`, future = `date > today`, `onSelect`, `selected`; label "Thứ Tư 16/12: Công ty 50%, Cá nhân 0%".
- Selected weekday: module-level signal in WeekScreen (1..7) so it survives week changes within the session; initial value: today's weekday if the shown week contains today, else 1 (Review Focus 1, 2). When the shown week changes and does not contain today, keep the stored weekday (don't reset to Monday after the first choice).

- [ ] **Step 1: Failing tests** — strip has 7 `button[aria-pressed]` cells, today pressed by default; clicking T5 shows only Thursday's tasks in the list (scoped to the list region) and a link "Mở ngày này ›" (`plan.week.openDay`, en "Open this day ›") with href `#/plan/today/<thursday>`; ‹ to previous week keeps T5 pressed; week without today → T2 pressed; week 13 works; non-work day cell dims the work line; the Week timeline is inside a closed `<details>` with summary "Sơ đồ tuần"; week tasks section unchanged.
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement** — the day list renders one day (heading "Thứ Năm, 17/12" + GroupFrames) instead of seven; calendar view unaffected. CSS 7 columns at 360 px: cell padding 4px 1px, title 12px, numbers 11px; keep 44 px height.
- [ ] **Step 4: Tests + gates** (update e2e that relied on all 7 days being listed).
- [ ] **Step 5: Commit** — `feat(ui): dải 7 ngày lọc danh sách tuần, mở ngày trên Hôm nay; sơ đồ tuần thu gọn`.

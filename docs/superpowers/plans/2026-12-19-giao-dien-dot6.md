# UI round 6 (lighter lists, compact headers, settings split, 12-week tab with week panel) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Eight approved UI improvements plus the 12-week tab showing each running cycle's week grid, where tapping a week opens that week's summary inside the same card.

**Architecture:** UI only (Preact components, CSS, i18n). No service/model/sync/Sheet change; reuse existing services (`weekTable`, `weekScore`, `dayAgenda`, existing week-task queries). Branch `feat/giao-dien-dot6` from main 90f40a7.

**Tech Stack:** Preact 11, CSS, Vitest + Testing Library, Playwright (Chromium).

**Spec (user decisions, 2026-12-19 — all eight suggestions approved as written, plus the 12-week request):**
1. "Việc tuần" grouped into Công ty / Cá nhân frames (same `GroupFrames` look as the day list), work first.
2. Lighter task cards (week tasks and day tasks wherever a card has the ✏️ ☑ 🗑 row): tapping the card (its name) opens edit; one ☑ stays on the card; delete moves into the edit screen/form (with its existing confirm). No standalone ✏️ / 🗑 buttons on cards.
3. Score lines become chips: `Công ty 50% ✗`, `Cá nhân 0% ✗` (✓ when passed; group colour edge). Full detail ("1/2 · 50% (ngưỡng 85%) · Chưa đạt") stays reachable behind the existing ⓘ and in the chip's accessible name. Applies to Today and Week headers.
4. Grid legend becomes one line with small colour swatches (green/orange/red/grey + "trên: Công ty · dưới: Cá nhân"); full legend text behind an ⓘ.
5. Top tab bar: no cut-off label at 360 px — shorter labels if needed and an edge fade showing it scrolls; active tab scrolled into view.
6. Week header subtitle: dates on one line, cycle name on its own line, ellipsis when too long (full name in `title`).
7. Time ranges (e.g. "14:00–16:00") never break mid-range (`white-space: nowrap` on the range).
8. Settings "Dữ liệu"/prefs card split into cards "Lịch làm việc" (work days, work hours, free-from, week start, slot length), "Nhóm & ngưỡng" (group names, thresholds), "Giao diện" (language, theme, font size); language becomes a proper control (Seg or select), not a small button.
9. 12-week tab (`CyclesScreen`): each running cycle shows its week grid (12 weeks + week 13) in its card. Tapping a week selects it and opens a week panel inside the same card under the grid: date range, per-group chips (as item 3), the week's week tasks grouped by group (read-only names with done state), and "Mở tuần này ›" → `#/plan/week/<cycleId>/<week>`. Tapping the selected week again closes it; nothing selected by default (hint "Chạm một tuần để xem."). Week 13 panel: dates + link only (never scored). The cycle page's `CycleScoreGrid` uses the same select + inline panel behaviour (replacing the direct link). Other cycle statuses (upcoming/closed) keep their current list rows.

## Subagent

- Implementers `sonnet`, task reviewers `haiku`, sequential. Final review: main model only.

## Global Constraints

- Every new string has `vi` and `en`; repo text Vietnamese.
- WCAG AA text contrast in light/dark, both via system and via explicit `data-theme`; extend `NFR-USE-06` e2e when new coloured surfaces appear (chips, swatches).
- Pass/fail never by colour alone (✓/✗ text). Touch targets ≥ 44 px. Week 13 never scored.
- Selected cell style already exists (`[aria-pressed='true']`); reuse `PeriodGrid` `onSelect`/`selected`.
- Tests scoped with `within(...)`; `getAll*` only as `within(x).getAll*` with an exact count; `waitFor` always with a matcher; real TDD (see new tests fail first).
- No real user data or secrets; never `git add -f` under `.superpowers`; never open `../ct02/CLAUDE.local.md`.
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build && npm run build:gas` and `npx playwright test --project=chromium`.
- Commit trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01ESGuqsxGcqhkxvXsSqkbCj`.

## Review Focus

1. Deleting a task is still possible after item 2 (from the edit screen, with confirmation) for week tasks and day tasks; keyboard users can open edit (card name is a button/link, not a div with onClick).
2. A week task with steps (checklist) still shows and toggles its steps after the card redesign.
3. Chips: a group with no planned tasks shows no chip or a neutral "—", never "0% ✗".
4. Week panel on the 12-week tab with several running cycles: selection is per cycle (selecting week 3 in cycle A doesn't open week 3 in cycle B).
5. At 360 px nothing overflows horizontally (tab bar, chips, header, settings controls).

---

### Task 1: Week/Today lists and headers (items 1–4)

**Files:** `src/plan/ui/week/WeekScreen.tsx`, `src/plan/ui/TodayScreen.tsx`, `src/plan/ui/GroupFrames.tsx`, `src/plan/ui/TaskForm.tsx` / `TaskSheet.tsx` / week-task form (delete moves here), `src/plan/ui/PeriodGrid.tsx` (legend), `src/plan/ui/ScoreBar.tsx` or new `src/plan/ui/ScoreChips.tsx`, `src/styles.css`, i18n, tests.

**Interfaces:**
- Produces: `ScoreChips({ items: { group: Group; name: string; value: number | null; threshold: number; detail: string }[] })` — renders `ul.score-chips > li.chip.g-<group>` with text `<name> <shown%> ✓|✗` (or `<name> —` when value null) and `aria-label` = detail. Reused by Task 3.
- Produces: `PeriodGrid` prop `legend` replaced by a compact legend component `GridLegend({ work, self })` (one line of swatches + ⓘ with full text).

- [ ] Step 1: failing tests — week tasks grouped (Công ty frame before Cá nhân, exact counts in sample); card has no ✏️/🗑 buttons, one ☑, name opens edit; delete from edit form removes the task after confirm (week task and day task); chips text and null case (Review Focus 3); legend one line + ⓘ opens full text; step toggling still works (Review Focus 2).
- [ ] Step 2: run, see fail.
- [ ] Step 3: implement.
- [ ] Step 4: gates + 360 px screenshots (Today, Week; light/dark) checked by you.
- [ ] Step 5: commit `feat(ui): việc tuần theo nhóm, thẻ việc gọn, điểm dạng nhãn, chú thích một dòng`.

### Task 2: Layout polish and settings split (items 5–8)

**Files:** app header / tab bar component (find via `plan.nav` keys), `src/plan/ui/week/WeekScreen.tsx` (header subtitle), time-range render sites (`GroupFrames`, time blocks), `src/plan/ui/SettingsScreen.tsx`, `src/plan/ui/settings/PrefsSection.tsx` (+ `DataSection.tsx`), `src/styles.css`, i18n, tests (+ e2e for overflow).

- [ ] Step 1: failing tests — settings shows cards with headings "Lịch làm việc", "Nhóm & ngưỡng", "Giao diện" each containing their fields; language control is a radiogroup/select changing language; e2e at 360 px: tab bar labels not clipped (each tab's scrollWidth ≤ clientWidth) and `document.documentElement.scrollWidth <= 360` on Today/Week/Cycles/Settings (Review Focus 5); time range element has nowrap.
- [ ] Step 2: run, see fail.
- [ ] Step 3: implement.
- [ ] Step 4: gates + screenshots.
- [ ] Step 5: commit `feat(ui): thanh thẻ không cắt chữ, tiêu đề tuần gọn, giờ không ngắt dòng, tách thẻ cài đặt`.

### Task 3: 12-week tab with week grid and inline week panel (item 9)

**Files:** `src/plan/ui/cycle/CyclesScreen.tsx`, `src/plan/ui/cycle/CycleScoreGrid.tsx`, new `src/plan/ui/cycle/WeekPanel.tsx`, `src/styles.css`, i18n, tests.

**Interfaces:**
- Consumes: `ScoreChips` (Task 1), `PeriodGrid` `onSelect`/`selected`, `weekTable`, week-task queries used by `WeekScreen`.
- Produces: `CycleScoreGrid({ cycle, selected, onSelect })` with selection state owned per cycle (module-level `Map<cycleId, week|null>` signal, `resetWeekSelection()` test export) and `WeekPanel({ cycle, week })`.

- [ ] Step 1: failing tests — 12-week tab: running cycle card contains the grid; no panel by default + hint; tap week 2 → panel with dates, chips, grouped week tasks, link `#/plan/week/<id>/2`; tap again closes; week 13 panel has no chips; two running cycles keep separate selections (Review Focus 4); cycle page grid behaves the same; existing tests that relied on grid links updated.
- [ ] Step 2: run, see fail.
- [ ] Step 3: implement.
- [ ] Step 4: gates + screenshots (12-week tab with a week open; light/dark).
- [ ] Step 5: commit `feat(ui): tab 12 tuần có lưới tuần, chạm một tuần để xem tóm tắt ngay trong thẻ`.

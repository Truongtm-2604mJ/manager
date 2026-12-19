# UI round 5 (half-cell percent fills, section cards) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each grid cell shows its percentages as colour fills (top half Công ty, bottom half Cá nhân, filled left→right to the %); every page section sits in its own card.

**Architecture:** CSS + small markup changes in `src/plan/ui/PeriodGrid.tsx` and the screens. No service/model/sync/Sheet change. Works on branch `feat/giao-dien-v1-dot4` (continues round 4).

**Tech Stack:** Preact 11, CSS, Vitest + Testing Library, Playwright (Chromium).

**Spec (user decisions, 2026-12-19):**
- Cells: way A — split each cell into two horizontal bands (top = work, bottom = self). Each band fills from the left to the group's % in a colour. Colour scale (traffic light, standard success/warning/danger semantics): value ≥ group threshold → green; 50 ≤ value < threshold → orange; value < 50 → red. 100 % = whole band green; 10 % = a 10 % red strip.
- Current/unfinished period: the band fills in a neutral colour (blue-grey) — results colours only for finished periods. Empty group (no tasks) → band empty/plain.
- The % and ✓/✗ (or "Đạt/Chưa đạt" in 4-column cells) stay as text over the band; threshold tick stays as a thin vertical line in each band. The whole-cell pink/green background and the separate mini bar are removed (the band is the bar).
- Sections: way A — each page section in its own card (v1 style: surface background, 1 px border, radius 14 px, padding 12–14 px, 12 px gap). Group frames inside a card become flatter (no extra card look).

## Subagent

- Each task: `sonnet` implementer, `haiku` task reviewer. Sequential. Final review: main model only.

## Global Constraints

- Every new string has `vi` and `en`; repo text (commits, docs) Vietnamese.
- Text on every fill/tint and card background reaches WCAG AA (4.5:1) in light and dark; extend `NFR-USE-06` e2e to measure text over each band colour (green/orange/red/neutral) in both themes.
- Pass/fail never by colour alone (✓/✗ or words stay); band keeps `role="meter"` with `aria-valuenow/min/max` and an accessible name.
- Touch targets ≥ 44 px; week 13 never scored or coloured.
- Tests scoped with `within(...)`; `getAll*` only as `within(container).getAll*` with an exact count; `waitFor` always with a matcher; real TDD.
- No real user data or secrets; never `git add -f` under `.superpowers`; never open `../ct02/CLAUDE.local.md`.
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build && npm run build:gas` and `npx playwright test --project=chromium`.
- Commit trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01ESGuqsxGcqhkxvXsSqkbCj`.

## Review Focus

1. Value exactly at the threshold (85 vs 85) → green; 84.6 → orange; exactly 50 → orange; 49.9 → red.
2. Current period with 0 % planned-but-unrated tasks: neutral, not red.
3. Value > 100 or < 0 never overflows the band (clamped).
4. Dark theme: text over the red/orange/green fills still AA.
5. Cards on pages that already contain `.paper` cards (timelines) or group frames don't produce a box-in-box-in-box look; spacing stays even at 360 px.

---

### Task 1: Half-cell percent fills

**Files:**
- Modify: `src/plan/ui/PeriodGrid.tsx`, `src/styles.css`, `docs/requirements.md` (FR-STAT-02 acceptance wording), `e2e/flows.spec.ts` (contrast)
- Test: `tests/plan/ui/period-grid.test.tsx`, affected week/cycle tests

**Interfaces:**
- Produces: `bandTone(value: number, threshold: number, finished: boolean): 'good' | 'warn' | 'bad' | 'neutral'` — not finished → neutral; `value >= threshold` → good; `value >= 50` → warn; else bad.
- Band markup per group with a value: `span.pg-band.g-<group>.tone-<tone>[role=meter]` with style `--p: <clamped value>`; children: `span.pg-fill` (width `calc(var(--p) * 1%)`), `span.cap-tick` (left = threshold %), `span.pg-text` ("85% ✓" / "85% Đạt"). Group with no value → `span.pg-band.empty` (no meter).
- Cell no longer gets `ok`/`no` background classes for colour (keep the classes if tests/other code use them for state, but no background rule).

- [ ] **Step 1: Failing tests** — `bandTone` table incl. Review Focus 1, 2; band `--p` clamped for 120 and −5 (Review Focus 3); band order work then self; empty group renders `.pg-band.empty`; text and ✓/✗ unchanged; cell has no inline/background colour class for ok/no.
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement** — CSS: `.pg-band` position relative, min-height 20 px (4-col) / 18 px (7-col), radius 6 px, background `--band-bg` (light: `--bg`), overflow hidden; `.pg-fill` absolute left 0 top 0 bottom 0; tones as CSS variables `--tone-good`, `--tone-warn`, `--tone-bad`, `--tone-neutral` for light and dark — light tints such as green `#bfe3c8`, orange `#f8d5a8`, red `#f4c0c0`, neutral `#d5dee8`, dark equivalents with `--fg` text AA (tune by measurement); `.pg-text` relative z-index above the fill, `--fg` colour, font-weight 600. Remove `.period-grid .ok/.no` backgrounds and the old `.cap` mini-bar inside cells (keep `.cap` CSS still used elsewhere — grep). SRS FR-STAT-02 acceptance: "Mỗi ô chia hai nửa (Công ty trên, Cá nhân dưới), tô màu từ trái sang theo phần trăm: xanh lá khi đạt ngưỡng, cam từ 50 % đến dưới ngưỡng, đỏ dưới 50 %; có vạch ngưỡng; kỳ chưa xong tô màu trung tính" and a history row in 1.2 (or 1.3 if 1.2 is already committed — it is: use 1.3, 19/12/2026).
- [ ] **Step 4: Tests + gates** (contrast e2e covers four tones × two themes).
- [ ] **Step 5: Commit** — `feat(ui): ô lưới chia hai nửa, tô màu theo phần trăm (xanh/cam/đỏ)`.

### Task 2: Section cards

**Files:**
- Modify: `src/styles.css`, `TodayScreen.tsx`, `week/WeekScreen.tsx` (+ `WeekDays.tsx` if needed), `cycle/CycleScreen.tsx`, `cycle/GoalScreen.tsx`, `cycle/TacticScreen.tsx`, `life/LifeScreen.tsx` (and its sections), `SettingsScreen.tsx` / `settings/*`, `diary/DiaryScreen.tsx`, tests
- Test: `tests/plan/ui/section-cards.test.tsx`

**Interfaces:**
- Produces: CSS class `.card` (surface background, 1 px `--border`, radius 14 px, padding 12–14 px, margin 0 0 12 px) applied to each top-level section of each listed screen. Sections (wrap each in `<section class="card">`, keep existing headings inside):
  - Today: header (DateHeader + score), day timeline (already `.paper` — make it the card, don't double-wrap), task list (group frames), plan/review buttons.
  - Week: header + score + day strip + view switch, week timeline fold, day list (or calendar), week tasks, time blocks.
  - Cycle: summary + actions (+ edit form when open), goals, score grid + timeline fold, delete area.
  - Goal / Tactic / Life / Settings / Diary: one card per existing `h2` section (Settings: one per fieldset/section component).
- Group frames inside a card: no shadow, slightly smaller padding, keep their colour border.

- [ ] **Step 1: Failing tests** — for Today, Week, Cycle: the expected number of `section.card` children in the screen root (exact count) and each contains its heading; no `.card` nested in another `.card` (query `.card .card` → none) (Review Focus 5).
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement** — `.paper` timelines become cards (reuse `.card` styles; avoid double borders). h2 inside `.card`: margin-top 0. BackBar and the app header stay outside cards. Keep page background `--bg` so cards stand out; dark theme surface vs bg must remain distinguishable.
- [ ] **Step 4: Tests + gates.**
- [ ] **Step 5: Commit** — `feat(ui): mỗi phần trang nằm trong một thẻ`.

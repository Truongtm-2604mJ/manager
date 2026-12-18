# UI to match v1, round 1 (shell, colors, group names) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make v2 use v1's colors, cards, group colors, group names and layout shell (header, pill sub-tabs, two-module bottom bar).

**Architecture:**
- The colors live as CSS variables in `src/styles.css`.
- The shell lives in `src/app/App.tsx` and `src/plan/ui/PlanApp.tsx`.
- No service changes, except the default group names in `src/plan/model/settings.ts`.

**Tech Stack:** Preact 11, CSS, Vitest, Playwright (Chromium).

**Spec:** `docs/superpowers/specs/2026-12-17-giao-dien-v1-design.md`. Reference source: `../ct02/index.html` and `../ct02/plan/plan.css`. Read those files only, never `../ct02/CLAUDE.local.md`.

## Subagent

- Each task uses a `sonnet` implementer and a `haiku` task reviewer.
- The final review is done by the main model.
- Run them sequentially.

## Global Constraints

- **Light palette:** these values are exact.
  - `--bg #f6f7f5`, `--surface #fff`, `--fg #1d2421`, `--muted #6b7571`, `--border #dfe3e0`;
  - `--accent #1f6f5c`, `--accent-bg #e6f2ee`, `--danger #b3261e`, `--warn #8a5a00`, `--paper #fffdf8`;
  - `--group-work #2f6fb0`, `--group-self #b8741a`;
  - group backgrounds are these colors at 6–7% alpha; group borders at about 28–30%.
- **Dark palette:** same tones, chosen by the implementer. Every text/background pair, and group-colored text on its frame, must reach WCAG AA (4.5:1 for body text). The existing `NFR-USE-06` e2e contrast test is extended to cover the group colors in both themes.
- **Cards:** radius 14 px, 1 px border, padding 12–14 px, as v1 `.card` / `.pl .paper`.
- **Buttons:**
  - a primary action is an accent fill with white text and radius 10–12 px;
  - a secondary action is a white or surface fill with a border;
  - the full-width save button is v1 `.big`.
- **Group frames:**
  - Wherever day tasks or week tasks are listed by group (Hôm nay, Tuần), the group section gets the v1 `.frame` look: a tinted background, a border in the group color, and an uppercase header in the group color.
  - The group name text is always shown, so meaning never depends on color alone.
- **Default group names:**
  - vi `Công ty` / `Cá nhân`;
  - en `Work` / `Personal`.
  - Change only `DEFAULT_SETTINGS.groupNames` and the en equivalent if one exists. Stored custom names stay.
- **Shell:**
  - The header shows `Quản lý · Kế hoạch` (en `Manager · Plan`). It carries a sync pill and a ⚙ button.
    - The sync pill is the existing `SyncIndicator` restyled as v1 `.pill` / `.pill.on` / `.pill.off`, still in text.
    - The ⚙ button has `aria-label` "Cài đặt" and is 44 px or larger.
  - Pill sub-tabs, in this order: Hôm nay · Tuần · 12 tuần · Cuộc sống · Nhật ký. They have `role="tablist"`/`tab` or `nav` with `aria-current`, and scroll horizontally at 320 px without page overflow.
  - The bottom bar is fixed and holds two modules: 💰 Chi tiêu and 🎯 Kế hoạch. It replaces the current top module tabs.
  - Settings is reached only through ⚙. Its sub-screens keep their routes.
- **Accessibility:**
  - Touch targets are 44 px or larger (`NFR-USE-03` e2e keeps passing).
  - Icons always come with a text label or an `aria-label`.
- **Tests, commits and gates:**
  - Test names carry requirement IDs: NFR-USE-xx, FR-SET-02, FR-NAV-02.
  - Commits are in Vietnamese, with the two trailers:
    `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
    `Claude-Session: https://claude.ai/code/session_01ESGuqsxGcqhkxvXsSqkbCj`
  - Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build && npx playwright test --project=chromium`.

## Review Focus

1. **Dark mode contrast with the new group colors.**
   - Owner: Task 1, test `NFR-USE-06 màu nhóm đạt AA ở chế độ sáng và tối`.
2. **320 px width.** The pill sub-tabs scroll, the page never scrolls horizontally, and the bottom bar does not cover content (bottom padding).
   - Owner: Task 2, test `NFR-USE-02 thẻ con cuộn ngang ở 320 px, trang không tràn`.
3. **Every screen stays reachable after the nav change**, including Settings via ⚙ and deep links such as `/plan/week/<id>/13` and `/plan/settings`.
   - Owner: Task 2, test `FR-NAV-02 chuyển Chi tiêu / Kế hoạch một chạm; ⚙ mở Cài đặt`.
4. **Existing e2e flows** that clicked the old bottom-bar items are updated to the new pills, not deleted.
   - Owner: Task 2.
5. **Group names:** stored custom names survive. Only the defaults change.
   - Owner: Task 1, test `FR-SET-02 mặc định Công ty / Cá nhân, tên đã đặt giữ nguyên`.

---

### Task 1: Palette, cards, buttons, group frames, group names

**Files:**
- Modify:
  - `src/styles.css`: variables, both themes;
  - `src/plan/model/settings.ts`: default group names;
  - the screens that list tasks by group (`src/plan/ui/TodayScreen.tsx`, `src/plan/ui/week/WeekScreen.tsx`, and any shared list component): add group frame classes only.
- Tests:
  - extend `e2e/flows.spec.ts` (the contrast test);
  - `tests/plan/service/settings.test.ts` or the existing settings test.

- [ ] Step 1: write failing tests: `NFR-USE-06 màu nhóm đạt AA ở chế độ sáng và tối`, `FR-SET-02 mặc định Công ty / Cá nhân, tên đã đặt giữ nguyên`.
- [ ] Steps 2–4: confirm red → implement → gates green.
- [ ] Step 5: commit `feat(ui): màu, thẻ và khung nhóm theo v1; tên nhóm Công ty / Cá nhân`.

### Task 2: Shell (header, pill sub-tabs, two-module bottom bar)

**Files:**
- Modify:
  - `src/app/App.tsx`;
  - `src/plan/ui/PlanApp.tsx`;
  - `src/styles.css`;
  - `src/core/i18n/{vi,en}.ts`.
- Tests:
  - update `tests/app/*`, `tests/plan/ui/*` and `e2e/flows.spec.ts` where they used the old nav.

- [ ] Step 1: write failing tests:
  - `FR-NAV-02 chuyển Chi tiêu / Kế hoạch một chạm; ⚙ mở Cài đặt`;
  - `NFR-USE-02 thẻ con cuộn ngang ở 320 px, trang không tràn`;
  - a unit test that the header shows `Quản lý · Kế hoạch` and the sync pill text.
- [ ] Steps 2–4: confirm red → implement → gates and Playwright Chromium green.
- [ ] Step 5: commit `feat(ui): khung ứng dụng theo v1 (đầu trang, thẻ con, thanh dưới hai module)`.

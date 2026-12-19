# UI to match v1, round 3 (forms, back bar, icon buttons, ⓘ notes) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give v2 forms and detail pages v1's look and affordances: styled label-above inputs, two/three-half segment switches, a wide save button, a "← Quay lại" back bar, compact icon buttons with labels, and ⓘ explanations.

**Architecture:** UI only. New shared presentational components in `src/plan/ui/common.tsx` (or small sibling files) and CSS in `src/styles.css`; existing forms switch to them. No change to services, model, sync or the Sheet.

**Tech Stack:** Preact 11, CSS, Vitest + Testing Library (jsdom), Playwright (Chromium).

**Spec:** `docs/superpowers/specs/2026-12-17-giao-dien-v1-design.md` (round 3 = items 7, 9, 10 of `docs/superpowers/notes/2026-12-17-giao-dien-tu-v1.md`). v1 reference: `../ct02/plan/ui/dom.js` (`createSheet`, `ib`, `tip`), `forms.js`, `components.js` (`seg2`, `scoreHelp`), `../ct02/plan/plan.css` (`.plsheet-top`, `.fld2`, `.seg2`, `.ib`, `.tipi`), `../ct02/index.html` (`label`, `input`, `.big`). Read only those; **never open `../ct02/CLAUDE.local.md`**. Do not modify `../ct02`.

## Subagent

- Each task: `sonnet` implementer, `haiku` task reviewer. Sequential.
- Final review: main model only.

## Global Constraints

- Every new string has `vi` and `en` in `src/core/i18n/vi.ts` / `en.ts`; Vietnamese with full diacritics.
- Touch targets ≥ 44 px (icon buttons min 48×44 like v1 `.ib`); every icon-only button has `aria-label` and `title` with the action text.
- All colour pairs reach WCAG AA in light and dark (existing `NFR-USE-06` e2e test still passes).
- Existing behaviour, validation and confirm steps (ConfirmButton, CascadeDelete, non-Monday ask) are unchanged; only look and affordance change.
- Tests are scoped (`within(...)`), never loosened to `getAll*`; `waitFor(() => expect(x))` always has a matcher. Existing tests that click buttons by name keep working because icon buttons keep the same accessible name (via `aria-label`).
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build && npm run build:gas` and `npx playwright test --project=chromium`.
- No real user data or secrets in the repo. Never `git add -f` under `.superpowers`.
- Commit trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01ESGuqsxGcqhkxvXsSqkbCj`.

## Review Focus

1. Back bar opened directly from a deep link (no history, e.g. app start on `#/plan/goal/<id>`): "← Quay lại" goes to the sensible parent route, never leaves the app or does nothing.
2. Segment switch used with keyboard only: Tab reaches it, arrow keys or Space/Enter change the value, the selected half is announced (`aria-checked`/`aria-pressed`).
3. Goal group switch on a goal that already has tactics: locked exactly as the old select was (if it was), with the v1 hint.
4. ⓘ dialog: Esc and "Đã hiểu" close it, focus returns to the ⓘ button, background is not scrollable/clickable while open.
5. Cycle detail when the cycle is closed (read-only): no "Sửa chu kỳ" toggle, values still shown.

---

### Task 1: Form look — inputs, segment switch, wide save

**Files:**
- Create: `src/plan/ui/Seg.tsx`
- Modify: `src/styles.css` (`.field`, inputs, `.seg`, `button.big`), `cycle/GoalForm.tsx`, `cycle/TacticForm.tsx`, `cycle/CycleForm.tsx`, `TaskForm.tsx`, `week/Blocks.tsx`, `week/PlanWeek.tsx`, `diary/DiaryEntryScreen.tsx`, `life/LongGoalScreen.tsx`, i18n
- Test: `tests/plan/ui/seg.test.tsx`, updates to the forms' existing tests

**Interfaces:**
- Produces: `Seg<T extends string>(props: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean; hint?: string }): JSX.Element` — markup `div.seg[role=radiogroup][aria-label=label]` with one `button[role=radio][aria-checked]` per option; Left/Right arrows move and select; roving `tabIndex` (selected = 0, others −1). `hint` renders as `p.muted` under the control.

- [ ] **Step 1: Write the failing tests**
  - `seg.test.tsx`: renders radiogroup with label; clicking an option calls `onChange`; ArrowRight from last wraps to first; only the checked option has `tabIndex=0`; `disabled` disables all and shows `hint`.
  - GoalForm (edit): group is a `Seg` labelled `plan.goal.group` with the settings group names; changing it and saving stores the new group. If the existing code forbids changing the group when the goal has tactics, the Seg is disabled with hint `plan.goal.groupLocked` "Mục tiêu đã có nhiệm vụ nên không đổi nhóm được." / "This goal has tasks, so its group can't change." (Review Focus 3; if no such rule exists, don't add one — note it in the report).
  - TacticForm: kind is a `Seg` (Theo tuần | Thói quen hằng ngày — reuse the existing option labels) and priority is a `Seg` (Cao | Vừa | Thấp, reuse existing labels).
  - Each listed form's primary submit button has class `big` (CycleForm, GoalForm, TacticForm, TaskForm, BlockForm, PlanWeek, DiaryEntry, LongGoal edit); cancel buttons stay plain and sit before/after per existing order.
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement**
  - CSS (all plan forms, not only `.settings`): `.field` label text 13px `--muted`, gap 6px; `.field input, .field select, .field textarea` width 100%, padding 0 12px (textarea 12px), border 1px `--border`, radius 10px, background `--surface`, colour `--fg`; focus ring uses `--accent`. Remove the now-duplicate `.settings .field input/select` rule if equivalent.
  - `.seg`: flex, border 1px `--border`, radius 10px, overflow hidden; buttons flex 1, border 0, min-height 44px, background `--surface`, colour `--muted`; `[aria-checked=true]` background `--accent`, colour `--surface` (check AA); focus-visible outline.
  - `button.big` (rule exists, styles.css ~531): width 100%, min-height 52px, font-size 17px, weight 600, radius 12px, margin-top 12px.
- [ ] **Step 4: Run tests + gates.**
- [ ] **Step 5: Commit** — `feat(ui): biểu mẫu theo v1 (ô nhập, công tắc hai nửa, nút Lưu rộng)`.

### Task 2: "← Quay lại" back bar and tidy cycle detail

**Files:**
- Create: `src/plan/ui/BackBar.tsx`
- Modify: `cycle/CycleScreen.tsx`, `cycle/GoalScreen.tsx`, `cycle/TacticScreen.tsx`, `life/LongGoalScreen.tsx`, `diary/DiaryEntryScreen.tsx`, `PlanDayScreen.tsx`, `DayReviewScreen.tsx`, `week/WeekReviewScreen.tsx`, the cycle review screen, `styles.css`, i18n
- Test: `tests/plan/ui/back-bar.test.tsx`, updates to the screens' tests

**Interfaces:**
- Produces: `BackBar(props: { title: string; parent: string }): JSX.Element` — `div.backbar` (sticky top, background `--bg`) with `button` "← Quay lại" (`plan.back` "← Quay lại" / "← Back") and `h1` = `title` (ellipsis). Click: if the app navigated inside itself before (track with a module-level counter incremented by the router on each in-app `navigate`, or `history.state` marker — pick one and document it), call `history.back()`; otherwise `navigate(parent)`.
- Parents: goal → `/plan/cycle/<cycleId>`; tactic → `/plan/goal/<goalId>`; cycle → `/plan/cycles`; cycle review → `/plan/cycle/<id>`; long goal → `/plan/life`; diary entry → `/plan/diary`; day plan / day review → `/plan/today`; week review → `/plan/week/<cycleId>/<n>`.

- [ ] **Step 1: Write the failing tests**
  - `back-bar.test.tsx`: renders heading `title` and button "← Quay lại"; with no prior in-app navigation, click navigates to `parent` (Review Focus 1); after an in-app navigate, click calls `history.back` (spy).
  - Each listed screen shows the BackBar with its own title as the only `h1` and the right parent (one test per screen, can be table-driven).
  - CycleScreen (editable cycle): top shows status line, vision text and thresholds read-only, and a button "Sửa chu kỳ" (`plan.cycle.edit`, en "Edit cycle", `aria-expanded`); the CycleForm + StartChange appear only after clicking it, and saving collapses it again. Closed cycle: no edit button, values shown (Review Focus 5).
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement** — replace each screen's own `h1` with `BackBar`; remove now-redundant "Về Cuộc sống" / "Về danh sách" links only where the BackBar does the same job (keep not-found screens' links). CSS `.backbar`: flex, gap 10px, align center, position sticky, top 0, z-index 1, padding 6px 0, margin 4px 0 12px; its h1 17–18px, ellipsis.
- [ ] **Step 4: Run tests + gates** (update e2e selectors that relied on old headings/links).
- [ ] **Step 5: Commit** — `feat(ui): thanh ← Quay lại như v1, gọn đầu trang chu kỳ`.

### Task 3: Icon buttons

**Files:**
- Modify: `src/plan/ui/common.tsx` (`IconButton`, `ConfirmButton` icon option), `week/Blocks.tsx`, `week/WeekTaskItem.tsx`, `life/Areas.tsx`, `life/Milestones.tsx`, `PlanDayScreen.tsx`, `cycle/CycleScreen.tsx`, `cycle/GoalScreen.tsx`, `styles.css`
- Test: `tests/plan/ui/icon-button.test.tsx`, updates to existing tests

**Interfaces:**
- Produces: `IconButton(props: { icon: string; label: string; onClick: () => void; tone?: 'plain' | 'danger' | 'accent'; pressed?: boolean; disabled?: boolean }): JSX.Element` — `button.ib` with `aria-label=label`, `title=label`, the glyph in `span[aria-hidden=true]`.
- Produces: `ConfirmButton` gains optional `icon?: string`; when set, its first button renders as an `IconButton` (same label as accessible name); the confirm row is unchanged (text buttons).

Rules (ruling for this round): row-level **edit** and **delete** actions in lists become icon-only — ✏️ for "Sửa" (Blocks rows, WeekTaskItem, PlanDayScreen rows, Areas, Milestones) and 🗑 for "Xóa" (same rows); "Sửa bước" toggle becomes ☑ with `aria-pressed`. **Add** buttons keep their text with a ＋ prefix (`＋ Thêm khối`, `＋ Thêm mục tiêu`, `＋ Thêm nhiệm vụ`, `＋ Thêm việc`, life adds) — prefix lives in the template, the accessible name stays the text without the glyph (glyph in `aria-hidden` span). Page-level destructive actions (Xóa chu kỳ, Xóa mục tiêu, Xóa nhiệm vụ cascade, TaskSheet Xóa) keep text.

- [ ] **Step 1: Write the failing tests**
  - `icon-button.test.tsx`: accessible name = label; glyph is `aria-hidden`; `title` = label; `pressed` sets `aria-pressed`; `tone='danger'` adds class `danger`.
  - Blocks/WeekTaskItem/Areas/Milestones/PlanDay: the row's "Sửa"/"Xóa" are found by role+name exactly as before, have class `ib`, and visible text is the glyph only; ConfirmButton with icon still shows the text confirm row.
  - Add buttons: accessible name unchanged ("Thêm khối"), visible text starts with "＋".
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement** — CSS `.ib`: min-width 48px, min-height 44px, padding 8px 12px, font-size 20px, line-height 1, inline-flex centered; `.ib.danger` border/text `--danger`; `.ib[aria-pressed=true]` accent background. Row layouts keep icons on one line at 360 px.
- [ ] **Step 4: Run tests + gates** (NFR-USE-03 44 px e2e must pass without exceptions).
- [ ] **Step 5: Commit** — `feat(ui): nút biểu tượng ✏️ 🗑 ☑ ＋ có nhãn như v1`.

### Task 4: ⓘ explanations

**Files:**
- Create: `src/plan/ui/InfoTip.tsx`
- Modify: `ScoreBar.tsx`, `cycle/CycleScreen.tsx`, `cycle/CycleForm.tsx`, `life/Areas.tsx` (or the life screen heading), `TaskSheet.tsx`, `styles.css`, i18n
- Test: `tests/plan/ui/info-tip.test.tsx`, updates

**Interfaces:**
- Produces: `InfoTip(props: { title: string; text: string }): JSX.Element` — `button.tipi` "ⓘ" (`aria-label` = `plan.info.open` "Giải thích: {title}" / "Explain: {title}", min 44×44 hit area, glyph 16px muted). Opens `div.sheet-backdrop > div.sheet[role=dialog][aria-modal=true][aria-labelledby]` with `h2` title, text paragraphs (split on blank line) and button "Đã hiểu" (`plan.info.ok`, en "Got it"). Esc or "Đã hiểu" closes; focus moves to "Đã hiểu" on open and back to the ⓘ on close.

Placements and text (vi / en):
1. **ScoreBar**, after each group's label — title "Cách tính điểm" / "How the score works"; text vi: "Điểm nhóm {group} = số việc ngày được đánh giá đúng 100% chia cho số việc ngày đã lên kế hoạch.\n\nChỉ đánh giá 100% mới tính là xong. 25%, 50%, 75% chưa tính.\n\nNgưỡng đạt của nhóm là {threshold}%." en: "The {group} score = day tasks rated exactly 100% divided by day tasks planned.\n\nOnly 100% counts as done. 25%, 50% and 75% don't count yet.\n\nThe group's pass mark is {threshold}%." (On Today, where ScoreBar has no threshold, omit the last paragraph.)
2. **Cycle "Điểm 12 tuần" h2** — title "Điểm 12 tuần" / "12-week score"; text vi: "Mỗi tuần một ô. Tuần đã qua có nền xanh lá khi mọi nhóm đạt ngưỡng, nền hồng khi có nhóm chưa đạt. Tuần đang chạy chỉ có viền.\n\nTuần 13 là tuần tổng kết, không tính điểm." en: "One cell per week. A finished week is green when every group reached its pass mark, pink when a group missed. The current week only has an outline.\n\nWeek 13 is the review week and isn't scored."
3. **CycleForm start date label (create)** — title "Chu kỳ 12 tuần" / "12-week cycle"; text vi: "Một chu kỳ gồm 12 tuần làm việc và tuần 13 để tổng kết. Nên bắt đầu vào Thứ Hai." en: "A cycle has 12 working weeks plus week 13 for review. Start on a Monday."
4. **"Kết thúc chu kỳ" button row** — title "Kết thúc chu kỳ" / "End cycle"; text vi: "Tổng kết xong thì kết thúc chu kỳ. Chu kỳ cũ chuyển sang chỉ xem; bạn có thể mở lại." en: "End the cycle once you've reviewed it. The old cycle becomes read-only; you can reopen it."
5. **Life areas heading** — title "Lĩnh vực cuộc sống" / "Life areas"; text = v1 life.js:16 text: "Chia cuộc sống thành vài lĩnh vực (Sức khỏe, Gia đình, Nghề nghiệp, Tài chính…). Mỗi mục tiêu 12 tuần sẽ gắn với một lĩnh vực." en: "Split your life into a few areas (Health, Family, Career, Money…). Each 12-week goal links to one area."
6. **TaskSheet rating** — title "Đánh giá" / "Rating"; text vi: "Chỉ 100% mới tính là hoàn thành và được cộng vào điểm." en: "Only 100% counts as done and adds to the score."

- [ ] **Step 1: Write the failing tests**
  - `info-tip.test.tsx`: ⓘ has accessible name "Giải thích: Cách tính điểm"; click opens dialog with title and two paragraphs; focus on "Đã hiểu"; Esc closes and focus returns to ⓘ; "Đã hiểu" closes (Review Focus 4).
  - Each placement renders its ⓘ (one test per placement; ScoreBar text interpolates group name and threshold).
- [ ] **Step 2: Run, verify they fail.**
- [ ] **Step 3: Implement** — reuse `.sheet` styles; add `.tipi` CSS (transparent, border 0, colour `--muted`, min 44×44, inline-flex). InfoTip inside a heading must not change the heading's accessible name used by existing tests — place it next to the heading text inside a wrapper, not inside `h2`, if tests query headings by exact name.
- [ ] **Step 4: Run tests + gates.**
- [ ] **Step 5: Commit** — `feat(ui): ghi chú ⓘ giải thích như v1`.

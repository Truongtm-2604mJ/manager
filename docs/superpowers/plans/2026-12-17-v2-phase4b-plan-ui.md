# Phase 4b: Plan UI, Week, Cycle, Life and Diary — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended, with the models in the Subagent section) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the Week, Cycle, Life and Diary tabs and chain navigation to the Plan module, so the whole 12-week loop works on screen.

**Architecture:** Same as 4a. Screens live in `src/plan/ui/<area>/`, read and write only through `src/plan/service/*`, and re-render through `usePlan().version`. Routes are added to `src/core/ui/router.ts`, and `PlanApp` maps routes to screens. Shared UI pieces (confirm button, notice, `useRun`) are reused from `src/plan/ui/settings/common.tsx`. Move them to `src/plan/ui/common.tsx` in Task 2.

**Tech Stack:** Preact 11 + Signals, TypeScript 6, Vitest + Testing Library, Playwright (e2e). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-17-phase4b-plan-ui-design.md`. Carry-over rules: `docs/superpowers/specs/2026-12-17-phase4a-plan-ui-design.md`. Requirements: `docs/requirements.md` 5.1–5.5, 5.7–5.9, 5.11.

## Subagent

- Implementer and per-task reviewer for every task: `sonnet`. Read-only searches: `haiku`. One subagent at a time.
- End-of-phase review: main model (`opus`).

## Global Constraints

- All 4a global constraints still hold:
  - layering;
  - `errorText` in a `role="alert"` region for every rejected call;
  - confirm before destructive actions;
  - touch targets ≥ 44 px at 360 px;
  - AA contrast in light and dark using the theme variables in `src/styles.css`, never hard-coded colours;
  - vi and en text for every new key;
  - test names with requirement ids;
  - Vietnamese commit messages ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build`, plus `npm run test:e2e` in Task 12.
- Routes (exact): `#/plan/week`, `#/plan/week/<cycleId>/<week>`, `#/plan/week/<cycleId>/<week>/review`, `#/plan/cycles`, `#/plan/cycle/<id>`, `#/plan/cycle/<id>/review`, `#/plan/goal/<id>`, `#/plan/tactic/<id>`, `#/plan/life`, `#/plan/longgoal/<id>`, `#/plan/diary`, `#/plan/diary/<ymd>`. `<week>` is 1–12.
- Bottom bar, in this order: Hôm nay · Tuần · Chu kỳ · Cuộc sống · Nhật ký · Cài đặt.
- Cascade deletes show `countDescendants` counts in the confirm step and offer "Hoàn tác" (`restoreCascade`) right after.
- Sample records:
  - Ids keep the `demo-` prefix.
  - Records keyed by date or by `<cycleId>:<week>` (diary, dayReviews, weekReviews) that sample data creates carry a field `demo: true`. Sheet tables ignore unknown fields, and sample data never syncs anyway.
  - `hasSampleData` and `clearSampleData` also cover these records, and never touch the user's own records.
- The controller does the hand-off after each screen task (dev server, screenshots, link). Implementers do not.

## Review Focus

1. **Several cycles running in the same week.**
   - The Week screen lists both cycles' week tasks, each labelled with its cycle, and the score is per cycle.
   - Planning the week only creates week tasks for the cycle the user picked.
   - Owner: Task 3, test `FR-CYC-05 hai chu kỳ chạy song song: Tuần gộp việc, ghi rõ chu kỳ, điểm riêng`.
2. **Deleting a parent, then undoing.**
   - Deleting a goal trashes its tactics, week tasks and day tasks.
   - Undo restores exactly those.
   - Today and the Week screen update without a reload.
   - Owner: Task 8, test `FR-GOAL-05 xóa mục tiêu báo số con, Hoàn tác khôi phục đúng các con`.
3. **A closed cycle is read-only.**
   - Every edit control on its detail, goal and tactic screens is disabled or hidden.
   - Reopen works.
   - Owner: Task 7, test `FR-CYC-06 chu kỳ đã kết thúc chỉ xem; mở lại thì sửa được`.
4. **Diary limits and accents.**
   - A title of 121 characters or a body of 10 001 characters shows the message before saving and keeps the text.
   - Searching `nhat ky` finds `Nhật ký`.
   - Owner: Task 11, tests `FR-DIARY-01 vượt giới hạn báo trước khi lưu, không mất chữ` and `FR-DIARY-02 tìm không phân biệt hoa thường và dấu`.
5. **Clearing sample data after using the new screens.**
   - The user wrote a diary entry and a week review on sample data, and also created their own diary entry for another date.
   - Clearing removes every sample record and keeps the user's own entry.
   - Owner: Task 1, test `4a-mẫu clearSampleData xóa cả bản ghi theo ngày có demo, giữ bản ghi của người dùng`.

---

### Task 1: Thin services and wider sample data

**Files:** Modify `src/plan/service/week.ts` (`deleteWeekTask`), `src/plan/service/block.ts` (`deleteBlock`), `src/plan/service/sample.ts`. Test: `tests/plan/service/week-ui.test.ts`, extend `tests/plan/service/sample.test.ts`.

**Interfaces:**

- Produces:
  - `deleteWeekTask(ctx, id): Promise<Record<string, number>>`, which is `trashCascade(ctx, 'weekTasks', id)`.
  - `deleteBlock(ctx, id): Promise<void>` (trash).
  - `loadSampleData` additions as in design 5.7: visions, suggested milestones, an area per group, two long goals linked to sample goals, one unlinked goal, steps on week tasks, two blocks this week, a week review for last week (`demo: true`) and two diary entries (`demo: true`).
  - `hasSampleData` and `clearSampleData` cover `demo: true` records.

- [ ] Step 1: Failing tests:
  - `FR-WEEK-02 xóa việc tuần đưa việc ngày con vào thùng rác, khôi phục được`
  - `FR-WEEK-04 xóa khối thời gian`
  - `4a-mẫu nạp mẫu có tầm nhìn, mốc, lĩnh vực, mục tiêu dài hạn, khối, tổng kết tuần, nhật ký`
  - `4a-mẫu clearSampleData xóa cả bản ghi theo ngày có demo, giữ bản ghi của người dùng` (Review Focus 5)
- [ ] Step 2: Run them, confirm they fail. Step 3: Implement. Step 4: Run the gates and confirm they pass.
- [ ] Step 5: Commit `feat(plan): xóa việc tuần và khối thời gian; dữ liệu mẫu cho Tuần, Chu kỳ, Cuộc sống, Nhật ký`.

### Task 2: Navigation, six tabs and chain links

**Files:**

- Modify: `src/core/ui/router.ts`, `src/plan/ui/PlanApp.tsx`, `src/plan/ui/TaskSheet.tsx`, `src/styles.css`, and the i18n files.
- Create: `src/plan/ui/ChainNav.tsx`.
- Move: `src/plan/ui/settings/common.tsx` to `src/plan/ui/common.tsx`, updating imports.
- Tests: `tests/core/ui/router.test.ts`, `tests/plan/ui/chain.test.tsx`.

**Interfaces:**

- `ChainNav(props: { table: 'dayTasks' | 'weekTasks' | 'tactics' | 'goals' | 'longGoals'; id: string })` renders the parent breadcrumb as links (long goal › goal › tactic › week task) and the direct children as links.
- A week task link goes to `#/plan/week/<cycleId>/<week>`. A day task link opens Today, or the plan screen for that date.
- `PlanApp` renders a placeholder `<h1>` for each new route until its task lands.

- [ ] Step 1: Failing tests:
  - `FR-NAV-01 từ việc ngày đi lên tới mục tiêu dài hạn, mỗi cấp một chạm`
  - `FR-NAV-01 đi xuống các mục con`
  - `4b-định tuyến nhận mọi đường mới, tuần ngoài 1–12 về Hôm nay`
  - `NFR-USE-03 thanh dưới sáu mục, mỗi mục ≥ 44 px` (structural)
- [ ] Steps 2–4: red, then implement, then gates green.
- [ ] Step 5: Commit `feat(plan): sáu thẻ, đường dẫn mới, đi lên xuống chuỗi mục tiêu`.

### Task 3: Week screen, list view and week tasks

**Files:** Create `src/plan/ui/week/WeekScreen.tsx`, `src/plan/ui/week/WeekTaskItem.tsx`, `src/plan/ui/week/use-week.ts`. Modify `PlanApp.tsx` and the i18n files. Test: `tests/plan/ui/week.test.tsx`.

**Interfaces:**

- `useWeekRef(route): { cycles: Cycle[]; cycleId: string; week: number }`. `#/plan/week` resolves to the first running cycle and its current week. With no running cycle, the screen explains this and links to Chu kỳ.
- The screen shows:
  - previous and next week;
  - the cycle selector when several cycles run;
  - the week score per group with pass / not yet (`weekScore`);
  - the "Danh sách" view, by day, of day tasks (from `dayAgenda` per date) and week tasks with steps (`parseSteps`, `toggleStep`, add, edit and remove steps through `saveWeekTasks`);
  - edit and delete for each week task (`deleteWeekTask` with counts and undo).

- [ ] Step 1: Failing tests:
  - `FR-WEEK-05 danh sách theo ngày có việc ngày và việc tuần; điểm tuần theo nhóm có đạt / chưa đạt`
  - `FR-WEEK-03 đánh dấu bước xong, thêm và xóa bước`
  - `FR-CYC-05 hai chu kỳ chạy song song: Tuần gộp việc, ghi rõ chu kỳ, điểm riêng` (Review Focus 1)
  - `FR-WEEK-02 xóa việc tuần báo số việc ngày và hoàn tác được`
- [ ] Steps 2–4. Step 5: Commit `feat(plan): màn hình Tuần, danh sách theo ngày và việc tuần`.

### Task 4: Plan the week

**Files:** Create `src/plan/ui/week/PlanWeek.tsx`. Modify `WeekScreen.tsx` and the i18n files. Test: `tests/plan/ui/plan-week.test.tsx`.

**Interfaces:**

- "Lên kế hoạch tuần" opens a panel on the Week screen. It lists `suggestWeek(ctx, cycleId, week)` drafts as rows, all kept by default. Each row can be dropped, or edited for name, days, time and priority.
- One "Lưu" calls `saveWeekTasks`. A double tap is guarded with a ref, as in 4a's plan-day screen.
- "Thêm tay" requires a tactic of that cycle.

- [ ] Step 1: Failing tests:
  - `FR-WEEK-01 đề xuất giữ, bỏ, sửa từng việc trước khi lưu`
  - `FR-WEEK-01 bấm Lưu hai lần không tạo việc trùng`
  - `FR-WEEK-02 thêm tay bắt buộc chọn nhiệm vụ 12 tuần`
  - `FR-TACT-02 nhiệm vụ tạm dừng không có trong đề xuất`
- [ ] Steps 2–4. Step 5: Commit `feat(plan): lên kế hoạch tuần từ đề xuất và thêm tay`.

### Task 5: Time blocks and calendar view

**Files:** Create `src/plan/ui/week/Blocks.tsx`, `src/plan/ui/week/WeekCalendar.tsx`. Modify `WeekScreen.tsx`, `styles.css` and the i18n files. Test: `tests/plan/ui/week-calendar.test.tsx`.

**Interfaces:**

- **Blocks:** list and form fields are name, colour (`BLOCK_PRESETS` and the `BlockColor` set, mapped to theme-safe CSS variables for light and dark), days, start–end and note. "Sao chép tuần trước" calls `copyBlocksFromPreviousWeek`. Delete uses `deleteBlock`.
- **"Lịch" view:**
  - hour grid with 1 hour = 48 px, scrolled to the first work hour on open;
  - blocks drawn as tinted bands, day tasks as boxes positioned by start and end;
  - viewport ≤ 480 px: one day with previous / next day buttons; wider: seven columns.

- [ ] Step 1: Failing tests:
  - `FR-WEEK-04 tạo khối có màu, ngày, giờ; sao chép khối tuần trước`
  - `FR-WEEK-05 lịch theo giờ đặt việc ngày và khối đúng giờ` (assert the computed `top` and `height` styles)
  - `FR-WEEK-05 màn hẹp hiện một ngày, có nút ngày trước / sau` (mock `matchMedia`)
- [ ] Steps 2–4. Step 5: Commit `feat(plan): khối thời gian và lịch tuần theo giờ`.

### Task 6: Week review

**Files:** Create `src/plan/ui/week/WeekReviewScreen.tsx`. Modify `PlanApp.tsx`, `WeekScreen.tsx` (link) and the i18n files. Test: `tests/plan/ui/week-review.test.tsx`.

**Interfaces:**

- `#/plan/week/<cycleId>/<week>/review` shows the score per group with pass / not yet, and the fields good, obstacles, adjust and commit. Each field saves on blur (`saveWeekReview`). "Hoàn tất" saves pending text, calls `completeWeekReview`, then navigates to `#/plan/week/<cycleId>/<week+1>` with the plan-week panel open. After week 12 it goes to the cycle screen instead.

- [ ] Step 1: Failing tests:
  - `FR-REV-03 tổng kết tuần lưu bốn ô và điểm tuần có kết luận`
  - `FR-REV-03 hoàn tất dẫn sang lập kế hoạch tuần sau`
  - `FR-REV-03 tuần 12 hoàn tất dẫn về chu kỳ`
- [ ] Steps 2–4. Step 5: Commit `feat(plan): tổng kết tuần`.

### Task 7: Cycles list, cycle detail and score table

**Files:** Create `src/plan/ui/cycle/CyclesScreen.tsx`, `src/plan/ui/cycle/CycleScreen.tsx`, `src/plan/ui/cycle/ScoreTable.tsx`, `src/plan/ui/cycle/CycleForm.tsx`. Modify `PlanApp.tsx`, `styles.css` and the i18n files. Test: `tests/plan/ui/cycle.test.tsx`.

**Interfaces:**

- **List:** cycles grouped by `cycleStatus` with the labels Đang chạy, Chờ tổng kết, Sắp tới and Đã kết thúc.
- **Create:**
  - name and start, prefilled with `suggestStart`;
  - when `alignStart(...).aligned === false`, ask "Giữ ngày này" or "Lùi về đầu tuần";
  - `createCycle`.
- **Detail:**
  - edit name, vision and thresholds (`updateCycle`);
  - change the start date: preview the count from `previewStartChange`, confirm, then `updateCycle`;
  - close (`closeCycle`) and reopen (`reopenCycle`);
  - delete with a two-step confirm and counts (`deleteCycle`), then undo;
  - goals per group, as links;
  - the score table, and the review link when `cycleReviewAvailable`.
- **Score table:** 12 rows from `weekTable`. Each group cell has a capacity bar (`value` %), a tick at `threshold`, and the text "Đạt" / "Chưa đạt" / "—".

- [ ] Step 1: Failing tests:
  - `FR-CYC-01 tạo chu kỳ với ngày gợi ý, sửa được`
  - `FR-CYC-02 ngày không phải đầu tuần thì hỏi giữ hay lùi`
  - `FR-CYC-03 đổi ngày bắt đầu báo số việc ngày bị ảnh hưởng và hỏi`
  - `FR-CYC-04 xóa hai bước, hiện số mục, hoàn tác được`
  - `FR-CYC-06 chu kỳ đã kết thúc chỉ xem; mở lại thì sửa được` (Review Focus 3)
  - `FR-STAT-02 bảng 12 tuần có thanh và vạch ngưỡng, đạt / chưa đạt bằng chữ`
- [ ] Steps 2–4. Step 5: Commit `feat(plan): danh sách chu kỳ, chi tiết chu kỳ, bảng điểm 12 tuần`.

### Task 8: Goals and tactics

**Files:** Create `src/plan/ui/cycle/GoalScreen.tsx`, `src/plan/ui/cycle/GoalForm.tsx`, `src/plan/ui/cycle/TacticScreen.tsx`, `src/plan/ui/cycle/TacticForm.tsx`. Modify `CycleScreen.tsx` (add goal), `PlanApp.tsx` and the i18n files. Test: `tests/plan/ui/goal-tactic.test.tsx`.

**Interfaces:**

- **Goal form:** all FR-GOAL-01 fields, saved with `saveGoal`. The long-goal parent is optional and the list shows only that group. When the group already has 3 goals, a note appears (FR-GOAL-02) and saving is still allowed.
- **Goal screen:**
  - progress bar from `goalProgress`, with `—` when null;
  - update the current value (`setGoalCurrent`) and the achieved flag (`setGoalAchieved`);
  - relink the parent (`relinkGoal`), including in a closed cycle (FR-GOAL-06);
  - delete with counts (`deleteGoal`), then undo;
  - its tactics, as links;
  - `ChainNav`.
- **Tactic form and screen:** FR-TACT-01 fields with `saveTactic`. Pause and resume with `setTacticActive`. Delete with counts (`deleteTactic`), then undo. `ChainNav`.
- Edit controls are hidden when the cycle is closed, except relinking the parent.

- [ ] Step 1: Failing tests:
  - `FR-GOAL-01 tạo mục tiêu không cha vẫn lưu, hiện nhãn Chưa gắn; cha phải cùng nhóm`
  - `FR-GOAL-02 nhóm đã có 3 mục tiêu thì nhắc, vẫn tạo được`
  - `FR-GOAL-03 cập nhật giá trị hiện tại, tiến độ giới hạn 0–100%`
  - `FR-GOAL-06 gắn lại cha cả khi chu kỳ đã kết thúc`
  - `FR-GOAL-05 xóa mục tiêu báo số con, Hoàn tác khôi phục đúng các con` (Review Focus 2)
  - `FR-TACT-01 tạo nhiệm vụ kế thừa nhóm, ưu tiên mặc định từ cha`
  - `FR-TACT-02 tạm dừng và tiếp tục`
- [ ] Steps 2–4. Step 5: Commit `feat(plan): mục tiêu 12 tuần và nhiệm vụ 12 tuần`.

### Task 9: Cycle review

**Files:** Create `src/plan/ui/cycle/CycleReviewScreen.tsx`. Modify `PlanApp.tsx` and the i18n files. Test: `tests/plan/ui/cycle-review.test.tsx`.

**Interfaces:**

- `#/plan/cycle/<id>/review` shows `cycleReviewView`: average and weeks passed per group, and each goal's result.
- The lessons and carry-over fields save on blur (`saveCycleReview`).
- "Hoàn tất" calls `completeCycleReview`. It shows that the cycle is now ended and offers "Tạo chu kỳ mới", which opens create with the suggested start.
- Before the last day of week 12, the route shows "chưa đến lúc tổng kết" with the date.

- [ ] Step 1: Failing tests:
  - `FR-REV-04 từ ngày cuối tuần 12 mới mời tổng kết`
  - `FR-REV-04 hoàn tất thì chu kỳ Đã kết thúc và gợi ý tạo chu kỳ mới`
- [ ] Steps 2–4. Step 5: Commit `feat(plan): tổng kết chu kỳ`.

### Task 10: Life

**Files:** Create `src/plan/ui/life/LifeScreen.tsx`, `src/plan/ui/life/Milestones.tsx`, `src/plan/ui/life/Areas.tsx`, `src/plan/ui/life/LongGoalScreen.tsx`, `src/plan/ui/life/GoalTree.tsx`. Modify `PlanApp.tsx` and the i18n files. Test: `tests/plan/ui/life.test.tsx`.

**Interfaces:**

- **Visions:** one per group (`setVision`).
- **Milestones:**
  - add, rename, reorder with up / down buttons (`reorderMilestones`), delete;
  - "Dùng mốc gợi ý" (`seedMilestones`) when there are none;
  - deleting a milestone in use shows the service error message with its count.
- **Areas:** per group (`addArea`, `renameArea`, `deleteArea`).
- **Long goal screen:**
  - form with all FR-LIFE-04 fields (`saveLongGoal`);
  - delete (`deleteLongGoal`) with the note that children are kept but unlinked;
  - its child long goals and its 12-week goals with progress;
  - `ChainNav`.
- **Tree:** `goalTree(ctx, group)` by group and then milestone, plus a "Chưa gắn mục tiêu dài hạn" section (`unlinkedGoals`).

- [ ] Step 1: Failing tests:
  - `FR-LIFE-01 tầm nhìn mỗi nhóm còn sau khi mở lại`
  - `FR-LIFE-02 mốc gợi ý khi chưa có; đổi tên, sắp xếp; xóa mốc đang dùng bị từ chối kèm số mục tiêu`
  - `FR-LIFE-03 xóa lĩnh vực, mục tiêu chỉ mất nhãn`
  - `FR-LIFE-04 tạo mục tiêu dài hạn có cha ở mốc dài hơn; xóa thì báo con được giữ`
  - `FR-LIFE-05 cây theo nhóm và mốc có mục tiêu 12 tuần qua các chu kỳ; mục Chưa gắn`
- [ ] Steps 2–4. Step 5: Commit `feat(plan): màn hình Cuộc sống: tầm nhìn, mốc, lĩnh vực, mục tiêu dài hạn, cây`.

### Task 11: Diary

**Files:** Create `src/plan/ui/diary/DiaryScreen.tsx`, `src/plan/ui/diary/DiaryEntryScreen.tsx`. Modify `PlanApp.tsx`, `src/plan/ui/DayReviewScreen.tsx` (shortcut) and the i18n files. Test: `tests/plan/ui/diary.test.tsx`.

**Interfaces:**

- **Month list:** `diaryByMonth`, with previous / next month and a search box (`searchDiary`). Entries deleted in the last 30 days are listed with "Khôi phục" (`restoreDiary`).
- **Entry screen:**
  - title and body with live counters `n/120` and `n/10000`;
  - over the limit: the message shows and Lưu is disabled, and the text stays;
  - saving calls `saveDiary`;
  - delete calls `deleteDiary`, then shows "Hoàn tác".
- The day review gets "Viết nhật ký", which opens `#/plan/diary/<date>`.

- [ ] Step 1: Failing tests:
  - `FR-DIARY-01 viết cho ngày đã qua`
  - `FR-DIARY-01 vượt giới hạn báo trước khi lưu, không mất chữ` (Review Focus 4)
  - `FR-DIARY-02 tìm không phân biệt hoa thường và dấu` (Review Focus 4)
  - `FR-DIARY-02 duyệt theo tháng`
  - `FR-DIARY-03 xóa rồi khôi phục`
  - `FR-REV-02 tổng kết ngày có lối tắt viết nhật ký`
- [ ] Steps 2–4. Step 5: Commit `feat(plan): nhật ký`.

### Task 12: Browser tests for 4b

**Files:** Modify `e2e/flows.spec.ts`.

- [ ] Step 1: Add these flows, run in Chromium and Firefox at 360×740:
  - `FR-WEEK-01 lên kế hoạch tuần từ đề xuất`
  - `FR-REV-03 tổng kết tuần dẫn sang kế hoạch tuần sau`
  - `FR-CYC-01 tạo chu kỳ, một mục tiêu, một nhiệm vụ`
  - `FR-DIARY-02 viết rồi tìm nhật ký không dấu`
  - `FR-NAV-01 từ việc ngày đi lên mục tiêu dài hạn`
- [ ] Step 2: Extend the 44 px and contrast audits to `#/plan/week`, the calendar view, `#/plan/cycles`, a cycle, a goal, `#/plan/life` and `#/plan/diary`. Each route waits for its own heading and asserts a minimum count of measured elements.
- [ ] Step 3: Run `npm run build && npm run test:e2e` plus all the gates. Fix any app bug in the screen that owns it, with a component test.
- [ ] Step 4: Commit `test(e2e): luồng Tuần, Chu kỳ, Cuộc sống, Nhật ký`.

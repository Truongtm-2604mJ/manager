# Phase 3: nghiệp vụ Kế hoạch — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement every Must-level Kế hoạch requirement (and the cheap Should-level ones) as pure, tested services over the record store, plus the core sync fixes deferred from phase 2. There is no UI in this phase.

**Architecture:**
- Services live in `src/plan/service/*.ts`. They are plain functions over a `PlanCtx` (`{ store, now, settings }`).
- They return data or throw `AppError` with a `plan.*` code; the UI translates codes in phase 4.
- Any change touching more than one record goes through one `store.batch`, so it is atomic.
- Dates are `Ymd` strings and times are `Hm` strings. Nothing depends on the device time zone.
- Ancestors (`cycleId`, `group` of a tactic or task) are computed through a small index, never stored.

**Tech Stack:** TypeScript 6 strict, Vitest 5, fake-indexeddb, existing `src/core` (record store, util/date, util/time, sync engine).

**Spec:** `docs/superpowers/specs/2026-12-12-manager-v2-design.md` (5.3, 5.4, 5.10, 6, 8) and `docs/requirements.md` (sections 5.1–5.9, 5.13, 8). Phase 2 leftovers: `docs/superpowers/notes/2026-12-13-phase2-viec-de-lai.md`.

## Global Constraints

- Layering: `src/plan` imports only `src/core`; `src/core` imports no `plan`/`finance`/`app`. Services never import `ui`.
- Store names are those in `PLAN_STORES` (`src/plan/sheet/tables.ts`). Settings go in a new store `settings`, holding a single record with id `settings`. The store is in the backup but has no Sheet page.
- Groups are keyed `work` / `self`. Display names come from Settings, with defaults `Công việc` / `Bản thân` (FR-SET-02).
- Cycle length is exactly 12 weeks = 84 days. Week `w` (1–12) of a cycle covers `addDays(start, 7*(w-1))` … `+6`.
- Rating levels are only `0 | 25 | 50 | 75 | 100`. Only 100 counts as done (FR-REV-01).
- Score = done ÷ planned day tasks per group. With no planned tasks the score is `null` (shown as "không có"), never 0. A week passes when score ≥ threshold. Threshold = cycle `thresholdWork`/`thresholdSelf`, or the Settings default when that is `null` (FR-STAT-01, FR-SET-03).
- Default Settings:
  - `firstDay: 1` (Thứ Hai);
  - `workDays: [1,2,3,4,5]`;
  - `workHours: [{start:'08:00',end:'12:00'},{start:'13:30',end:'17:30'}]`;
  - `freeFrom: '19:00'`;
  - `slotMinutes: 30`;
  - `groupNames: {work:'Công việc', self:'Bản thân'}`;
  - `thresholds: {work:85, self:85}`;
  - `lang: 'vi'`, `theme: 'system'`, `fontScale: 1`;
  - reminders: `leadMinutes: 10`, `planTomorrow {on:true, at:'21:00'}`, `dayReview {on:true, at:'21:30'}`, `weekReview {on:true, day:7, at:'20:00'}`, `cycleReview {on:true, at:'20:00'}`, `groups {work:true, self:true}`.
  - These are the provisional answers to Q-D2/Q-04.
- Suggested milestones when none exist (Q-D1/Q-01, provisional): `1 năm`(1), `3 năm`(3), `5 năm`(5), `10 năm`(10), `Cả đời`(null), with `order` 1–5.
- Diary limits (FR-DIARY-01): title ≤ 120 chars, body ≤ 10 000 chars. Over the limit, throw `plan.diary.too_long` and never truncate.
- Trash keeps records for 30 days (`TRASH_DAYS`). Cascade delete puts children in the trash in the same batch, stamped with the parent's exact `deletedAt`. Restoring the parent restores exactly the children carrying that stamp.
- Error codes use the form `plan.<area>.<reason>`. A warning that the user may override is returned as data `{ warnings: string[] }`, never thrown.
- Test names start with the requirement id (`FR-CYC-04 …`). Use no real data in tests.
- Commit messages are in Vietnamese and end with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01ESGuqsxGcqhkxvXsSqkbCj`
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build && npm run build:gas`.

- Rhythm reminders and notification scheduling (FR-NOTI) belong to phase 4 together with the UI (spec 5.10, 6); phase 3 only holds their Settings defaults.

## Review Focus

1. **Week and day boundaries with `firstDay` ≠ Monday, and dates at month or year ends.** `weekOf`/`dateOfWeek` must agree in both directions for every day of the cycle. Owner: Task 2, test `FR-CYC-02 weekOf và dateOfWeek khớp nhau mọi ngày, kể cả firstDay=7 và qua năm mới`.
2. **Trash, restore, then trash again.**
   - Restoring a cycle brings back exactly the children trashed with it. A child that was trashed earlier on its own stays in the trash.
   - Restoring a child whose parent is still in the trash is refused with `plan.restore.parent_trashed`.
   - Owner: Task 2, test `FR-CYC-04 khôi phục chỉ đưa về con bị xóa cùng lần`.
3. **Divisions by zero and empty data.** These must return `null`, not `NaN` or 0:
   - goal progress with `target === start` or `null` values;
   - scores with no planned tasks;
   - cycle averages with no scored weeks.
   - Owner: Task 6, test `FR-STAT-01 không có việc → null, mục tiêu đích = đầu → null`.
4. **Data that arrives from the Sheet half-linked.** Examples: a day task whose week task is in the trash or missing, or a goal whose cycle is gone. Every service tolerates it without crashing, and `afterSync` puts the orphans of trashed parents into the trash. Owner: Task 2 (`afterSync`), test `FR-DATA-02 sau đồng bộ, con của cha đã xóa vào thùng rác; con mồ côi không làm lỗi dịch vụ`.
5. **Changing a cycle's start date with day tasks across several cycles.**
   - Only that cycle's day tasks move, all by the same offset.
   - Week tasks keep their week number.
   - Another cycle running in parallel is untouched.
   - Owner: Task 2, test `FR-CYC-03 đổi ngày bắt đầu chỉ dời việc của chu kỳ đó`.

---

### Task 1: Settings, plan store, context and index

**Files:**
- Create:
  - `src/plan/model/settings.ts`;
  - `src/plan/store.ts`;
  - `src/plan/service/context.ts`;
  - `src/plan/service/index.ts` (ancestor index);
  - `src/plan/service/steps.ts`.
- Modify: `src/core/errors.ts` — add an optional third constructor parameter `data?: Record<string, unknown>` (exposed as `readonly data?`); existing calls stay valid.
- Test: `tests/plan/service/settings.test.ts`, `tests/plan/service/index.test.ts`, `tests/plan/service/steps.test.ts`.

**Interfaces:**
- Produces:
  - `Settings` type and `DEFAULT_SETTINGS` (Global Constraints values); `type ReminderAt = { on: boolean; at: Hm }`.
  - `PLAN_DB_STORES = [...PLAN_STORES, 'settings']` and `PLAN_SCHEMA_VERSION = 1`.
  - `PLAN_BACKUP: SyncConfig['backup']` (`format: 'manager-plan'`, `app: 'plan'`).
  - `openPlanStore(adapter: StorageAdapter, opts?: { now?: () => Date }): Promise<RecordStore>`, which wraps `openRecordStore`.
  - `getSettings(store): Settings`: deep-merges the stored record over the defaults, so a missing key takes its default.
  - `saveSettings(store, patch: DeepPartial<Settings>): Promise<Settings>`: validates `thresholds` 0–100, `slotMinutes` ∈ {15, 30, 60}, `workHours` with start < end, and `leadMinutes` ∈ {0,5,10,15,30,60,120}. A bad value throws `plan.settings.invalid`.
  - `interface PlanCtx { store: RecordStore; now: () => Date }`, `today(ctx): Ymd` (via `todayYmd`), `settings(ctx): Settings`.
  - `planIndex(store): PlanIndex`, memoised per `store.gen()` and invalidated on `subscribe`. It holds `cycleOfGoal`, `goalOfTactic`, `tacticOfWeekTask`, `weekTaskOfDayTask`, and helpers `cycleIdOf(store: string, rec): string | null` and `groupOf(store: string, rec): Group | null`. A missing or trashed ancestor gives `null`, never a throw.
  - `parseSteps(lines: string[]): { text: string; done: boolean }[]`: accepts `[x]`, `[X]`, `[ ]`, and those without the trailing space.
  - `formatSteps(steps): string[]`: writes `[x] ` for done steps and plain text otherwise.

- [ ] Step 1: failing tests:
  - `FR-SET-01 cài đặt mặc định đúng giá trị`: assert every Global Constraints default;
  - `FR-SET-03 sửa một phần giữ phần còn lại`;
  - `FR-SET-01 giá trị sai bị từ chối` (threshold 101, slotMinutes 20, workHours 09:00–08:00);
  - `index: tactic → goal → cycle, nhóm theo goal; cha thiếu → null`;
  - `FR-WEEK-03 parseSteps nhận [x] [X] [ ] và thiếu dấu cách; formatSteps quay vòng`;
  - `DAT-05 openPlanStore có store settings, bản sao lưu gồm settings`.
- [ ] Step 2: run them and confirm they fail.
- [ ] Step 3: implement.
- [ ] Step 4: gates green.
- [ ] Step 5: commit `feat(plan): cài đặt, kho Kế hoạch, chỉ mục cha và bước nhỏ`.

### Task 2: Cycles, cascade trash/restore, afterSync

**Files:**
- Create: `src/plan/service/cascade.ts`, `src/plan/service/cycle.ts`.
- Test: `tests/plan/service/cycle.test.ts`, `tests/plan/service/cascade.test.ts`.

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `CHILDREN`: the parent → children map.
    - `cycles` → `goals` (cycleId), `blocks` (cycleId), `weekReviews` (cycleId), `cycleReviews` (cycleId);
    - `goals` → `tactics` (goalId);
    - `tactics` → `weekTasks` (tacticId);
    - `weekTasks` → `dayTasks` (weekTaskId).
  - `countDescendants(store, table, id): Record<string, number>`.
  - `trashCascade(ctx, table, id): Promise<Record<string, number>>`: one batch; every descendant gets the root's `deletedAt`.
  - `restoreCascade(ctx, table, id): Promise<void>`.
    - Restores the root plus the descendants whose `deletedAt` equals the root's.
    - A parent still in the trash throws `plan.restore.parent_trashed`.
  - `afterSync(ctx): Promise<number>`: trashes, via cascade stamps, every live record whose direct parent is in the trash. Returns the count.
  - `type CycleStatus = 'upcoming' | 'running' | 'review' | 'closed'`.
  - `cycleEnd(c): Ymd` (start + 83).
  - `cycleStatus(c, today, hasReview: boolean): CycleStatus`:
    - `closed` if `closedAt`;
    - `upcoming` if today < start;
    - `running` while today ≤ end;
    - `review` afterwards (FR-CYC-06).
  - `weekOf(c, date): number | null` (1–12, or null outside the cycle) and `dateOfWeek(c, week, weekday): Ymd`.
  - `suggestStart(ctx): Ymd`: the day after the latest cycle's end, or today when there is none (FR-CYC-01).
  - `alignStart(date, firstDay): { date: Ymd; aligned: boolean }` (FR-CYC-02).
  - `createCycle(ctx, input: { name; start; vision?; thresholdWork?; thresholdSelf? }): Promise<Cycle>`. The name must be unique (`plan.cycle.name_taken`). Nothing is copied from older cycles.
  - `updateCycle(ctx, id, patch)`. When `start` changes, it shifts that cycle's day tasks by the same day offset in one batch.
  - `previewStartChange(ctx, id, newStart): { dayTasks: number }`.
  - `closeCycle(ctx, id)` sets `closedAt`; `reopenCycle(ctx, id)` clears it.
  - `runningCycles(ctx, date): Cycle[]`: all cycles whose range contains the date, closed ones included (FR-CYC-05).
  - `deleteCycle(ctx, id)` = `trashCascade('cycles', id)`.

- [ ] Step 1: failing tests:
  - `FR-CYC-01 12 tuần, gợi ý ngày sau chu kỳ gần nhất, không chép gì`;
  - `FR-CYC-02 căn đầu tuần theo firstDay`;
  - Review Focus 1: `FR-CYC-02 weekOf và dateOfWeek khớp nhau mọi ngày, kể cả firstDay=7 và qua năm mới`;
  - `FR-CYC-03 đổi ngày bắt đầu báo số việc và dời đúng khoảng lệch`;
  - Review Focus 5: `FR-CYC-03 đổi ngày bắt đầu chỉ dời việc của chu kỳ đó`;
  - `FR-CYC-04 xóa chu kỳ đưa mọi con cháu vào thùng rác, đếm đúng`;
  - Review Focus 2: `FR-CYC-04 khôi phục chỉ đưa về con bị xóa cùng lần`;
  - `FR-CYC-05 hai chu kỳ trùng ngày đều chạy`;
  - `FR-CYC-06 bốn trạng thái và mở lại`;
  - Review Focus 4: `FR-DATA-02 sau đồng bộ, con của cha đã xóa vào thùng rác; con mồ côi không làm lỗi dịch vụ`.
- [ ] Steps 2–4: red → implement → gates green.
- [ ] Step 5: commit `feat(plan): chu kỳ, xóa và khôi phục dây chuyền, dọn con sau đồng bộ`.

### Task 3: Life — visions, milestones, areas, long goals, tree

**Files:**
- Create: `src/plan/service/life.ts`.
- Test: `tests/plan/service/life.test.ts`.

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces:
  - `setVision(ctx, group, text): Promise<Vision>`: one record per group (FR-LIFE-01).
  - `suggestedMilestones(): Omit<Milestone,'id'|'createdAt'|'updatedAt'>[]`, plus `seedMilestones(ctx)`, which adds them only when none exist.
  - `addMilestone`, `renameMilestone`, `reorderMilestones(ctx, ids: string[])` (rewrites `order` 1..n) and `deleteMilestone(ctx, id)`. Deleting a milestone that long goals use throws `plan.milestone.in_use` with `{ count }` in `AppError.data` (FR-LIFE-02).
  - `addArea`, `renameArea`, `deleteArea(ctx, id)`. Deleting an area clears `areaId` on long goals and goals in one batch, and deletes no goal (FR-LIFE-03).
  - `saveLongGoal(ctx, input)`. It enforces:
    - group and milestone are required;
    - the parent must be in the same group and on a strictly longer milestone (`null` years = longest), else `plan.longgoal.parent_shorter`;
    - no parent cycle (`plan.longgoal.cycle`);
    - the name is unique within the group.
  - `deleteLongGoal(ctx, id): { unlinkedChildren: number }`. It clears `parentId` on child long goals and `longGoalId` on goals, then trashes the goal (FR-LIFE-04).
  - `goalTree(ctx, group?): { group; milestone; longGoal; goals: Goal[]; children }[]` plus `unlinkedGoals(ctx): Goal[]` (FR-LIFE-05).

- [ ] Step 1: failing tests:
  - `FR-LIFE-01`;
  - `FR-LIFE-02 gợi ý khi chưa có mốc; không xóa mốc đang dùng, báo số mục tiêu`;
  - `FR-LIFE-03 xóa lĩnh vực chỉ gỡ nhãn`;
  - `FR-LIFE-04 cha phải ở mốc dài hơn; không vòng; xóa cha giữ con, mất liên kết`;
  - `FR-LIFE-05 cây có mục tiêu 12 tuần mọi chu kỳ và mục Chưa gắn`.
- [ ] Steps 2–4: red → implement → gates green.
- [ ] Step 5: commit `feat(plan): tầm nhìn, mốc, lĩnh vực, mục tiêu dài hạn và cây mục tiêu`.

### Task 4: 12-week goals and tactics

**Files:**
- Create: `src/plan/service/goal.ts`, `src/plan/service/tactic.ts`.
- Test: `tests/plan/service/goal.test.ts`, `tests/plan/service/tactic.test.ts`.

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  - `saveGoal(ctx, input): Promise<{ goal: Goal; warnings: string[] }>`. Rules:
    - the cycle is required;
    - with a `longGoalId`, the group must equal the long goal's group (`plan.goal.group_mismatch`) (FR-GOAL-01);
    - the name is unique within the cycle;
    - when the group already holds ≥ 3 goals in this cycle, return warning `plan.goal.too_many` but still save (FR-GOAL-02).
  - `goalProgress(g): number | null`: (current − start) ÷ (target − start), clamped to 0–1. Return `null` when any of the three is `null` or target === start (FR-GOAL-03).
  - `setGoalCurrent(ctx, id, value)` and `setGoalAchieved(ctx, id, bool)`.
  - `relinkGoal(ctx, id, longGoalId | null)`: allowed in closed cycles too (FR-GOAL-06).
  - `deleteGoal` = cascade (FR-GOAL-05).
  - `saveTactic(ctx, input): Promise<Tactic>`. Rules:
    - the goal is required;
    - `1 ≤ fromWeek ≤ toWeek ≤ 12` (`plan.tactic.weeks`);
    - `priority` defaults to `medium`;
    - the group is inherited (computed, not stored) (FR-TACT-01).
  - `setTacticActive(ctx, id, bool)` (FR-TACT-02).
  - `deleteTactic` = cascade (FR-TACT-03).

- [ ] Step 1: failing tests:
  - `FR-GOAL-01 cha tùy chọn; nhóm phải trùng nhóm cha`;
  - `FR-GOAL-02 mục tiêu thứ tư trong nhóm có cảnh báo nhưng vẫn lưu`;
  - `FR-GOAL-03 tiến độ và giới hạn 0–100%`;
  - `FR-GOAL-05 xóa kéo theo nhiệm vụ và việc ngày`;
  - `FR-GOAL-06 gắn lại cha cả khi chu kỳ đã kết thúc`;
  - `FR-TACT-01 ưu tiên mặc định Vừa, tuần 1–12`;
  - `FR-TACT-02 tạm dừng`;
  - `FR-TACT-03 xóa dây chuyền`.
- [ ] Steps 2–4: red → implement → gates green.
- [ ] Step 5: commit `feat(plan): mục tiêu 12 tuần và nhiệm vụ 12 tuần`.

### Task 5: Week plan, day plan and blocks

**Files:**
- Create: `src/plan/service/week.ts`, `src/plan/service/day.ts`, `src/plan/service/block.ts`.
- Test: `tests/plan/service/week.test.ts`, `tests/plan/service/day.test.ts`, `tests/plan/service/block.test.ts`.

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces:
  - `suggestWeek(ctx, cycleId, week): Omit<WeekTask,'id'|'createdAt'|'updatedAt'>[]`.
    - Takes active tactics of that cycle whose `fromWeek ≤ week ≤ toWeek` and that have no week task for that week yet. Paused tactics produce nothing.
    - Copies the tactic's name, desc, priority, days, start and end.
    - Covers FR-WEEK-01 and FR-TACT-02.
  - `saveWeekTasks(ctx, drafts): Promise<WeekTask[]>`: one batch. Each draft needs `tacticId` (`plan.week.tactic_required`) (FR-WEEK-02).
  - `toggleStep(ctx, weekTaskId, index)`: uses Task 1 `parseSteps`/`formatSteps` (FR-WEEK-03).
  - `saveDayTask(ctx, input): Promise<{ task: DayTask; warnings: string[] }>`.
    - `weekTaskId` is required.
    - `end > start` (`plan.day.end_before_start`).
    - The date must fall in the week task's cycle week; otherwise warn `plan.day.outside_week`.
    - A `work` task on a non-working day gets warning `plan.day.non_working_day`.
    - Overlaps with other tasks that day get warning `plan.day.overlap` (FR-DAY-01, FR-DAY-04).
  - `overlaps(ctx, date): Array<[string, string]>`: pairs of overlapping day task ids. Both tasks show it.
  - `moveDayTask(ctx, id, date)`: keeps the parent and clears `percent` (FR-DAY-03).
  - `rateDayTask(ctx, id, percent: Percent, feedback?)`. A value outside the levels throws `plan.day.percent` (FR-REV-01).
  - `dayAgenda(ctx, date): { task: DayTask; cycle: Cycle | null; group: Group | null; now: boolean }[]`.
    - Sorted by start; spans all running cycles (FR-CYC-05, FR-DAY-05).
    - `now` is true when `start ≤ nowHm < end` on today.
  - `suggestDay(ctx, date): Omit<DayTask,'id'|'createdAt'|'updatedAt'>[]` (FR-DAY-02, S). Rules:
    - it picks week tasks whose `days` include that weekday, or whose sessions are still missing this week;
    - `work` items go inside `workHours` on working days, and `self` items from `freeFrom` onwards;
    - slots are aligned to `slotMinutes`, never overlap existing tasks, and use the task's own start or end when given.
    - The algorithm is the builder's choice within these rules (spec section 7).
  - `BLOCK_PRESETS = [{name:'Strategic'}, {name:'Buffer'}, {name:'Breakout'}]` (colors are the builder's choice).
  - `saveBlock(ctx, input)` and `copyBlocksFromPreviousWeek(ctx, cycleId, week): Promise<number>` (FR-WEEK-04).

- [ ] Step 1: failing tests:
  - `FR-WEEK-01 đề xuất từ nhiệm vụ đang hoạt động trong khoảng tuần`;
  - `FR-TACT-02 nhiệm vụ tạm dừng không sinh đề xuất`;
  - `FR-WEEK-02 thêm tay phải có cha`;
  - `FR-WEEK-03 đánh dấu bước, trạng thái qua parseSteps`;
  - `FR-WEEK-04 chép khối tuần trước`;
  - `FR-DAY-01 giờ kết thúc sau giờ bắt đầu; việc Công việc ngày nghỉ có cảnh báo`;
  - `FR-DAY-02 đề xuất vào chỗ trống, đúng giờ theo nhóm, không trùng`;
  - `FR-DAY-03 dời giữ cha`;
  - `FR-DAY-04 trùng giờ cảnh báo cả hai`;
  - `FR-DAY-05 lịch hôm nay gộp mọi chu kỳ, ghi chu kỳ, đánh dấu việc đang đến giờ`;
  - `FR-REV-01 chỉ các mức 0/25/50/75/100`.
- [ ] Steps 2–4: red → implement → gates green.
- [ ] Step 5: commit `feat(plan): kế hoạch tuần, kế hoạch ngày, khối thời gian`.

### Task 6: Scores, reviews, diary

**Files:**
- Create: `src/plan/service/score.ts`, `src/plan/service/review.ts`, `src/plan/service/diary.ts`.
- Test: `tests/plan/service/score.test.ts`, `tests/plan/service/review.test.ts`, `tests/plan/service/diary.test.ts`.

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces:
  - `type Score = { planned: number; done: number; value: number | null }`.
  - `dayScore(ctx, date, cycleId?)` returns `Record<Group, Score>`. Without `cycleId` it covers all running cycles.
  - `weekScore(ctx, cycleId, week)` returns `Record<Group, Score & { threshold: number; passed: boolean | null }>`. `passed` is `null` when `value` is `null`.
  - `weekTable(ctx, cycleId)` returns 12 rows `{ week, work, self }` (FR-STAT-02).
  - `cycleScore(ctx, cycleId)` returns `Record<Group, { average: number | null; weeksPassed: number }>`.
  - Review Focus 3 test belongs here.
  - `saveDayReview(ctx, date, patch)` and `completeDayReview(ctx, date)` (sets `doneAt`) (FR-REV-02).
  - `dayReviewView(ctx, date)` returns `{ unrated: DayTask[]; score; review }`.
  - `saveWeekReview(ctx, cycleId, week, patch)`.
  - `completeWeekReview(ctx, cycleId, week)` returns `{ next: { cycleId; week } | null }`. It is `null` after week 12 (FR-REV-03).
  - `cycleReviewAvailable(ctx, cycleId, today)`: true from the last day of week 12 (FR-REV-04).
  - `cycleReviewView(ctx, cycleId)` returns score, weeks passed, and each goal with its progress.
  - `completeCycleReview(ctx, cycleId)` saves `doneAt` and closes the cycle in one batch, then returns `{ suggestStart: Ymd }`.
  - `saveDiary(ctx, date, { title, body })`. It enforces the limits (`plan.diary.too_long` with `{ field, max }`) and allows past dates (FR-DIARY-01).
  - `searchDiary(ctx, query)` is case- and diacritic-insensitive (NFD, combining marks stripped, `đ`→`d`). `diaryByMonth(ctx, 'YYYY-MM')` lists one month (FR-DIARY-02).
  - `deleteDiary` and `restoreDiary` use the trash (FR-DIARY-03).

- [ ] Step 1: failing tests:
  - `FR-STAT-01 điểm theo nhóm cho ngày, tuần, chu kỳ; đạt khi ≥ ngưỡng`;
  - Review Focus 3: `FR-STAT-01 không có việc → null, mục tiêu đích = đầu → null`;
  - `FR-SET-03 ngưỡng chu kỳ null dùng Cài đặt`;
  - `FR-STAT-02 bảng 12 tuần`;
  - `FR-REV-02 tổng kết ngày liệt kê việc chưa đánh giá`;
  - `FR-REV-03 xong tuần dẫn sang tuần sau`;
  - `FR-REV-04 mời từ ngày cuối tuần 12; xong thì đóng chu kỳ và gợi ý ngày mới`;
  - `FR-DIARY-01 vượt giới hạn báo lỗi, không cắt`;
  - `FR-DIARY-02 tìm không phân biệt hoa thường và dấu`;
  - `FR-DIARY-03 thùng rác 30 ngày`.
- [ ] Steps 2–4: red → implement → gates green.
- [ ] Step 5: commit `feat(plan): điểm thực hiện, tổng kết ngày/tuần/chu kỳ, nhật ký`.

### Task 7: Core sync fixes deferred from phase 2

**Files:**
- Create: `src/core/sync/guard.ts`.
- Modify: `src/core/sync/engine.ts`.
- Test: `tests/core/sync/guard.test.ts`; extend `tests/core/sync/engine.test.ts`.

**Interfaces:**
- Consumes: `Sync` from `src/core/sync/engine.ts`.
- Produces:
  - `withTabLock<T>(name: string, fn: () => Promise<T>, locks?: LockManager | null): Promise<T>`.
    - Uses `navigator.locks.request(name, fn)` when available.
    - Otherwise falls back to an in-process FIFO.
  - `createChangeChannel(name: string, Ctor?: typeof BroadcastChannel | null): { post(): void; onChange(fn: () => void): () => void; close(): void }`.
    - It is a no-op when BroadcastChannel is missing.
  - `guardSync(sync: Sync, opts: { lockName: string; channel?: ReturnType<typeof createChangeChannel> }): Sync`.
    - Wraps `syncNow`, `undoLastSync`, `restoreFromSheet` and `importData` in `withTabLock`.
    - Posts on the channel after each one that changed data.
  - Engine fixes:
    - (a) `undoLastSync` and `importData` wait for an in-flight `syncNow` before running.
    - (b) A `syncNow({manual:true})` that joins an in-flight automatic run schedules one follow-up manual run after it, so the forced backup still happens. Two joins schedule only one follow-up.

- [ ] Step 1: failing tests:
  - `NFR-REL-02 hai tab: khóa xếp hàng, không chạy song song` (fake LockManager);
  - `NFR-REL-02 không có navigator.locks vẫn xếp hàng`;
  - `FR-DATA-06 hoàn tác chờ lượt đồng bộ đang chạy`;
  - `FR-DATA-04 đồng bộ tay chen vào lượt tự động vẫn chạy thêm một lượt tay`;
  - `kênh báo thay đổi gọi onChange ở tab kia`.
- [ ] Steps 2–4: red → implement → gates green.
- [ ] Step 5: commit `fix(sync): khóa giữa các tab, hoàn tác chờ lượt đang chạy, đồng bộ tay không bị nuốt`.

---

**After Task 7:** update `docs/superpowers/notes/2026-12-13-phase2-viec-de-lai.md` and mark which phase-3 leftovers are done. That happens in the final fix wave, or in Task 7's commit if it is clean.

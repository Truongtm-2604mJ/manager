# Phase 4b: Plan UI, Week, Cycle, Life and Diary (design)

Date: 2026-12-17. Follows `2026-12-17-phase4a-plan-ui-design.md` (frame, patterns and constraints carry over). Parent: `2026-12-12-manager-v2-design.md` 5.9. Requirements: `docs/requirements.md` 5.1–5.5, 5.7–5.9, 5.11.

The user asked for all of 4b in one go without design questions (2026-12-17). Every decision below that is not in the requirements is **Claude's call**, listed in section 7 so the user can correct it after trying the screens.

## 1. Intent

Put the rest of the Plan module on screen so the whole 12-week loop works on the phone: set up a cycle with goals and tactics, plan each week, review each week and cycle, keep the long-term picture (vision, milestones, long goals) and write the diary. All business logic exists and is tested (phase 3, `src/plan/service/*`); 4b is screens plus a few thin services.

Testing as in 4a: each screen is tried on the computer (Firefox, local link) with sample data; the APK waits for the end of phase 4 (after 4c reminders).

## 2. Goals, non-goals, anti-goals

Goals (requirement ids):

- **Week tab:** FR-WEEK-01..05, FR-REV-03, FR-STAT-01 (week), FR-CYC-05 (merge running cycles).
- **Cycle tab:** FR-CYC-01..06, FR-GOAL-01..03, 05, 06, FR-TACT-01..03, FR-STAT-02, FR-REV-04.
- **Life tab:** FR-LIFE-01..05.
- **Diary tab:** FR-DIARY-01..03; the day review gets its diary shortcut (FR-REV-02).
- **Chain navigation:** FR-NAV-01, one tap per level up and down.

Non-goals: FR-GOAL-04 (action metrics, priority C), FR-STAT-04/05 (W), reminders (4c), Finance (5), migration (6), a general trash screen (trash restore is offered where the user deleted something, see 5.6).

Anti-goals: the same as 4a (two-tab writes, sample data reaching a Sheet, technical error text, touch targets < 44 px, AA contrast failures), plus: a delete that removes children without first saying how many (FR-CYC-04, FR-GOAL-05).

## 3. Constraints

All 4a constraints hold (layering, `usePlan`, `errorText` + `role="alert"`, confirm before destructive actions, 44 px, AA in light and dark, vi + en for every key, services are the only way to change data). Lists stay usable at 360 px; on wide screens the content stays the 640 px column.

## 4. Approaches

Order and split (user's choice): **one phase, all four tabs, built task by task** (sequential subagents, as in 4a), instead of three separate rounds or parallel subagents. Parallel was rejected because the tabs share the i18n files, `PlanApp`, the router and the stylesheet, so merging would cost more than it saves.

Week calendar view (Claude's call): **a simple hour grid drawn with CSS** (one column per day on wide screens; on a phone, one day at a time with day arrows), not a calendar library: no new dependency, and the data is small (one week).

## 5. Design

### 5.1 Navigation

- Bottom bar gets six items: Hôm nay · Tuần · Chu kỳ · Cuộc sống · Nhật ký · Cài đặt. Short labels with an icon-free text layout; at 360 px each item is 60 px wide (≥ 44 px).
- New routes: `#/plan/week` (current week), `#/plan/week/<cycleId>/<week>`, `#/plan/week/<cycleId>/<week>/review`, `#/plan/cycles`, `#/plan/cycle/<id>`, `#/plan/cycle/<id>/review`, `#/plan/goal/<id>`, `#/plan/tactic/<id>`, `#/plan/life`, `#/plan/longgoal/<id>`, `#/plan/diary`, `#/plan/diary/<ymd>`.
- **Chain navigation (FR-NAV-01):** every detail screen and the 4a task sheet show a breadcrumb of parents (long goal › 12-week goal › tactic › week task) where each item is a link, and a list of direct children. Day task → week task opens the Week screen at that week with the week task expanded.

### 5.2 Week

- Header: week picker (previous / next, the cycle and week number), week score per group with pass / not yet against the threshold (`weekScore`). With several running cycles the screen shows them together, each item labelled with its cycle (FR-CYC-05); the score is per cycle.
- **Plan the week (FR-WEEK-01/02):** `suggestWeek` drafts as rows the user keeps, drops or edits (name, days, time, priority) before one "Lưu" (`saveWeekTasks`). Add by hand requires a tactic.
- **Week tasks:** list with steps (FR-WEEK-03, `toggleStep`, add/edit/remove steps), edit, delete (confirm; new thin service `deleteWeekTask` = cascade trash of its day tasks, count shown first).
- **Time blocks (FR-WEEK-04):** list and form (name, colour from `BLOCK_PRESETS` and the colour set, days, start–end, note), "Sao chép tuần trước" (`copyBlocksFromPreviousWeek`), delete (new thin `deleteBlock`).
- **Two views (FR-WEEK-05):** "Danh sách" (by day: day tasks and blocks) and "Lịch" (hour grid 0–24 h scrolled to work hours, blocks as tinted bands, day tasks as boxes). On ≤ 480 px the calendar shows one day with arrows; wider shows seven columns.
- **Week review (FR-REV-03):** score per group with pass / not yet, the four text fields (`saveWeekReview`), "Hoàn tất" (`completeWeekReview`) then straight to planning next week.

### 5.3 Cycle

- **List:** cycles grouped by status (Đang chạy, Chờ tổng kết, Sắp tới, Đã kết thúc) via `cycleStatus`; "Tạo chu kỳ" with suggested start (`suggestStart`), and when the date is not a week start, ask: keep the date or move to the week start (`alignStart`, FR-CYC-02).
- **Cycle detail:** name, vision, thresholds, start (changing start previews affected day tasks with `previewStartChange` and confirms, FR-CYC-03), close / reopen (closed is read-only except reopen, FR-CYC-06), delete with a two-step confirm showing counts (`countDescendants`, FR-CYC-04).
- **Goals of the cycle:** per group; create / edit (all fields of FR-GOAL-01, long-goal parent optional and must be the same group, `saveGoal`); a note when a group already has 3 goals (FR-GOAL-02, still allowed); progress bar from `goalProgress`, update current value and achieved (FR-GOAL-03); relink parent (FR-GOAL-06); delete with counts.
- **Tactics of a goal:** create / edit (FR-TACT-01 fields), pause / resume (FR-TACT-02), delete with counts.
- **Score table (FR-STAT-02):** 12 rows, one per week, score per group with a capacity bar and a threshold tick, pass / not yet as text.
- **Cycle review (FR-REV-04):** offered from the last day of week 12 (`cycleReviewAvailable`): average and weeks passed per group, each goal's result, lessons, carry-over, "Hoàn tất" (`completeCycleReview`) closes the cycle and offers "Tạo chu kỳ mới".

### 5.4 Life

- Visions per group (FR-LIFE-01, `setVision`).
- Milestones: list with rename, reorder (up / down buttons, not drag), add, delete; the suggested set is offered when none exist (`seedMilestones`); deleting a milestone in use is refused with the count (service error shown).
- Areas per group: add, rename, delete (goals keep, lose the label).
- Long goals: form with all FR-LIFE-04 fields; delete asks and states that children are kept but unlinked.
- Goal tree (FR-LIFE-05, `goalTree`, `unlinkedGoals`): by group, then milestone, each long goal with its children and its 12-week goals across cycles with progress; a "Chưa gắn mục tiêu dài hạn" section.

### 5.5 Diary

- Month view (`diaryByMonth`) with previous / next month; search box (`searchDiary`, case- and accent-insensitive).
- Entry editor per date (any past date): title ≤ 120, body ≤ 10 000 with a live counter; over the limit shows the message before saving and nothing is cut (`saveDiary` throws `plan.diary.too_long`).
- Delete moves to trash; right after deleting, an "Hoàn tác" (`restoreDiary`) is shown; the month view also lists entries deleted in the last 30 days with "Khôi phục" (FR-DIARY-03).
- Day review (4a) gets the "Viết nhật ký" shortcut.

### 5.6 Delete and restore pattern

Cascade deletes (cycle, goal, tactic, week task) show the counts from `countDescendants` in the confirm step. After a delete, an inline "Hoàn tác" calls `restoreCascade` (available until the user leaves the screen); a full trash screen is not in 4b.

### 5.7 Sample data

Extend `loadSampleData` so every new screen has something to show: a vision per group, the suggested milestones, an area per group, two long goals linked to the sample 12-week goals, one unlinked goal, week tasks with steps, two time blocks, a week review for last week, and two diary entries. All ids keep the `demo-` prefix, except records keyed by date or cycle (diary, reviews), which `clearSampleData` must also remove when they belong to sample cycles or carry a sample marker (builder decides the marker; clearing must leave the user's own entries).

## 6. Testing

Component tests per screen named with requirement ids; e2e flows added to `e2e/flows.spec.ts`: plan a week from suggestions, complete a week review leading to next week's plan, create a cycle with one goal and one tactic, write and find a diary entry (accent-insensitive search), navigate from a day task up to its long goal. The 44 px and contrast audits cover the new routes.

## 7. Claude's calls (to check after trying)

1. Six-item bottom bar with text labels.
2. Hour grid drawn with CSS; one day at a time on phones.
3. Milestones reordered with up / down buttons, not drag and drop.
4. Undo after delete instead of a trash screen; diary lists its own recently deleted entries.
5. Week screen merges all running cycles, labelled per item.
6. FR-GOAL-04 (action metrics) left out.
7. Sample data extended to every new screen.

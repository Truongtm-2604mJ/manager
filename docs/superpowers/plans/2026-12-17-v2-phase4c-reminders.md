# Phase 4c: Reminders (Nhắc việc), Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (with the models in the Subagent section) to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Phone notifications before day tasks and at planning and review times, with settings, per-task choice, a test button, and opening the right screen from a notification.

**Architecture:**

- `src/plan/service/reminders.ts` is a pure function that computes the reminder list.
- `src/core/notify` holds a `Notifier` interface with three implementations: Capacitor, web and memory.
- `src/app/reminders.ts` reschedules everything after changes and routes taps.
- Settings gets a "Nhắc việc" section.

**Tech Stack:** Preact 11 with Signals, TypeScript 6, Vitest, Playwright, and the new `@capacitor/local-notifications` (Capacitor 8).

**Spec:** `docs/superpowers/specs/2026-12-17-phase4c-reminders-design.md`. Carry-over rules: the 4a and 4b designs. Requirements: `docs/requirements.md` 5.10.

## Subagent

- Implementer and per-task reviewer: `sonnet`. Read-only searches: `haiku`. One subagent at a time.
- End-of-phase review: main model.

## Global Constraints

- All 4a and 4b constraints hold:
  - layering: `src/core/notify` imports nothing from plan or app;
  - `errorText` in role="alert";
  - 44 px touch targets at 360 px;
  - AA contrast in light and dark;
  - vi and en text for every key;
  - test names carry requirement ids;
  - Vietnamese commits ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build`, plus `npx playwright test` in Task 5. Leave the dev server on port 5173 alone.
- Window and limits:
  - 14 days ahead (`REMINDER_DAYS = 14`);
  - at most 150 pending (`REMINDER_MAX = 150`);
  - reschedule debounce 2000 ms;
  - lead choices `[0, 5, 10, 15, 30, 60, 120]` minutes.
- The Android channel id is `manager-reminders`, with importance 5, sound, vibration and public visibility.
- Notification ids are a positive 31-bit hash of a string key, never 0.
- Keys:
  - `day:<dayTaskId>`
  - `plan:<date>`
  - `review:<date>`
  - `week:<cycleId>:<week>`
  - `cycle:<cycleId>`
- Effective notify for a day task, with the lower level overriding the higher:
  - the day task's `notify` ('on' / 'off'), then the tactic's `notify` reached through the week task, then `settings.reminders.groups[group]`;
  - `''` or a missing value means inherit.
- No reminders at all while `hasSampleData(ctx)` is true.

## Review Focus

1. **Moved, rated or deleted tasks never fire late.**
   - After a day task is moved to another time, rated 100% or deleted, the next reschedule (within 2 s) no longer contains it.
   - Owner: Task 3, test `FR-NOTI-05 sửa, dời, hoàn thành, xóa việc ngày thì hẹn lại trong vòng 2 giây`.
2. **Midnight and day boundaries.**
   - A task at 00:05 with a 10-minute lead fires at 23:55 the day before.
   - Past times are never scheduled.
   - The 14-day window rolls at midnight without a restart.
   - Owner: Task 1, test `FR-NOTI-01 nhắc trước giờ qua nửa đêm, bỏ mốc đã qua`; Task 3, test `FR-NOTI-05 qua nửa đêm thì hẹn lại`.
3. **The three-level override.**
   - A day task 'off' under a tactic 'on' in a group that is on gets no reminder.
   - A day task 'on' in a group that is off gets one.
   - A day task '' under a tactic 'off' gets none.
   - Owner: Task 1, test `FR-NOTI-06 cấp dưới ghi đè cấp trên`.
4. **No notification support, or permission denied.**
   - Firefox without permission, or a browser without the Notification API, shows a clear reason in Settings.
   - Rescheduling never throws, and no error reaches the console.
   - Owner: Task 4, test `FR-NOTI-07 bị chặn thì nói rõ lý do`.
5. **Sample data.**
   - Loading sample data cancels all reminders, and clearing it reschedules.
   - Owner: Task 3, test `4c-mẫu có dữ liệu mẫu thì không hẹn nhắc nào`.

---

### Task 1: Pure reminder planner

**Files:** Create `src/plan/service/reminders.ts`. Test: `tests/plan/service/reminders.test.ts`.

**Interfaces:**

- Produces:
  - `export interface Reminder { id: number; key: string; at: Date; title: string; body: string; route: string }`
  - `export const REMINDER_DAYS = 14`
  - `export const REMINDER_MAX = 150`
  - `export const LEAD_CHOICES = [0, 5, 10, 15, 30, 60, 120] as const`
  - `export function reminderId(key: string): number`
  - `export function effectiveNotify(ctx, dayTask): boolean`
  - `export function planReminders(ctx: PlanCtx, now: Date): Reminder[]`
- Titles and bodies come from i18n keys `plan.remind.*` (vi and en), through `t()`. Add the keys.
- Cadence rules are in design 5.1:
  - Plan tomorrow and day review: daily, but only on dates when a cycle is running. For plan tomorrow, that means a cycle runs on the next day.
  - Week review: on the settings weekday, for each running cycle's week containing that date.
  - Cycle review: on `cycleEnd(c)` at its time, if the cycle is not closed and its review is not done.

- [ ] Step 1: Write the failing tests:
  - `FR-NOTI-01 nhắc trước giờ bắt đầu việc chưa xong`
  - `FR-NOTI-01 nhắc trước giờ qua nửa đêm, bỏ mốc đã qua`
  - `FR-NOTI-01 việc đã đạt 100% hoặc đã xóa thì không nhắc`
  - `FR-NOTI-02 thời gian báo trước theo cài đặt`
  - `FR-NOTI-06 cấp dưới ghi đè cấp trên`
  - `FR-NOTI-04 nhắc theo nhịp bật tắt riêng, đúng giờ, tổng kết tuần đúng thứ`
  - `FR-NOTI-04 tổng kết chu kỳ chỉ vào ngày cuối tuần 12, chưa tổng kết`
  - `4c-giới hạn cửa sổ 14 ngày và tối đa 150, giữ các mốc sớm nhất`
  - `4c-mã nhắc ổn định, dương, khác 0`
  - `4c-mẫu có dữ liệu mẫu thì không hẹn nhắc nào` (planner level)
- [ ] Steps 2–4: run the tests and confirm they fail, implement, then run the gates. Step 5: commit `feat(plan): tính danh sách nhắc việc`.

### Task 2: Notifier (core/notify) and the Android plugin

**Files:**

- Create:
  - `src/core/notify/types.ts`
  - `src/core/notify/memory.ts`
  - `src/core/notify/web.ts`
  - `src/core/notify/capacitor.ts`
  - `src/core/notify/index.ts` (`createNotifier()` picks the implementation at runtime)
- Modify:
  - `package.json` (add `@capacitor/local-notifications`, a Capacitor 8 compatible version);
  - `android/app/src/main/AndroidManifest.xml` (`POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM` or `USE_EXACT_ALARM` as the plugin docs say, `RECEIVE_BOOT_COMPLETED` if needed);
  - `capacitor.config.*` (LocalNotifications `smallIcon` and `iconColor` only if needed).
- Test: `tests/core/notify/*.test.ts`.

**Interfaces:**

- `Notifier` as in design 5.2. `replaceAll(list)` receives items shaped `{ id, at, title, body, route }`. core must not import the plan type, so declare a structural `NotifyItem` type in core.
- **capacitor:**
  - create the channel on first use;
  - `schedule` with `{ id, title, body, schedule: { at, allowWhileIdle: true }, channelId, extra: { route } }`;
  - cancel only ids that Manager scheduled earlier, tracked from `getPending()`;
  - `onOpen` uses `localNotificationActionPerformed`;
  - `status` uses `checkPermissions` and `checkExactNotificationSetting`;
  - `openExactAlarmSettings` uses `changeExactNotificationSetting`.
- **web:**
  - `support()` is 'web' when `Notification` exists, otherwise 'none';
  - timers only for items within 24 h, cleared by the next `replaceAll`;
  - `test()` shows a Notification at once;
  - `onOpen` uses `notification.onclick` and focuses the window;
  - no throwing when unsupported.
- **memory:** records calls, for tests.
- Import the Capacitor plugin dynamically, only when `Capacitor.isNativePlatform()`, so the web bundle and tests don't load it.

- [ ] Step 1: Write the failing tests:
  - `FR-NOTI-07 không hỗ trợ thông báo thì báo 'none', không ném lỗi`
  - `FR-NOTI-01 bản web hẹn trong 24 giờ và hủy khi hẹn lại` (fake timers, stub Notification)
  - `FR-NOTI-08 bấm thông báo web gọi onOpen với đường dẫn`
  - `4c-bộ nhớ giả ghi lại lần hẹn`
  - `FR-NOTI-01 bản Capacitor tạo kênh, hẹn đúng tham số, chỉ hủy mã của Manager` (mock the plugin module)
- [ ] Steps 2–4. Run `npx cap sync android`, or explain in the report why it can't run here. Step 5: commit `feat(core): bộ gửi thông báo (Capacitor, web, giả) và quyền Android`.

### Task 3: Scheduler and wiring in the app

**Files:** Create `src/app/reminders.ts`. Modify `src/app/boot.ts`, `src/plan/ui/plan-context.ts` (`PlanServices` gains `reminders`) and `src/main.tsx` or `App.tsx` (tap routing). Test: `tests/app/reminders.test.ts`.

**Interfaces:**

- `startReminders(opts: { ctx: PlanCtx; notifier: Notifier; now?: () => Date; debounceMs?: number }): ReminderHandle`, where `ReminderHandle = { status: ReadonlySignal<{ scheduled: number; next: Date | null; error: string | null }>; refresh(): Promise<void>; stop(): void }`.
- Reschedule triggers:
  - on start;
  - debounced 2000 ms after store changes (including settings and sample load or clear);
  - at local midnight, via a timer re-armed each day;
  - on `visibilitychange` to visible.
- Errors are caught into `status.error` as an error code, never thrown and never logged with console.error.
- `stop()` clears the timers and listeners. `PlanServices.stop` also stops the reminders.
- On tap, `notifier.onOpen(route => navigate(route))`.

- [ ] Step 1: Write the failing tests, using the memory notifier and fake timers:
  - `FR-NOTI-05 sửa, dời, hoàn thành, xóa việc ngày thì hẹn lại trong vòng 2 giây`
  - `FR-NOTI-05 qua nửa đêm thì hẹn lại`
  - `4c-mẫu có dữ liệu mẫu thì không hẹn nhắc nào` (load sample: empty list; clear: rescheduled)
  - `FR-NOTI-08 bấm thông báo mở đúng màn hình`
  - `4c-lỗi khi hẹn không ném ra, ghi vào trạng thái`
  - `4c-dừng thì không hẹn nữa`
- [ ] Steps 2–4. Step 5: commit `feat(app): hẹn lại nhắc việc sau mỗi thay đổi, mở đúng màn hình khi bấm`.

### Task 4: Settings "Nhắc việc" and the per-task choice

**Files:** Create `src/plan/ui/settings/RemindersSection.tsx`. Modify `SettingsScreen.tsx`, `src/plan/ui/TaskForm.tsx` (notify select) and the i18n files. Test: `tests/plan/ui/reminders-settings.test.tsx`.

**Interfaces:**

- Settings are saved with `saveSettings(ctx.store, { reminders: {...} })`. Check how PrefsSection merges nested objects, and send the full `reminders` object if it doesn't deep-merge.
- **Section contents:**
  - lead select from `LEAD_CHOICES`, with labels such as "Đúng giờ", "5 phút", "1 giờ";
  - one switch per group;
  - four cadence rows, each with a switch and an `<input type="time">`; week review also has a weekday select;
  - the "Sáng màn hình" switch, stored as `reminders.wake` (add it to Settings with default false, with a migration-safe default when it's missing) and the guidance text from design 5.5;
  - the "Kiểm tra" block.
- **"Kiểm tra" block:**
  - support, permission and exact-alarm state in words;
  - "Cho phép thông báo", shown when the permission is 'prompt';
  - "Gửi thử";
  - when the permission is denied or exact alarms are blocked, the reason plus `openExactAlarmSettings` when available, otherwise steps in text;
  - "Đã hẹn N nhắc · lần tới <time>", from `reminders.status`.
- TaskForm gets the "Nhắc" select: Theo mặc định / Bật / Tắt. Check how TacticForm already does it, and reuse its keys or move them to shared keys.

- [ ] Step 1: Write the failing tests:
  - `FR-NOTI-02 chọn thời gian báo trước, lưu vào cài đặt`
  - `FR-NOTI-04 bật tắt và đặt giờ từng nhắc theo nhịp, thứ của tổng kết tuần`
  - `FR-NOTI-06 bật tắt theo nhóm; việc ngày chọn Theo mặc định / Bật / Tắt`
  - `FR-NOTI-07 gửi thử gọi bộ gửi; bị chặn thì nói rõ lý do`
  - `FR-NOTI-03 công tắc sáng màn hình lưu được, có hướng dẫn`
- [ ] Steps 2–4. Step 5: commit `feat(plan): cài đặt nhắc việc, nút gửi thử, chọn nhắc cho từng việc`.

### Task 5: Browser tests for 4c

**Files:** Modify `e2e/flows.spec.ts`.

- [ ] Step 1: Add the 44 px and contrast audit for Settings with the reminders section visible.
- [ ] Step 2: Add a Chromium-only flow (`context.grantPermissions(['notifications'])`): `FR-NOTI-07 gửi thử báo thành công`.
- [ ] Step 3: Add a flow where Firefox and other browsers without the permission show the reason and log no console error: `FR-NOTI-07 bị chặn thì nói rõ lý do (trình duyệt)`.
- [ ] Step 4: Run `npm run build && npx playwright test` plus all the gates. Commit `test(e2e): nhắc việc trong Cài đặt`.

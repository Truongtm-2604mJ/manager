# Phase 4c: Nhắc việc (design)

Date: 2026-12-17. Follows 4a and 4b (frame, patterns, constraints carry over). Parent: `2026-12-12-manager-v2-design.md` 5.10. Requirements: `docs/requirements.md` 5.10 (FR-NOTI-01..08), Q-04.

The user asked for whole phases without design questions. Every decision not fixed by the requirements is **Claude's call**, listed in section 7.

## 1. Intent

Phone notifications before each day task and at the planning and review times, so the daily and weekly loop runs without opening the app first. This is the last part of phase 4; after it the APK is released and the user tests on the phone.

The computer (Firefox) can only show notifications while the app tab is open, so desktop testing covers the logic, Settings and the "send a test" button. The real check (app closed, lock screen, sound) happens on the phone with the APK.

## 2. Goals, non-goals, anti-goals

Goals: FR-NOTI-01, 02, 04, 05, 06, 07, 08; FR-NOTI-03 as far as the plugin allows (see 5.5).

Non-goals: FR-DATA-09 (backup reminder, priority C), finance reminders, a custom native Android plugin, iOS.

Anti-goals:

- a reminder for a task already rated 100%, deleted, or switched off;
- a reminder still firing after the task was moved or deleted (FR-NOTI-05);
- sample data producing notifications after it was cleared;
- the app crashing or showing raw errors in a browser without notification support.

## 3. Constraints

All 4a and 4b constraints hold. `src/core/notify` must not import plan. Reminder computation is a pure function in `src/plan/service/reminders.ts` with tests. Only `src/app` wires the notifier to the plan data. New dependency: `@capacitor/local-notifications` matching Capacitor 8 (`npx cap sync` config only; the APK is built by CI).

## 4. Approaches

- **A. Reschedule everything after each change (picked).** After any data or settings change (debounced 2 s, so within 1 minute as FR-NOTI-05 needs), cancel all pending Manager notifications and schedule the next 14 days, at most 150. Simple and always consistent; the counts are small.
- B. Diff old and new lists and change only what moved: fewer plugin calls, but more state to get wrong.
- C. A native background job (WorkManager) that reads the data: works without opening the app for weeks, but needs a custom native plugin that can't be tested here.

A matches the parent design ("hẹn lại toàn bộ sau mỗi thay đổi"). The 14-day window is refilled each time the app opens or data changes.

## 5. Design

### 5.1 Pure planner (`src/plan/service/reminders.ts`)

`planReminders(ctx, now: Date): Reminder[]` where `Reminder = { id: number; at: Date; title: string; body: string; route: string }`.

- **Day tasks (FR-NOTI-01/02/06):** every live day task from today to today + 13 days, not rated 100%, whose effective notify is on, at `date start − leadMinutes`; skip times already past. Effective notify: the day task's `notify` ('on' / 'off'), else its tactic's `notify` (through the week task), else `settings.reminders.groups[group]`. `''` means inherit. Title: task name; body: `start–end · cycle name`. Route: `/plan/today` for today, `/plan/day/<date>/plan` otherwise.
- **Cadence (FR-NOTI-04):** plan tomorrow (daily at `planTomorrow.at`, route `/plan/day/<tomorrow>/plan`), day review (daily, route `/plan/day/<date>/review`), week review (weekday `weekReview.day` at its time, for each running cycle's current week, route `/plan/week/<cycleId>/<week>/review`), cycle review (on the last day of week 12 of each running cycle, while the review is not done, route `/plan/cycle/<id>/review`). Each only when `on`, and only while a cycle is running on that date.
- Ids: a stable 31-bit positive hash of a key (`day:<taskId>`, `plan:<date>`, …), never 0.
- Sorted by time; capped at 150 (earliest kept).
- Sample data: no reminders at all while `hasSampleData` is true.

### 5.2 Notifier (`src/core/notify`)

Interface `Notifier`:

- `support(): 'native' | 'web' | 'none'`;
- `status(): Promise<{ permission: 'granted' | 'denied' | 'prompt'; exact?: 'granted' | 'denied' }>`;
- `request(): Promise<boolean>`;
- `replaceAll(list: Reminder[]): Promise<void>`: cancel previous, then schedule;
- `test(title, body): Promise<void>`;
- `onOpen(cb: (route: string) => void): () => void`;
- `openExactAlarmSettings?(): Promise<void>`.

Implementations:

- **capacitor:** `@capacitor/local-notifications`, loaded only on native. It creates channel `manager-reminders` with importance 5 (high), sound, vibration and public lock-screen visibility. Each notification has `extra.route`.
- **web:** the browser Notification API plus timers while the page is open, for desktop testing. Timers are limited to 24 h ahead.
- **memory:** a fake used by tests.

### 5.3 App wiring (`src/app/reminders.ts`)

`startReminders(ctx, notifier)` reschedules:

- on start;
- 2 s after any store change or settings change;
- at local midnight;
- when the tab becomes visible.

It logs failures to the reminder status, never throws, and stops with the plan services. `onOpen` navigates to the route.

### 5.4 Settings UI (`SettingsScreen` → new "Nhắc việc" section)

- Báo trước: 0, 5, 10, 15, 30, 60, 120 phút (FR-NOTI-02).
- Nhắc theo nhóm: one switch per group (FR-NOTI-06, top level).
- Nhịp: four rows (plan tomorrow, day review, week review, cycle review), each an on/off switch with a time. Week review also has a weekday (FR-NOTI-04).
- Sáng màn hình: a switch (FR-NOTI-03; see 5.5).
- Kiểm tra (FR-NOTI-07):
  - shows support, permission and exact-alarm state in words;
  - "Cho phép thông báo" (request);
  - "Gửi thử";
  - when blocked, the reason and a button that opens the right phone settings where the plugin can, otherwise steps in text;
  - shows how many reminders are scheduled and the next one.

### 5.5 Per-task choice and screen wake

- TaskForm (day task) and TacticForm get "Nhắc" with three choices: Theo mặc định / Bật / Tắt, mapped to `''` / `'on'` / `'off'` (FR-NOTI-06).
- FR-NOTI-03: the plugin cannot wake the screen with a full-screen intent. The switch keeps a high-priority channel with lock-screen visibility, and the help text says how to allow "pop on screen" and lock-screen display in phone settings. A real wake-screen needs a native plugin, which is recorded as a leftover.

### 5.6 Opening from a notification (FR-NOTI-08)

Tapping a notification opens the app at `extra.route` through `navigate`. If the app was closed, the route is taken from the launch event once the services are ready.

## 6. Testing

- Unit tests for `planReminders` named with FR-NOTI ids: lead, 100% skipped, three-level override, past times skipped, the 14-day window, the 150 cap, cadence on/off and times, the week review weekday, the cycle review only on the last day, no reminders with sample data.
- Scheduler tests with the memory notifier and fake timers: a change rescheduled within 2 s, midnight refresh, stop.
- Settings component tests.
- e2e: the Settings reminders section passes the 44 px and contrast audits. In Chromium with notifications granted, "Gửi thử" reports success.
- The phone check is manual after the APK.

## 7. Claude's calls (to check on the phone)

1. Reschedule everything, 14 days ahead, at most 150 pending.
2. Lead choices: 0, 5, 10, 15, 30, 60 and 120 minutes. The default stays 10.
3. Cadence reminders only while a cycle is running that day.
4. No reminders while sample data is loaded.
5. FR-NOTI-03 is partial: a high-priority channel plus guidance, with no true screen wake yet.
6. A web notifier for desktop testing, which works only while the tab is open.

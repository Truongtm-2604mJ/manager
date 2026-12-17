# Phase 4a: Plan UI, first usable part (design)

Date: 2026-12-17. Parent design: `2026-12-12-manager-v2-design.md` (section 5.9, phase table in section 6). Requirements: `docs/requirements.md`.

## 1. Intent

Phase 4 (Plan UI + reminders) is split into three parts, each usable when done: **4a** (this document), 4b (Week, Cycle, Life, Diary screens), 4c (reminders). 4a gives the daily loop: open the app on Today, rate tasks, plan tomorrow, review the day, and keep the data synced and configured.

The user tests every step on the computer first (Firefox, local link). An APK release for the phone happens only after all of phase 4 (4a–4c) is finished. Real data arrives in phase 6, so 4a is tried with sample data or a test Sheet.

The user will report what to improve after using the new app; until then the daily rhythm (SRS 2.3) and the tap limits (NFR-USE-01/02) are the guide, and screens stay plain so they are cheap to change.

## 2. Goals, non-goals, anti-goals

Goals:

- App frame for the Plan module, with hash routing and the single-active-tab lock.
- Today screen (FR-DAY-05), rating a day task (FR-REV-01), move to another day (FR-DAY-03), overlap warning (FR-DAY-04).
- Plan today or tomorrow from suggestions or by hand (FR-DAY-01, FR-DAY-02).
- Day review (FR-REV-02).
- Settings: Sheet connection and sync controls (FR-SET-06, FR-DATA-01..08), work schedule, group names, thresholds, language, theme and font size (FR-SET-01..05).
- Sample data to try the app without a Sheet.

Non-goals (later parts):

- Week planning, cycle, goal, tactic, vision, area, long-goal and diary screens (4b). Until 4b, those records come from sample data or from the Sheet.
- Notifications and their settings UI (4c). The reminder fields in Settings are not shown in 4a.
- Finance (phase 5), data migration (phase 6).

Anti-goals (failure even if it works):

- Two tabs both writing data.
- Sample data reaching a real Sheet.
- Rating a task taking more than 2 taps from Today, or planning 5 suggested tasks taking more than 10 taps.
- Error messages that are technical codes instead of what happened and what to do (NFR-USE-05).

## 3. Constraints

- Stack and rules from the parent design: Preact + Signals, `#/...` routing, typed i18n keys (missing key fails the build), `ui` calls `service` only and never `storage` directly, `plan` never imports `finance`.
- NFR-USE-03: one hand on a 360 dp screen, touch targets ≥ 44 dp. NFR-USE-04: every delete confirms or can be undone. NFR-USE-06: AA contrast in light and dark.
- NFR-PER-01/02: Today within 2 s on open; every interaction responds within 200 ms.
- Services from phase 3 are the only way to change data (`src/plan/service/*`). They already validate; the UI shows their `AppError` codes as plain messages.
- The hang trap from the phase 2 notes: never call a locked sync API (`syncNow`, `undoLastSync`, `importData`, `restoreFromSheet` of `guardSync`) from inside code that already holds the sync lock.

## 4. Approaches

Order of phase 4 (user picked A):

- **A. One usable part at a time (picked):** 4a → 4b → 4c. The user starts trying early and feedback shapes 4b/4c.
- B. Every screen basic first, then polish, then reminders: nothing is good enough for real use until the end.
- C. Reminders first: tests the riskiest native part early, but there is nothing to use.

Where 4a's parent records (cycle, goals, tactics, week tasks) come from, since every day task needs a week task:

- 1. Everything on the Sheet: smallest 4a, needs the computer every week.
- 2. Add week planning to 4a, cycle setup on the Sheet.
- 3. Simple setup forms for every level in 4a: biggest, mostly redone in 4b.
- **4. Sample-data button (picked):** fills a realistic chain so 4a can be tried at once; real daily use waits for 4b and phase 6 anyway.

Concurrent tabs (decided 2026-12-17): **single active tab** (option a of the phase 2 notes), not reloading the store inside the lock.

## 5. Design

### 5.1 Boot and data

- `src/app` boots: open the IndexedDB adapter, `openPlanStore`, build `PlanCtx`, create the sync engine wrapped with `guardSync`, then render. While the single-tab lock is not held, nothing is opened.
- A small reactive bridge: a signal bumped by `store.subscribe`, so screens re-read service views after any write (including writes from sync).
- Single-tab lock: `navigator.locks.request('manager.app', ...)` held for the tab's life. If another tab holds it, the tab shows "Manager đang mở ở tab khác" and waits in the lock queue; when the other tab closes it takes over and boots. No `navigator.locks` (old browser): boot normally. Update the header comment of `src/core/sync/guard.ts` to say cross-tab safety comes from this lock.

### 5.2 Navigation

- The existing top switch Plan / Finance stays (FR-NAV-02, one tap).
- Plan module: bottom tab bar. In 4a it shows only **Hôm nay** and **Cài đặt**; the other tabs appear as their screens land in 4b.
- Routes: `#/plan/today`, `#/plan/day/<ymd>/plan` (plan a day), `#/plan/day/<ymd>/review`, `#/plan/settings`. Unknown route → Today. Back button follows browser history.

### 5.3 Today (`#/plan/today`)

- Header: date, running cycle(s) with week number, day score per group (`dayScore`), using the group names from Settings.
- Timeline: `dayAgenda(today)` in time order. The task whose time contains now is highlighted; past unrated tasks look different from upcoming ones. Overlapping tasks both show a warning mark (`overlaps`).
- Rating: tapping a task's rating control opens the five levels 0/25/50/75/100; choosing one saves (`rateDayTask`). Two taps. A short comment is optional from the task's detail.
- Task detail (sheet over the screen): description, parent chain names (read-only in 4a; navigation up/down the chain is 4b), comment, move to another day (`moveDayTask`, FR-DAY-03), edit time, delete with confirmation.
- Quick links: "Lên kế hoạch ngày mai" and "Tổng kết ngày".
- Empty states: no running cycle → explain that cycles come from the Sheet or sample data until 4b; no tasks today → link to plan today.

### 5.4 Plan a day (`#/plan/day/<ymd>/plan`)

- Today or tomorrow (switch at top; other dates by the date field).
- Suggestions: `suggestDay(date)` listed with checkboxes, all checked by default, each showing time, name, group. One "Lưu" saves the checked ones. Planning 5 suggested tasks: open (1) + save (1), well under 10 taps.
- Add by hand: pick the parent week task (required; list grouped by goal), start and end time, priority, description (`saveDayTask`). End before start is refused by the service; a work task on a non-working day shows a warning the user can accept.
- Already planned tasks for that date are listed under the suggestions, editable and deletable.

### 5.5 Day review (`#/plan/day/<ymd>/review`)

- Unrated tasks first, rated in place with the same control as Today.
- Day score per group, gratitude, one sentence about today, notes (`dayReviewView`, `saveDayReview`), "Hoàn tất" (`completeDayReview`).
- Shortcuts: plan tomorrow; diary link appears once the diary screen exists (4b).

### 5.6 Settings (`#/plan/settings`)

- Sheet: paste connection code, test, disconnect (FR-SET-06; a Finance code is refused). Status: last success, last error in plain words, rejected rows with reasons (FR-DATA-05). Buttons: sync now, auto-sync on/off, undo last pull (FR-DATA-06), restore from Sheet (FR-DATA-08), export and import JSON (FR-DATA-07, import through `sync.importData()` only). Destructive actions confirm first.
- Auto sync (FR-DATA-04): on open, a few seconds after the last change, and periodically while open; can be turned off.
- Work schedule, first day of week, slot length (FR-SET-01), group names (FR-SET-02), thresholds (FR-SET-03), language (FR-SET-04), theme and font size (FR-SET-05).
- Sample data: "Nạp dữ liệu mẫu" and "Xóa dữ liệu mẫu", shown only while no Sheet is connected; connecting is refused while sample data is present (clear it first). Sample data: one running cycle containing today, two goals per group, a few tactics, this week's week tasks, some day tasks today and yesterday (some rated). Sample records are marked so clearing removes exactly them.

### 5.7 Look

Plain and readable: system font, one accent colour, light and dark via `prefers-color-scheme` or the Settings choice, font size scale from Settings. Layout for 360 dp first; on the computer the content stays a phone-width column, centred.

### 5.8 Errors

Every `AppError` code a 4a screen can meet has a plain-language i18n message saying what happened and what to do; unknown codes show a generic message with the code in small text. Sync errors also appear in the Settings status.

### 5.9 Testing and hand-off

- Component tests (Vitest + Testing Library) per screen, named with requirement IDs, as in phases 1–3.
- Browser tests with Playwright at phone size for the main flows: rate a task from Today, plan tomorrow from suggestions, complete a day review, single-tab lock (second tab shows the message, takes over when the first closes).
- After each plan task the implementer runs the app (`npm run dev`), checks it in a browser, and gives the user the local link to try in Firefox.

### 5.10 Settled after the builder check (designer's calls)

The existing code does not cover these; each is settled here so the plan does not guess.

- **Locks:** the tab lock is `manager.app`; `guardSync` keeps its own `lockName: 'manager.sync'`. Using the same name would deadlock (the tab already holds `manager.app`). The guard stays because it still serialises sync, import and undo inside the tab. `createChangeChannel` is not wired: with one active tab there is no one to tell.
- **Sample data never syncs, enforced in the sync path:** sample records get the id prefix `demo-`. Besides refusing to connect while sample data exists, the app-level sync runner (manual and automatic) refuses to start while any `demo-` record exists, with a plain message. "Xóa dữ liệu mẫu" hard-`remove`s the sample records (they never reached a Sheet, so there is nothing to delete remotely and nothing to restore).
- **Connection storage and test (new code in `src/app`, no engine change):** the parsed connection is kept in the kv store under `plan.connection`. The kv store is not part of the JSON backup, so the secret never leaves in an export. "Test" calls the script's `ping` action, which returns `{ service, version }`. A code whose `service` is not `manager-plan` is refused, which is how a Finance code is told apart. Disconnect deletes the key and calls `forgetSyncState()`.
- **Auto-sync owner:** a scheduler in `src/app` subscribes to `store.subscribe`, calls `markDirty()`, and runs `syncNow(conn, { manual: false })` a few seconds after the last change, plus on open and on an interval. Automatic runs never pop up: errors go only to the Settings status and a small sync indicator. The on/off flag lives in kv `plan.autoSync` (default on).
- **Delete a day task:** a new thin service `deleteDayTask(ctx, id)` moves it to the trash (`store.trash`), so the deletion syncs to the Sheet. The UI confirms first (NFR-USE-04).
- **Saving checked suggestions:** a new service `saveDayTasks(ctx, inputs)` validates every item first, then writes them in one `store.batch`, so either all are saved or none are. Warnings are returned per item.
- **Warnings from `saveDayTask`:** all three are shown in plain words: `plan.day.non_working_day` and `plan.day.outside_week` ask the user to confirm, and `plan.day.overlap` is shown as the overlap mark.
- **Moving a finished task:** "Dời" is hidden for tasks rated 100% (the service refuses with `plan.day.move_done`).
- **Day review after "Hoàn tất":** stays editable. Today shows "Đã tổng kết" next to the review link once `doneAt` is set.
- **Empty score:** a group with no planned tasks shows "—", not 0%.
- **English:** every new i18n key gets both `vi` and `en` text. `en.ts` is typed as `Messages`, so a missing English string already fails the type check.

## 6. Left to the builder

- Component structure, file layout under `src/plan/ui/` and `src/app/`, CSS organisation.
- Exact colours and spacing within NFR-USE.
- Debounce and interval values for auto sync (a few seconds after changes; a few minutes while open).
- How sample records are marked (for example an id prefix), as long as clearing removes only them and they never sync.

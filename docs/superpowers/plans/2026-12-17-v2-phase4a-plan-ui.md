# Phase 4a: Plan UI, first usable part — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended, with the models in the Subagent section) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Plan module its first usable screens: Today, plan a day, day review and Settings (with Sheet sync and sample data), inside an app frame that allows one active tab.

**Architecture:**

- `src/app` boots the app: takes the single-tab lock, opens IndexedDB, builds `PlanCtx`, the guarded sync engine and the sync runner, then renders.
- Screens live in `src/plan/ui/`. They read through `src/plan/service/*` and re-render when the record store changes, through one version signal.
- Routing is a hash signal (`#/plan/today` …) in `src/core/ui/router.ts`. Automatic sync, the stored connection and the ping test live in a generic `src/core/sync/runner.ts`. The app gives it a `canSync` check that blocks sync while sample data exists.

**Tech Stack:** Preact 11 + `@preact/signals`, TypeScript 6 strict, Vitest 5 + Testing Library + fake-indexeddb, Playwright (new, browser tests only), existing `src/core` and `src/plan/service`.

**Spec:** `docs/superpowers/specs/2026-12-17-phase4a-plan-ui-design.md` (all of it, 5.10 settles the builder questions). Parent: `docs/superpowers/specs/2026-12-12-manager-v2-design.md` 5.9. Requirements: `docs/requirements.md` 5.6, 5.7, 5.11–5.13, 6.

## Subagent

Overrides the CLAUDE.md default for this phase:

- Implementer for every task: `sonnet`. Per-task reviewer: `sonnet`.
- Tasks 2 and 3 (sync runner, tab lock and boot) are where concurrency bugs hide: their per-task review is done by the main model instead.
- Read-only searches: `haiku`. Subagents run one at a time.
- End-of-phase review: main model, against the Review Focus below.

## Global Constraints

- Layering: `src/core` imports no `plan`/`finance`/`app`; `src/plan` imports only `src/core`; `src/plan/ui` calls `src/plan/service` and `src/plan/store`, never `src/core/storage` directly. Only `src/app` wires things together.
- Lock names: tab lock `manager.app`; `guardSync` gets `lockName: 'manager.sync'`. Never call a guarded sync API (`syncNow`, `undoLastSync`, `importData`, `restoreFromSheet`) from code running inside the sync lock. `createChangeChannel` is not used.
- kv keys (core `KeyValue`, database `manager-plan-kv`): `plan.connection` (`Connection`), `plan.autoSync` (boolean, default `true`). Neither is in the JSON backup.
- Sample records have ids starting with `demo-`. Sync and connecting are refused while any exists (code `plan.sample.present`).
- The expected script service for the Plan Sheet is `manager-plan` (returned by the `ping` action as `{ ok, service, version }`); anything else gives `sync.wrong_service`.
- Routes: `#/plan/today`, `#/plan/day/<ymd>/plan`, `#/plan/day/<ymd>/review`, `#/plan/settings`, `#/finance`. Unknown or empty → `#/plan/today`.
- Touch targets ≥ 44 px; layout works at 360 px wide; on wider screens the content is a centred column of at most 640 px (existing `.app`). Light and dark themes with AA contrast.
- Rating levels are `0 | 25 | 50 | 75 | 100`. A group score `null` is shown as `—`.
- Every new i18n key has `vi` and `en` text (`en.ts` is typed `Messages`). Every `AppError` code a screen can show has a message under `errors.<code>` saying what happened and what to do; unknown codes show `common.error.unknown` plus the code in small text.
- Destructive actions (delete task, disconnect, restore from Sheet, import, undo last pull, clear sample data) ask for confirmation first.
- Test names start with the requirement id (`FR-DAY-05 …`, `NFR-USE-02 …`), or `4a-…` for design-only behaviour. No real data in tests.
- Commit messages are in Vietnamese and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build`. From Task 8 also `npm run test:e2e`.
- **Hand-off after every task:** start `npm run dev` in the background, open the changed screen in a browser yourself (Playwright screenshot at 360×740 and 1280×800) to check it renders, then give the user the local link `http://localhost:5173/#/<route>` to try in Firefox, with one line on what to try. Stop the dev server only when the user is done with it.

## Review Focus

1. **Midnight passes while the app is open.** Today must move to the new date and suggestions must use the new date, without a reload. Owner: Task 4, test `FR-DAY-05 qua nửa đêm thì Hôm nay chuyển sang ngày mới`.
2. **The user edits while a sync is running, and sync writes notify the store.** The edit must still reach the Sheet in a later run, and sync's own writes must not cause endless runs (at most one follow-up run, which is `skipped`). Owner: Task 2, tests `FR-DATA-04 sửa trong lúc đang đồng bộ thì lượt sau vẫn gửi` and `FR-DATA-04 sau một lượt có thay đổi chỉ thêm tối đa một lượt rồi dừng`.
3. **Bad connection codes and no network.** A code with spaces or line breaks around it is accepted; a Finance code, a malformed code, an offline test and a wrong key each give their own plain message and store nothing. Owner: Task 2, test `FR-SET-06 mã có khoảng trắng được nhận; mã Chi tiêu, sai dạng, mất mạng, sai khóa thì báo riêng và không lưu`.
4. **Half-linked data from the Sheet.** A day task whose week task is missing or trashed must not break Today or the review, and `afterSync` runs after every successful sync, outside the sync lock. Owner: Task 2 (`afterSync` call, test `FR-DATA-02 sau lượt đồng bộ có thay đổi thì chạy afterSync ngoài khóa`) and Task 4 (test `FR-DAY-05 việc ngày mất cha vẫn hiện, không lỗi`).
5. **Second tab and double taps.**
   - A second tab must not open the database until the first closes, then it boots with the latest data.
   - Tapping "Lưu" twice on the plan screen must not save the suggestions twice.
   - Owners: Task 3, test `4a-khóa tab: tab thứ hai chờ, tab đầu đóng thì tab hai mở với dữ liệu mới`. Task 5, test `FR-DAY-02 bấm Lưu hai lần không tạo việc trùng`.

---

### Task 1: Services for delete, batch save and sample data

**Files:**

- Modify: `src/plan/service/day.ts` (add `deleteDayTask`, `saveDayTasks`)
- Create: `src/plan/service/sample.ts`
- Test: `tests/plan/service/day-ui.test.ts`, `tests/plan/service/sample.test.ts`

**Interfaces:**

- Consumes: `saveDayTask` validation, `PlanCtx`, `planIndex`, `PLAN_STORES`, `startOfWeek`, `addDays`, `settings(ctx)`.
- Produces:
  - `deleteDayTask(ctx: PlanCtx, id: string): Promise<void>` — `store.trash`; unknown id → `record.not_found`.
  - `saveDayTasks(ctx: PlanCtx, inputs: DayTaskInput[]): Promise<{ tasks: DayTask[]; warnings: string[][] }>` — validates every input with the same rules as `saveDayTask` before writing, then writes all in one `store.batch`; any invalid input → throw that error, nothing written. `warnings[i]` belongs to `inputs[i]`; overlap is also checked between the new inputs.
  - `SAMPLE_PREFIX = 'demo-'`, `hasSampleData(ctx): boolean`, `loadSampleData(ctx): Promise<void>`, `clearSampleData(ctx): Promise<number>` (returns count removed).

- [ ] **Step 1: Failing tests**
  - `FR-DAY-01 saveDayTasks lưu tất cả trong một lô; một việc sai giờ thì không lưu việc nào`
  - `FR-DAY-04 saveDayTasks báo trùng giờ giữa hai việc mới`
  - `NFR-USE-04 deleteDayTask đưa việc vào thùng rác, khôi phục được`
  - `4a-mẫu loadSampleData tạo một chu kỳ chứa hôm nay, 2 mục tiêu mỗi nhóm, việc tuần của tuần này, việc ngày hôm nay và hôm qua (hôm qua có đánh giá); mọi id bắt đầu demo-`
  - `4a-mẫu suggestDay(hôm nay) có ít nhất một đề xuất sau khi nạp mẫu`
  - `4a-mẫu loadSampleData khi đã có mẫu thì báo plan.sample.present`
  - `4a-mẫu clearSampleData xóa hẳn bản ghi demo- và bản ghi người dùng tạo dưới cha demo-, giữ bản ghi khác` (assert they are gone even with `includeTrashed`)
- [ ] **Step 2: Run them, confirm they fail.** `npx vitest run tests/plan/service/day-ui.test.ts tests/plan/service/sample.test.ts`
- [ ] **Step 3: Implement.** Sample cycle starts `addDays(startOfWeek(today, firstDay), -14)` so today is in week 3. Thresholds `null`. Use readable Vietnamese names starting with `Mẫu: `. Tactics cover both work days and the weekend so suggestions exist any day. `clearSampleData` uses one `store.batch` with `remove` and walks descendants with the parent maps already in `cascade.ts` (export what is needed).
- [ ] **Step 4: Gates green.**
- [ ] **Step 5: Commit** `feat(plan): xóa việc ngày, lưu nhiều việc một lô, dữ liệu mẫu`. No dev-server hand-off for this task (no screen yet); report the test count instead.

### Task 2: Sync runner (connection, ping test, automatic sync)

**Files:**

- Create: `src/core/sync/runner.ts`
- Modify: `src/core/sync/guard.ts` (header comment only: cross-tab safety now comes from the app's single-tab lock; the guard serialises sync, import and undo inside the tab)
- Test: `tests/core/sync/runner.test.ts`

**Interfaces:**

- Consumes: `Sync` (guarded), `KeyValue`, `RecordStore.subscribe`, `parseConnection`, `callScript`, `FetchFn`.
- Produces:

```ts
export interface RunnerState {
  connected: boolean;
  running: boolean;
  auto: boolean;
  status: SyncStatus | null;
}
export interface SyncRunner {
  state: ReadonlySignal<RunnerState>;
  init(): Promise<void>; // reads plan.connection, plan.autoSync, status
  connect(code: string): Promise<{ version: string }>; // ping, check service, then store
  disconnect(): Promise<void>; // del key + sync.forgetSyncState()
  syncNow(): Promise<SyncResult>; // manual; throws AppError
  setAuto(on: boolean): Promise<void>;
  start(): () => void; // subscribe + interval + one run on open; returns stop
  undoLastSync(): Promise<string>;
  restoreFromSheet(): Promise<void>;
  importText(text: string): Promise<void>; // parseBackup + sync.importData
}
export function createSyncRunner(opts: {
  sync: Sync;
  kv: KeyValue;
  store: RecordStore;
  fetch: FetchFn;
  service: string; // 'manager-plan'
  backup: SyncConfig['backup'];
  canSync: () => string | null; // error code or null
  afterSync?: () => Promise<unknown>; // called after a run with changedPhone > 0, outside the lock
  debounceMs?: number; // default 4000
  intervalMs?: number; // default 300000
}): SyncRunner;
```

- New error codes: `sync.bad_code`, `sync.wrong_service`, `sync.not_connected`. `canSync()`'s code is thrown as-is.

- [ ] **Step 1: Failing tests** (fake timers, fake `fetch`, memory kv and store, fake `Sync`):
  - `FR-SET-06 mã có khoảng trắng được nhận; mã Chi tiêu, sai dạng, mất mạng, sai khóa thì báo riêng và không lưu` (Review Focus 3)
  - `FR-SET-06 ngắt kết nối xóa mã và quên trạng thái đồng bộ`
  - `FR-DATA-04 sửa dữ liệu thì đồng bộ sau 4 giây kể từ lần sửa cuối, không đồng bộ nếu tắt tự động`
  - `FR-DATA-04 sửa trong lúc đang đồng bộ thì lượt sau vẫn gửi` (Review Focus 2)
  - `FR-DATA-04 sau một lượt có thay đổi chỉ thêm tối đa một lượt rồi dừng` (Review Focus 2)
  - `FR-DATA-04 tự đồng bộ khi mở và định kỳ 5 phút khi đã kết nối`
  - `FR-DATA-04 tự đồng bộ không chạy và đồng bộ tay báo plan.sample.present khi canSync trả mã`
  - `FR-DATA-05 lỗi của lượt tự động chỉ vào state.status, không ném ra ngoài`
  - `FR-DATA-02 sau lượt đồng bộ có thay đổi thì chạy afterSync ngoài khóa` (Review Focus 4: assert `afterSync` runs after the guarded `syncNow` promise settles, using a fake lock that records nesting)
  - `FR-DATA-07 importText sai định dạng thì báo lỗi, không đổi dữ liệu`
- [ ] **Step 2: Run them, confirm they fail.**
- [ ] **Step 3: Implement.** Store notifications call `sync.markDirty()` and restart the debounce timer; notifications during a run also do so (the follow-up run is cheap and `skipped`). `state` is a signal updated after every call. Trim the code before `parseConnection`.
- [ ] **Step 4: Gates green.**
- [ ] **Step 5: Commit** `feat(sync): bộ chạy đồng bộ: lưu mã kết nối, kiểm tra, tự đồng bộ`. No dev-server hand-off (no screen yet).

### Task 3: App frame, single-tab lock, boot and routing

**Files:**

- Create: `src/app/tab-lock.ts`, `src/app/boot.ts`, `src/core/ui/router.ts`, `src/plan/ui/PlanApp.tsx`, `src/plan/ui/plan-context.ts`, `src/plan/ui/errors.ts`, `src/plan/ui/theme.ts`
- Modify: `src/app/App.tsx`, `src/main.tsx`, `src/styles.css`, `src/core/i18n/vi.ts`, `src/core/i18n/en.ts`
- Delete: `src/plan/PlanHome.tsx`
- Test: `tests/app/shell.test.tsx` (rewrite), `tests/app/tab-lock.test.ts`, `tests/core/ui/router.test.ts`

**Interfaces:**

- Consumes: `createSyncRunner`, `guardSync`, `createSync`, `indexedDbAdapter`, `indexedDbKv`, `openPlanStore`, `PLAN_DB_STORES`, `PLAN_TABLES`, `PLAN_BACKUP`, `planGuideRows`, `afterSync`, `hasSampleData`.
- Produces:
  - `holdTabLock(name: string, onWaiting: () => void, locks?: LockManager | null): Promise<void>` — resolves once this tab holds the lock, held until the tab closes (the callback returns a promise that never settles). It first asks with `{ ifAvailable: true }`; a `null` lock means another tab holds it, so it calls `onWaiting` and then queues a normal request. No `navigator.locks` → resolves at once. Uses its own `TabLockManager` type (`request(name, options, cb)`), not the guard's `LockManager`.
  - `bootPlan(opts?: { adapter?: StorageAdapter; kv?: KeyValue; fetch?: FetchFn; now?: () => Date }): Promise<PlanServices>`.
  - `interface PlanServices { ctx: PlanCtx; runner: SyncRunner }`, with `PlanServicesContext` and `usePlan(): PlanServices & { version: number }` in `plan-context.ts`. `version` comes from a signal bumped by `store.subscribe`, so components re-read services after any write.
  - `route: ReadonlySignal<string>`, `navigate(path: string): void` in `router.ts`.
  - `errorText(e: unknown): { message: string; code?: string }` in `errors.ts`.
  - `applyTheme(s: Pick<Settings, 'theme' | 'fontScale'>): void`, which sets `data-theme` and a font-size scale on `<html>`.
  - `App(props: { services?: Promise<PlanServices> })`. Tests pass services built on a memory adapter; `main.tsx` takes the tab lock, then calls `bootPlan()`.
- Plan bottom tab bar shows **Hôm nay** and **Cài đặt** only; each is a stub heading in this task.

- [ ] **Step 1: Failing tests**
  - `FR-NAV-02 chuyển giữa Kế hoạch và Chi tiêu bằng một chạm` (route-based now)
  - `4a-định tuyến đường lạ hoặc trống mở #/plan/today; nút Back theo lịch sử`
  - `4a-khóa tab: tab thứ hai chờ, tab đầu đóng thì tab hai mở với dữ liệu mới` (Review Focus 5; fake `LockManager`, shared fake-indexeddb)
  - `4a-khóa tab: tab chờ hiện "Manager đang mở ở tab khác"`
  - `4a-khóa tab: không có navigator.locks thì mở ngay`
  - `NFR-USE-05 errorText: mã đã biết ra câu dễ hiểu, mã lạ ra câu chung kèm mã`
  - `FR-SET-05 applyTheme đặt data-theme và cỡ chữ`
  - Keep `Khung hiện nhãn phiên bản`.
- [ ] **Step 2: Run them, confirm they fail.**
- [ ] **Step 3: Implement.** CSS custom properties for colours in light and dark (`[data-theme]` overrides `prefers-color-scheme`), a bottom tab bar fixed to the bottom, and buttons with `min-height: 44px`. Add a `Playwright` dev dependency only in Task 8. The language switch moves to Settings in Task 7; until then keep the footer button.
- [ ] **Step 4: Gates green.**
- [ ] **Step 5: Commit** `feat(app): khung ứng dụng, khóa một tab, khởi động và định tuyến`. Hand-off: link `http://localhost:5173/#/plan/today`; tell the user to open a second tab and check the message.

### Task 4: Today screen and task detail

**Files:**

- Create: `src/plan/ui/TodayScreen.tsx`, `src/plan/ui/RatingControl.tsx`, `src/plan/ui/TaskSheet.tsx`, `src/plan/ui/ScoreBar.tsx`, `src/plan/ui/use-today.ts`
- Modify: `src/plan/ui/PlanApp.tsx`, i18n files
- Test: `tests/plan/ui/today.test.tsx`

**Interfaces:**

- Consumes: `dayAgenda`, `dayScore`, `overlaps`, `runningCycles`, `weekOf`, `rateDayTask`, `moveDayTask`, `saveDayTask`, `deleteDayTask`, `getSettings`, `usePlan`.
- Produces:
  - `useToday(now?: () => Date): Ymd`, a signal-backed date that re-checks every 30 s and on `visibilitychange`.
  - `RatingControl(props: { value: Percent | null; onRate(p: Percent): void })`. One tap opens the five levels; a second tap saves.
  - `ScoreBar(props: { score: Record<Group, Score> })`.

- [ ] **Step 1: Failing tests**
  - `FR-DAY-05 Hôm nay liệt kê việc theo giờ, làm nổi bật việc đang đến giờ, hiện điểm ngày theo nhóm bằng tên trong Cài đặt`
  - `NFR-USE-02 đánh giá một việc từ Hôm nay bằng 2 chạm` (count `userEvent.click` calls)
  - `FR-REV-01 chỉ việc 100% tính là xong; nhóm không có việc hiện —`
  - `FR-DAY-04 hai việc trùng giờ cùng có dấu cảnh báo`
  - `FR-DAY-03 dời việc sang ngày khác; việc 100% không có nút Dời`
  - `NFR-USE-04 xóa việc hỏi xác nhận rồi mới xóa`
  - `FR-DAY-05 có lối vào Lên kế hoạch ngày mai và Tổng kết ngày; đã tổng kết thì hiện Đã tổng kết`
  - `FR-DAY-05 không có chu kỳ đang chạy thì giải thích và gợi ý dữ liệu mẫu`
  - `FR-DAY-05 qua nửa đêm thì Hôm nay chuyển sang ngày mới` (Review Focus 1)
  - `FR-DAY-05 việc ngày mất cha vẫn hiện, không lỗi` (Review Focus 4)
- [ ] **Step 2: Run them, confirm they fail.**
- [ ] **Step 3: Implement.** The task sheet is an in-page panel (not a route). It shows the parent chain names read-only, a comment field saved with the rating, time edit through `saveDayTask`, Dời with a date input, and Xóa.
- [ ] **Step 4: Gates green.**
- [ ] **Step 5: Commit** `feat(plan): màn hình Hôm nay, đánh giá, dời, xóa việc`. Hand-off: link `#/plan/today`. Until Task 7 there is no button for sample data, so add a temporary dev-only route `#/plan/dev/sample` that loads it (`import.meta.env.DEV` only). Remove it in Task 7.

### Task 5: Plan a day

**Files:**

- Create: `src/plan/ui/PlanDayScreen.tsx`, `src/plan/ui/TaskForm.tsx`
- Modify: `src/plan/ui/PlanApp.tsx`, i18n files
- Test: `tests/plan/ui/plan-day.test.tsx`

**Interfaces:**

- Consumes: `suggestDay`, `saveDayTasks`, `saveDayTask`, `dayAgenda`, `deleteDayTask`.
- Produces: `TaskForm(props: { date: Ymd; task?: DayTask; onDone(): void })`. It is reused by `TaskSheet` for time edits if convenient (builder's call).

- [ ] **Step 1: Failing tests**
  - `NFR-USE-01 lên kế hoạch 5 việc từ đề xuất trong ≤ 10 chạm` (from Today: link + Lưu)
  - `FR-DAY-02 đề xuất mặc định được chọn hết; bỏ chọn thì không lưu việc đó`
  - `FR-DAY-02 bấm Lưu hai lần không tạo việc trùng` (Review Focus 5)
  - `FR-DAY-01 thêm tay bắt buộc chọn nhiệm vụ tuần; giờ kết thúc trước giờ bắt đầu thì báo lỗi dễ hiểu`
  - `FR-DAY-01 việc Công việc vào ngày không làm việc hoặc ngoài tuần thì hỏi xác nhận, đồng ý thì lưu`
  - `FR-DAY-01 chuyển Hôm nay / Ngày mai; ngày khác qua ô ngày`
  - `FR-DAY-01 việc đã có của ngày đó hiện dưới đề xuất, sửa và xóa được`
- [ ] **Step 2: Run them, confirm they fail.**
- [ ] **Step 3: Implement.** Disable "Lưu" while saving. After saving, the saved items leave the suggestion list (they are now planned).
- [ ] **Step 4: Gates green.**
- [ ] **Step 5: Commit** `feat(plan): lên kế hoạch ngày từ đề xuất và thêm tay`. Hand-off: link `#/plan/day/<tomorrow>/plan`.

### Task 6: Day review

**Files:**

- Create: `src/plan/ui/DayReviewScreen.tsx`
- Modify: `src/plan/ui/PlanApp.tsx`, i18n files
- Test: `tests/plan/ui/day-review.test.tsx`

**Interfaces:**

- Consumes: `dayReviewView`, `saveDayReview`, `completeDayReview`, `rateDayTask`, `RatingControl`, `ScoreBar`.

- [ ] **Step 1: Failing tests**
  - `FR-REV-02 việc chưa đánh giá hiện trước và đánh giá ngay tại chỗ; điểm ngày cập nhật`
  - `FR-REV-02 lưu điều biết ơn, một câu, ghi chú; mở lại vẫn còn`
  - `FR-REV-02 Hoàn tất đặt doneAt; sau đó vẫn sửa được`
  - `FR-REV-02 có lối tắt sang lên kế hoạch ngày mai`
- [ ] **Step 2: Run them, confirm they fail.**
- [ ] **Step 3: Implement.** Text fields save when they lose focus (no separate save button); "Hoàn tất" saves pending text first.
- [ ] **Step 4: Gates green.**
- [ ] **Step 5: Commit** `feat(plan): màn hình tổng kết ngày`. Hand-off: link `#/plan/day/<today>/review`.

### Task 7: Settings

**Files:**

- Create: `src/plan/ui/SettingsScreen.tsx`, `src/plan/ui/settings/SheetSection.tsx`, `src/plan/ui/settings/DataSection.tsx`, `src/plan/ui/settings/PrefsSection.tsx`, `src/plan/ui/settings/SampleSection.tsx`
- Modify: `src/plan/ui/PlanApp.tsx`, `src/app/App.tsx` (remove footer language button), i18n files; remove the dev-only `#/plan/dev/sample` route
- Test: `tests/plan/ui/settings.test.tsx`, `tests/app/shell.test.tsx` (language test moves here)

**Interfaces:**

- Consumes: `SyncRunner`, `getSettings`, `saveSettings`, `exportBackup`, `backupFileName`, `PLAN_BACKUP`, `hasSampleData`, `loadSampleData`, `clearSampleData`, `setLang`, `applyTheme`.

- [ ] **Step 1: Failing tests**
  - `FR-SET-06 dán mã, kiểm tra, kết nối; mã Chi tiêu bị từ chối với câu dễ hiểu`
  - `FR-SET-06 ngắt kết nối hỏi xác nhận`
  - `FR-DATA-05 hiện lần đồng bộ thành công gần nhất, lỗi gần nhất và các dòng bị từ chối kèm lý do`
  - `FR-DATA-04 bật/tắt tự đồng bộ`
  - `FR-DATA-06 hoàn tác lần nhận hỏi xác nhận rồi gọi runner.undoLastSync`
  - `FR-DATA-08 khôi phục từ Bảng tính hỏi xác nhận`
  - `FR-DATA-07 xuất file JSON tên theo backupFileName; nhập file hỏi xác nhận rồi thay dữ liệu`
  - `FR-SET-01 sửa ngày làm việc, khoảng giờ làm việc, giờ rảnh, ngày đầu tuần, độ dài một ô; giá trị sai báo lỗi dễ hiểu`
  - `FR-SET-02 đổi tên nhóm thì Hôm nay hiện tên mới`
  - `FR-SET-03 đổi ngưỡng đạt từng nhóm`
  - `FR-SET-04 đổi ngôn ngữ cập nhật giao diện ngay, không tải lại`
  - `FR-SET-05 chọn sáng / tối / theo hệ thống và cỡ chữ`
  - `4a-mẫu nút nạp/xóa dữ liệu mẫu chỉ hiện khi chưa kết nối; đang có mẫu thì không kết nối được`
- [ ] **Step 2: Run them, confirm they fail.**
- [ ] **Step 3: Implement.** Export uses a Blob download link. Import uses a file input then `runner.importText`. Show the sync indicator (idle / running / error dot) in the Plan header, fed by `runner.state`.
- [ ] **Step 4: Gates green.**
- [ ] **Step 5: Commit** `feat(plan): màn hình Cài đặt: Bảng tính, đồng bộ, dữ liệu, tùy chọn, dữ liệu mẫu`. Hand-off: link `#/plan/settings`; tell the user to load sample data there, then walk Today → plan tomorrow → review.

### Task 8: Browser tests of the main flows

**Files:**

- Create: `playwright.config.ts`, `e2e/flows.spec.ts`
- Modify: `package.json` (dev dependency `@playwright/test`, script `"test:e2e": "playwright test"`), `vitest.config.ts` only if `e2e/` gets picked up, `.gitignore` (`test-results/`, `playwright-report/`), `eslint.config.js` if needed
- Run once: `npx playwright install chromium firefox`

**Interfaces:**

- Consumes: the built app served by `vite preview` (Playwright `webServer`), the Settings sample-data button.

- [ ] **Step 1: Write the tests** (they pass only if Tasks 3–7 work; run against Chromium and Firefox at 360×740):
  - `NFR-USE-02 đánh giá việc từ Hôm nay`
  - `NFR-USE-01 lên kế hoạch ngày mai từ đề xuất`
  - `FR-REV-02 hoàn tất tổng kết ngày`
  - `4a-khóa tab: trang thứ hai cùng trình duyệt thấy thông báo, đóng trang đầu thì trang hai mở`
  - `NFR-USE-03 không có vùng chạm nào nhỏ hơn 44 px trên Hôm nay, Lên kế hoạch, Tổng kết, Cài đặt` (measure every button, link and input)
- [ ] **Step 2: Run** `npm run build && npm run test:e2e`. Expected: all pass in both browsers. Fix any app bug found in the owning screen, with a component test for it.
- [ ] **Step 3: Gates green**, including `npm run test:e2e`.
- [ ] **Step 4: Commit** `test(e2e): kiểm tra luồng chính trên trình duyệt cỡ điện thoại`. Hand-off: link `#/plan/settings` and a short walk-through of all of 4a for the user to try.
- [ ] **Step 5: Update notes.** In `docs/superpowers/notes/2026-12-13-phase2-viec-de-lai.md`, mark the Phase 4 single-tab item done (`Đã xong ở phase 4a`). Commit with the same message style.

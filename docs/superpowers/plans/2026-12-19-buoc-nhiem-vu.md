# Bước của nhiệm vụ 12 tuần — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Nhiệm vụ 12 tuần có danh sách bước gốc (bảng "Bước"); việc tuần và việc ngày trỏ tới bước theo tên; tích ở đâu cũng là một; tiến độ theo bước.

**Architecture:** Bảng mới `steps` (store + trang Sheet) và service `src/plan/service/step.ts` là nơi duy nhất đổi bước. Hàm chuẩn hóa idempotent `normalizeSteps` chạy khi mở app và sau mỗi lần đồng bộ, thay cho chuyển dữ liệu một lần. Lõi đồng bộ được dạy bỏ qua bảng mà script cũ trên Sheet chưa biết (không coi là bị xóa).

**Tech Stack:** Preact 11, signals, Vitest + Testing Library, Playwright, Apps Script dựng bởi `npm run build:gas`.

**Spec:** `docs/superpowers/specs/2026-12-19-buoc-nhiem-vu-design.md` (đọc toàn bộ; mục "Chuyển dữ liệu cũ", "Đồng bộ và sửa tên/xóa", "Tiến độ", "Việc ngày có bước và điểm" là luật cứng).

## Global Constraints

- So sánh tên bước: `stepKey(name) = name.normalize('NFC').trim()`; tên lưu ở dạng đã trim, không tiền tố `[x] `.
- Tên bước duy nhất trong một nhiệm vụ (`tacticId`). Một bước có thể được xếp vào nhiều tuần, nhiều ngày.
- Không tự chuyển bước dở sang tuần/ngày sau. Không đổi luật điểm (`service/score.ts`).
- Không ghi Sheet cũ của v1; không sửa `../ct02`; không mở `../ct02/CLAUDE.local.md`. Không dữ liệu thật, không bí mật; không `git add -f` dưới `.superpowers`.
- Không sửa tay `dist-gas/`; đổi bảng thì chạy `npm run build:gas`.
- Mọi chuỗi mới có `vi` và `en`; chữ repo tiếng Việt; xóa khóa i18n không còn dùng.
- Nút chỉ biểu tượng có `aria-label` + `title`; vùng chạm ≥ 44 px; 360 px không tràn ngang; xong không chỉ bằng màu (gạch ngang + ✓).
- Ranh giới ESLint giữ nguyên (`src/core` không import `plan`).
- Test: `within(...)`; `getAll*` chỉ dạng `within(x).getAll*` với số lượng chính xác; `waitFor` luôn có matcher; TDD thật. Tên test mang mã `FR-STEP-xx`.
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build && npm run build:gas` và `npx playwright test --project=chromium`.
- Commit tiếng Việt, kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` và `Claude-Session: https://claude.ai/code/session_01ESGuqsxGcqhkxvXsSqkbCj`.

## Subagent

Viết mã: `sonnet`, tuần tự. Review từng task: `haiku`. Review cuối: model chính (kèm ảnh 360 px).

## Review Focus

1. Script cũ trên Sheet (không trả trang "Bước"): đồng bộ nhiều lần liên tiếp không xóa bước nào trong máy, có nhắc cập nhật script (test ở Task 4).
2. Trang "Việc ngày" cũ chưa có cột "Các bước": việc ngày vẫn đồng bộ, `steps` trong máy giữ nguyên (test ở Task 4).
3. Hai máy cùng tạo bước trùng tên → chuẩn hóa gộp một, tham chiếu còn nguyên; chạy lần hai không ghi gì (test ở Task 3).
4. Đã tự đánh giá việc ngày rồi tích/bỏ tích bước → đánh giá tay giữ nguyên (test ở Task 1).
5. Đổi tên bước trùng tên bước khác → từ chối; đổi tên hợp lệ → việc tuần/ngày trỏ theo tên mới (test ở Task 1).

---

### Task 1: Bảng Bước, kiểu dữ liệu và service bước

**Files:** Modify `src/plan/model/types.ts`, `src/plan/sheet/tables.ts`, `src/plan/service/cascade.ts`, `src/plan/service/week.ts`, `src/plan/service/day.ts`, `src/plan/ui/errors.ts`, `src/core/i18n/{vi,en}.ts`. Create `src/plan/service/step.ts`. Test `tests/plan/service/step.test.ts`, `tests/plan/sheet/tables.test.ts` (thêm).

**Interfaces — Produces:**

```ts
// types.ts
export interface Step extends BaseRecord { tacticId: string; name: string; order: number | null; done: boolean; doneOn?: Ymd }
// WeekTask.steps: string[]  — tên bước được xếp (đổi chú thích; không còn [x])
// DayTask.steps?: string[]  — tên bước xếp cho ngày;  DayTask.autoPercent?: boolean — percent=100 do tích đủ bước (không lên Sheet)
// step.ts
export const stepKey: (name: string) => string;
export function stepsOf(ctx: PlanCtx, tacticId: string): Step[];            // sống, theo order rồi name
export function findStep(ctx: PlanCtx, tacticId: string, name: string): Step | undefined; // so bằng stepKey
export function stepWeeks(ctx: PlanCtx, step: Step): number[];             // tuần (tăng dần, không lặp) của việc tuần cùng nhiệm vụ có tên bước
export function saveStep(ctx: PlanCtx, input: { id?: string; tacticId: string; name: string }): Promise<Step>;
export function moveStep(ctx: PlanCtx, id: string, dir: -1 | 1): Promise<void>;
export function deleteStep(ctx: PlanCtx, id: string): Promise<void>;
export function setStepDone(ctx: PlanCtx, id: string, done: boolean): Promise<void>;
export interface StepChoice { step: Step; weeks: number[]; leftover: boolean }
export function stepChoices(ctx: PlanCtx, tacticId: string, opts: { week?: number; keep?: string[] }): StepChoice[];
```

Luật:
- `STEPS` TableDef (`key 'steps'`, sheet `'Bước'`, prefix `'st'`, `nameField 'name'`, `late: true` — trường này do Task 4 thêm vào `TableDef`; ở task này khai báo kèm chú thích và Task 4 làm cho nó có tác dụng; nếu typecheck chặn thì thêm luôn `late?: boolean` vào `TableDef` trong `src/core/sheet/types.ts` với chú thích "Trang thêm sau; script cũ có thể chưa có"). Cột: `SCOPE('Chu kỳ', 'tacticId', [tactics.goalId, goals.cycleId], 'cycles')`, `SCOPE('Mục tiêu', 'tacticId', [tactics.goalId], 'goals')`, `PARENT('Nhiệm vụ 12 tuần', 'tacticId', 'tactics', ['Chu kỳ', 'Mục tiêu'], true)`, `{ 'Tên bước', name, text, required, maxLength 200 }`, `{ 'STT', order, int }`, `{ 'Xong', done, bool }`, `{ 'Xong ngày', doneOn, date }`. `sort: by('tacticId', 'order', 'name')`, `validate: unique('steps', 'name', 'Tên bước', ['tacticId'])`. Đặt ngay sau `TACTICS` trong `PLAN_TABLES`.
- `DAY_TASKS` thêm `{ header: 'Các bước', field: 'steps', type: 'lines', optional: true }` sau cột "Mô tả" (optional: Sheet cũ thiếu cột thì bảng vẫn đọc được). Không thêm kiểm tra "tên bước phải tồn tại" ở Sheet (spec: tên lạ thì tạo bước, Task 3).
- `cascade.ts`: `CHILDREN.tactics` thêm `{ table: 'steps', field: 'tacticId' }`; `TOP_DOWN` thêm `'steps'` ngay sau `'tactics'`.
- `saveStep`: trim; rỗng → `AppError('plan.step.name_required')`; trùng `stepKey` với bước khác cùng nhiệm vụ → `AppError('plan.step.duplicate', name)`. Tạo mới: `order` = max order + 1 (null coi là 0), `done false`. Đổi tên: trong một `store.batch` thay tên cũ bằng tên mới trong `steps` của mọi việc tuần (cùng `tacticId`) và việc ngày (việc tuần cha cùng `tacticId`).
- `deleteStep`: một batch: gỡ tên khỏi mọi việc tuần/ngày như trên rồi `trash('steps', id)`.
- `moveStep`: đổi `order` với bước kề trong `stepsOf` (gán lại order 1..n cho cả danh sách); ở biên thì không làm gì.
- `setStepDone`: một batch: bước `done`, `doneOn = today(ctx)` khi xong, bỏ `doneOn` khi bỏ tích. Rồi với mỗi việc ngày sống có `steps` chứa tên bước (việc tuần cha cùng `tacticId`): `allDone` = mọi tên trong `steps` của nó trỏ tới bước đã xong. `allDone && percent == null` → `percent 100, autoPercent true`. `!allDone && autoPercent` → `percent null`, xóa `autoPercent`. Còn lại không đổi.
- `rateDayTask` và `moveDayTask` (day.ts) xóa `autoPercent` khỏi bản ghi.
- `saveWeekTasks`: khi `d.steps` có mặt, chuẩn tên bằng trim; với việc tuần đã có, các tên bị bỏ khỏi tuần cũng bị gỡ khỏi `steps` của việc ngày con (cùng batch).
- `DayTaskInput.steps?: string[]`: bỏ qua = giữ; tên không có trong `steps` của việc tuần cha → `AppError('plan.day.step_not_in_week', name)`; lưu vào `rec.steps` chỉ khi khác rỗng hoặc bản cũ có.
- `stepChoices`: bước chưa xong + bước đã xong có tên trong `keep`. `weeks = stepWeeks`; `leftover` = chưa xong và có tuần < `opts.week`. Sắp: chưa xong & chưa xếp tuần nào → leftover → chưa xong còn lại → đã xong; trong nhóm theo `order`.
- i18n lỗi: `plan.step.name_required` 'Bước cần có tên' / 'A step needs a name'; `plan.step.duplicate` 'Nhiệm vụ đã có bước "{0}"' theo cách `errors.ts` đang ghép tham số; `plan.day.step_not_in_week` 'Bước "{0}" chưa được xếp vào việc tuần này'.

- [ ] Test đỏ trong `step.test.ts` (dùng `setup`/`addTactic` của `tests/plan/service/helpers5.ts`): `FR-STEP-01` tạo 3 bước → order 1,2,3; tên "  Chương 1 " lưu "Chương 1"; trùng (kể cả khác khoảng trắng) ném `plan.step.duplicate`; `FR-STEP-02` đổi tên "Chương 3"→"Ch. 3" sửa `steps` của việc tuần và việc ngày; đổi sang tên bước khác ném duplicate và không đổi gì; `FR-STEP-03` xóa bước gỡ tên khỏi việc tuần/ngày, bước vào thùng rác; `FR-STEP-04` `moveStep` lên/xuống và ở biên không đổi; `FR-STEP-05` việc ngày steps [A,B], tích A → percent null; tích B → 100 & autoPercent; bỏ tích B → null; `FR-STEP-06` việc ngày đã `rateDayTask` 50 rồi tích đủ → vẫn 50; bỏ tích → vẫn 50; `FR-STEP-07` bỏ bước khỏi việc tuần gỡ khỏi việc ngày con; việc ngày chọn tên ngoài việc tuần ném `plan.day.step_not_in_week`; `FR-STEP-08` `stepChoices` tuần 4: thứ tự [chưa xếp, còn dở (tuần 3, leftover true), đã xếp tuần 5], bước xong bị loại trừ khi có trong `keep`; `stepWeeks` = [3, 4].
- [ ] Test bảng (`tables.test.ts`): `FR-STEP-09` `PLAN_TABLES` có 'steps' ngay sau 'tactics'; cột "Các bước" của "Việc ngày" là optional.
- [ ] Chạy test thấy FAIL; viết mã; thấy PASS; chạy gates (cập nhật snapshot/test có sẵn nào liệt kê bảng nếu đỏ vì thêm bảng, ghi lý do trong report).
- [ ] Commit `feat(plan): bảng Bước và service bước (thêm, đổi tên, xóa, sắp, tích)`.

### Task 2: Tiến độ theo bước

**Files:** Modify `src/plan/service/progress.ts`; Test `tests/plan/service/progress.test.ts` (thêm).

**Interfaces — Consumes:** `stepsOf`, `findStep`, `Step` (Task 1). Produces: không đổi API của `progressIndex`.

Luật (thay phần có bước, giữ nguyên phần còn lại): nhiệm vụ có ≥1 bước sống → xong/tổng ×100 (tính cả bước chưa xếp); việc tuần có ≥1 tên trong `steps` trỏ tới bước sống → xong/số tên đó ×100; việc ngày có ≥1 tên như vậy → xong/số đó ×100; tên không trỏ tới bước nào bị bỏ qua khi đếm. Không có → luật hiện tại (việc tuần không còn dùng `parseSteps`). Dựng chỉ mục bước theo `tacticId` một lần.

- [ ] Test đỏ: `FR-STEP-10` nhiệm vụ 10 bước, xong 4, chỉ 4 bước được xếp → 40; `FR-STEP-11` việc tuần xếp [A,B,C], xong A → 33.3 (±0.1), bỏ qua việc ngày; `FR-STEP-12` việc ngày steps [A] với A xong, percent null → 100; việc ngày không steps vẫn = percent; `FR-STEP-13` nhiệm vụ không bước → TB việc tuần như cũ. Sửa test cũ FR-PROG-03 theo luật mới (bước giờ là bảng) và ghi trong report.
- [ ] FAIL → mã → PASS → gates.
- [ ] Commit `feat(plan): tiến độ theo bước cho nhiệm vụ, việc tuần, việc ngày`.

### Task 3: Chuẩn hóa bước (thay chuyển dữ liệu một lần)

**Files:** Create `src/plan/service/step-normalize.ts`; Modify `src/app/boot.ts`, `src/plan/service/sample.ts`; Test `tests/plan/service/step-normalize.test.ts`, `tests/plan/service/sample.test.ts` (thêm).

**Interfaces — Produces:** `export function normalizeSteps(ctx: PlanCtx): Promise<number>` — số bản ghi đã ghi; 0 thì không gọi `store` ghi gì.

Luật (một `store.batch`, chỉ ghi bản ghi thật sự đổi):
1. Gộp bước trùng `stepKey` trong cùng `tacticId`: giữ bản có `order` nhỏ nhất (null coi là vô cùng; hòa thì `createdAt` sớm hơn, rồi id), `done` = OR, `doneOn` sớm nhất trong các bản xong; các bản kia `trash`.
2. Mỗi việc tuần: mỗi dòng `steps` → bỏ `^\[[xX ]\] ?`, trim, bỏ dòng rỗng, bỏ lặp theo `stepKey`; tên chưa có bước trong nhiệm vụ → tạo bước (`order` tiếp sau max, theo thứ tự tuần rồi dòng); dòng có `[x]`/`[X]` → bước `done true` (không đổi `doneOn`). Ghi lại `steps` tên chuẩn (tên của bước đã có nếu khớp stepKey).
3. Mỗi việc ngày có `steps`: như (2) với nhiệm vụ của việc tuần cha; tên chưa có trong `steps` của việc tuần cha thì thêm vào cuối `steps` việc tuần đó.
4. Bỏ qua bản ghi có cha mất tích.
- `boot.ts`: gọi `await normalizeSteps(ctx)` ngay sau khi tạo `ctx` (trước `runner.init()`), và `afterSync: async () => { await afterSync(ctx); await normalizeSteps(ctx); }` (giữ kiểu trả về runner chấp nhận).
- `sample.ts`: thay `steps` kiểu `[x]` của `demo-wt-w1` bằng bảng bước: nhiệm vụ `demo-tactic-w1` có 3 bước `demo-st-1..3` ("Chọn việc quan trọng nhất" xong, "Làm không gián đoạn", "Ghi lại kết quả"), việc tuần `demo-wt-w1` xếp cả 3; một việc ngày mẫu của w1 xếp bước 2. `clearSampleData` đã duyệt `PLAN_STORES` nên tự xóa.

- [ ] Test đỏ: `FR-STEP-14` việc tuần `['[x] Chương 1', 'Chương 2']` → 2 bước (Chương 1 xong), việc tuần `['Chương 1','Chương 2']`; chạy lần hai trả 0; `FR-STEP-15` hai việc tuần tuần 3 và 4 cùng nhiệm vụ đều có "Chương 2" → 1 bước; `FR-STEP-16` hai bước trùng "Chương 1" (một xong) → còn 1, done true, tham chiếu việc tuần/ngày giữ nguyên; `FR-STEP-17` việc ngày steps ["Chương 9"] lạ → tạo bước và thêm vào việc tuần cha; `FR-STEP-18` (sample) sau `loadSampleData` có 3 bước demo, `normalizeSteps` trả 0.
- [ ] FAIL → mã → PASS → gates.
- [ ] Commit `feat(plan): chuẩn hóa bước khi mở app và sau đồng bộ; dữ liệu mẫu có bước`.

### Task 4: Đồng bộ khi script cũ chưa có trang "Bước"

**Files:** Modify `src/core/sheet/types.ts` (nếu Task 1 chưa thêm), `src/core/sync/engine.ts`, `gas/core.js`, `src/plan/ui/settings/SheetSection.tsx`, `src/core/i18n/{vi,en}.ts`; Test `tests/core/sync/engine.test.ts` (thêm, dùng `fixtures.ts` có sẵn), `tests/plan/sheet/sync-plan.test.ts` (thêm), `tests/plan/ui/settings.test.tsx` (thêm).

**Interfaces — Produces:**
- `TableDef.late?: boolean` — trang thêm sau; script cũ không biết.
- Script: phản hồi `pull` và `digest` thêm `names: EDIT_NAMES`.
- `PullCache` thêm `names?: string[]`; `LastReport` thêm `missingSheets: string[]`.

Luật: sau khi có `pulled` (mới hoặc từ cache), `known = names` của phản hồi (digest/pull; cache giữ `names`). `missing = cfg.tables.filter(t => t.late && !(known ?? []).includes(t.sheet))`. Mọi bước gộp, gửi, dựng bản mốc (`base`), trang xem và kiểm tra "không đổi gì" chỉ dùng các bảng còn lại: bản ghi trong máy của bảng thiếu không bị đụng, không gửi, không vào mốc. `summary().missingSheets = missing.map(t => t.sheet)`. Script mới có `names` gồm "Bước" nên trang được tạo ở lần ghi đầu (writeEdit_ hiện có). `SheetSection` hiện khi `missingSheets.length > 0`: `plan.settings.status.oldScript` = 'Script trên Sheet chưa có trang {sheets}. Dán lại script mới (dist-gas/Plan.gs) và tạo phiên bản triển khai mới; trong lúc chờ, dữ liệu này chỉ lưu trong máy.' / 'The Sheet script has no {sheets} page yet. Paste the new script (dist-gas/Plan.gs) and deploy a new version; until then this data stays on this device.'. Chạy `npm run build:gas`, commit `dist-gas/` nếu repo đang theo dõi nó (theo cách các commit trước làm).

- [ ] Test đỏ: `FR-STEP-19` (engine) bảng late, phản hồi không có `names`: có bản ghi trong máy và mốc cũ chứa nó → sau 2 lần sync bản ghi vẫn sống, không có trong gói gửi, `lastReport.missingSheets` = [tên trang]; phản hồi có `names` gồm trang → bản ghi được gửi; `FR-STEP-20` (sync-plan) trang "Việc ngày" không có cột "Các bước": việc ngày vẫn được gộp, `steps` trong máy giữ nguyên; `FR-STEP-21` (UI) `lastReport.missingSheets=['Bước']` → hiện câu nhắc.
- [ ] FAIL → mã → PASS → gates (kể cả `build:gas`).
- [ ] Commit `feat(sync): bỏ qua trang script cũ chưa biết thay vì coi là bị xóa; nhắc cập nhật script`.

### Task 5: Danh sách bước ở trang nhiệm vụ 12 tuần

**Files:** Create `src/plan/ui/steps/StepList.tsx`; Modify `src/plan/ui/cycle/TacticScreen.tsx`, `src/styles.css`, `src/core/i18n/{vi,en}.ts`; Test `tests/plan/ui/step-list.test.tsx`.

**Interfaces — Consumes:** Task 1 (`stepsOf`, `stepWeeks`, `saveStep`, `moveStep`, `deleteStep`, `setStepDone`). Produces: `export function StepList({ tacticId }: { tacticId: string })`.

Giao diện: thẻ "Các bước" (h2) với ＋ (tone `'add'`) mở ô nhập "Tên bước" (Enter lưu, giữ ô mở để nhập tiếp, Esc/Hủy đóng). Mỗi dòng: ô tích (aria-label `plan.step.toggle` 'Xong: {name}'), tên (xong → `<s>` + " ✓"), nơi đã xếp nhỏ ("Tuần 3, 4" `plan.step.weeks` hoặc "Chưa xếp" `plan.step.unscheduled`), các nút biểu tượng ↑ ↓ ✏️ 🗑 (aria-label + title: `plan.step.up/down/rename/delete` có `{name}`). Sửa tên tại chỗ. Xóa qua `ConfirmButton` có sẵn với câu `plan.step.confirmDelete` 'Xóa bước "{name}"? Tiến độ sẽ thay đổi.'. Nút lọc "Chưa xong" (`plan.step.filterOpen`, `aria-pressed`) tạm ẩn bước xong. Lỗi hiện qua `useRun`/`NoticeView`. Dòng không tràn ở 360 px (tên xuống dòng, nút gọn một hàng). Đặt thẻ trong `TacticScreen` sau phần hoạt động.

- [ ] Test đỏ: `FR-STEP-22` thêm 2 bước qua ô nhập → 2 dòng theo thứ tự; `FR-STEP-23` tích → tên trong `<s>` và còn hiển thị; bật "Chưa xong" → ẩn, tắt → hiện; `FR-STEP-24` dòng hiện "Tuần 3, 4" / "Chưa xếp"; `FR-STEP-25` xóa cần xác nhận rồi mới mất; đổi tên trùng hiện lỗi; mọi nút có `title`.
- [ ] FAIL → mã → PASS → gates.
- [ ] Commit `feat(plan): danh sách bước ở trang nhiệm vụ 12 tuần`.

### Task 6: Chọn bước khi lên kế hoạch tuần và ngày

**Files:** Create `src/plan/ui/steps/StepPicker.tsx`; Modify `src/plan/ui/week/WeekTaskForm.tsx`, `src/plan/ui/week/PlanWeek.tsx`, `src/plan/ui/week/WeekTaskItem.tsx` (EditForm), `src/plan/ui/TaskForm.tsx`, `src/styles.css`, `src/core/i18n/{vi,en}.ts`; Test `tests/plan/ui/step-picker.test.tsx`.

**Interfaces — Consumes:** `stepChoices`, `saveStep` (Task 1). Produces:

```ts
export function StepPicker(props: {
  choices: StepChoice[]; value: string[]; onChange: (names: string[]) => void;
  label: string; onAdd?: (name: string) => Promise<void>;
}): JSX.Element | null; // null khi không có lựa chọn và không có onAdd
```

`fieldset` với `legend` = `label`, mỗi lựa chọn một checkbox (tên; nhãn phụ "còn dở" `plan.step.leftover` khi leftover; "Tuần 2" khi đã xếp tuần khác). `onAdd` có thì thêm ô "＋ Bước mới" (Enter: tạo bước trong nhiệm vụ rồi chọn luôn). Nơi dùng:
- `WeekTaskForm` và mỗi bản nháp trong `PlanWeek`: `stepChoices(ctx, tacticId, { week, keep: value })`, label `plan.step.pickWeek` 'Bước của tuần này', `onAdd` tạo bước; lưu vào `steps` khi `saveWeekTasks`. Đổi nhiệm vụ thì xóa lựa chọn.
- `EditForm` của việc tuần: như trên với `keep` = steps hiện tại.
- `TaskForm` (việc ngày): lựa chọn = các tên trong `steps` của việc tuần đã chọn, map qua `findStep`, chưa xong trước; label `plan.step.pickDay` 'Bước của ngày'; không `onAdd`; lưu qua `DayTaskInput.steps`. Đổi việc tuần thì xóa lựa chọn.

- [ ] Test đỏ: `FR-STEP-26` WeekTaskForm tuần 4: checkbox theo thứ tự stepChoices, có nhãn "còn dở"; chọn 2 rồi lưu → `steps` của việc tuần = 2 tên; `FR-STEP-27` "＋ Bước mới" tạo bước và tự chọn; `FR-STEP-28` TaskForm chỉ liệt kê bước của việc tuần đã chọn; lưu → `DayTask.steps`; `FR-STEP-29` nhiệm vụ không có bước → picker không hiện trong TaskForm.
- [ ] FAIL → mã → PASS → gates.
- [ ] Commit `feat(plan): chọn bước khi lên kế hoạch tuần và việc ngày`.

### Task 7: Danh sách tích bước trên thẻ việc tuần và việc ngày; bỏ bước kiểu cũ

**Files:** Create `src/plan/ui/steps/StepChecklist.tsx`; Modify `src/plan/ui/week/WeekTaskItem.tsx`, `src/plan/ui/cycle/WeekList.tsx`, `src/plan/ui/TaskSheet.tsx`, `src/plan/ui/TodayScreen.tsx`, `src/core/i18n/{vi,en}.ts`; Delete `src/plan/service/steps.ts` và `toggleStep` trong `week.ts` (chuyển `parseSteps` regex vào `step-normalize.ts` nếu còn cần), `tests/plan/service/steps.test.ts`; sửa test cũ dùng bước kiểu `[x]`. Test `tests/plan/ui/step-checklist.test.tsx`, e2e `e2e/steps.spec.ts`.

**Interfaces — Consumes:** `findStep`, `setStepDone` (Task 1). Produces: `export function StepChecklist({ tacticId, names, label }: { tacticId: string; names: string[]; label: string })` — `ul.plain.steps` (aria-label = label), mỗi tên trỏ tới bước sống một checkbox (aria-label `plan.step.toggle`); xong → `<s>` + ✓; tích gọi `setStepDone`. Không có tên hợp lệ → null.

- `WeekTaskItem`: bỏ trình sửa bước cũ (ô thêm/sửa/xóa từng dòng, `formatSteps`/`parseSteps`, `toggleStep`); dòng "x/y bước" giữ, đếm qua bước thật; nút ☑ giờ mở `StepPicker` (Task 6) để đổi bước của tuần, lưu bằng `saveWeekTasks`; luôn hiện `StepChecklist` các bước đã xếp.
- `WeekList.tsx`: điều kiện "xong" của việc tuần tính qua bước thật (mọi tên đã xếp trỏ tới bước xong), không qua `parseSteps`.
- `TaskSheet` và dòng việc ngày ở `TodayScreen`: hiện `StepChecklist` cho `DayTask.steps` (nhiệm vụ = tactic của việc tuần cha). Tích đủ thì đánh giá hiện 100% (từ Task 1).
- Xóa khóa i18n `plan.week.editSteps` và các khóa bước cũ không còn dùng; thêm `plan.step.editWeek` 'Đổi bước của tuần' cho nút ☑.

- [ ] Test đỏ: `FR-STEP-30` thẻ việc tuần hiện checklist 2 bước; tích một → bước gốc xong, trang nhiệm vụ (render StepList) thấy gạch ngang; `FR-STEP-31` TaskSheet việc ngày steps [A]: tích A → RatingControl hiện 100%; `FR-STEP-32` (e2e 360×760, dữ liệu mẫu) mở trang nhiệm vụ mẫu w1 thấy 3 bước, tích "Làm không gián đoạn" ở thẻ việc tuần → trang nhiệm vụ thấy gạch ngang; không tràn ngang (`scrollWidth <= clientWidth`).
- [ ] FAIL → mã → PASS → gates; `grep -rn "parseSteps\|formatSteps\|toggleStep" src tests` chỉ còn trong `step-normalize` (nếu có).
- [ ] Commit `feat(plan): tích bước trên thẻ việc tuần, việc ngày; bỏ bước kiểu dòng chữ`.

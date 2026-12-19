# Chuỗi nhiệm vụ: tiến độ cộng dồn và tạo việc dễ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Tiến độ trung bình cộng dồn từ việc ngày lên tới mục tiêu dài hạn, hiển thị trên từng việc cha; tạo việc ở mọi cấp bằng ＋ với cha chọn sẵn, tạo cha ngay trong form.

**Architecture:** Một module service thuần `src/plan/service/progress.ts` tính % lúc hiển thị từ kho (không lưu, không đổi Sheet). UI đọc % qua một hàm dựng chỉ mục một lần mỗi lần vẽ. Tạo việc tái dùng form hiện có (`TaskForm`, form việc tuần trong `PlanWeek`, `TacticForm`) và `IconButton` tone `'add'`.

**Tech Stack:** Preact 11, signals, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-19-chuoi-nhiem-vu-tien-do-design.md` (đọc mục "Luật tiến độ", "Quyết định của người viết", "Giao diện", "Tạo việc").

## Global Constraints

- Không đổi bảng Sheet, `src/plan/sheet/tables.ts`, `gas/**`; không lưu % vào bản ghi.
- Không đổi luật điểm (`service/score.ts`); nhãn "Tiến độ" và "Điểm" ghi riêng.
- Ranh giới ESLint giữ nguyên (`src/plan` không import `finance`).
- Mọi chuỗi mới có `vi` và `en`; chữ trong repo tiếng Việt; xóa khóa i18n không dùng.
- Nút chỉ biểu tượng có `aria-label` + `title`; vùng chạm ≥ 44 px; WCAG AA sáng/tối; 360 px không tràn ngang. Xong không chỉ bằng màu ("✓ 100%").
- Tuần 13 không có ＋ tạo việc.
- Test: `within(...)`; `getAll*` chỉ dạng `within(x).getAll*` với số lượng chính xác; `waitFor` luôn có matcher; TDD thật. Tên test mang mã yêu cầu (dùng `FR-PROG-xx` cho tiến độ, `FR-ADD-xx` cho tạo việc).
- Không dữ liệu thật, không bí mật; không `git add -f` dưới `.superpowers`; không mở `../ct02/CLAUDE.local.md`; không sửa `../ct02`.
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build && npm run build:gas` và `npx playwright test --project=chromium`.
- Trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` và `Claude-Session: https://claude.ai/code/session_01ESGuqsxGcqhkxvXsSqkbCj`.

## Subagent

Viết mã: `sonnet`, tuần tự. Review từng task: `haiku`. Review cuối: model chính.

## Review Focus

1. Vòng lặp `LongGoal.parentId` (A→B→A) hoặc cha mất tích: tính tiến độ không treo, không ném lỗi (test ở Task 1).
2. Mục tiêu dài hạn `dropped` không kéo trung bình của cha; `achieved` = 100 (test ở Task 1).
3. Việc ngày tương lai chưa đánh giá kéo % xuống (40% khi 2/5 ngày 100%) (test ở Task 1).
4. Tạo cha trong form rồi hủy form ngoài: cha đã lưu vẫn còn, không có việc con mồ côi (test ở Task 4).
5. Tuần 13 và ngoài chu kỳ đang chạy: không có ＋ (test ở Task 3).

---

### Task 1: Hàm tính tiến độ

**Files:** Create `src/plan/service/progress.ts`; Test `tests/plan/service/progress.test.ts` (dùng `setup`/`addTactic` từ `tests/plan/service/helpers5.ts`).

**Interfaces — Produces:**

```ts
export type ProgressTable = 'dayTasks' | 'weekTasks' | 'tactics' | 'goals' | 'longGoals';
export interface Progress { value: number; done: boolean } // value 0–100, số thực
export interface ProgressIndex { of(table: ProgressTable, id: string): Progress }
export function progressIndex(ctx: PlanCtx): ProgressIndex;
export function formatProgress(p: Progress): string; // "45%" | "✓ 100%" (Math.round)
```

Luật đúng như spec "Luật tiến độ" + quyết định người dùng: việc ngày `percent ?? 0` (kể cả tương lai); việc tuần = trung bình của các phần có mặt {tỉ lệ bước xong×100 (`parseSteps`), trung bình việc ngày}; nhiệm vụ = TB việc tuần; mục tiêu = TB nhiệm vụ, `done`/100 nếu TB=100 hoặc `current>=target` (cả hai khác null) hoặc `achieved`; mục tiêu dài hạn = TB các con trực tiếp (mục tiêu có `longGoalId`, mọi chu kỳ kể cả đã kết thúc; mục tiêu dài hạn con), bỏ con `dropped`, `status==='achieved'` → 100; không con → 0; `done` = value ≥ 100. Dựng chỉ mục cha→con một lần (Map), ghi nhớ kết quả; đệ quy dài hạn có tập `visiting` để cắt vòng (nút đang thăm tính 0). id không tồn tại → `{value:0, done:false}`.

- [ ] Test đỏ (mỗi dòng một test): `FR-PROG-01` việc ngày null→0, 60→60; `FR-PROG-02` việc tuần 5 việc ngày [100,100,null,null,null] → 40; `FR-PROG-03` việc tuần chỉ bước 3/5 → 60, bước 3/5 + việc ngày [100] → 80, không gì → 0; `FR-PROG-04` nhiệm vụ = TB việc tuần (40, 80 → 60); `FR-PROG-05` mục tiêu TB nhiệm vụ, và `current 2 target 2` → `{value:100, done:true}`, `achieved` → 100; `FR-PROG-06` dài hạn: con mục tiêu 70 + con dài hạn `dropped` → 70; `status 'achieved'` → 100; `FR-PROG-07` vòng A↔B không treo, trả số hữu hạn; `FR-PROG-08` `formatProgress({value:44.6,done:false})==='45%'`, done → `'✓ 100%'`.
- [ ] Chạy `npx vitest run tests/plan/service/progress.test.ts` thấy FAIL, viết mã, thấy PASS; chạy gates.
- [ ] Commit `feat(plan): tính tiến độ cộng dồn trung bình từ việc ngày tới mục tiêu dài hạn`.

### Task 2: Hiển thị tiến độ và nhãn "Hoạt động"

**Files:** Create `src/plan/ui/ProgressTag.tsx`; Modify `week/WeekTaskItem.tsx`, `cycle/WeekList.tsx`, `cycle/GoalScreen.tsx` (hàng nhiệm vụ), `cycle/CycleScreen.tsx` (hàng mục tiêu), `cycle/TacticScreen.tsx`, `life/GoalTree.tsx`, `life/LongGoalScreen.tsx`, form việc ngày/tuần/nhiệm vụ (nhãn mô tả), `src/styles.css`, i18n; tests trong `tests/plan/ui/progress-ui.test.tsx` + cập nhật test cũ.

**Interfaces:** Consumes Task 1. Produces `ProgressTag({ progress }: { progress: Progress })` — `<span class="progress-tag" aria-label="Tiến độ 45%">` chứa chữ `formatProgress` và thanh mảnh `<span class="progress-bar" style="--p:45%" aria-hidden="true">`. Mỗi màn gọi `progressIndex(ctx)` một lần mỗi lần vẽ (theo `store.version` như màn hiện có).

- [ ] Test đỏ: `FR-PROG-10` với dữ liệu mẫu, thẻ việc tuần có `progress-tag` tên "Tiến độ n%" khớp `progressIndex`; `FR-PROG-11` hàng mục tiêu ở trang chu kỳ, hàng nhiệm vụ ở trang mục tiêu, hàng ở Cây mục tiêu đều có `progress-tag`; `FR-PROG-12` khi xong chữ là "✓ 100%"; `FR-PROG-13` nhãn ô mô tả của form việc ngày, việc tuần, nhiệm vụ là "Hoạt động" (en "Activity"); `FR-PROG-14` dòng điểm tuần vẫn ghi "Điểm"/chip cũ, tiến độ ghi "Tiến độ" (không đổi điểm).
- [ ] Làm xanh, cập nhật test cũ, mở rộng e2e tương phản `NFR-USE-06` cho `.progress-tag`, gates.
- [ ] Commit `feat(ui): hiện tiến độ trên việc tuần, nhiệm vụ, mục tiêu, mục tiêu dài hạn; nhãn Hoạt động`.

### Task 3: Nút ＋ ở mọi cấp, cha chọn sẵn, tên điền sẵn

**Files:** `cycle/CycleScreen.tsx` (＋ nhiệm vụ trên mỗi hàng mục tiêu), `cycle/GoalScreen.tsx` (＋ nhiệm vụ dạng IconButton), `week/WeekScreen.tsx` (＋ việc tuần; panel ngày ＋ việc ngày), `week/WeekTaskItem.tsx` (＋ việc ngày), `TodayScreen.tsx` (＋ việc ngày), `TaskForm.tsx` (prop cha/ngày mặc định), form việc tuần tách ra `week/WeekTaskForm.tsx` nếu `PlanWeek` không tái dùng được, `TacticForm.tsx` (prop `goalId` mặc định), i18n, tests `tests/plan/ui/add-anywhere.test.tsx`, e2e một luồng.

**Interfaces:** Consumes services hiện có (`saveDayTask`, `saveWeekTasks`, `saveTactic`). Produces: `TaskForm` nhận `defaultWeekTaskId?: string`; `TacticForm` nhận `defaultGoalId?: string`; `WeekTaskForm({ cycleId, week, defaultTacticId?, onDone })`. Tên mới điền sẵn = tên cha (đổi cha khi tên chưa sửa thì tên theo cha mới).

- [ ] Test đỏ: `FR-ADD-01` trang chu kỳ: ＋ "Thêm nhiệm vụ cho {goal}" trên hàng mục tiêu mở form, mục tiêu chọn sẵn, tên điền sẵn = tên mục tiêu, lưu → nhiệm vụ thuộc mục tiêu đó; `FR-ADD-02` Tuần: ＋ "Thêm việc tuần" tạo việc tuần ở tuần đang xem với nhiệm vụ đã chọn; `FR-ADD-03` thẻ việc tuần: ＋ "Thêm việc ngày cho {wt}" → việc ngày có `weekTaskId` đó, ngày mặc định = ngày đang chọn trong dải 7 ngày, không chọn thì hôm nay nếu thuộc tuần, không thì ngày đầu tuần; `FR-ADD-04` Hôm nay: ＋ "Thêm việc ngày" mở `TaskForm` cho hôm nay; `FR-ADD-05` tuần 13 và ngày ngoài chu kỳ đang chạy: không có các ＋ trên (truy vấn `queryByRole` → null).
- [ ] Làm xanh, gates.
- [ ] Commit `feat(ui): nút ＋ tạo việc ở mọi cấp, cha chọn sẵn, tên điền sẵn`.

### Task 4: Tạo cha ngay trong form

**Files:** `TaskForm.tsx`, `week/WeekTaskForm.tsx` (hoặc form việc tuần hiện có), `TacticForm.tsx`, i18n, tests `tests/plan/ui/add-parent-inline.test.tsx`.

**Interfaces:** Consumes Task 3 forms. Ô chọn cha có `<option value="__new">` cuối: "＋ Việc tuần mới…" (TaskForm), "＋ Nhiệm vụ mới…" (form việc tuần), "＋ … " không có ở TacticForm (mục tiêu tạo ở trang chu kỳ). Chọn `__new` mở form con lồng ngay dưới ô chọn (không rời trang); lưu form con → lưu cha ngay, chọn nó trong ô; Hủy form con → về lựa chọn trước. Form việc tuần lồng trong TaskForm dùng tuần chứa ngày của việc ngày; form nhiệm vụ lồng cần chọn mục tiêu (mục tiêu của chu kỳ đang chạy chứa ngày/tuần đó).

- [ ] Test đỏ: `FR-ADD-10` TaskForm chọn "＋ Việc tuần mới…", nhập tên, chọn nhiệm vụ, lưu → ô chọn việc tuần có giá trị việc mới, kho có việc tuần đúng tuần; `FR-ADD-11` form việc tuần chọn "＋ Nhiệm vụ mới…", chọn mục tiêu, lưu → nhiệm vụ mới được chọn; `FR-ADD-12` tạo cha rồi bấm Hủy form ngoài → cha còn trong kho, không có việc ngày nào được tạo; `FR-ADD-13` Hủy form con → ô chọn về giá trị trước, kho không đổi.
- [ ] Làm xanh. E2e một luồng đầy đủ (lồng hai cấp: form việc tuần lồng trong TaskForm cũng có "＋ Nhiệm vụ mới…"): Hôm nay ＋ → "＋ Việc tuần mới…" → "＋ Nhiệm vụ mới…" chọn mục tiêu mẫu, lưu → lưu việc tuần → lưu việc ngày → việc ngày hiện ở Hôm nay. Gates.
- [ ] Commit `feat(ui): tạo việc cha ngay trong form khi chưa có`.

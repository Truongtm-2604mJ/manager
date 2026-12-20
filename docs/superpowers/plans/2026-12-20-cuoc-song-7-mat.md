# Cuộc sống 7 mặt, kế hoạch 1-3-5 năm, nhóm Work / Personal — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tầng dài hạn chia theo mặt cuộc sống thay cho nhóm; chuyển dữ liệu cũ không mất gì; nhóm tên Work / Personal trong app và trên Sheet.

**Architecture:** Giữ tên kho `areas`, `longGoals` trong máy nhưng ghi ra hai trang Sheet mới, nên dòng kiểu cũ không lẫn với kiểu mới. Chuyển dữ liệu là một hàm thuần `1 → 2` chạy khi mở kho và khi đọc bản sao lưu cũ. App từ chối đồng bộ với script chưa có hai trang mới.

**Tech Stack:** Preact 11, TypeScript 6, Vitest 5, Playwright, Apps Script (chạy thử trong `node:vm`).

**Spec:** `docs/superpowers/specs/2026-12-20-cuoc-song-7-mat-design.md`

## Global Constraints

- Nhánh `feat/cuoc-song-7-mat`. Không đẩy, không gộp.
- Không đọc `../ct02/CLAUDE.local.md`, không sửa `../ct02`. Không đưa ID Sheet, mã kết nối hay dữ liệu thật vào repo.
- 7 mặt, đúng thứ tự: Thể chất, Tinh thần, Trí tuệ, Mối quan hệ, Tài chính, Sự nghiệp, Cá nhân.
- Trang mới: `Mặt cuộc sống`, `Kế hoạch dài hạn`. Trang `Tầm nhìn`, `Lĩnh vực`, `Mục tiêu dài hạn` không đọc, không ghi, không xóa.
- Tên nhóm: `Work`, `Personal`. Đọc được cả `Công việc`, `Bản thân`, `Công ty`, `Cá nhân`.
- Không đổi cách tính điểm, ngưỡng, giờ làm việc, màu nhóm.
- Chữ giao diện qua `t()`, có đủ vi và en. Vùng chạm từ 44 px, 360 px không tràn ngang.
- Trước mỗi commit: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets`.

## Subagent

Chạy tuần tự. Viết mã: `sonnet`. Review từng task: `haiku`. Review cuối theo mục Review Focus: model chính.

## Review Focus

1. Kho `visions` không còn trong danh sách kho thì `adapter.load()` không đọc tầm nhìn cũ, nội dung mất lặng lẽ → `visions` phải còn trong `PLAN_DB_STORES` (Task 3).
2. "Hoàn tác đồng bộ" sau nâng cấp trả về dữ liệu kiểu 1 → bản an toàn cũ phải bị xóa lúc nâng cấp (Task 3).
3. App tắt giữa chừng lúc nâng cấp → mở lại vẫn ra kết quả đúng, bản sao trước nâng cấp vẫn là dữ liệu kiểu 1 (Task 1, 3).
4. Mốc đồng bộ lưu nhãn "Công việc", dòng trên Sheet cũng vậy, app ghi "Work" → không báo xung đột, không tính là Sheet sửa (Task 5).
5. Máy cài mới có sẵn mốc "1 năm" trong khi Sheet có "1 năm" mã khác → không báo trùng tên, không có hai mốc (Task 3).

---

### Task 1: Nền cho nâng cấp an toàn (core và Apps Script)

**Files:**
- Modify: `src/core/storage/open.ts`, `src/core/backup/backup.ts`, `src/core/sheet/types.ts`, `src/core/sheet/cells.ts`, `src/core/sync/engine.ts`, `src/core/sync/merge.ts`, `scripts/build-gas.ts`, `gas/core.js`, `src/core/i18n/{vi,en}.ts`
- Test: `tests/core/storage/open.test.ts`, `tests/core/sheet/cells.test.ts`, `tests/core/sync/{engine,merge}.test.ts`, `tests/gas/script.test.ts`

**Interfaces (Produces):**
- `openRecordStore(adapter, { …, beforeUpgrade?: (old: Snapshot) => Promise<void> })`: gọi và chờ xong trước `adapter.replace`; ném lỗi thì không chuyển.
- `backupText(snap: Snapshot, opts: { format; app; now? }): string`; `exportBackup` dùng lại hàm này.
- `ColumnDef.aka?: string[]` (tiêu đề cũ); `ColumnDef.values[].aka?: string[]` (nhãn cũ).
- `TableDef.must?: boolean`: script không báo trang này trong `names` thì lượt đồng bộ ném `AppError('sync.script_old')`.
- `TableDef.untouchedSeed?: (rec, local: Record<string, BaseRecord[]>) => boolean`.
- `forgetBaseTables(kv: KeyValue, keys: string[]): Promise<void>` trong `engine.ts`: bỏ các bảng khỏi mốc, xóa `SYNC_KEYS.safety` và `SYNC_KEYS.cache`.

- [ ] **Step 1: Viết test**
  - open: `beforeUpgrade` nhận snapshot kiểu cũ, chạy trước `replace`; khi nó ném lỗi thì `adapter.load()` vẫn trả dữ liệu cũ, `schemaVersion` cũ; không gọi khi phiên bản đã đúng.
  - cells: cột enum `{ value: 'work', label: 'Work', aka: ['Công việc', 'Công ty'] }` đọc cả ba chữ (không phân biệt hoa thường) ra `work`; ghi ra `Work`.
  - engine: script trả `names` thiếu trang `must` → lỗi `sync.script_old`, không có lệnh `snapshot` nào được gửi, dữ liệu máy không đổi. Script không trả `names` → cũng vậy. Trang `late` vẫn chạy như cũ.
  - merge, bảng có `untouchedSeed`, chưa có mốc cho bảng: (a) trang Sheet có dòng và thiếu bản ghi mẫu chưa đụng → bản ghi đó bị bỏ khỏi máy, không ghi lên Sheet, không gây lỗi trùng tên với dòng cùng tên khác mã; (b) trang Sheet trống → bản ghi mẫu được ghi lên; (c) bản ghi mẫu đã có người dùng sửa → giữ và ghi lên.
  - gas: trang có tiêu đề cũ và 3 dòng, một cột người dùng tự thêm ở giữa, spec có `aka`: `pull` trả tiêu đề mới kèm đủ dữ liệu; sau `snapshot` ô tiêu đề trên Sheet là tên mới, vị trí cột và giá trị cột tự thêm không đổi, không có cột nào được chèn thêm. Trang có cả tiêu đề cũ lẫn mới: cột cũ được coi là cột người dùng.
- [ ] **Step 2: Chạy, thấy hỏng** — `npx vitest run tests/core tests/gas`
- [ ] **Step 3: Viết mã.** Script đổi tiêu đề ở hai chỗ: `readTable_` trả tiêu đề đã quy về tên mới (để `digest_` phủ đúng cột); `writeEdit_` ghi lại ô tiêu đề trước bước chèn cột thiếu. `gasSpec` chuyển `aka` vào spec. Câu lỗi `sync.script_old`: vi "Apps Script trên Sheet là bản cũ. Hãy dán lại script mới rồi đồng bộ lại; dữ liệu trong máy vẫn an toàn."; en "The Apps Script on your Sheet is outdated. Paste the new script, then sync again. Your data on this device is safe."
- [ ] **Step 4: Chạy, thấy đạt**, kèm toàn bộ test.
- [ ] **Step 5: Commit** — `feat(core): nền nâng cấp dữ liệu và đổi tiêu đề cột an toàn`

### Task 2: Hàm chuyển dữ liệu 1 → 2

**Files:**
- Create: `src/plan/model/life-defaults.ts`, `src/plan/migrate/v2.ts`
- Test: `tests/plan/migrate/v2.test.ts`

**Interfaces (Produces):**
- `DEFAULT_AREAS: { id: string; name: string; order: number }[]`, mã theo thứ tự: `ar-the-chat`, `ar-tinh-than`, `ar-tri-tue`, `ar-moi-quan-he`, `ar-tai-chinh`, `ar-su-nghiep`, `ar-ca-nhan`.
- `DEFAULT_MILESTONES`: `{ id: 'ms-1-nam', name: '1 năm', years: 1, order: 1 }`, tương tự `ms-3-nam`, `ms-5-nam`.
- `toV2: Migration` (`{ to: 2, up }`), hàm thuần. File này tự khai kiểu bản ghi cũ, không dùng kiểu trong `types.ts`.

- [ ] **Step 1: Viết test**, mỗi dòng một test:
  - Kho trống → 7 mặt đúng mã, tên, thứ tự; 3 mốc.
  - Chạy hai lần trên hai bản sao cùng đầu vào → `toEqual`.
  - Tầm nhìn `work` "A", `self` "B" → `ar-su-nghiep.vision === 'A'`, `ar-ca-nhan.vision === 'B'`; `visions` thành `[]`.
  - Lĩnh vực " thể CHẤT " (nhóm self) → nhập vào `ar-the-chat`; kế hoạch dài hạn trỏ tới nó đổi `areaId`.
  - "Sức khỏe" ở cả hai nhóm → một mặt, giữ mã nhỏ hơn theo thứ tự chữ, `order` 8, cả hai liên kết trỏ về nó.
  - Kế hoạch không có lĩnh vực, hoặc lĩnh vực không còn: `work` → `ar-su-nghiep`, `self` → `ar-ca-nhan`. Không bản ghi nào còn `group`.
  - Hai kế hoạch cùng tên "Nhà" ở hai nhóm → "Nhà (Work)", "Nhà (Personal)"; tên mới đã có thì thêm " 2", " 3".
  - `parentId` giữ nguyên kể cả khi cha con ra hai mặt khác nhau.
  - Mục tiêu 12 tuần: đã gắn kế hoạch còn sống → bỏ `areaId`; chưa gắn → `areaId` đổi theo mặt mới; `group`, `longGoalId` không đổi.
  - Mốc: đã có "1 năm" với mã khác → không thêm `ms-1-nam`. "10 năm" (years 10) và "Cả đời" (years null) không có kế hoạch → có `deletedAt`; có kế hoạch → giữ. "20 năm" người dùng tự thêm → giữ.
  - Bản ghi trong thùng rác được chuyển và giữ `deletedAt`.
  - `settings.groupNames`: "Công ty" → "Work"; "Cá nhân" → "Personal"; "Sự nghiệp" giữ nguyên; chưa có bản ghi cài đặt → không tạo.
  - Kho khác (`tactics`, `weekTasks`, `dayTasks`, `diary`…) `toEqual` trước khi chuyển.
- [ ] **Step 2: Chạy, thấy hỏng** — `npx vitest run tests/plan/migrate`
- [ ] **Step 3: Viết mã.** Không dùng giờ hệ thống hay mã ngẫu nhiên. Bản ghi tạo mới có `createdAt`, `updatedAt` = `2026-12-20T00:00:00.000Z`; `deletedAt` của mốc bị bỏ = `updatedAt` lớn nhất trong dữ liệu vào (kho trống thì dùng hằng trên).
- [ ] **Step 4: Chạy, thấy đạt.**
- [ ] **Step 5: Commit** — `feat(plan): hàm chuyển dữ liệu sang 7 mặt`

### Task 3: Đổi mô hình, nghiệp vụ, trang Sheet và nối nâng cấp

**Files:**
- Modify: `src/plan/model/{types,settings}.ts`, `src/plan/store.ts`, `src/plan/sheet/{tables,guide}.ts`, `src/plan/service/{life,goal,index,sample}.ts`, `src/app/boot.ts`, các màn hình dùng kiểu cũ (sửa tối thiểu cho chạy; Task 4 làm lại giao diện)
- Test: `tests/plan/service/{life,goal,sample}.test.ts`, `tests/plan/sheet/{tables,sync-plan}.test.ts`, `tests/plan/sheet/fixtures.ts`, `tests/app/upgrade.test.ts` (mới)

**Interfaces:**
- Consumes: mọi thứ ở Task 1 và 2.
- Produces:
  - `Area { name; vision: string; order: number | null }`; `LongGoal` không có `group`, `areaId: string`; `Vision` bị bỏ.
  - `saveArea(ctx, { id?, name, vision? }): Promise<Area>`; `reorderAreas(ctx, ids)`; `deleteArea(ctx, id)` ném `plan.area.in_use` kèm `{ count }` khi còn kế hoạch.
  - `sortedAreas(ctx): Area[]`; `goalTree(ctx, areaId?)`; `areaOfGoal(ctx, goal): Area | undefined` (theo kế hoạch, không có thì `goal.areaId`).
  - `seedLife(ctx): Promise<void>`: kho `areas` và `milestones` đều chưa từng có bản ghi nào (kể cả thùng rác) thì thêm bộ mặc định.
  - `UPGRADE_COPY_KEY = 'plan.beforeUpgrade'`, giá trị `{ at: string; text: string }`.

- [ ] **Step 1: Viết test nghiệp vụ** — tên mặt trùng → `plan.area.name_taken`; kế hoạch thiếu mặt → `plan.longgoal.area_required`; tên kế hoạch trùng ở hai mặt → `plan.longgoal.name_taken`; cha khác mặt lưu được; cha mốc ngắn hơn hoặc bằng và vòng lặp vẫn bị chặn; mục tiêu nhóm `work` và `self` cùng gắn được một kế hoạch; gắn kế hoạch thì `goal.areaId` bị bỏ; xóa mặt gỡ nhãn khỏi mục tiêu chưa gắn.
- [ ] **Step 2: Viết test Sheet** —
  - `AREAS`: trang `Mặt cuộc sống`, cột `Tên mặt`, `Mong muốn`, `STT`. `LONG_GOALS`: trang `Kế hoạch dài hạn`, cột `Mặt`, `Mốc`, `Kế hoạch cha`, `Tên kế hoạch`, `Vì sao`, `Hạn`, `Trạng thái`. Cả hai `must: true`; `AREAS`, `MILESTONES` có `untouchedSeed`.
  - `GOALS`: cột `Kế hoạch dài hạn` (`aka: ['Mục tiêu dài hạn']`), `Mặt` (`aka: ['Lĩnh vực']`), không còn phạm vi `Nhóm`.
  - Sheet dựng bằng script bản cũ có dữ liệu, thay script mới, đồng bộ từ máy đã nâng cấp: hai trang mới đủ dòng, ba trang cũ nguyên từng ô, mục tiêu 12 tuần giữ liên kết.
  - Hai máy nâng cấp riêng từ cùng dữ liệu rồi cùng đồng bộ: số mặt, kế hoạch, mốc không nhân đôi.
  - Máy cài mới nối với Sheet đã bỏ mặt "Cá nhân" và có mốc "1 năm" mã khác: không hiện lại mặt, chỉ một mốc "1 năm", không dòng nào bị từ chối.
  - App cũ (bộ bảng bản cũ, chép vào fixture) đồng bộ với script mới: trang `Chu kỳ`, `Mục tiêu 12 tuần` không mất dòng trên Sheet, máy không mất bản ghi.
- [ ] **Step 3: Viết test nâng cấp** (`bootPlan` với `memoryAdapter`, `memoryKv`) — mở kho kiểu 1: dữ liệu đã chuyển, `UPGRADE_COPY_KEY` chứa JSON `schemaVersion: 1` đọc lại được bằng `parseBackup`; `sync.safety` bị xóa; mốc mất `areas`, `longGoals`, `visions` và còn các bảng khác. `kv.set` lỗi → `bootPlan` ném lỗi, kho vẫn kiểu 1. Mở lần hai: không chuyển lại, không ghi đè bản sao. Nhập file sao lưu kiểu 1 → ra mô hình mới.
- [ ] **Step 4: Chạy, thấy hỏng**
- [ ] **Step 5: Viết mã.** `PLAN_SCHEMA_VERSION = 2`, `migrations: [toV2]` ở cả `PLAN_BACKUP` lẫn `openPlanStore`. `PLAN_DB_STORES` vẫn có `'visions'`. Việc bỏ mốc chạy lúc mở app, trước `runner.init()`, đánh dấu bằng khóa `plan.baseSchema = 2` trong `kv`, để tắt app giữa chừng vẫn chạy lại được. Dữ liệu mẫu dùng mặt có sẵn, không tạo hay xóa mặt.
- [ ] **Step 6: Chạy toàn bộ test và `npm run build:gas`, thấy đạt**
- [ ] **Step 7: Commit** — `feat(plan): mặt cuộc sống thay nhóm ở tầng dài hạn`

### Task 4: Giao diện Cuộc sống và mục tiêu 12 tuần

**Files:**
- Create: `src/plan/ui/life/AreaCard.tsx`
- Modify: `src/plan/ui/life/{LifeScreen,GoalTree,LongGoalScreen,Areas,Milestones}.tsx`, `src/plan/ui/cycle/{GoalForm,GoalScreen}.tsx`, `src/plan/ui/ChainNav.tsx`, `src/plan/service/chain.ts`, `src/plan/ui/settings/DataSection.tsx`, `src/core/i18n/{vi,en}.ts`, `src/styles.css`
- Test: `tests/plan/ui/{life,goal-tactic,chain,settings}.test.tsx`

**Interfaces:**
- Consumes: hàm ở Task 3.
- Produces: `ChainTable` thêm `'areas'` (nút đầu chuỗi, dẫn tới `/plan/life`); `LongGoalForm` nhận `areaId?`, `parentId?` điền sẵn.

- [ ] **Step 1: Viết test**
  - Cuộc sống: 7 vùng đúng thứ tự; sửa mong muốn, rời ô thì lưu; mặt chưa có kế hoạch hiện gọn, không có khối danh sách.
  - ＋ trên thẻ "Trí tuệ" mở biểu mẫu với mặt "Trí tuệ"; không có lựa chọn Work / Personal.
  - Thêm kế hoạch con từ một kế hoạch: cha và mặt điền sẵn.
  - Kế hoạch có cha ở mặt khác: hiện trong thẻ mặt của nó, kèm "theo: {cha} ({mặt})".
  - Xóa mặt còn 2 kế hoạch: thông báo có số 2. Mặt trống: hỏi xác nhận rồi xóa.
  - Biểu mẫu mục tiêu 12 tuần: danh sách kế hoạch chia theo mặt, trong mỗi mặt mốc ngắn trước; đổi Work / Personal không gỡ kế hoạch đã chọn; ô Mặt chỉ hiện khi chưa chọn kế hoạch.
  - Chuỗi của việc ngày bắt đầu bằng tên mặt.
  - Cài đặt → Dữ liệu: có `UPGRADE_COPY_KEY` thì hiện nút "Tải bản sao trước nâng cấp"; không có thì ẩn.
- [ ] **Step 2: Chạy, thấy hỏng**
- [ ] **Step 3: Viết mã.** Chữ trong app đổi "Mục tiêu dài hạn" → "Kế hoạch dài hạn" (en: "Long-term plan"), "Lĩnh vực" → "Mặt" (en: "Life area"). Quản lý mặt và mốc nằm trong một `<details>` cuối trang. Xóa khóa i18n không còn dùng.
- [ ] **Step 4: Chạy, thấy đạt. Commit** — `feat(ui): tab Cuộc sống theo 7 mặt`

### Task 5: Nhóm Work / Personal

**Files:**
- Modify: `src/plan/model/settings.ts`, `src/plan/sheet/{tables,guide}.ts`, `src/core/i18n/{vi,en}.ts`, các test đang tìm chữ "Công ty", "Cá nhân", "Công việc", "Bản thân"
- Test: `tests/plan/sheet/{tables,sync-plan}.test.ts`, `tests/plan/service/settings.test.ts`

**Interfaces:**
- Consumes: `aka` của cột và của giá trị enum (Task 1).
- Produces: `GROUP_LABELS = { work: 'Work', self: 'Personal' }`, cũng là mặc định của `groupNames`.

- [ ] **Step 1: Viết test**
  - Mặc định `groupNames` là Work / Personal ở cả vi và en.
  - Cột `Nhóm` đọc được bốn nhãn cũ; ghi Work / Personal.
  - Hai cột ngưỡng tên `Ngưỡng Work %`, `Ngưỡng Personal %`, `aka` là tên cũ; ngưỡng 70 đã đặt còn nguyên sau khi đổi script.
  - Mốc và Sheet cùng ghi "Công việc", máy không đổi gì: báo cáo có `fromSheet` 0, không xung đột, sau lượt đó Sheet ghi "Work".
  - Một dòng người dùng gõ "Bản thân" sau khi đổi script vẫn được nhận.
- [ ] **Step 2: Chạy, thấy hỏng. Step 3: Viết mã. Step 4: Chạy toàn bộ, thấy đạt**
- [ ] **Step 5: Commit** — `feat(plan): nhóm Work / Personal`

### Task 6: Chạy thử từ đầu đến cuối và tài liệu

**Files:**
- Create: `e2e/life.spec.ts`
- Modify: `e2e/flows.spec.ts`, `docs/requirements.md`, `CLAUDE.md` (nếu mô tả đã cũ)

- [ ] **Step 1: e2e ở 360×760** — ghi sẵn IndexedDB `manager-plan` kiểu 1 (có tầm nhìn, lĩnh vực, kế hoạch, chu kỳ, việc đã chấm điểm), mở app: thấy mong muốn ở Sự nghiệp và Cá nhân, điểm tuần giữ nguyên con số trước nâng cấp. Tạo kế hoạch 1 năm ở Thể chất, tạo mục tiêu 12 tuần gắn vào, thấy nó trong thẻ Thể chất. Không tràn ngang; tương phản AA ở sáng và tối.
- [ ] **Step 2: Sửa SRS** theo mục 10 của thiết kế.
- [ ] **Step 3: Chạy mọi kiểm tra** — các lệnh ở Global Constraints, `npm run build`, `npm run build:gas`, `npx playwright test --project=chromium`.
- [ ] **Step 4: Commit** — `test: luồng nâng cấp và Cuộc sống 7 mặt`

## Sau các task

Review cuối theo Review Focus, chụp màn hình 360 px, gửi người dùng xem. Gộp, đẩy, dựng APK và dán script chỉ làm khi người dùng đồng ý. Người dùng phải đồng bộ lần cuối trên bản cũ trước khi gộp, vì bản web cập nhật ngay khi đẩy lên main.

# Chi tiêu đợt 1: cách tính, Nhập, Số dư — Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (thực hiện tại chỗ). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kho dữ liệu và cách tính Chi tiêu khớp app cũ, cùng hai tab Nhập và Số dư chạy được trong app.

**Architecture:** `src/finance` có `model` (hằng số, kiểu, ngày kỳ), `service` (hàm thuần và hàm ghi trên `RecordStore` của core), `ui` (Preact). Kho riêng IndexedDB `manager-finance`, mở trong `src/app/boot-finance.ts` cùng lúc với Kế hoạch. Chưa có đồng bộ (đợt 3).

**Tech Stack:** Preact 11, signals, TypeScript strict, Vitest (jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-chi-tieu-design.md`

## Global Constraints

- `src/finance` chỉ import `src/core`; không import `src/plan`, `src/app`. ESLint kiểm tra.
- Tiền tính bằng **nghìn đồng**; chi lưu số âm, thu số dương; làm tròn `r3(x) = Math.round(x*1000)/1000`.
- Mục: `['Ăn sáng','Ăn trưa','Ăn tối','Nước','Cầu lông','Nhà','TD','GD','Linh tinh']`; `INCOME='Lương'`; `TRANSFER='Chuyển khoản'`.
- Tài khoản `['VTM','VCB']`; mặc định: TD, GD → VCB, còn lại → VTM.
- Lọ `{1:'Cần thiết',2:'Tự do',3:'Giáo dục',4:'DH',5:'GT'}`; `JARMAP` đúng như spec mục 4.
- Ghi chú: ô nhập cắt 80, kho nhận 200 (`NOTE_MAX`).
- `entries.at`, `fundRows.at`, `accounts.since` là dữ liệu: sửa không đổi chúng.
- Mã bản ghi khớp `/^[A-Za-z0-9_#-]{2,80}$/`; chuyển khoản `X#a` (âm, tk đi), `X#b` (dương, tk đến), cùng `at`.
- Mọi chữ hiển thị qua `t()`, có khóa ở cả `vi.ts` và `en.ts`. Tên mục, tài khoản, lọ hiển thị nguyên văn (không dịch).
- Tên test mang mã yêu cầu; Chi tiêu chưa có mã trong SRS nên dùng tiền tố `FIN-` (ví dụ `FIN-LEDGER lọ 5 = thu − lọ 1..4`).

## Review Focus

1. Sửa một khoản ghi trước lúc đặt số dư không làm khoản đó bị tính vào số dư tài khoản (giữ `at`). Test ở Task 2.
2. Xóa rồi Hoàn tác: khoản quay lại, lọ và số dư như trước; xóa một nửa chuyển khoản thì cả hai dòng cùng đi và cùng về. Test ở Task 2.
3. Số tiền gõ kiểu Việt Nam `45,5` hiểu là 45,5 nghìn; `0`, âm, chữ, hai dấu phân cách thì báo lỗi, không mất phần đã nhập. Test ở Task 4.
4. Khoản đề ngày ở tháng sau hôm nay vẫn tạo kỳ chứa nó (như `add` cũ dùng `max(date, today)`). Test ở Task 2 và bộ so khớp Task 3.
5. Số dư lọ khi kỳ chưa phân bổ (đầu + phân bổ ≤ 0): không vẽ thanh, không chia cho 0. Test ở Task 5.

## Subagent

Không dùng subagent (người dùng tiết kiệm quota). Model chính tự làm và tự rà theo Review Focus ở cuối.

---

### Task 1: Hằng số, kiểu, ngày kỳ, mở kho

**Files:**
- Create: `src/finance/model/schema.ts`, `src/finance/model/types.ts`, `src/finance/model/dates.ts`, `src/finance/store.ts`
- Test: `tests/finance/dates.test.ts`, `tests/finance/store.test.ts`

**Interfaces — Produces:**
- `schema.ts`: `CATS`, `INCOME`, `TRANSFER`, `ALL_CATS`, `ACCOUNTS`, `type Acct = 'VTM'|'VCB'`, `defAcct(cat): Acct`, `JARS: {k:JarKey,name:string}[]`, `type JarKey = 1|2|3|4|5`, `JARMAP: Record<string, JarKey>`, `NOTE_MAX = 200`, `INPUT_NOTE_MAX = 80`, `ID_RE`, `r3(x)`.
- `types.ts` (đều `extends BaseRecord`): `Entry {date, cat, amount, note, acct, src, at}`, `Period {start, weeks: number|null, open: Jars, alloc: Jars, note, auto}` với `Jars = Record<'1'|'2'|'3'|'4'|'5', number|null>`, `Account {base: number|null, since: string|null}`, `Fund {name, note}`, `FundRow {fundId, date, note, amount, at}`.
- `dates.ts`: `dow0(d): 0..6` (0 = Thứ Hai), `monday5(y, m): Ymd`, `monthKey(y, m)`, `nextMonth`, `prevMonth`, `monthForStart(start): {year, month}`, `fmtDM(d)`. Dùng `addDays`, `diffDays` của `core/util/date`.
- `store.ts`: `FINANCE_STORES = ['entries','periods','accounts','funds','fundRows']`, `FINANCE_SCHEMA_VERSION = 1`, `openFinanceStore(adapter, {now?}): Promise<RecordStore>`.
- `type FinCtx = { store: RecordStore; now: () => Date }` trong `src/finance/service/context.ts`.

- [ ] **Step 1: Test** `tests/finance/dates.test.ts`: `FIN-DATE monday5`: `monday5(2026,12)==='2026-12-07'`, `monday5(2027,1)==='2027-01-04'`; `monthForStart('2027-01-04')` → `{year:2027,month:1}`; `monthForStart('2026-12-28')` → tháng gần nhất theo đúng cách cũ (so `ct02/finance/dates.js`). `tests/finance/store.test.ts`: mở kho với `memoryAdapter(FINANCE_STORES)`, `put('entries', …)` rồi `all('entries')` có 1 dòng.
- [ ] **Step 2:** `npx vitest run tests/finance` → FAIL (chưa có module).
- [ ] **Step 3:** Viết các file trên, chép quy tắc từ `ct02/finance/schema.js`, `dates.js`.
- [ ] **Step 4:** `npx vitest run tests/finance` → PASS; `npm run lint && npm run typecheck`.
- [ ] **Step 5:** Commit `feat(finance): hằng số, kiểu và ngày kỳ`.

### Task 2: Service: kỳ, khoản, tài khoản, sổ lọ

**Files:**
- Create: `src/finance/service/context.ts`, `periods.ts`, `entries.ts`, `accounts.ts`, `ledger.ts`, `index.ts`
- Test: `tests/finance/service.test.ts`

**Interfaces — Produces** (ghi đều `async`, ném `AppError('finance.<mã>')` khi sai):
- `periods.ts`: `autoWeeks(start): number`, `periodList(ctx): PeriodView[]` (`Period & {end, weeks: number, year, month}`), `ensurePeriods(ctx, today: Ymd): Promise<number>`.
- `entries.ts`:
  - `addEntry(ctx, {kind:'spend'|'income', cat, amount, date, note?, acct?, id?}): Promise<Entry>` — `amount > 0`, đổi dấu theo `kind`, `income` buộc `cat = INCOME`; sau đó `ensurePeriods(ctx, max(date, today))`.
  - `addTransfer(ctx, {from, to, amount, date, note?, id?}): Promise<string>` (trả mã gốc) — hai tk khác nhau; ghi chú mặc định `"VTM → VCB"`.
  - `updateEntry(ctx, id, patch: {date?, cat?, amount?, note?, acct?})` — giữ `id`, `at`, `src`; không cho đổi qua lại giữa chuyển khoản và khoản thường (`finance.kind_change`); `amount` nhận số dương, giữ dấu cũ.
  - `updateTransfer(ctx, baseId, {from?, to?, amount?, date?, note?})` — sửa cả `#a`, `#b` trong một `batch`.
  - `removeEntry(ctx, id): Promise<string[]>` — `trash`; nếu là `#a`/`#b` thì trash cả cặp; trả các mã đã xóa.
  - `restoreEntries(ctx, ids: string[])`.
  - `recentEntries(ctx, limit = 30): RecentRow[]` — sắp `at` giảm, rồi `date` giảm, rồi `id` giảm; cặp chuyển khoản gộp thành một dòng `{kind:'transfer', id: base, from, to, amount, date, note, at}`; khoản thường `{kind:'entry', entry}`.
- `accounts.ts`: `accountValues(ctx): {id, set, base, move, value, since}[]` (chỉ cộng khoản có `Date.parse(at) > Date.parse(since)`); `setAccount(ctx, id, base: number)` — `since = nowIso(ctx.now())`.
- `ledger.ts`: `ledger(ctx): LedgerRow[]` (`{p, thu, chi, spentCat, spent, open, alloc, close, days}`), `pickIndex(rows, today)`, `balances(ctx, today): {period, week, jars: {k, name, value, start, alloc}[] (k=1,2,3,5), lo4, accounts} | null`.
- Thuật toán chép đúng `ct02/finance/engine.js` (`periodList`, `ensurePeriods`, `ledger`, `accountValues`); kỳ trùng ngày bắt đầu thì `finance.dup_start`.

- [ ] **Step 1: Test** `tests/finance/service.test.ts` (đồng hồ giả, hôm nay `2026-12-15`), chuyển từ `ct02/tests/finance-engine.test.mjs`:
  - `FIN-PERIOD thêm khoản tự tạo kỳ`: ghi chi `2026-12-08` → kỳ `2026-12`, start `2026-12-07`, end `2027-01-03`, weeks 4, auto true.
  - `FIN-LEDGER lọ`: lương 10000 (`2026-12-01`), Ăn trưa 50, TD 200, chuyển 1000 VTM→VCB, phân bổ (ghi `periods.alloc` trực tiếp) 1:3000, 2:1000, 3:1000, 4:2000 → `alloc[5] = 3000`; `balances().jars.map(j=>j.value)` = `[2950, 800, 1000, 3000]`.
  - `FIN-ACCT theo lúc ghi`: đặt VTM = 500 lúc T; ghi chi 20 đề ngày hôm qua lúc T+1 → VTM 480; khoản ghi trước T không tính.
  - `FIN-EDIT giữ at` (Review Focus 1): khoản ghi trước khi đặt số dư, sửa số tiền → số dư tài khoản không đổi; `at` không đổi.
  - `FIN-UNDO` (Review Focus 2): xóa `#a` của chuyển khoản → `removeEntry` trả 2 mã, `all` không còn; `restoreEntries` → cả hai về, số dư như trước.
  - `FIN-PERIOD ngày tương lai` (Review Focus 4): hôm nay `2026-12-15`, ghi chi `2027-02-10` → có kỳ `2027-02` chứa ngày đó.
  - `FIN-ENTRY lỗi`: amount 0, -5, NaN → `finance.bad_amount`; cat lạ → `finance.bad_cat`; chuyển cùng tk → `finance.bad_acct`; ghi chú 250 ký tự lưu còn 200.
- [ ] **Step 2:** `npx vitest run tests/finance/service.test.ts` → FAIL.
- [ ] **Step 3:** Viết các service.
- [ ] **Step 4:** PASS; lint, typecheck.
- [ ] **Step 5:** Commit `feat(finance): kỳ, khoản, tài khoản và sổ lọ`.

### Task 3: So khớp với app cũ

**Files:**
- Create: `scripts/finance-fixture.mjs` (chạy tay một lần, không chạy trong CI), `tests/finance/fixtures/v1-ledger.json`, `tests/finance/parity.test.ts`

**Interfaces:** Consumes mọi hàm Task 2.

- [ ] **Step 1:** `scripts/finance-fixture.mjs`: import `../ct02/finance/{store,db,engine}.js` (đường dẫn tương đối từ repo `manager`); sinh **dữ liệu giả** có hạt giống cố định (PRNG mulberry32, seed 20261223): ~300 thao tác trong 8 kỳ từ `2026-06-01`, gồm chi các mục, lương ngày 5 hằng tháng, chuyển khoản, đặt số dư tài khoản giữa chừng, khoản ghi bù (ngày cũ, ghi sau), xóa vài khoản, một kỳ tạo tay (`create` với `carry` tắt lọ 2), phân bổ (`allocate`) mỗi tháng. Mỗi thao tác có `today` và `at` riêng (đồng hồ giả, `opts.now` của store); mã khoản truyền sẵn (`k0001`…, `ck0001`). Ghi `{ops, expect: {ledger: [...], accounts: [...]}}`, trong đó `ledger` lấy từ `engine.ledger(store)` gồm `id, start, end, weeks, thu, chi, spentCat, open, alloc, close`.
- [ ] **Step 2:** Chạy `node scripts/finance-fixture.mjs > tests/finance/fixtures/v1-ledger.json`; kiểm tra file không chứa dữ liệu thật (chỉ dữ liệu sinh).
- [ ] **Step 3: Test** `FIN-PARITY khớp app cũ`: phát lại `ops` qua service v2 (đồng hồ giả theo `at`), so `ledger` và `accountValues` với `expect` bằng `toEqual` từng kỳ.
- [ ] **Step 4:** `npx vitest run tests/finance/parity.test.ts` → PASS. Chỗ lệch nào thì sửa v2 cho khớp, trừ khi spec ghi khác.
- [ ] **Step 5:** `npm run check:secrets`; commit `test(finance): so khớp cách tính với app cũ`.

### Task 4: Khởi động, định tuyến, khung Chi tiêu

**Files:**
- Create: `src/app/boot-finance.ts`, `src/finance/ui/finance-context.ts`, `src/finance/ui/FinanceApp.tsx`, `src/finance/ui/money.ts`
- Modify: `src/main.tsx`, `src/app/App.tsx`, `src/core/ui/router.ts`, `src/core/i18n/vi.ts`, `src/core/i18n/en.ts`, `src/styles.css`
- Delete: `src/finance/FinanceHome.tsx`
- Test: `tests/finance/money.test.ts`, `tests/app/shell.test.tsx` (sửa)

**Interfaces — Produces:**
- `bootFinance({adapter?, now?}): Promise<FinanceServices>` với `FinanceServices = { ctx: FinCtx }`; IDB `indexedDbAdapter('manager-finance', FINANCE_STORES, FINANCE_SCHEMA_VERSION)`.
- `main.tsx` mở cả hai sau khóa tab; `App` nhận thêm prop `finance: Promise<FinanceServices>`.
- Đường: `/finance` (Nhập), `/finance/balance` (Số dư).
- `FinanceApp({services})`: thanh tab trên gồm Nhập, Số dư (đợt 2 thêm Thống kê, Đầu tháng, Quỹ). Đăng ký `store.subscribe` để vẽ lại như `PlanApp`.
- `money.ts`: `parseAmount(s: string): number | null` — bỏ khoảng trắng; một dấu `,` hoặc `.` là dấu thập phân; trả `null` nếu rỗng, không phải số, ≤ 0, hoặc nhiều hơn một dấu phân cách. `fmtK(n): string` — `45` → `"45"`, `-45.5` → `"−45,5"` (dấu trừ U+2212). `fmtVnd(n)` — `45` → `"45.000 đ"`.
- Khóa i18n dưới `finance.*`: `tab.entry`, `tab.balance`, `entry.*`, `balance.*`, `error.*`.

- [ ] **Step 1: Test** `FIN-MONEY` (Review Focus 3): `parseAmount('45')===45`, `('45,5')===45.5`, `('45.5')===45.5`, `(' 1 200 ')===1200`, `('0')`, `('-5')`, `('abc')`, `('1,2,3')`, `('')` đều `null`; `fmtVnd(45)==='45.000 đ'`. Shell test: chạm "Chi tiêu" ở thanh dưới → thấy tab Nhập và Số dư.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Viết mã; `App` hiện lỗi mở kho Chi tiêu giống lỗi Kế hoạch.
- [ ] **Step 4:** PASS; lint, typecheck.
- [ ] **Step 5:** Commit `feat(finance): khung Chi tiêu và mở kho`.

### Task 5: Tab Nhập

**Files:**
- Create: `src/finance/ui/EntryScreen.tsx`, `src/finance/ui/EntryEditor.tsx`, `src/finance/ui/RecentList.tsx`
- Test: `tests/finance/entry-screen.test.tsx`

**Interfaces:** Consumes `addEntry`, `addTransfer`, `updateEntry`, `updateTransfer`, `removeEntry`, `restoreEntries`, `recentEntries`, `parseAmount`, `fmtVnd`.

Bố cục theo spec mục 7: chọn Chi / Thu / Chuyển; ô số tiền (`inputmode="decimal"`) kèm dòng `= 45.000 đ`; lưới 9 mục (Chi) — chạm để chọn, tài khoản đổi theo `defAcct`; Thu ẩn lưới (mục Lương); Chuyển có chọn tk đi, tk đến. Ghi chú (`maxLength` 80), ngày (mặc định hôm nay), tài khoản. Nút Lưu. Lưu xong: xóa số tiền và ghi chú, giữ mục, ngày; báo "Đã lưu". Danh sách Gần đây 30 dòng; chạm dòng mở `EntryEditor` (cùng trường, không đổi loại) với Lưu, Xóa. Xóa xong hiện "Đã xóa" kèm nút **Hoàn tác** trong 6 giây.

- [ ] **Step 1: Test** `FIN-ENTRY-UI`: nhập `45` chọn Ăn trưa, Lưu → Gần đây có "Ăn trưa" `−45`, tk VTM; chọn TD → tk tự là VCB; nhập `0` Lưu → báo lỗi dưới ô, số `0` còn trong ô, không có dòng mới; mở dòng, đổi `60`, Lưu → dòng hiện `−60`; Xóa → dòng mất, bấm Hoàn tác → dòng quay lại; Chuyển 100 VTM→VCB → một dòng "VTM → VCB".
- [ ] **Step 2:** FAIL. **Step 3:** Viết. **Step 4:** PASS; lint, typecheck.
- [ ] **Step 5:** Commit `feat(finance): tab Nhập`.

### Task 6: Tab Số dư

**Files:**
- Create: `src/finance/ui/BalanceScreen.tsx`
- Test: `tests/finance/balance-screen.test.tsx`

**Interfaces:** Consumes `ensurePeriods`, `balances`, `accountValues`, `setAccount`.

Nội dung: tiêu đề kỳ (`Kỳ 2026-12 · 07/12 – 03/01 · Tuần 2/4`); 4 lọ 1, 2, 3, 5: tên, số còn lại, thanh `value / (start + alloc)`; nhãn chữ "Sắp hết" khi < 20%, "Âm" khi < 0 (không chỉ màu). Không vẽ thanh khi `start + alloc ≤ 0`. Lọ 4 DH: số tích lũy. Tài khoản VTM, VCB: số dư hoặc "Chưa đặt"; chạm để nhập số dư mới (`parseAmount` không dùng vì số dư có thể âm hoặc 0: dùng `Number` sau khi đổi `,`→`.`, từ chối không phải số). Khi mở màn gọi `ensurePeriods(ctx, today)`.

- [ ] **Step 1: Test** `FIN-BAL-UI`: dữ liệu như `FIN-LEDGER` → lọ 1 hiện `2.950` (định dạng `fmtK`), lọ 2 `800`; kỳ chưa phân bổ, chưa chi → không có thanh (Review Focus 5); lọ âm hiện nhãn "Âm"; đặt VCB `1000` → hiện `1.000`, chưa đặt VTM → "Chưa đặt".
- [ ] **Step 2:** FAIL. **Step 3:** Viết. **Step 4:** PASS; lint, typecheck.
- [ ] **Step 5:** Commit `feat(finance): tab Số dư`.

### Task 7: Test trình duyệt và rà cuối

**Files:**
- Create: `e2e/finance.spec.ts`
- Modify: `docs/requirements.md` (ghi chú: Chi tiêu đang làm theo spec 2026-12-23, đợt 1)

- [ ] **Step 1:** E2E: mở app, chạm Chi tiêu, ghi Ăn trưa 45, sửa thành 60, xóa rồi Hoàn tác, sang Số dư thấy kỳ hiện tại và lọ 1 âm 60 (chưa phân bổ).
- [ ] **Step 2:** Chạy đủ cổng: `npm run format:check && npm run lint && npm run typecheck && npx vitest run && npm run check:secrets && npm run build:gas` và `npx playwright test --project=chromium`.
- [ ] **Step 3:** Model chính rà toàn nhánh theo Review Focus và Global Constraints; sửa chỗ sai.
- [ ] **Step 4:** Commit `test(finance): luồng Nhập và Số dư trên trình duyệt`.

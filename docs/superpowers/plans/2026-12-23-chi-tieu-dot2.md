# Chi tiêu đợt 2: Thống kê, Đầu tháng, Quỹ — Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (thực hiện tại chỗ, không subagent). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Thêm ba tab Thống kê, Đầu tháng, Quỹ và thẻ "Chi kỳ này" ở tab Số dư, cùng nội dung với các tab Tổng kết, Tháng, Quỹ và thẻ tổng quan của app cũ.

**Spec:** `docs/superpowers/specs/2026-12-23-chi-tieu-design.md` (mục 4, 7). Giao diện đối chiếu `ct02/index.html` (`tab-tk`, `tab-thang`, `tab-quy`, `ovBox`).

## Global Constraints

- Như đợt 1 (`2026-12-23-chi-tieu-dot1.md`): `finance` chỉ dùng `core`; nghìn đồng; `r3`; chữ qua `t()`; tên mục, lọ, tài khoản nguyên văn.
- Biểu đồ tự vẽ bằng SVG/CSS, không thêm thư viện. Mỗi biểu đồ có chữ thay thế (bảng số hoặc `aria-label`), không chỉ màu.
- Lương ghi như app cũ: mục `Lương`, tài khoản VTM, ghi chú = loại (`Lương 1`, `Lương 2`, `Thưởng`, `SXKD`, `Sinh nhật`, `Tết`), ngày = hôm nay nếu là tháng hiện tại, nếu không thì ngày 01 của tháng.
- Chia lọ: ô để trống = giữ số cũ; nhập = thay, không cộng dồn; Lọ 5 = phần còn lại (hiện ngay).
- Quỹ: tên 1–40 ký tự, không trùng (không phân biệt hoa thường); số dư ban đầu > 0 thì ghi một dòng "Số dư ban đầu"; dòng quỹ ≠ 0.

## Review Focus

1. Tạo kỳ trùng kỳ đã đặt tay → báo "Kỳ này đã có", không ghi gì.
2. Chia lọ chỉ nhập Lọ 2 → Lọ 1, 3, 4 giữ số cũ; Lọ 5 tính lại.
3. Thống kê chọn kỳ cũ: KPI, chi tiết, biểu đồ đều theo kỳ đó; chi tiêu trung bình/ngày tính trên số ngày đã qua (kỳ đã hết thì cả kỳ).
4. Quỹ trùng tên (khác hoa thường) bị từ chối; xóa dòng quỹ có Hoàn tác.
5. Chưa có dữ liệu: các tab hiện câu "Chưa có…", không lỗi, không chia cho 0.

---

### Task 1: Service
- `periods.ts`: `suggestPeriod(ctx, today): {start, weeks, year, month, id}` chép `suggest` cũ.
- `stats.ts`: `periodStats(ctx, id, today)`: `{row, prev, avgPerDay, cats: {name, now, prev, items}[], jars: {k, alloc, spent}[]}`; `trend(ctx, today, n = 12)`: các kỳ đã bắt đầu, mỗi kỳ `{id, thu, chi, dh: alloc[4], dhClose: close[4]}`.
- `funds.ts`: `funds(ctx)` (tên, số dư), `createFund(ctx, name, initial?)`, `addFundRow(ctx, fundId, {kind:'in'|'out', amount, date, note})`, `fundRows(ctx, fundId)` (mới nhất trước, kèm số dư chạy), `removeFundRow`, `restoreFundRow`.
- `salary.ts` (trong `entries.ts`): `addSalary(ctx, month, amount, label)`.
- Test `tests/finance/stats-funds.test.ts`: FIN-STAT, FIN-FUND, FIN-MONTH (theo Review Focus 1–5).

### Task 2: Thẻ "Chi kỳ này" ở Số dư + tab Thống kê
- `Charts.tsx`: `HBars` (hai thanh mỗi dòng), `XYChart` (cột + đường, nhãn trục, chú giải).
- `StatsScreen.tsx`: chọn kỳ, 4 KPI (Tổng chi, Chi trung bình/ngày, Thu nhập, Tiết kiệm vào lọ DH), chi tiết từng mục (chạm mở từng khoản), 4 biểu đồ như app cũ.
- `BalanceScreen`: thêm thẻ chi theo mục, kỳ này so với kỳ trước, thanh cam khi vượt kỳ trước, dòng Tổng chi.
- Test UI FIN-STAT-UI.

### Task 3: Tab Đầu tháng
- `MonthScreen.tsx`: Bước 1 tạo kỳ (ngày Thứ Hai gợi ý, 4/5 tuần, tháng, năm, xem trước ngày kết thúc, mang số dư Lọ 1/2/3/5); Bước 2 nhập lương (tháng, số tiền, loại + gợi ý) và chia lọ (Lọ 1–4, điền sẵn số hiện có, Lọ 5 còn lại hiện ngay).
- Test UI FIN-MONTH-UI.

### Task 4: Tab Quỹ
- `FundScreen.tsx`: chọn quỹ, ＋ tạo quỹ (tên, số dư ban đầu), số dư lớn, Trừ/Cộng, số tiền, ghi chú, ngày, Lưu vào quỹ, danh sách dòng kèm số dư chạy, chạm để xóa (Hoàn tác).
- Test UI FIN-FUND-UI.

### Task 5: Nối tab, e2e, cổng
- `FinanceApp`: 5 tab Nhập · Số dư · Thống kê · Đầu tháng · Quỹ; đường `/finance/stats`, `/finance/month`, `/finance/funds`.
- E2E: tạo kỳ, nhập lương, chia lọ, thấy Lọ 5 ở Số dư; tạo quỹ, ghi, xóa, hoàn tác; Thống kê hiện KPI.
- Chạy đủ cổng; model chính tự rà theo Review Focus.

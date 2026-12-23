# Thiết kế phân hệ Chi tiêu (v2)

Ngày: 2026-12-23 · Trạng thái: chờ duyệt · Nhánh: `feat/chi-tieu`

## 1. Mục đích

Người dùng ghi thu chi hằng ngày và xem tiền còn lại trong từng lọ, từng tài khoản. App cũ (`../ct02`) tính đúng, nhưng giao diện nằm trong một file HTML 82 KB, khó sửa, và có vài chỗ bất tiện: khoản đã ghi chỉ hủy được chứ không sửa được, nhiều nút "Tải lại", phải qua nhiều màn khi chia lương đầu tháng.

v2 viết lại Chi tiêu trong repo `manager`, **giữ nguyên cách tính** và làm lại giao diện theo phong cách đã dùng cho Kế hoạch.

## 2. Mục tiêu, ngoài phạm vi, điều cấm

**Mục tiêu**
- Kết quả tính (kỳ, lọ, số dư tài khoản, quỹ, thống kê) khớp với app cũ trên cùng dữ liệu.
- Ghi một khoản chi trong vài chạm. Sửa và xóa được khoản đã ghi.
- Dùng được khi không có mạng. Đồng bộ với một Sheet Chi tiêu riêng.
- Chuyển được toàn bộ dữ liệu thật từ Sheet Chi tiêu cũ, không mất dòng nào, và đối chiếu từng số dư.

**Ngoài phạm vi**
- Tự thêm, bớt mục chi, tài khoản, lọ trong Cài đặt. Có thể làm sau khi bản này chạy ổn.
- Đổi quy tắc tính. Người dùng đã chọn giữ cả ba quy tắc cũ (mục 4).

**Điều cấm**
- Số liệu lệch với app cũ mà không có lý do ghi trong tài liệu.
- Ghi vào Sheet cũ hoặc đụng DB `quanly-chi-tieu` của app cũ.
- Đưa dữ liệu thật, ID Sheet thật hay mã kết nối vào repo.

## 3. Ràng buộc

- Kiến trúc v2: `finance` chỉ dùng `core`, không dùng `plan`. `core` không biết `finance`. UI chỉ gọi service.
- IndexedDB `manager-finance`.
- Đơn vị tiền là **nghìn đồng**. Chi lưu số âm, thu lưu số dương. Làm tròn 3 chữ số thập phân như app cũ (`r3`).
- Chữ hiển thị qua `t()`. Tên mục, tài khoản, lọ giữ đúng như app cũ vì Sheet và công thức đọc theo tên.
- Màu, ảnh nền và cỡ chữ dùng chung với Kế hoạch.

## 4. Quy tắc tính (giữ nguyên app cũ)

Nguồn: `ct02/finance/schema.js`, `dates.js`, `engine.js`.

**Danh mục.** 9 mục chi: Ăn sáng, Ăn trưa, Ăn tối, Nước, Cầu lông, Nhà, TD, GD, Linh tinh. Thêm hai mục đặc biệt: `Lương` (thu) và `Chuyển khoản`.

**Tài khoản.** VTM và VCB. Tài khoản mặc định theo mục: TD, GD dùng VCB; các mục khác và Lương dùng VTM.

**Lọ.** 1 Cần thiết, 2 Tự do, 3 Giáo dục, 4 DH, 5 GT. Mục → lọ: Ăn sáng/trưa/tối, Nhà → 1; TD → 2; GD → 3; Nước, Cầu lông, Linh tinh → 5. Lọ 4 không có mục chi, chỉ tích lũy.

**Kỳ.**
- Kỳ có mã `YYYY-MM`, bắt đầu Thứ Hai gần ngày 5 nhất (`monday5`), kéo tới ngày trước kỳ sau, thường 4–5 tuần (`autoWeeks`).
- App tự tạo các kỳ còn thiếu tới hôm nay (`ensurePeriods`, cờ `auto`).
- Người dùng có thể tạo kỳ bằng tay với ngày bắt đầu (Thứ Hai) và số tuần 1–5. Kỳ tự tạo trùng ngày bắt đầu sẽ nhường chỗ.

**Thu và chi.**
- Thu của kỳ = tổng các khoản `Lương` có **tháng dương lịch** trùng mã kỳ. Người dùng nhận lương ngày 5, nên lương tháng 12 rơi vào kỳ 2026-12.
- Chi của kỳ = các khoản thuộc 9 mục có **ngày nằm trong kỳ**. `Chuyển khoản` không tính là chi.

**Lọ trong kỳ.**
- Còn lại = Số dư đầu + Phân bổ − Đã chi.
- Số dư đầu để trống thì lấy số còn lại của kỳ trước.
- Phân bổ Lọ 5 = Thu − (Lọ 1..4), khi có nhập ít nhất một lọ 1..4 và Thu khác 0. Nếu Lọ 5 được nhập tay thì dùng số nhập.

**Số dư tài khoản.** Số dư gốc đặt tay + các khoản của tài khoản đó **được ghi sau lúc đặt** (so theo giờ ghi `at`, không theo ngày chi). Người dùng chọn giữ quy tắc này.

**Chuyển khoản.** Hai dòng mã `X#a` (tài khoản đi, số âm) và `X#b` (tài khoản đến, số dương), mục `Chuyển khoản`.

**Quỹ.** Quỹ riêng, không tính vào lọ. Số dư quỹ = tổng các dòng (+ vào, − ra). Tạo quỹ có thể kèm số dư ban đầu.

**Thống kê.**
- Tổng quan: chi theo mục của kỳ hiện tại so với kỳ trước.
- Chi tiết: từng khoản theo mục, chia theo tuần trong kỳ, chọn được kỳ.
- Xu hướng: tối đa 14 kỳ gần nhất với chi theo mục, thu, chi, phân bổ 5 lọ, DH.

Kỳ "hiện tại" là kỳ cuối cùng có ngày bắt đầu ≤ hôm nay (`pickIndex`).

## 5. Các hướng đã cân nhắc

| Hướng | Nội dung | Đánh giá |
|---|---|---|
| **A. Giữ cách tính, làm lại giao diện** | Viết lại engine bằng TypeScript, so khớp với app cũ; UI mới | **Đã chọn.** Dễ phát hiện sai nhờ so khớp |
| B. Như A, thêm tự sửa mục, tài khoản, lọ | Linh hoạt hơn | Phải đổi Sheet và công thức, khó so khớp. Để sau |
| C. Chép nguyên giao diện cũ | Ít thay đổi | Không rẻ hơn A bao nhiêu mà giữ các chỗ bất tiện |

## 6. Dữ liệu trong máy

Giữ nguyên bản ghi của app cũ:

| Bảng | Trường |
|---|---|
| `entries` | `id, date, cat, amount, note, acct, src, at` |
| `periods` | `id (YYYY-MM), start, weeks, open{1..5}, alloc{1..5}, note, auto` |
| `accounts` | `id (VTM/VCB), base, since` |
| `funds` | `id, name, note` |
| `fundRows` | `id, fundId, date, note, amount, at` |

Ghi chú: ô nhập trong app cắt ở 80 ký tự, kho và Sheet nhận tới 200 ký tự (`NOTE_MAX`), đúng như app cũ, để chép dữ liệu cũ không bị cắt.

**Hai mốc giờ là dữ liệu, giữ nguyên văn.** `entries.at` và `fundRows.at` (cột `Ghi lúc`), `accounts.since` (cột `Đặt lúc`) là trường dữ liệu, tách khỏi `updatedAt` và cột `Sửa lúc` của đồng bộ. Chép, sửa hay đồng bộ đều không đổi chúng. Riêng trang `Tài khoản`: đổi `Số dư gốc` trên Sheet mà không ghi `Đặt lúc` mới thì `since` = lúc nhận, như app cũ.

**Mã bản ghi giữ nguyên** khi chép và đồng bộ, theo dạng của app cũ `[A-Za-z0-9_#-]{2,80}` (chuyển khoản có `#a`, `#b`). Không cấp mã mới, để cặp chuyển khoản và `fundRows.fundId` vẫn nối đúng. Kho Chi tiêu dùng cùng cơ chế với kho Kế hoạch: lưu ngay, đánh dấu cần đồng bộ, có `updatedAt` cho việc gộp.

**Sửa khoản đã ghi** (mới). Sửa giữ nguyên `id` và `at` gốc, để số dư tài khoản không cộng trừ hai lần. Nếu đổi khoản thường thành chuyển khoản hoặc ngược lại thì xóa rồi ghi mới. Sửa chuyển khoản thì sửa cả hai dòng `#a`, `#b`.

Sửa ngày của một khoản không đổi `at`, nên khoản ghi bù sau lúc đặt số dư vẫn được tính vào số dư tài khoản. Đây là đúng quy tắc "theo lúc ghi" người dùng đã chọn.

**Xóa.** Sau khi xóa, thông báo có nút "Hoàn tác" trong vài giây. Không có thùng rác.

## 7. Giao diện

Thanh tab dưới: **Nhập · Số dư · Thống kê · Đầu tháng · Quỹ**. Cài đặt dùng chung với Kế hoạch, thêm mục kết nối Sheet Chi tiêu.

**Nhập**
```
┌ Nhập ──────────────────────┐
│ [ Chi ] [ Thu ] [ Chuyển ] │
│ 45          = 45.000 đ     │
│ Ăn sáng  Ăn trưa  Ăn tối   │
│ Nước   Cầu lông   Nhà      │
│ TD     GD     Linh tinh    │
│ Ghi chú…     Hôm nay ▾ VTM │
│ [          Lưu           ] │
│ Gần đây                    │
│ Ăn trưa −45  VTM  08/12  › │
└────────────────────────────┘
```
- Chọn mục bằng một chạm; tài khoản tự chọn theo mục, đổi được.
- Thu: mục Lương. Chuyển: chọn tài khoản đi và đến.
- Danh sách "Gần đây" (30 khoản, theo giờ ghi). Chạm một khoản để sửa hoặc xóa.

**Số dư**
- Kỳ hiện tại (mã, ngày, tuần thứ mấy).
- Lọ 1, 2, 3, 5: số còn lại, thanh còn bao nhiêu so với (đầu + phân bổ). Báo màu khi dưới 20% hoặc âm.
- Lọ 4 DH: số tích lũy.
- Tài khoản VTM, VCB: số dư, chạm để đặt lại số dư gốc. Tài khoản chưa đặt thì hiện "Chưa đặt".

**Thống kê**
- Chọn kỳ (mặc định kỳ hiện tại).
- Chi theo mục, so với kỳ trước (tăng, giảm). Chạm một mục để mở các khoản theo tuần.
- Biểu đồ xu hướng các kỳ gần đây: chi, thu, DH.

**Đầu tháng**
- Một màn: kỳ mới (gợi ý ngày bắt đầu và số tuần theo `suggest`), thu của tháng, nhập phân bổ Lọ 1–4 (điền sẵn số kỳ trước), thấy ngay Lọ 5 còn lại.
- Chọn lọ nào không nối số dư từ kỳ trước (như `carry` cũ).

**Quỹ**
- Danh sách quỹ kèm số dư, nút ＋ để tạo quỹ.
- Chạm quỹ: các dòng gần nhất kèm số dư chạy, ghi vào / ra, xóa dòng.

Lỗi nhập (số tiền ≤ 0, ngày sai, chưa chọn mục) báo ngay dưới ô, không mất phần đã nhập.

## 8. Sheet và đồng bộ

- Dùng engine đồng bộ của `core` (gộp ba bên, `TableDef`, `must`, `aka`). Không viết lại cơ chế riêng.
- Các trang sửa được giữ **đúng tên và cột** của Sheet Chi tiêu app cũ, để chép dữ liệu không phải đổi: `Nhật ký`, `Chia lọ`, `Tài khoản`, `Quỹ`, `Giao dịch quỹ`. Cột đầu `Mã`, ba cột cuối `Xóa`, `Sửa lúc`, `Ghi chú đồng bộ`.
- Cột của từng trang chép đúng `ct02/finance/mirror.js` (ví dụ `Chia lọ`: Bắt đầu, Số tuần, Sd đầu Lọ 1..5, Phân bổ Lọ 1..5, Ghi chú). Dòng kỳ nhận từ Sheet thành `auto = false`. Quy tắc "kỳ tự tạo nhường chỗ" chỉ áp khi tạo kỳ trong app, như app cũ.
- Trang `Kỳ` do app ghi (dòng 5 trở đi, cột A..AA, cột A định dạng chữ), đúng như `buildKy` cũ, để các trang công thức `Tổng quan`, `Chi tiết tháng` đọc được. `buildKy` viết lại trong `src/finance`, đưa vào cơ chế trang xem sẵn có của `core` (như các trang xem của Kế hoạch). Nếu `core` cần thêm chỗ cho vị trí dòng/cột riêng thì thêm theo dạng chung, không nhắc tới Chi tiêu.
- Script `gas/finance.js` → `dist-gas/Finance.gs`. Mã kết nối riêng; app từ chối mã Kế hoạch ở chỗ nhập mã Chi tiêu và ngược lại (FR-SET-06).
- Cột ngày ghi kiểu ngày, cột tiền kiểu số, còn lại định dạng chữ, để Sheets không tự đổi `2026-11` thành ngày.
- Tự đồng bộ: vài giây sau khi ghi, và khi mở lại app nếu lâu chưa đồng bộ (như Kế hoạch).

## 9. Kiểm chứng

- **So khớp với app cũ.** Một script chạy một lần trên máy: sinh dữ liệu **giả** (vài trăm khoản qua 6–8 kỳ, có chuyển khoản, đặt số dư giữa chừng, khoản ghi bù, kỳ tạo tay, quỹ), chạy `ct02/finance/engine.js` và lưu kết quả thành file mẫu trong `tests/finance/fixtures/`. Test v2 chạy engine mới trên cùng dữ liệu và so từng con số. CI không cần `ct02`.
- Chuyển các test trong `ct02/tests/finance-engine.test.mjs` và `finance-sync.test.mjs` sang Vitest.
- Test trình duyệt: ghi, sửa, xóa, hoàn tác một khoản; chia lương đầu tháng; quỹ.

## 10. Các đợt

1. Cách tính và kho dữ liệu, kèm test so khớp. Tab Nhập và Số dư.
2. Thống kê, Đầu tháng, Quỹ.
3. Script và Sheet Chi tiêu mới, đồng bộ, mã kết nối.
4. Chép dữ liệu thật từ Sheet cũ sang Sheet mới, đối chiếu từng số dư lọ, tài khoản, quỹ.

Mỗi đợt có kế hoạch riêng. **Tới hết đợt 4, người dùng vẫn ghi chi tiêu thật ở app cũ.** Dữ liệu nhập ở app mới trước đó là dữ liệu thử.

## 11. Để người làm quyết định

- **Trang công thức trên Sheet mới** (Tổng quan, Chi tiết tháng, Phụ). Quyết định ở đợt 3: script tự dựng, hay người dùng sao chép các trang này từ Sheet cũ bằng "Sao chép vào". Claude không đọc ID Sheet cũ từ `ct02/CLAUDE.local.md`; khi cần, người dùng dán đường dẫn.
- **Chép dữ liệu (đợt 4).** Claude chỉ đọc Sheet cũ, và hỏi trước khi ghi vào Sheet mới.
- Ngưỡng báo màu lọ (20%) và số khoản "Gần đây" (30) là đề xuất của người viết, chỉnh được.
- Bố cục chi tiết từng màn theo mẫu đã dùng cho Kế hoạch (thẻ, hàng gọn chạm để mở, một nút ＋).

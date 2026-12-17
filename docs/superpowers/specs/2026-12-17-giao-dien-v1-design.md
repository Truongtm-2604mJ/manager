# Giao diện theo v1: thiết kế ngắn

Ngày 2026-12-17.

## Ý định

Người dùng muốn app v2 trông giống v1 trước (cả 10 mục trong `docs/superpowers/notes/2026-12-17-giao-dien-tu-v1.md`), rồi mới tới các cải tiến khác. Chỉ đổi giao diện, không đụng nghiệp vụ.

Nguồn đối chiếu: mã v1 ở `../ct02/index.html` (`:root`, `#nav`, `.card`, `.pill`, `.big`, `.seg`) và `../ct02/plan/plan.css` (giao diện sổ tay).

## Quyết định (Claude tự quyết, người dùng xem lại được)

1. **Màu lấy từ mã v1, không lấy theo ghi chú.**
   - Nền `#f6f7f5`, thẻ `#fff`, chữ `#1d2421`, chữ phụ `#6b7571`, viền `#dfe3e0`.
   - Nhấn (accent) `#1f6f5c` xanh rêu, nền nhấn `#e6f2ee`, lỗi `#b3261e`, cảnh báo `#8a5a00`, giấy `#fffdf8`.
   - Nhóm Công ty `#2f6fb0` (xanh dương), Cá nhân `#b8741a` (cam).
   - Ghi chú cũ nói v1 "nhấn tím", nhưng mã v1 nhấn xanh rêu. Nếu người dùng muốn tím thì chỉ cần đổi một biến.
2. **Chế độ tối.** v1 không có. v2 phải giữ (FR-SET-05), nên tự suy ra bảng màu tối cùng tông. Mọi cặp chữ/nền phải đạt AA; test `NFR-USE-06` mở rộng để đo cả màu nhóm.
3. **Tên nhóm mặc định** đổi thành "Công ty / Cá nhân" (en: "Work / Personal").
   - Chỉ đổi giá trị mặc định. Tên người dùng đã tự đặt thì giữ nguyên.
   - Khóa `work` / `self` không đổi.
4. **Bố cục khung.**
   - Thanh dưới chỉ có hai module: 💰 Chi tiêu và 🎯 Kế hoạch.
   - Đầu trang ghi "Quản lý · Kế hoạch", kèm viên trạng thái đồng bộ và nút ⚙ Cài đặt có nhãn.
   - Dưới đầu trang là hàng thẻ con dạng viên thuốc: Hôm nay · Tuần · 12 tuần · Cuộc sống · Nhật ký. Hàng này cuộn ngang được ở màn hẹp.
   - Cài đặt rời khỏi hàng thẻ, vào nút ⚙.
5. **Giữ nguyên.**
   - Vùng chạm ≥ 44 px.
   - Chữ Đạt / Chưa đạt luôn đi kèm màu.
   - Mọi nút biểu tượng có `aria-label`.
   - Nhiều chu kỳ chạy song song (không theo v1).

## Chia đợt

- **Đợt 1 (kế hoạch này):** mục 1 (bố cục), 2 (thẻ và màu), 3 (tên nhóm), 8 (đầu ứng dụng).
- **Đợt 2:** mục 4 (đầu ngày và đầu tuần ‹ ›), 5 (lưới 12 tuần 4 cột tô màu, có thêm ô tuần 13), 6 (dải tóm tắt).
- **Đợt 3:** mục 7 (biểu mẫu), 9 (nút biểu tượng), 10 (ghi chú ⓘ).
- Mỗi đợt có kế hoạch riêng, xong đợt nào dùng được ngay đợt đó.

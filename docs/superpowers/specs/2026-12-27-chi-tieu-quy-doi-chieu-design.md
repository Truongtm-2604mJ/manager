# Chi tiêu: mục mới, Quỹ gắn tài khoản và lọ, Đối chiếu số dư

Ngày: 2026-12-27. Người dùng đã duyệt hướng trong cuộc trao đổi.

## Vì sao

Số liệu 14 tháng ở Sheet cũ cho thấy:

- Linh tinh có 252 khoản với 156 ghi chú khác nhau. Khoảng 38% là đồ dùng và quần áo, 28% là ăn ngoài và giải trí, 7% là hiếu hỉ.
- TD lẫn hai loại: mua lớn/biếu tặng, và 57 khoản cho vay rồi được trả lại (không phải chi).
- Tiền gửi bố mẹ giữ (Lọ 4, khoảng 161 triệu) và sổ tiết kiệm qua app ngân hàng không có cách ghi rút ra. Gửi tiết kiệm bị ghi thành chi TD.
- Khoản bù chênh lệch cuối tháng (ví dụ 2.215 ngày 5/12) bị ghi vào Linh tinh không ghi chú.

Mục tiêu: Thống kê nói đúng tiền đi đâu; tiền rời tài khoản nhưng không mất (tiết kiệm, cho vay, quỹ) không bị tính là chi.

## Cách tiếp cận

Đã cân nhắc: (A) thêm tab Tiết kiệm và mục Cho vay riêng; (B) mở rộng tab Quỹ đang có để mọi khoản "tiền nằm chỗ khác" dùng chung một cơ chế. Chọn B: Quỹ đã có số dư, lịch sử, hoàn tác; A tạo ba chỗ làm cùng một việc.

## Thiết kế

1. **Mục chi mới**: Mua sắm, Giải trí, Hiếu hỉ, trừ Lọ 5. Lưới mục chi 3×4. Mục **Chênh lệch** (Lọ 5) chỉ được tạo từ Đối chiếu, không có nút trong lưới, không tính là "đã nhập" ở Lịch chi. Tất cả có trong Thống kê và danh sách chọn của Sheet.
2. **Dòng quỹ có thêm Tài khoản (VTM/VCB/không) và Lọ (1–5/không)**, đều không bắt buộc.
   - Gửi vào quỹ (+x): tài khoản −x, lọ −x.
   - Rút ra (−x): tài khoản +x, lọ +x.
   - Không tính vào thu hay chi. Tài khoản tính theo lúc ghi (như khoản thường); lọ tính theo ngày của dòng, vào kỳ chứa ngày đó.
   - Form mặc định lấy tài khoản và lọ của dòng gần nhất trong quỹ đó.
   - Cách dùng: "Bố mẹ giữ" gửi về từ VCB, Lọ 4 (Lọ 4 còn lại = đã phân bổ chưa gửi); rút ra tiêu thì Lọ 5. "Sổ tiết kiệm" gửi từ Lọ 2. "Cho vay" không gắn lọ.
   - Thống kê có dòng "Vào quỹ / Rút từ quỹ" của kỳ.
3. **Đối chiếu số dư** ở tab Số dư, cho tài khoản đã đặt số gốc: nhập số dư thật → app ghi khoản Chênh lệch = thật − app tính, vào hôm nay, ghi chú "Đối chiếu số dư". Chênh 0 thì không ghi.
4. **Sheet mới**: cột Tài khoản và Lọ ở Giao dịch quỹ; danh sách mục mới ở Nhật ký. Dựng lại `Finance.gs`. Sheet cũ không sửa.

## Ngoài phạm vi

Chuyển dữ liệu từ Sheet cũ và phân loại lại các dòng cũ: làm ở bước chuyển dữ liệu, có bảng đề xuất cho người dùng duyệt trước khi ghi.

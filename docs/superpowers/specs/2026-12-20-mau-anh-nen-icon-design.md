# Icon, chủ đề màu, ảnh nền

Người dùng đã duyệt ngày 2026-12-20.

**Mục đích:** app mới trông là app của người dùng như bản v1: đúng icon, chọn được màu và ảnh nền.

## Cách làm

- **Icon:** ảnh chú chó của v1 (`icon-512.png`) cho icon APK, màn hình chờ, favicon và manifest web. Ảnh phủ kín vùng nhìn thấy của icon, không viền.
- **Chủ đề màu:** `Settings.color` = green (mặc định) | blue | purple | pink | orange | gray. Mỗi màu đổi `--accent`, `--accent-bg`, `--bg`, `--surface`, `--border`, có nhánh sáng và tối. Màu nhóm và màu phần trăm không đổi. Chữ đạt tương phản 4.5:1.
- **Ảnh nền:** ảnh thu nhỏ còn tối đa 1600 px, JPEG, lưu ở kho `kv` của máy. Không vào Bảng tính, không vào file sao lưu. Lớp phủ theo màu nền hiện tại, chỉnh 40–95%, mặc định 75%. Thẻ gần đục để chữ dễ đọc.

## Các hướng đã cân nhắc

1. Bộ màu định sẵn (đã chọn): mọi màu đều kiểm tra được độ dễ đọc.
2. Tự pha màu: tự do hơn nhưng dễ ra màu khó đọc.
3. Chỉ đổi màu nền như v1: nút và thẻ đang chọn vẫn xanh lá.

## Trường hợp cần giữ đúng

- Cài đặt cũ chưa có `color` → xanh lá.
- File không phải ảnh → báo lỗi, giữ ảnh đang dùng.
- Không đọc được ảnh đã lưu → app vẫn mở, không có ảnh nền.
- Xóa ảnh → trở về nền màu, giữ mức phủ đã chọn.

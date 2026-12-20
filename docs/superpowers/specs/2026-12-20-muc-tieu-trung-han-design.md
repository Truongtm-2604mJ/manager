# Cuộc sống: khát vọng dài hạn và mục tiêu trung hạn

Trạng thái: đã duyệt 2026-12-20. Thay phần giao diện của `2026-12-20-cuoc-song-7-mat-design.md`.

## Vì sao

Bản 7 mặt chỉ là 7 ô trống và một biểu mẫu 8 ô. Viết xong không đưa được vào 12 tuần. Nút Tạo bị khóa khi máy
không có mốc nào. 12 Week Year tách tầm nhìn thành ba khung: khát vọng dài hạn, mục tiêu trung hạn (khoảng 3 năm),
tầm nhìn 12 tuần.

## Màn hình

- **Khát vọng dài hạn**: một khung, mỗi lĩnh vực một dòng, chạm để viết, có câu gợi ý. Không thời hạn, không %.
- **Mục tiêu trung hạn**: nhóm theo lĩnh vực (lĩnh vực trống thì ẩn), một nút ＋. Mỗi mục tiêu hiện tên, thời hạn,
  lý do, thanh Thời gian, thanh Tiến độ, mục tiêu 12 tuần đang gắn, nút **Lập mục tiêu 12 tuần**.
- Biểu mẫu: Lĩnh vực, Mục tiêu *, Lý do, Thời hạn (nút 1, 3, 5 năm; chọn sẵn 3). Phần **Chi tiết** gập: Ngày bắt đầu,
  Tiêu chí hoàn thành, Chỉ số (ban đầu, hiện tại, đích, đơn vị), Đánh đổi, Trở ngại, Giải pháp, mục tiêu cha,
  ngày kết thúc, trạng thái. Lưu xong ở lại tab.
- Nút Tạo không bao giờ khóa vì thiếu mốc: service tự tạo hoặc khôi phục mốc theo số năm.
- **Lập mục tiêu 12 tuần** mở chu kỳ đang chạy (không có thì chu kỳ sắp tới) với liên kết và lý do điền sẵn; chưa có
  chu kỳ thì dẫn sang tab 12 tuần.
- Mục tiêu 12 tuần thêm Đánh đổi, Trở ngại, Giải pháp. Chu kỳ có thanh Thời gian (84 ngày, không tính tuần 13).

## Cách tính

- Thời gian = số ngày đã qua ÷ số ngày từ bắt đầu tới kết thúc, kẹp 0–100. Kết thúc = ngày kết thúc đã ghi, không có
  thì ngày bắt đầu cộng số năm. "Cả đời" không có thanh.
- Tiến độ mục tiêu trung hạn: đã đạt = 100; đủ con số thì theo con số; không thì trung bình như cũ.

## Dữ liệu và Sheet

- `LongGoal` thêm `startOn, criteria, metricFrom, metricNow, metricTo, unit, tradeoff, obstacle, solution`;
  `Goal` thêm `tradeoff, obstacle, solution`. Trường tùy chọn, không đổi phiên bản kho. Lúc mở app, mục tiêu chưa có
  `startOn` lấy ngày tạo.
- Cột mới luôn nằm cuối bảng; mốc đồng bộ cũ ngắn hơn thì phần thiếu coi là ô trống.
- Trang `Mặt cuộc sống` → `Lĩnh vực cuộc sống`, `Kế hoạch dài hạn` → `Mục tiêu trung hạn`: script đổi tên trang tại chỗ
  (`aka` của bảng). Hai trang này `must` nên app mới với script cũ dừng trước khi ghi.

## Giao diện khi gõ

- Ảnh nền giữ chiều cao lớn nhất đã thấy theo bề ngang, không co theo bàn phím.
- Thanh dưới ẩn khi bàn phím mở. Tiêu đề chừa vùng thanh trạng thái.

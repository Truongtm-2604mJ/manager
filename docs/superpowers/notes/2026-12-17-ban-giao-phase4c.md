# Bàn giao: phase 4c (nhắc việc) đang dở, 2026-12-17

Ghi lại để làm tiếp ở máy khác. Sổ theo dõi `.superpowers/sdd/...` không được commit, nên mọi thông tin cần thiết nằm ở đây.

## Trạng thái

- **Phase 4a và 4b:** xong, đã gộp vào `main`.
- **Phase 4c (nhắc việc):** xong cả 5 task trên nhánh `phase4c`. Đã push nhánh nhưng **chưa gộp vào `main`**.
  - Kiểm tra lần cuối: 706 test, 33 test trình duyệt (Chromium và Firefox), format, lint, typecheck và quét bí mật đều qua.
- **Review cuối phase:** đã xong (Review Focus 1–5 đều đạt), đợt sửa đã làm trên nhánh `phase4c`.
- **Còn lại của 4c:** gộp `phase4c` vào `main`, rồi phát hành APK để thử trên điện thoại.
- **Tài liệu:**
  - thiết kế: `docs/superpowers/specs/2026-12-17-phase4c-reminders-design.md`;
  - kế hoạch: `docs/superpowers/plans/2026-12-17-v2-phase4c-reminders.md`.

## Các commit của phase 4c

| Task | Nội dung | Commit |
| --- | --- | --- |
| 1 | Hàm thuần tính danh sách nhắc (`src/plan/service/reminders.ts`) | ac6e5c8 |
| 2 | Bộ gửi thông báo `src/core/notify` (Capacitor, web, giả); quyền Android; plugin `@capacitor/local-notifications` 8.3.1 | f0bfb0e, e1df4bd |
| 3 | Hẹn lại sau mỗi thay đổi (chờ 2 s, nửa đêm, khi quay lại app); bấm thông báo thì mở đúng màn hình (`src/app/reminders.ts`) | 41f253b |
| 4 | Mục "Nhắc việc" trong Cài đặt; chọn nhắc cho từng việc ngày | 76710c1, ffe058f |
| 5 | Test trình duyệt cho mục Nhắc việc | (commit cuối của nhánh) |

## Quyết định đã chốt (Claude tự quyết, người dùng kiểm tra trên điện thoại)

1. **Hẹn lại toàn bộ.** Mỗi lần có thay đổi: xóa hết rồi hẹn lại, trong 14 ngày tới, tối đa 150 nhắc.
2. **Thời gian báo trước** chọn trong: 0, 5, 10, 15, 30, 60, 120 phút. Mặc định 10 phút.
3. **Nhắc theo nhịp** (lên kế hoạch, tổng kết ngày, tuần, chu kỳ) chỉ hẹn vào ngày có chu kỳ đang chạy.
4. **Dữ liệu mẫu:** khi đang có dữ liệu mẫu thì không hẹn nhắc nào.
5. **Âm thanh:** dùng âm mặc định của điện thoại, vì chưa có tệp âm thanh riêng trong `res/raw`.
6. **Sáng màn hình (FR-NOTI-03): chỉ làm được một phần.** Plugin không bật được màn hình. Thay vào đó có kênh ưu tiên cao, hiện trên màn hình khóa, kèm hướng dẫn trong Cài đặt. Muốn sáng màn hình thật thì cần plugin native riêng.
7. **Báo thức chính xác.**
   - Trên Android, nếu chưa cho phép "Báo thức và lời nhắc", app hẹn kiểu không chính xác (`isExactNotification: false`). Lý do: nếu không, plugin mở màn hình cài đặt mỗi lần hẹn nền (đã xem mã Kotlin của plugin).
   - Màn hình cài đặt chỉ mở khi bấm nút trong Cài đặt.
8. **Thứ tự cấp nhắc.** Thứ tự ưu tiên: việc ngày ('on'/'off'), rồi nhiệm vụ 12 tuần, rồi nhóm trong Cài đặt. Giá trị `''` nghĩa là theo cấp trên.
9. **Test trình duyệt "Gửi thử thành công"** chạy bằng Chromium đầy đủ (`channel: 'chromium'`). Bản headless-shell luôn báo quyền bị chặn. CI không chạy Playwright, nên không ảnh hưởng.

## Việc phải làm trước khi gộp (review cuối)

- **Đã sửa:** Gửi thử bị treo khi trình duyệt không trả lời. Xin quyền nay có hạn 10 giây (web và Android); hết giờ thì hiện dòng "bị chặn". Ngoài ra, cấp quyền, gửi thử thành công và mở cài đặt báo thức chính xác đều hẹn lại nhắc ngay.
  - Mô tả lỗi ban đầu: Nếu quyền đang "chưa cho phép" và trình duyệt không bao giờ trả lời yêu cầu quyền (thấy ở Firefox headless), bấm "Gửi thử" sẽ treo mà không báo gì. Cần thêm giới hạn thời gian và một câu báo.
- **Các điểm nhỏ (ba điểm đầu và dòng "bị chặn" đã sửa):**
  - Đã sửa: mã nhắc trùng thì giữ khóa đến trước, bỏ khóa sau. (Trước đó: băm 31 bit, không xử lý trùng mã.) Khả năng trùng khoảng 5e-6 với 150 nhắc.
  - Đã sửa: khi hẹn lỗi, số đã hẹn về 0.
  - Các test giao diện để lại bộ hẹn giờ nhắc chạy (vô hại).
  - Đã sửa: dòng "bị chặn" có `role="status"`.
- **Review Focus của kế hoạch:**
  - việc dời, đánh giá hoặc xóa thì không còn nhắc;
  - qua nửa đêm;
  - ba cấp ghi đè;
  - không hỗ trợ thông báo;
  - dữ liệu mẫu.

## Sau phase 4

1. **Phát hành APK.** Đổi số trong `android/release-trigger.txt` rồi đẩy lên `main`.
   - Trên điện thoại, thử nhắc khi app đã đóng, ở màn hình khóa, có âm thanh và rung.
   - Thử luôn "Gửi thử" và bấm thông báo để mở đúng màn hình.
2. **Đổi giao diện theo v1:** xem `2026-12-17-giao-dien-tu-v1.md`. Người dùng chọn mục nào thì làm mục đó.
3. **Việc còn lại từ các phase trước:** xem `2026-12-13-phase2-viec-de-lai.md`. Quan trọng nhất là thùng rác chưa bao giờ được dọn (`purgeTrash`).

## Làm tiếp ở máy khác

```bash
git clone https://github.com/Truongtm-2604mJ/manager.git && cd manager
git switch phase4c
npm ci
npx playwright install chromium firefox   # chỉ cần nếu chạy test trình duyệt
npm test
```

Rồi nói với Claude: "tiếp tục phase 4c: review cuối, sửa, gộp vào main". Claude đọc ghi chú này và kế hoạch.

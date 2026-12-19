# Bước của nhiệm vụ 12 tuần, chia xuống tuần và ngày — thiết kế

Ngày: 2026-12-19. Người dùng chọn hướng A (bảng Bước riêng). Nối tiếp `2026-12-19-chuoi-nhiem-vu-tien-do-design.md` (đã gộp vào main).

## Ý định

Các bước trong một nhiệm vụ 12 tuần là các công việc cần làm. Khi lên kế hoạch, chúng được chia cho từng tuần; bước của tuần lại được chia cho từng ngày. Mỗi tuần, mỗi ngày góp một phần vào hoạt động của nhiệm vụ. Ví dụ: nhiệm vụ "Đọc sách ABC" có bước "Chương 1" … "Chương 10"; tuần 3 nhận "Chương 3", "Chương 4"; thứ Tư nhận "Chương 3".

Người dùng muốn: truy vết tới từng bước; tiến độ phản ánh khối lượng việc thật; thấy bước nào chưa xếp; tích xong ở đâu cũng là một.

## Hiện trạng

- `WeekTask.steps: string[]` là dòng chữ, bước xong có tiền tố `[x] ` (`service/steps.ts`), cột Sheet "Các bước" (type `lines`) ở bảng "Nhiệm vụ tuần". Nhiệm vụ (`Tactic`) và việc ngày (`DayTask`) không có bước.
- Sheet tham chiếu cha bằng **tên** trong phạm vi (cột `PARENT`/`SCOPE` trong `src/plan/sheet/tables.ts`), không bằng id. Đồng bộ theo bản ghi (`src/core/sync/merge.ts`). Kho IndexedDB tạo store theo `PLAN_TABLES`.
- Tiến độ trung bình (`service/progress.ts`) vừa làm: việc tuần = TB {tỉ lệ bước, TB việc ngày}.

## Mục tiêu

1. Bảng **Bước** mới: mỗi bước thuộc một nhiệm vụ 12 tuần, có tên, thứ tự, trạng thái xong. Là bản gốc duy nhất.
2. Việc tuần và việc ngày **trỏ tới** các bước được xếp cho nó (không chép).
3. Tích bước ở ngày, tuần hay nhiệm vụ đều đổi cùng một bản ghi.
4. Bước chưa xong **nằm lại chờ người dùng xếp lại** (người dùng chọn): không tự chuyển; hiện là "còn dở"/"chưa xếp" và được gợi ý trước khi lên kế hoạch tuần/ngày sau.
5. Tiến độ theo bước cho nhiệm vụ có bước.

## Không làm / tránh

- Không bỏ nhiệm vụ không có bước (thói quen lặp lại như "Tập thể dục mỗi tối"): giữ nguyên cách hiện tại.
- Không đổi luật điểm (việc ngày 100% / kế hoạch).
- Không tự chuyển bước dở sang tuần/ngày sau.
- Không ghi vào Sheet cũ của app v1; không đụng `../ct02`.
- Thất bại nếu: hai nơi hiển thị trạng thái khác nhau cho cùng một bước; mất bước cũ khi chuyển dữ liệu.

## Cách tiếp cận (đã chọn: A)

- **A. Bảng Bước riêng** (chọn): mỗi bước một bản ghi có id; việc tuần/ngày lưu danh sách bước. Khớp mọi nơi, an toàn khi đồng bộ. Cần đổi Sheet (thêm bảng, đổi nghĩa cột) và dán lại script một lần; cần chuyển dữ liệu cũ.
- B. Bước là dòng chữ gắn mã ở nhiệm vụ: vẫn đổi Sheet, dễ hỏng mã khi sửa tay, ghi đè cả ô khi tích → không chọn.
- C. Không đổi dữ liệu, bước vẫn ở việc tuần: không có danh sách gốc ở nhiệm vụ → mất ý chính, không chọn.

## Mô hình dữ liệu

- Bảng mới `steps` (Sheet "Bước", prefix `st`): `tacticId` (cột cha "Nhiệm vụ 12 tuần" theo tên, phạm vi Chu kỳ, Mục tiêu như `WEEK_TASKS`), `name` (bắt buộc, duy nhất trong một nhiệm vụ), `order` (int), `done` (bool), `doneOn?` (date). Thêm vào `PLAN_TABLES` sau `TACTICS`.
- `WeekTask.steps` đổi nghĩa: danh sách **tên bước** (thuộc nhiệm vụ của việc tuần) được xếp cho tuần này, không còn tiền tố `[x]`. Cột Sheet "Các bước" giữ tên và kiểu `lines`.
- `DayTask.steps?: string[]` mới: tên bước (thuộc nhiệm vụ của việc tuần cha) xếp cho ngày; cột Sheet mới "Các bước" (kiểu `lines`) ở bảng "Việc ngày".
- Tham chiếu theo tên vì Sheet là nơi người dùng sửa tay; đổi tên bước trong app thì cập nhật các tham chiếu trong việc tuần/ngày cùng lúc.
- Một bước có thể được xếp vào nhiều tuần và nhiều ngày (bước kéo dài). Xong khi được tích, một lần.

## Chuyển dữ liệu cũ = chuẩn hóa lặp lại được

Không dùng cờ "đã chuyển một lần" (nhiều máy, máy chưa cập nhật vẫn có thể ghi dòng kiểu cũ). Thay vào đó một hàm chuẩn hóa **idempotent** chạy mỗi lần mở app và sau mỗi lần kéo đồng bộ (quyết định của controller):
- Mỗi tên trong `steps` của việc tuần/ngày: bỏ tiền tố `[x] `; nếu nhiệm vụ tương ứng chưa có bước cùng tên (so sánh như `key()` của merge: NFC + trim) thì tạo bước; có `[x]` thì đặt bước đó xong. `order` bước mới: sau bước cuối, theo tuần rồi thứ tự dòng.
- Hai bước trùng tên trong cùng một nhiệm vụ (hai máy cùng tạo) gộp làm một: giữ một bản, `done` = OR, `doneOn` sớm nhất, `order` nhỏ nhất; bản kia xóa. Vì tham chiếu theo tên nên không hỏng liên kết.
- Chạy lại lần hai không đổi gì. Không mất dòng nào.

## Đồng bộ và sửa tên/xóa

- **Thứ tự phát hành:** người dùng dán script mới trước. Nếu Sheet chưa có bảng "Bước", app vẫn đồng bộ các bảng khác, giữ bước trong máy và hiện nhắc "Cập nhật script trên Sheet" (quyết định của controller).
- Đổi tên bước trong app: sửa luôn mọi tham chiếu trong việc tuần/ngày cùng nhiệm vụ. Tên mới trùng tên bước khác trong nhiệm vụ → báo lỗi, không lưu.
- Tên lạ gõ tay trên Sheet trong "Các bước" → chuẩn hóa tạo bước mới (không báo lỗi).
- Xóa bước: gỡ tên khỏi mọi việc tuần/ngày. Hỏi xác nhận trước khi xóa (bước đã xong cũng xóa được; xóa làm tiến độ đổi).
- Bỏ một bước khỏi việc tuần thì cũng gỡ bước đó khỏi các việc ngày thuộc việc tuần ấy.
- Xung đột trạng thái xong giữa hai máy: theo luật merge theo bản ghi hiện có. Chữ "Tuần 3, 4" tính từ `WeekTask.steps`, không lưu.

## Tiến độ (thay luật trong `progress.ts` cho phần có bước)

- **Nhiệm vụ có bước:** số bước xong / tổng số bước × 100, **tính cả bước chưa xếp tuần nào** (người dùng chốt: 10 chương, xong 4 → 40%). Không có bước: như hiện tại (TB việc tuần).
- **Việc tuần có bước được xếp:** số bước (được xếp) xong / số bước được xếp × 100. Không có bước: như hiện tại (TB việc ngày).
- **Việc ngày có bước:** số bước xong / số bước × 100. Không có bước: `percent` như hiện tại.
- Mục tiêu, mục tiêu dài hạn: giữ luật trung bình hiện tại (lấy từ nhiệm vụ).

## Việc ngày có bước và điểm

Điểm vẫn dựa trên `percent` của việc ngày. Người dùng chốt:
- Khi mọi bước của một việc ngày đều xong mà việc ngày **chưa đánh giá** (`percent` trống), tự đặt `percent = 100` và nhớ là tự đặt (cờ `autoPercent` trong bản ghi, không lên Sheet là chấp nhận được; builder quyết).
- Bỏ tích làm việc ngày không còn đủ bước xong: nếu `percent` do tự đặt thì trở về chưa đánh giá; nếu người dùng tự đánh giá thì giữ nguyên.
- Đã tự đánh giá tay thì không bao giờ bị ghi đè. Bước kéo dài 2 ngày: ngày đầu người dùng tự đánh giá (vd 50%), ngày sau tích xong thì ngày sau lên 100%.

## Giao diện

- **Trang nhiệm vụ 12 tuần:** danh sách bước (thêm, sửa tên, xóa, kéo/nút đổi thứ tự, tích xong). Mỗi bước hiện nơi đã xếp ("Tuần 3, 4" hoặc "Chưa xếp"). Bước xong **vẫn hiện**, chữ gạch ngang kèm ✓ (người dùng chốt); lọc "Chưa xong" chỉ tạm ẩn chúng. Xóa là thao tác riêng, có hỏi xác nhận.
- **Lên kế hoạch tuần / form việc tuần:** chọn bước của nhiệm vụ để xếp vào tuần (danh sách tích chọn), bước chưa xong và chưa xếp tuần nào hiện trước, bước dở ở tuần trước có nhãn "còn dở".
- **Form việc ngày:** chọn bước trong các bước của việc tuần cha, bước chưa xong hiện trước.
- **Thẻ việc tuần, việc ngày, panel ngày:** liệt kê bước được xếp với ô tích; tích ở đây = tích bước gốc. Danh sách bước cũ trong thẻ việc tuần (☑ mở danh sách) dùng chung thành phần này.
- Nút chỉ biểu tượng có aria-label + title, ≥ 44 px; 360 px không tràn.

## Sheet và Apps Script

- Thêm bảng "Bước" vào định nghĩa và `npm run build:gas`; thêm cột "Các bước" cho "Việc ngày". Người dùng phải dán lại `dist-gas/Plan.gs` và triển khai phiên bản mới (ghi trong hướng dẫn sau khi làm xong).
- Kiểm tra hợp lệ ở Sheet: tên bước trong "Các bước" của việc tuần/ngày phải tồn tại trong nhiệm vụ tương ứng; tên bước duy nhất trong một nhiệm vụ.

## Ràng buộc

- Mọi chuỗi mới vi + en; chữ repo tiếng Việt. Ranh giới ESLint giữ nguyên.
- Không dữ liệu thật, không bí mật; không ghi Sheet/Drive của người dùng từ phiên làm việc này.
- Test mang mã yêu cầu (`FR-STEP-xx`).

## Để builder quyết

- Nâng phiên bản IndexedDB và cách store mới được tạo; nơi gọi hàm chuẩn hóa sau khi mở app và sau khi kéo đồng bộ.
- Cách đổi thứ tự bước (nút ↑↓ hay kéo).
- Hàm dùng chung cho "tích bước" để mọi màn gọi cùng một chỗ.

# Phase 2 (đồng bộ): việc để lại và quyết định đã chốt

Ghi lại từ sổ theo dõi khi chốt phase 2 (2026-12-13), để các phase sau không bỏ sót.

## Trước khi dùng Sheet thật (bước triển khai)

Thử một lần trên Sheet nháp, không dùng dữ liệu thật. Môi trường giả lập không kiểm chứng được các điểm sau.

Đã thử trên Sheet thật, kết quả:

- Cột Mã ẩn (`hideColumns`, `isColumnHiddenByUser`): ĐẠT.
- Danh sách thả xuống `requireValueInRange` với vùng mở `F2:F` ở trang khác, kèm `setAllowInvalid(true)` (`ONE_OF_RANGE`): ĐẠT. Nguồn danh sách đang cố định theo vị trí cột, cần chọn giới hạn an toàn.
- Định dạng `@` và `setNumberFormat('General')`: ĐẠT (đặt được, đọc lại đúng).
- Ô `@` KHÔNG chặn công thức khi `setValues`: `=1+1` thành công thức (hiện `2`), `=Không phải công thức` thành `#ERROR!`, `'q +5 @a` mất dấu `'` đầu. Đã sửa bằng cách luôn thêm dấu `'` (xem Quyết định đã chốt).
- Mã kết nối: `ScriptApp.getService().getUrl()` trong script gắn vào Sheet trả URL của bản triển khai khác (404). Đã đổi sang hỏi URL ứng dụng web ở lần đầu.

- Sau khi sửa (lần thử thứ hai, 2026-12-13): `=1+1`, `'q +5 @a`, `=Không phải công thức`, `- x` ghi lên và đọc lại nguyên văn: ĐẠT. Đồng bộ lần hai không có thay đổi (`skipped`): ĐẠT. Xóa bản ghi trên máy thì `deleteRows` bỏ đúng dòng khi có hàng tiêu đề cố định: ĐẠT. Sheet thử đã được dọn về trang trắng.

Còn chưa thử:

- `insertColumnAfter`/`insertColumnBefore` (chỉ chạy khi bố cục bảng đổi ở bản sau).
- Dấu `Sửa lúc` của `onEdit` khớp múi giờ khi so với lúc bắt đầu snapshot (C1).

## Phase 3 (nghiệp vụ Kế hoạch, nối app)

- **Đã xong ở phase 3 (Task 7, `src/core/sync/guard.ts`)** — Bắt buộc trước khi dùng PWA nhiều tab: chặn tranh chấp giữa các tab bằng `navigator.locks` quanh đồng bộ, nhập và hoàn tác, rồi báo các tab nạp lại qua BroadcastChannel.
- Dùng `sync.importData()` cho mọi đường nhập file, không tự ghép thứ tự các bước.
- **Đã xong ở phase 3 (Task 2–6, `src/plan/service/cascade.ts`: `trashCascade`/`restoreCascade`/`afterSync`)** — Xóa dây chuyền từ cha xuống con khi cha bị xóa: xóa/khôi phục trong app đưa cả con cháu vào/ra thùng rác cùng dấu `deletedAt` của cha. Còn nguyên giới hạn ở phía Sheet: gộp vẫn từ chối dòng con có cha bắt buộc bị xóa nếu người dùng sửa nó trên Sheet; `afterSync` chỉ dọn sau đó, đưa con mồ côi vào thùng rác sau lượt đồng bộ.
- **Đã xong ở phase 3 (Task 7, engine `settle()`)** — Hoàn tác (và nhập dữ liệu) chờ lượt đồng bộ đang chạy (`inFlight`) xong rồi mới chạy, nên đọc đúng bản an toàn lượt đó vừa ghi.
- **Đã xong ở phase 3 (Task 7)** — Gọi tay `syncNow` lúc đang có lượt tự động chạy thì thêm đúng một lượt tay sau đó; mọi lần gọi tay chen vào cùng nhận kết quả lượt tay này.
- Bản sao của bản ghi đã vào thùng rác bị bỏ qua mà không báo.
- Dấu Xóa bị bỏ qua mà không ghi chú (Minor 7).
- **Đã xong ở phase 3 (`src/plan/service/steps.ts`)** — Bước của nhiệm vụ lưu dạng `[x] `: đọc qua một hàm chung, chấp nhận cả `[X]`, thiếu dấu cách và `[ ]`.
- **Đã xong ở phase 3 (`src/plan/service/life.ts` `saveLongGoal`)** — Kiểm tra vòng lặp cha–con của Mục tiêu dài hạn: chặn mọi vòng theo chuỗi tổ tiên, không chỉ tự làm cha chính mình.
- Ô kiểu bool trong cột chữ thành `Có`; ngày ISO có múi giờ thì bị bỏ phần lệch giờ.
- **Đã chốt (Q-D1, người dùng xác nhận 2026-12-13):** giữ toàn bộ các mốc gợi ý (`1 năm`, `3 năm`, `5 năm`, `10 năm`, `Cả đời`); người dùng sẽ bổ sung thêm yêu cầu về mốc sau.
- **Đã chốt (Q-D2, người dùng xác nhận 2026-12-13):** chấp nhận các giá trị mặc định của Cài đặt; đổi được trong Cài đặt.
- Hiệu năng: không dùng lại bản lưu tạm khi trang có dòng trống hoặc dòng chỉ có cột người dùng.
- Sửa riêng ô phạm vi (ví dụ chỉ đổi `Chu kỳ`) mà không sửa ô tên cha thì bị trả về như cũ. Trang Hướng dẫn đã dặn sửa cả hai ô.
- Test cho trường hợp kv bị chặn (`blocked`).

## Phase 4 (giao diện, nối khóa liên tab)

- **Đã chốt (người dùng xác nhận 2026-12-17): hướng (a), chỉ một tab hoạt động.** Lý do: dùng chính là APK (một WebView) và một tab trên máy tính; máy khác nhau đã có đồng bộ qua Sheet. Việc đầu tiên của phase 4 là dựng khóa suốt đời tab và màn hình "Manager đang mở ở tab khác", rồi sửa chú thích đầu `guard.ts`.
- **Đã xong ở phase 4a** (`src/app/tab-lock.ts`, `src/core/sync/guard.ts`): khóa một tab suốt đời tab và màn hình "Manager đang mở ở tab khác"; chú thích đầu `guard.ts` đã cập nhật. Lý do chọn hướng (a): kho dữ liệu nằm trong bộ nhớ của từng tab và các lần ghi thường không lấy khóa, nên hai tab cùng mở có thể đè hoặc làm mất bản sửa của nhau. Hướng (b) (nạp lại kho trong khóa bằng `RecordStore.reload()` và báo kênh sau mỗi lần ghi) đã không chọn.

## Sau phase 4b (rà cuối phase, 2026-12-17)

- **Thùng rác không bao giờ được dọn.** `RecordStore.purgeTrash()` (giữ 30 ngày, `TRASH_DAYS`) chỉ được gọi trong test, không ở đâu trong `src`. Cần quyết định dọn ở tầng app (lúc khởi động hay sau đồng bộ) và kiểm tra tác động lên bản ghi xóa đã gửi lên Sheet trước khi gọi. Tạm thời Nhật ký liệt kê mọi bài đã xóa để không ngày nào bị kẹt.
- **Màn hình đọc chữ một lần lúc mở.** Tổng kết tuần, tổng kết chu kỳ và bài nhật ký lấy nội dung lúc mở. Một lượt đồng bộ kéo bản sửa từ máy khác về trong lúc đang mở thì không hiện ra, và lần rời ô sau có thể ghi đè. Cách sửa: theo `updatedAt` của bản ghi, nạp lại khi không có bản sửa cục bộ chưa lưu.
- Giao diện: trang mục tiêu 12 tuần lặp lại mục tiêu dài hạn ở đầu trang và ở dải chuỗi; trang chi tiết chu kỳ luôn mở sẵn biểu mẫu sửa. Gộp vào đợt cập nhật giao diện theo v1 (`2026-12-17-giao-dien-tu-v1.md`).
- Không có Hoàn tác khi xóa mục tiêu dài hạn (xóa chỉ gỡ liên kết của con, con vẫn còn).

## Phase 6 (chuyển dữ liệu)

- Tên phải duy nhất trong phạm vi: lĩnh vực và mục tiêu dài hạn theo nhóm, mục tiêu 12 tuần theo chu kỳ, nhiệm vụ 12 tuần theo mục tiêu. Script chuyển dữ liệu phải gộp hoặc đổi tên các tên trùng trong cùng phạm vi.

## Quyết định đã chốt (đổi so với kế hoạch)

- Mọi chuỗi người dùng script ghi lên Sheet (ô `@` hay không, trang sửa được, trang xem, Hướng dẫn) luôn thêm một dấu `'` đứng đầu khi bắt đầu bằng `=`, `+`, `-`, `@` hoặc `'`, theo kết quả thử trên Sheet thật: định dạng `@` không chặn công thức khi `setValues`. Sheets coi dấu `'` là tiền tố nháy nên đọc lại ra chuỗi gốc. Phần sao lưu dùng ký tự đầu `~` thay thế. Định dạng `@` vẫn được đặt trước khi ghi giá trị.
- Script ghi trang bằng thao tác gốc của Sheets: sửa dòng tại chỗ theo Mã, thêm dòng mới xuống cuối, `deleteRows` khi xóa, chèn cột khi cần. Sheet giữ thứ tự dòng của nó, không theo thứ tự trên máy. Script không bao giờ đụng cột người dùng tự thêm. Xóa một bản ghi thì xóa cả dòng, kể cả các ô người dùng thêm ở dòng đó.
- Dòng gõ tay được khớp theo số dòng đọc được, vì digest bảo đảm Sheet chưa đổi. Script chỉ xóa dòng chưa có Mã khi app nêu tên dòng đó (`drop`).
- Digest chỉ tính cột Mã, cột của app và cột kỹ thuật, nên công thức như `NOW()` ở cột người dùng không gây xung đột. `onEdit` chỉ ghi `Sửa lúc` khi sửa các cột đó.
- Cột Mã ẩn. Chọn cha theo tên trong phạm vi, có danh sách thả xuống. Dòng chép ra thành bản ghi mới.
- Sắp xếp một vùng hoặc cắt dán làm lệch nội dung khỏi Mã: dòng có nội dung trùng bản ghi khác mà khác mốc của chính nó thì bị từ chối kèm ghi chú.
- Dấu Xóa có hiệu lực cả khi chưa có mốc, nhưng chỉ với dòng có Mã.

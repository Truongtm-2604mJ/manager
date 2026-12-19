# Chuỗi nhiệm vụ: tiến độ cộng dồn và tạo việc dễ — thiết kế

Ngày: 2026-12-19. Người dùng duyệt hướng đi trong hội thoại; tài liệu này ghi lại để lập kế hoạch.

## Ý định

Người dùng lập kế hoạch theo chuỗi: việc ngày → việc tuần → nhiệm vụ 12 tuần → mục tiêu 12 tuần → mục tiêu dài hạn (Cuộc sống). Ví dụ: "Đọc sách ABC chương 3" ← "Đọc sách ABC" ← (nhiệm vụ) ← "Đọc 2 quyển sách" ← mục tiêu dài hạn.

- Mỗi việc ở mọi cấp có **tên riêng** và **hoạt động riêng** (cách làm chi tiết).
- Liên kết cha chỉ để **truy vết**: việc cha là lý do (rationale) của việc con; không kế thừa nội dung.
- **Việc con xong thì việc cha xong**, cộng dồn lên tới Cuộc sống.
- Hiện tại người dùng **không tạo được việc mới** vì mỗi cấp cần việc cha có sẵn và chỗ tạo bị giấu (việc ngày chỉ tạo được trong "Lên kế hoạch ngày mai"; việc tuần chỉ trong "Lên kế hoạch tuần" → "Thêm tay"; nhiệm vụ chỉ ở trang mục tiêu).

## Hiện trạng liên quan

- Mô hình (`src/plan/model/types.ts`): `LongGoal.parentId?`, `Goal.longGoalId?`, `Tactic.goalId`, `WeekTask.tacticId + week + steps`, `DayTask.weekTaskId + percent`. Mỗi cấp đã có `name` và mô tả (`desc`, riêng Goal/LongGoal có `why`). `DayTask.name` trống thì hiện tên việc tuần.
- Truy vết lên đã có: `chainOf()` (`src/plan/service/chain.ts`) và `ChainNav` (FR-NAV-01).
- Hoàn thành hiện có: việc ngày `percent === 100` (`isDayDone`); việc tuần xong trong `WeekList` khi mọi bước xong hoặc mọi việc ngày 100%; mục tiêu có cờ `achieved` tay và chỉ số `current/target`; mục tiêu dài hạn có `status` tay. Không có cộng dồn trên cấp tuần.

## Mục tiêu

1. Tiến độ cộng dồn **trung bình** (người dùng chọn) ở mọi cấp, hiển thị % trên từng hàng việc cha.
2. Tạo việc ở mọi cấp nhanh: nút ＋ đặt đúng chỗ, việc cha chọn sẵn; nếu chưa có việc cha thì tạo ngay trong form.
3. Mỗi việc có tên + "Hoạt động" riêng; dòng truy vết ngắn lên các cấp cha.

## Không làm / tránh

- Không đổi bảng Sheet, không thêm cột, không cần dán lại Apps Script (người dùng chọn cách tính lúc hiển thị).
- Không lưu % vào bản ghi.
- Không đổi luật điểm tuần/chu kỳ hiện có (điểm vẫn = việc ngày 100% / kế hoạch, ngưỡng đạt). Tiến độ là chỉ số riêng, không thay điểm.
- Không bỏ cấp nhiệm vụ 12 tuần; không bỏ tính năng "Lên kế hoạch tuần" sinh việc tuần từ nhiệm vụ.
- Thất bại nếu: số % mâu thuẫn giữa các màn hình, hoặc tạo việc vẫn cần đi qua nhiều trang.

## Cách tiếp cận (đã chọn: 1)

1. **Tính lúc hiển thị** (chọn): một hàm thuần ở tầng service đọc kho và trả % cho mỗi việc. Không đổi dữ liệu, không đổi Sheet, không bao giờ cũ. Đổi lại Sheet không có cột tiến độ.
2. Lưu % vào bản ghi, cập nhật khi con đổi: Sheet thấy được, nhưng phải đổi bảng, dán lại script, dễ sai khi sót cập nhật. Không chọn.

Cộng dồn: người dùng chọn **trung bình** thay vì "tất cả hoặc không".

## Luật tiến độ (đã chốt)

Giá trị 0–100 (số thực, hiển thị làm tròn số nguyên).

- **Việc ngày:** `percent`, chưa đánh giá (`null`/thiếu) = 0, **kể cả việc ngày ở tương lai** (người dùng chọn: tiến độ đo cả chặng, chỉ 100% khi làm hết).
- **Việc tuần:** có cả bước và việc ngày: trung bình của hai phần (tỉ lệ bước đã xong × 100, và trung bình các việc ngày) — người dùng chọn, để thêm việc ngày đầu tiên không làm tụt tiến độ. Chỉ có một phần: dùng phần đó. Không có cả hai: 0.
- **Nhiệm vụ 12 tuần:** trung bình các việc tuần của nó; không có: 0.
- **Mục tiêu 12 tuần:** trung bình các nhiệm vụ của nó; không có: 0. **Xong** khi tiến độ = 100 **hoặc** chỉ số đạt (`target != null && current != null && current >= target`) **hoặc** cờ `achieved` tay; khi xong hiển thị 100%.
- **Mục tiêu dài hạn:** trung bình gộp các con trực tiếp: mục tiêu 12 tuần có `longGoalId` = nó (mọi chu kỳ, **kể cả chu kỳ đã kết thúc** — người dùng chọn) và mục tiêu dài hạn con (`parentId`). Không có: 0. `status = 'achieved'` thì 100; `status = 'dropped'` thì không tính vào trung bình của cha.
- **Xong** (mọi cấp) = tiến độ ≥ 100.
- Vòng lặp `parentId` và cha mất tích: cắt như `chainOf` (không treo, không lỗi).

## Quyết định của người viết (người dùng có thể sửa)

- Trung bình đều, không trọng số.
- Cha 100% (kể cả do chỉ số/cờ tay) không đổi trạng thái của con.
- Không có cờ "xong" tay cho việc tuần và nhiệm vụ; mục tiêu 12 tuần (`achieved`) và mục tiêu dài hạn (`status`) giữ cờ tay như hiện nay.
- Việc ngày luôn thuộc một việc tuần (giữ mô hình hiện tại, không có việc lẻ không cha).
- Tạo cha trong form: cha được lưu ngay khi bấm lưu form con; hủy form ngoài không xóa cha đã tạo.
- Tuần 13 không có nút ＋ tạo việc.
- Trên cùng màn hình, nhãn "Tiến độ" và "Điểm" ghi riêng để hai số không lẫn. Điểm giữ luật cũ.
- Đổi/xóa cha: % tính lại tự nhiên vì tính lúc hiển thị; luật xóa dây chuyền hiện có giữ nguyên.
- Tên trùng cha: không cảnh báo.

## Giao diện

- **% trên hàng việc cha:** việc tuần (Tuần, danh sách 12 tuần), nhiệm vụ (trang mục tiêu), mục tiêu 12 tuần (trang chu kỳ, Cây mục tiêu), mục tiêu dài hạn (Cây mục tiêu, trang mục tiêu dài hạn). Dạng chữ "45%" kèm thanh mảnh; xong thì "✓ 100%". Không dựa vào màu đơn thuần.
- **Dòng truy vết** ở form sửa và màn chi tiết: dùng lại `chainOf`/`ChainNav`; trên thẻ việc ngày/tuần có thể hiện một dòng nhỏ "↑ tên cha". Builder chọn chỗ gọn nhất, không làm thẻ dài thêm nhiều.
- **Tên nhãn:** ô mô tả của việc ngày, việc tuần, nhiệm vụ đổi nhãn thành "Hoạt động" (khóa i18n mới vi/en; trường dữ liệu vẫn là `desc`).
- **Tên việc mới:** điền sẵn bằng tên việc cha, người dùng sửa. Việc ngày cũ tên trống vẫn hiện tên việc tuần.

## Tạo việc

- Trang chu kỳ: ＋ mục tiêu theo nhóm (đã có). Trên mỗi hàng mục tiêu: ＋ nhiệm vụ (cha chọn sẵn).
- Trang mục tiêu: ＋ nhiệm vụ (đã có, đổi thành nút ＋ nếu còn là chữ).
- Trang Tuần: ＋ việc tuần (form: chọn nhiệm vụ, tuần = tuần đang xem); trong mỗi thẻ việc tuần: ＋ việc ngày (cha chọn sẵn, ngày mặc định = ngày đang chọn trong dải 7 ngày, hoặc hôm nay nếu trong tuần).
- Hôm nay và panel ngày ở Tuần: ＋ việc ngày (form chọn việc tuần của tuần đó).
- Trong form, ô chọn cha có mục cuối "＋ Tạo … mới": mở form con lồng để tạo cha (việc tuần cần nhiệm vụ; nhiệm vụ cần mục tiêu) rồi tự chọn nó. Lồng tối đa tới mục tiêu 12 tuần; mục tiêu tạo ở trang chu kỳ.
- Ngoài mọi chu kỳ đang chạy: không có ＋ (như hiện tại), kèm một dòng hướng dẫn tạo chu kỳ.

## Ràng buộc

- Chỉ tầng service (hàm thuần mới) và UI; luật ESLint ranh giới giữ nguyên.
- Mọi chuỗi mới vi + en; chữ repo tiếng Việt. Nút chỉ biểu tượng có aria-label + title, ≥ 44 px; WCAG AA; 360 px không tràn.
- Tuần 13 không tính điểm (tiến độ vẫn tính được nếu có việc, nhưng mặc định không có).
- Không dữ liệu thật, không bí mật.

## Để builder quyết

- Tên/chữ ký hàm tiến độ, có cache theo `store.version` hay không (cần nhanh với vài nghìn bản ghi).
- Dạng thanh tiến độ cụ thể (tái dùng style band hiện có nếu hợp).
- Cách lồng form tạo cha (inline hay bảng phụ) miễn là không rời trang.

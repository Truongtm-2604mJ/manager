# Đặc tả yêu cầu phần mềm (SRS) — Quản lý

| Mục | Giá trị |
|---|---|
| Phiên bản tài liệu | 1.5 (20/12/2026) |
| Ngày | 20/12/2026 |
| Phạm vi lần này | Yêu cầu chung của ứng dụng + phân hệ **Kế hoạch** |
| Ngoài phạm vi lần này | Phân hệ **Chi tiêu**: đặc tả riêng `docs/superpowers/specs/2026-12-23-chi-tieu-design.md` (giữ cách tính của app cũ; đang làm theo đợt) |
| Người duyệt | Chủ sở hữu ứng dụng (người dùng duy nhất) |
| Trạng thái | Đã duyệt. Mọi thay đổi sau đó ghi ở mục 11 |

---

## 1. Giới thiệu

### 1.1 Mục đích tài liệu

Tài liệu này mô tả ứng dụng **phải làm gì**, độc lập với cách ứng dụng hiện tại được viết. Nó là chuẩn để:

- viết và sắp xếp lại mã (mỗi phần mã và mỗi test chỉ ra được yêu cầu mà nó thực hiện);
- kiểm tra nghiệm thu (mỗi yêu cầu có tiêu chí nghiệm thu);
- quyết định thay đổi (yêu cầu mới phải được thêm vào tài liệu trước khi làm).

Ứng dụng hiện có chỉ là điểm xuất phát để sửa tiếp; chỗ nào khác tài liệu này thì tài liệu này đúng.

### 1.2 Tiêu chuẩn áp dụng

| Nội dung | Tiêu chuẩn |
|---|---|
| Cấu trúc tài liệu, cách viết một yêu cầu tốt (rõ, kiểm chứng được, không trùng, truy vết được) | ISO/IEC/IEEE 29148:2018 |
| Phân nhóm yêu cầu phi chức năng | ISO/IEC 25010:2023 (mô hình chất lượng sản phẩm) |
| Mức ưu tiên | MoSCoW |
| Phương pháp luận lập kế hoạch | *The 12 Week Year* (B. Moran, M. Lennington, 2013) |

### 1.3 Các mức yêu cầu

| Mức | Tiền tố mã | Trả lời câu hỏi | Ví dụ |
|---|---|---|---|
| 1. Yêu cầu nghiệp vụ | `BR-` | Vì sao có ứng dụng này, thành công là gì | BR-01 Giúp người dùng thực hiện kế hoạch 12 tuần đều đặn |
| 2. Yêu cầu người dùng | `UR-` | Người dùng cần làm được việc gì | UR-03 Tối nay lên kế hoạch cho ngày mai |
| 3a. Yêu cầu chức năng | `FR-<nhóm>-` | Phần mềm phải làm gì, cụ thể, kiểm chứng được | FR-CYC-04 Xóa chu kỳ |
| 3b. Yêu cầu phi chức năng | `NFR-` | Phần mềm phải tốt đến mức nào | NFR-REL-01 Không mất dữ liệu |
| 3c. Ràng buộc | `CON-` | Giới hạn bắt buộc về công nghệ, môi trường | CON-02 Chạy trên Android |
| 3d. Yêu cầu dữ liệu | `DAT-` | Dữ liệu nào, giữ bao lâu, định dạng gì | DAT-03 Xuất được ra định dạng mở |

Mỗi yêu cầu mức dưới ghi rõ nó phục vụ yêu cầu mức trên nào (cột **Nguồn**). Mã yêu cầu không bao giờ dùng lại; yêu cầu bị bỏ thì đánh dấu *Đã bỏ*, không xóa.

### 1.4 Mức ưu tiên (MoSCoW)

| Mức | Ý nghĩa |
|---|---|
| **M** – Must | Bắt buộc. Thiếu thì ứng dụng không đạt mục đích |
| **S** – Should | Nên có. Quan trọng nhưng tạm thiếu vẫn dùng được |
| **C** – Could | Có thì tốt. Làm khi còn thời gian |
| **W** – Won't (lần này) | Đã cân nhắc, không làm trong giai đoạn này |

### 1.5 Phương pháp kiểm chứng

**T** – Test tự động · **D** – Trình diễn (dùng thử trên máy theo kịch bản) · **I** – Xem xét (đọc mã, tài liệu, cấu hình) · **A** – Phân tích (đo, tính).

### 1.6 Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| Nhóm | Hai nhóm mục tiêu chính: **Work** (công việc) và **Personal** (cá nhân). Mọi mục tiêu, nhiệm vụ, việc đều thuộc đúng một nhóm |
| Lĩnh vực (cuộc sống) | Một khía cạnh của đời sống: Thể chất, Tinh thần, Trí tuệ, Mối quan hệ, Tài chính, Sự nghiệp, Cá nhân; người dùng thêm, đổi tên, sắp xếp được |
| Mốc | Khoảng thời gian của mục tiêu trung hạn (1 năm, 3 năm, 5 năm, hoặc mốc người dùng tự định nghĩa) |
| Khát vọng dài hạn | Đoạn mô tả cuộc sống mong muốn, viết cho từng lĩnh vực (trước 1.4 gọi là Tầm nhìn, viết theo nhóm) |
| Mục tiêu trung hạn | Kế hoạch thuộc một lĩnh vực và một mốc, không thuộc nhóm (trước 1.4 gọi là Mục tiêu dài hạn) |
| Chu kỳ | Khoảng 13 tuần liên tiếp: 12 tuần thực hiện kế hoạch và tuần 13 tổng kết. Tuần 13 kết thúc chu kỳ |
| Tuần tổng kết | Tuần 13 của chu kỳ: dành để nhìn lại và tổng kết chu kỳ; vẫn thêm được việc tuần và việc ngày để dọn nốt, nhưng các việc này không tính vào điểm chu kỳ |
| Mục tiêu 12 tuần | Mục tiêu đạt được trong một chu kỳ, thường kế thừa từ một mục tiêu trung hạn (gắn sau cũng được) |
| Chỉ số kết quả | Con số cho biết mục tiêu đã đạt tới đâu (ví dụ: số kg, số tiền) — *lag indicator* |
| Chỉ số hành động | Con số cho biết đã làm bao nhiêu việc dẫn tới kết quả (ví dụ: số buổi tập) — *lead indicator* |
| Nhiệm vụ 12 tuần | Hành động cụ thể (chiến thuật) để đạt một mục tiêu 12 tuần, có tuần thực hiện |
| Nhiệm vụ tuần | Phần việc của một nhiệm vụ 12 tuần trong một tuần cụ thể |
| Việc ngày | Việc cụ thể trong một ngày, có giờ bắt đầu và kết thúc |
| Điểm thực hiện | Tỉ lệ việc ngày đã hoàn thành trên số việc ngày đã lên kế hoạch, tính theo ngày, tuần, chu kỳ và theo nhóm |
| Ngưỡng đạt | Điểm thực hiện tối thiểu để một tuần được coi là đạt (mặc định 85%) |
| Khối thời gian | Khoảng giờ cố định dành cho một loại việc (Strategic, Buffer, Breakout…) |
| Bảng tính | Google Sheet của người dùng, dùng để xem và sửa dữ liệu trên máy tính |

---

## 2. Mô tả tổng quát

### 2.1 Bối cảnh sản phẩm

Ứng dụng cá nhân trên điện thoại Android để quản lý **thời gian** (Kế hoạch) và **tiền** (Chi tiêu). Dữ liệu nằm trên điện thoại, dùng được khi không có mạng, và được đồng bộ sang Bảng tính của người dùng để lưu trữ lâu dài và xem trên máy tính. Không có máy chủ riêng.

### 2.2 Người dùng

Một người dùng duy nhất, đồng thời là chủ sở hữu dữ liệu. Dùng hằng ngày trên điện thoại; thỉnh thoảng xem trên máy tính. Thành thạo công nghệ ở mức người dùng phổ thông.

### 2.3 Nhịp sử dụng

| Khi nào | Việc |
|---|---|
| Tối hôm trước hoặc sáng sớm | Lên kế hoạch ngày |
| Trong ngày | Nhận nhắc việc, làm việc, đánh dấu tiến độ |
| Buổi tối | Tổng kết ngày, viết nhật ký |
| Cuối tuần | Tổng kết tuần, lên kế hoạch tuần sau |
| Cuối tuần 12 | Tổng kết chu kỳ, tạo chu kỳ mới |
| Khi có ý tưởng lớn | Cập nhật khát vọng dài hạn, mục tiêu trung hạn |

### 2.4 Giả định

- AS-01 Người dùng có tài khoản Google và một Bảng tính riêng cho Kế hoạch.
- AS-02 Điện thoại thường xuyên có mạng ít nhất một lần mỗi ngày.
- AS-03 Chỉ một điện thoại dùng ứng dụng tại một thời điểm; Bảng tính có thể được sửa song song trên máy tính.

---

## 3. Yêu cầu nghiệp vụ (mức 1)

| Mã | Yêu cầu | Đo thành công |
|---|---|---|
| BR-01 | Giúp người dùng biến mục tiêu cuộc sống thành hành động hằng ngày theo phương pháp 12 Week Year | Mỗi việc ngày truy ngược được tới mục tiêu 12 tuần; mục tiêu 12 tuần đã gắn cha thì tới mục tiêu trung hạn |
| BR-02 | Giúp người dùng duy trì nhịp lập kế hoạch – thực hiện – tổng kết theo ngày, tuần, chu kỳ | Người dùng tổng kết được ≥ 80% số ngày và 100% số tuần trong một chu kỳ |
| BR-03 | Cho người dùng thấy rõ mình đang thực hiện tốt đến đâu | Điểm thực hiện tuần luôn hiện sẵn, không cần tính tay |
| BR-04 | Giữ dữ liệu an toàn và lâu dài, thuộc quyền người dùng | Không có sự cố mất dữ liệu; dữ liệu xem được ngoài ứng dụng |
| BR-05 | Dễ dùng, dễ nhìn để dùng mỗi ngày không thấy nặng nề | Lên kế hoạch một ngày ≤ 5 phút; tổng kết ngày ≤ 3 phút |
| BR-06 | Cho người dùng quan sát số dư tiền (phân hệ Chi tiêu, đặc tả riêng) | — |

---

## 4. Yêu cầu người dùng (mức 2)

| Mã | Là người dùng, tôi muốn… | Để… | Nguồn |
|---|---|---|---|
| UR-01 | ghi khát vọng dài hạn cho từng lĩnh vực cuộc sống và các mục tiêu trung hạn theo mốc tôi tự đặt | có định hướng cho mọi kế hoạch | BR-01 |
| UR-02 | tạo, sửa, xóa chu kỳ 12 tuần với ngày bắt đầu tôi chọn | chủ động thời gian của mình | BR-01, BR-02 |
| UR-03 | đặt mục tiêu 12 tuần từ mục tiêu trung hạn, và nhiệm vụ để đạt chúng | kế hoạch ngắn hạn phục vụ mục tiêu trung hạn | BR-01 |
| UR-04 | lên kế hoạch tuần từ các nhiệm vụ 12 tuần | biết tuần này cần làm gì | BR-01, BR-02 |
| UR-05 | lên kế hoạch ngày (tối hôm trước hoặc sáng sớm) từ kế hoạch tuần | biết hôm nay làm gì, lúc nào | BR-01, BR-02 |
| UR-06 | được nhắc khi sắp đến giờ làm việc và đến giờ lập kế hoạch, tổng kết | không quên việc | BR-02 |
| UR-07 | tổng kết ngày vào buổi tối | biết mình làm được gì, rút kinh nghiệm | BR-02, BR-03 |
| UR-08 | tổng kết tuần và lên kế hoạch tuần sau | điều chỉnh kịp thời | BR-02, BR-03 |
| UR-09 | tổng kết chu kỳ ở cuối tuần 12 | đánh giá cả chu kỳ, chuẩn bị chu kỳ mới | BR-02, BR-03 |
| UR-10 | xem điểm thực hiện và thống kê | biết mình đang tiến bộ hay đi xuống | BR-03 |
| UR-11 | viết nhật ký mỗi ngày | ghi lại suy nghĩ, cảm xúc | BR-02 |
| UR-12 | dùng được khi không có mạng và không bao giờ mất dữ liệu | yên tâm dùng lâu dài | BR-04 |
| UR-13 | xem và sửa dữ liệu trên máy tính qua Bảng tính | làm việc thoải mái với màn hình lớn | BR-04 |
| UR-14 | sao lưu và khôi phục toàn bộ dữ liệu | phòng khi đổi điện thoại hoặc gặp sự cố | BR-04 |
| UR-15 | chỉnh cài đặt (ngày giờ làm việc, ngưỡng đạt, ngôn ngữ, giao diện) | ứng dụng hợp với cách sống của tôi | BR-05 |
| UR-16 | đi từ một việc ngày lên tới mục tiêu trung hạn của nó và ngược lại | luôn thấy việc nhỏ phục vụ điều gì | BR-01, BR-05 |

---

## 5. Yêu cầu chức năng (mức 3a)

Quy ước: "phải" = bắt buộc; "nên" = khuyến nghị. Cột **Ưu tiên** theo mục 1.4, **Kiểm chứng** theo mục 1.5, **Nguồn** là yêu cầu người dùng ở mục 4. Yêu cầu *Đã bỏ* giữ lại mã, không dùng lại.

### 5.1 Lĩnh vực cuộc sống và mục tiêu trung hạn (`FR-LIFE`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-LIFE-01 | Khát vọng dài hạn theo lĩnh vực | Hệ thống phải cho viết, sửa khát vọng dài hạn cho từng lĩnh vực cuộc sống | Khát vọng dài hạn còn nguyên sau khi đóng và mở lại ứng dụng | M | T, D | UR-01 |
| FR-LIFE-02 | Mốc tự định nghĩa | Hệ thống phải cho thêm, đổi tên, sắp xếp, xóa các mốc của mục tiêu trung hạn; mỗi mốc có tên và độ dài (số năm hoặc "cả đời") | Bản cài mới có sẵn 1 năm, 3 năm, 5 năm (Q-01), sửa được toàn bộ · Không xóa được mốc đang có kế hoạch gắn vào; hệ thống nói rõ lý do và số kế hoạch đang gắn | M | T, D | UR-01 |
| FR-LIFE-03 | Lĩnh vực cuộc sống | Hệ thống phải cho thêm, đổi tên, sắp xếp, xóa lĩnh vực; tên không trùng nhau | Bản cài mới có sẵn 7 lĩnh vực: Thể chất, Tinh thần, Trí tuệ, Mối quan hệ, Tài chính, Sự nghiệp, Cá nhân · Không xóa được lĩnh vực còn mục tiêu trung hạn; hệ thống nói rõ số kế hoạch · Xóa lĩnh vực thì mục tiêu 12 tuần gắn trực tiếp chỉ mất nhãn lĩnh vực | M | T, D | UR-01 |
| FR-LIFE-04 | Mục tiêu trung hạn | Hệ thống phải cho tạo, sửa, xóa mục tiêu trung hạn gồm: tên (duy nhất), lĩnh vực (bắt buộc), mốc (bắt buộc), lý do, hạn, trạng thái (Đang theo đuổi / Đã đạt / Đã bỏ) | Gắn được một kế hoạch cha ở mốc dài hơn, cùng hoặc khác lĩnh vực · Xóa kế hoạch đang có kế hoạch con: hỏi xác nhận, nói rõ các kế hoạch con được giữ lại nhưng mất liên kết | M | T, D | UR-01 |
| FR-LIFE-05 | Cây kế hoạch | Hệ thống phải hiển thị mục tiêu trung hạn theo lĩnh vực và mốc; tab Cuộc sống chỉ ghi số mục tiêu 12 tuần của mỗi mục tiêu; danh sách (qua mọi chu kỳ) cùng kết quả nằm ở trang của mục tiêu đó | Tab Cuộc sống không liệt kê mục tiêu 12 tuần · Kế hoạch có lĩnh vực không còn tồn tại vẫn hiện, ở mục "Chưa chọn lĩnh vực" | S | T, D | UR-01, UR-16 |
| FR-LIFE-06 | Lập mục tiêu 12 tuần | Từ trang của mỗi mục tiêu trung hạn đang theo đuổi, hệ thống phải cho lập mục tiêu 12 tuần, gắn sẵn mục tiêu trung hạn và lý do | Dùng chu kỳ đang chạy, không có thì chu kỳ sắp tới · Chưa có chu kỳ thì dẫn sang tab 12 tuần | M | T, D | UR-03, UR-16 |
| FR-LIFE-07 | Chi tiết mục tiêu | Mục tiêu trung hạn có thêm (tùy chọn): ngày bắt đầu, tiêu chí hoàn thành, chỉ số (ban đầu, hiện tại, đích, đơn vị), đánh đổi, trở ngại, giải pháp; mục tiêu 12 tuần có đánh đổi, trở ngại, giải pháp | Khi tạo chỉ tên là bắt buộc người dùng nhập; thời hạn chọn sẵn 3 năm · Thiếu mốc không làm khóa nút tạo | M | T, D | UR-01, UR-03 |
| FR-LIFE-08 | Xem và sửa mục tiêu | Trang xem mục tiêu trình bày để đọc, khác biểu mẫu; nút sửa nằm cạnh tên, ở cả tab Cuộc sống và trang mục tiêu | Phần chưa điền thì không hiện · Biểu mẫu chỉ hiện khi tạo hoặc sửa | M | T, D | UR-01 |

### 5.2 Chu kỳ (`FR-CYC`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-CYC-01 | Tạo chu kỳ | Hệ thống phải cho tạo chu kỳ với tên và ngày bắt đầu do người dùng chọn; chu kỳ dài đúng 13 tuần: 12 tuần thực hiện và 1 tuần tổng kết (tuần 13) | Gợi ý ngày bắt đầu = ngày sau tuần 13 của chu kỳ gần nhất; đổi được · Chu kỳ mới không tự sao chép gì từ chu kỳ trước | M | T, D | UR-02 |
| FR-CYC-02 | Căn đầu tuần | Hệ thống phải căn tuần của chu kỳ theo ngày bắt đầu tuần trong Cài đặt (mặc định Thứ Hai) | Ngày chọn không phải đầu tuần: hệ thống hỏi dùng nguyên ngày đó hay lùi về đầu tuần | S | T | UR-02 |
| FR-CYC-03 | Sửa chu kỳ | Hệ thống phải cho sửa tên, tầm nhìn chu kỳ, ngưỡng đạt, ngày bắt đầu | Đổi ngày bắt đầu: báo số việc ngày bị ảnh hưởng, hỏi xác nhận, dời việc ngày theo cùng khoảng lệch | M | T, D | UR-02 |
| FR-CYC-04 | Xóa chu kỳ | Hệ thống phải cho xóa chu kỳ cùng mọi mục tiêu 12 tuần, nhiệm vụ, việc ngày, khối thời gian, tổng kết thuộc chu kỳ | Xác nhận hai bước, hiện số mục sẽ bị xóa · Khôi phục được từ thùng rác trong ít nhất 30 ngày | M | T, D | UR-02 |
| FR-CYC-05 | Chu kỳ chạy song song | Hệ thống phải cho nhiều chu kỳ có ngày trùng nhau; người dùng tự quyết định | Hôm nay, Tuần, nhắc việc gộp việc của mọi chu kỳ đang chạy, ghi rõ việc thuộc chu kỳ nào · Điểm thực hiện tính riêng từng chu kỳ | M | T, D | UR-02 |
| FR-CYC-06 | Trạng thái chu kỳ | Chu kỳ có trạng thái: Sắp tới, Đang chạy, Chờ tổng kết (từ đầu tuần 13 đến khi tổng kết xong, kể cả khi đã qua tuần 13), Đã kết thúc | Trong tuần 13 chu kỳ vẫn được coi là đang có mặt (FR-CYC-05) · Chu kỳ đã kết thúc chỉ xem; mở lại được để sửa | M | T | UR-02, UR-09 |

### 5.3 Mục tiêu 12 tuần (`FR-GOAL`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-GOAL-01 | Tạo mục tiêu 12 tuần | Hệ thống phải cho tạo mục tiêu 12 tuần trong một chu kỳ với: tên, nhóm, mục tiêu trung hạn cha (**tùy chọn**), lý do, chỉ số kết quả (tên, giá trị đầu, giá trị đích, đơn vị) | Để trống cha vẫn lưu được; mục tiêu hiện nhãn "Chưa gắn mục tiêu trung hạn" và chọn được lĩnh vực trực tiếp · Nhóm nào cũng gắn được mọi kế hoạch; đã gắn thì lĩnh vực theo kế hoạch | M | T, D | UR-03 |
| FR-GOAL-02 | Giới hạn khuyến nghị | Khi một nhóm trong chu kỳ đã có 3 mục tiêu, hệ thống phải nhắc phương pháp khuyên 1–3 mục tiêu | Vẫn tạo thêm được | S | T | UR-03 |
| FR-GOAL-03 | Cập nhật kết quả | Hệ thống phải cho cập nhật giá trị hiện tại của chỉ số kết quả và đánh dấu đã đạt | Tiến độ = (hiện tại − đầu) ÷ (đích − đầu), giới hạn 0–100% | M | T | UR-03, UR-10 |
| FR-GOAL-04 | Chỉ số hành động | Hệ thống nên cho gắn tối đa 2 chỉ số hành động cho mỗi mục tiêu, đếm tự động từ việc ngày đã hoàn thành của các nhiệm vụ được chọn | Số đếm khớp số việc ngày 100% của các nhiệm vụ đã chọn | C | T | UR-03, UR-10 |
| FR-GOAL-05 | Sửa, xóa | Hệ thống phải cho sửa mọi trường và xóa mục tiêu 12 tuần | Xóa kéo theo nhiệm vụ và việc ngày con; có xác nhận và thùng rác như FR-CYC-04 | M | T | UR-03 |
| FR-GOAL-06 | Gắn lại mục tiêu cha | Hệ thống phải cho gắn, đổi hoặc gỡ mục tiêu trung hạn cha của mục tiêu 12 tuần bất cứ lúc nào, kể cả với chu kỳ đã kết thúc | Sau khi gắn, mục tiêu hiện trong cây của cha mới (FR-LIFE-05) và không còn nhãn "Chưa gắn mục tiêu trung hạn" | M | T, D | UR-03, UR-16 |
| FR-GOAL-07 | Thẻ mục tiêu 12 tuần | Ở tab 12 tuần và trang chu kỳ, mỗi mục tiêu phải là một hàng gọn (tên, tiến độ); bấm vào mới hiện lý do, chỉ số, nhiệm vụ và thao tác | Cả phần mục tiêu chỉ có một nút ＋ · Bấm lý do thì sang tab Cuộc sống, làm nổi đúng mục tiêu trung hạn · Chưa gắn thì ghi "Chưa gắn mục tiêu trung hạn" | M | T, D | UR-03, UR-16 |

### 5.4 Nhiệm vụ 12 tuần (`FR-TACT`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-TACT-01 | Tạo nhiệm vụ | Hệ thống phải cho tạo nhiệm vụ 12 tuần thuộc một mục tiêu với: tên, mô tả, ưu tiên (Cao / Vừa / Thấp), loại (Thói quen hằng ngày / Theo tuần), tuần bắt đầu – kết thúc (1–12), các ngày trong tuần, số buổi mỗi tuần, giờ gợi ý | Nhóm kế thừa từ mục tiêu · Ưu tiên mặc định kế thừa từ cha, không có thì Vừa | M | T, D | UR-03 |
| FR-TACT-02 | Tạm dừng | Hệ thống phải cho tạm dừng / tiếp tục nhiệm vụ | Nhiệm vụ tạm dừng không sinh nhiệm vụ tuần mới | S | T | UR-03 |
| FR-TACT-03 | Sửa, xóa | Hệ thống phải cho sửa, xóa nhiệm vụ 12 tuần | Như FR-GOAL-05 | M | T | UR-03 |

### 5.5 Kế hoạch tuần (`FR-WEEK`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-WEEK-01 | Sinh kế hoạch tuần | Hệ thống phải đề xuất nhiệm vụ tuần từ các nhiệm vụ 12 tuần đang hoạt động có tuần đó trong khoảng thực hiện | Người dùng giữ, bỏ hoặc sửa từng đề xuất trước khi lưu | M | T, D | UR-04 |
| FR-WEEK-02 | Thêm tay | Hệ thống phải cho thêm nhiệm vụ tuần thủ công | Bắt buộc chọn nhiệm vụ 12 tuần cha | M | T | UR-04 |
| FR-WEEK-03 | Bước nhỏ | Hệ thống phải cho chia nhiệm vụ tuần thành các bước đánh dấu xong được | Trạng thái bước còn nguyên sau khi đồng bộ | S | T | UR-04 |
| FR-WEEK-04 | Khối thời gian | Hệ thống phải cho tạo khối thời gian theo tuần: tên, màu, các ngày, giờ bắt đầu – kết thúc, ghi chú; có gợi ý Strategic / Buffer / Breakout | Sao chép được khối của tuần trước sang tuần này | S | T, D | UR-04, UR-05 |
| FR-WEEK-05 | Xem tuần | Hệ thống phải hiển thị tuần dạng danh sách theo ngày và dạng lịch theo giờ (việc ngày + khối thời gian) | Có điểm thực hiện tuần theo nhóm | M | D | UR-04 |
| FR-WEEK-06 | Thẻ việc tuần | Mỗi việc tuần phải là một thẻ gọn (tên, tiến độ, các bước); bấm vào mới hiện mục tiêu 12 tuần nó phục vụ và các thao tác | Bấm mục tiêu thì sang trang của mục tiêu đó · Chi tiết việc ngày ở Hôm nay dùng cùng khung lý do | M | T, D | UR-04, UR-16 |

### 5.6 Kế hoạch ngày (`FR-DAY`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-DAY-01 | Lên kế hoạch ngày | Hệ thống phải cho lên kế hoạch hôm nay hoặc ngày mai: thêm việc ngày từ nhiệm vụ tuần (bắt buộc có cha), giờ bắt đầu – kết thúc, ưu tiên, mô tả | Giờ kết thúc phải sau giờ bắt đầu · Việc Work xếp vào ngày không làm việc: cảnh báo, người dùng quyết định | M | T, D | UR-05 |
| FR-DAY-02 | Tự đề xuất | Hệ thống phải đề xuất việc ngày từ nhiệm vụ tuần còn thiếu buổi, xếp vào chỗ trống phù hợp (giờ làm việc cho Work, giờ rảnh cho Personal, tránh trùng giờ) | Người dùng duyệt trước khi lưu | S | T | UR-05 |
| FR-DAY-03 | Dời việc | Hệ thống phải cho dời việc chưa hoàn thành sang ngày khác bằng một thao tác | Việc dời giữ nguyên liên kết cha | S | T | UR-05, UR-07 |
| FR-DAY-04 | Trùng giờ | Hai việc ngày trùng giờ thì hệ thống phải cảnh báo | Cảnh báo hiện trên cả hai việc | S | T | UR-05 |
| FR-DAY-05 | Màn hình Hôm nay | Màn hình mở đầu phải là hôm nay: việc theo giờ, việc đang đến giờ được làm nổi bật, điểm ngày theo nhóm | Có lối vào nhanh tới "Lên kế hoạch ngày mai" và "Tổng kết ngày" | M | D | UR-05, UR-07 |

### 5.7 Tổng kết (`FR-REV`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-REV-01 | Đánh giá việc ngày | Hệ thống phải cho đánh giá mỗi việc ngày theo mức 0 / 25 / 50 / 75 / 100% kèm nhận xét ngắn | Chỉ việc đạt 100% được tính là hoàn thành | M | T, D | UR-07 |
| FR-REV-02 | Tổng kết ngày | Hệ thống phải có màn hình tổng kết ngày: việc chưa đánh giá (đánh giá ngay tại chỗ), điểm ngày, điều biết ơn, một câu về hôm nay, ghi chú | Có lối tắt sang viết nhật ký và lên kế hoạch ngày mai | M | T, D | UR-07 |
| FR-REV-03 | Tổng kết tuần | Hệ thống phải có tổng kết tuần theo khuôn họp tuần với chính mình: điểm tuần theo nhóm và kết luận đạt / chưa đạt, điều làm tốt, điều cản trở, điều chỉnh, cam kết tuần sau | Hoàn tất thì dẫn thẳng sang lập kế hoạch tuần sau (FR-WEEK-01); hoàn tất tổng kết tuần 12 thì dẫn sang tổng kết chu kỳ · Tuần 13 không có tổng kết tuần, tổng kết chu kỳ thay cho nó | M | T, D | UR-08 |
| FR-REV-04 | Tổng kết chu kỳ | Từ ngày cuối tuần 12 và suốt tuần 13, hệ thống phải mời tổng kết chu kỳ: điểm trung bình và số tuần đạt theo nhóm, kết quả từng mục tiêu, bài học, điều mang sang chu kỳ sau | Hoàn tất thì chu kỳ chuyển sang Đã kết thúc và hệ thống gợi ý tạo chu kỳ mới | M | T, D | UR-09 |

### 5.8 Điểm thực hiện và thống kê (`FR-STAT`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-STAT-01 | Điểm thực hiện | Điểm = số việc ngày hoàn thành ÷ số việc ngày đã lên kế hoạch, theo từng nhóm, cho ngày, tuần, chu kỳ | Điểm chu kỳ (trung bình, số tuần đạt, lưới điểm) chỉ tính tuần 1–12; việc ngày của tuần 13 vẫn có điểm ngày và điểm tuần 13 nhưng không vào điểm chu kỳ · Không có việc nào thì điểm là "không có", không phải 0% · Tuần đạt khi điểm ≥ ngưỡng của nhóm | M | T | UR-10 |
| FR-STAT-02 | Lưới điểm các tuần | Hệ thống phải hiển thị lưới 12 ô tuần của chu kỳ (thêm ô tuần 13 không tính điểm), mỗi ô: điểm từng nhóm, đạt / chưa đạt | Mỗi ô chia hai nửa (Work trên, Personal dưới), tô màu từ trái sang theo phần trăm: xanh lá khi đạt ngưỡng, cam từ 50% đến dưới ngưỡng, đỏ dưới 50%; có vạch ngưỡng; kỳ chưa xong tô màu trung tính; chữ Đạt / Chưa đạt kèm theo, không chỉ dựa vào màu | M | D | UR-10 |
| FR-STAT-03 | So sánh chu kỳ | *Đã bỏ (phiên bản 0.2): người dùng không cần so sánh giữa các chu kỳ* | — | W | — | — |
| FR-STAT-04 | Thống kê giờ | Thống kê số giờ đã lên kế hoạch và đã hoàn thành theo nhóm, lĩnh vực | — | W | — | UR-10 |
| FR-STAT-05 | Chuỗi ngày | Hiển thị chuỗi ngày liên tiếp có tổng kết và có viết nhật ký | — | W | — | UR-10, UR-11 |
| FR-STAT-06 | Thời gian đã qua | Hệ thống phải hiện phần trăm thời gian đã qua cạnh tiến độ, cho mục tiêu trung hạn (từ ngày bắt đầu tới ngày kết thúc) và chu kỳ (84 ngày, không tính tuần 13) | Mục tiêu "cả đời" không có thanh thời gian · Mục tiêu đủ chỉ số thì tiến độ theo chỉ số, không thì trung bình các mục tiêu con | M | T, D | UR-01, UR-02 |

### 5.9 Nhật ký (`FR-DIARY`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-DIARY-01 | Viết nhật ký | Hệ thống phải cho viết mỗi ngày một bài: tiêu đề ≤ 120 ký tự, nội dung ≤ 10.000 ký tự; viết được cho ngày đã qua | Vượt giới hạn thì báo trước khi lưu, không cắt mất chữ | M | T, D | UR-11 |
| FR-DIARY-02 | Tìm và duyệt | Hệ thống phải cho tìm nhật ký theo chữ và duyệt theo tháng | Tìm không phân biệt hoa thường và dấu | S | T | UR-11 |
| FR-DIARY-03 | Xóa và khôi phục | Bài bị xóa vào thùng rác | Khôi phục được trong 30 ngày | M | T | UR-11, UR-12 |

### 5.10 Nhắc việc (`FR-NOTI`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-NOTI-01 | Nhắc trước giờ làm việc | Hệ thống phải gửi thông báo của hệ điều hành trước giờ bắt đầu mỗi việc ngày chưa hoàn thành được chọn nhắc (FR-NOTI-06) | Hiện trên thanh thông báo và màn hình khóa, có âm thanh và rung, kể cả khi ứng dụng đã đóng | M | T, D | UR-06 |
| FR-NOTI-02 | Thời gian báo trước | Người dùng phải đặt được thời gian báo trước | Chọn trong danh sách (0, 5, 10, 15, 30 phút; 1, 2 giờ…) · Mặc định: xem Q-04 | M | T | UR-06 |
| FR-NOTI-03 | Sáng màn hình | Khi thông báo đến lúc màn hình đang tắt, hệ thống nên làm sáng màn hình | Bật / tắt được trong Cài đặt · Nếu điện thoại không cho phép, hệ thống chỉ người dùng tới cài đặt tương ứng của điện thoại | S | D | UR-06 |
| FR-NOTI-04 | Nhắc theo nhịp | Hệ thống phải cho bật và đặt giờ các nhắc: lên kế hoạch ngày mai, tổng kết ngày, tổng kết tuần (ngày và giờ), tổng kết chu kỳ | Mỗi nhắc bật / tắt riêng | S | T, D | UR-06 |
| FR-NOTI-05 | Cập nhật nhắc | Khi việc ngày được thêm, sửa, dời, hoàn thành, xóa, hệ thống phải cập nhật thông báo đã hẹn | Trong vòng 1 phút | M | T | UR-06 |
| FR-NOTI-06 | Chọn việc được nhắc | Hệ thống phải cho chọn việc nào được nhắc theo ba cấp: bật / tắt theo nhóm trong Cài đặt → nhiệm vụ 12 tuần đặt mặc định cho các việc con → từng việc ngày bật / tắt riêng | Cấp dưới ghi đè cấp trên · Mặc định mọi việc đều được nhắc | S | T | UR-06 |
| FR-NOTI-07 | Kiểm tra nhắc | Hệ thống phải có nút gửi thông báo thử | Khi bị chặn (quyền, tối ưu pin, báo thức chính xác) nói rõ lý do và mở đúng màn hình cài đặt của điện thoại | M | D | UR-06 |
| FR-NOTI-08 | Mở từ thông báo | Chạm vào thông báo phải mở đúng việc ngày hoặc màn hình tổng kết tương ứng | — | S | D | UR-06 |

### 5.11 Điều hướng (`FR-NAV`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-NAV-01 | Chuỗi kế thừa | Từ việc ngày, nhiệm vụ tuần, nhiệm vụ 12 tuần, mục tiêu 12 tuần, hệ thống phải cho đi lên từng cấp tới mục tiêu trung hạn và đi xuống các mục con | Mỗi cấp đi lên / xuống bằng một thao tác chạm | M | D | UR-16 |
| FR-NAV-02 | Chuyển phân hệ | Hệ thống phải cho chuyển giữa Kế hoạch và Chi tiêu | Một thao tác chạm | M | D | BR-06 |

### 5.12 Dữ liệu, đồng bộ, sao lưu (`FR-DATA`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-DATA-01 | Lưu trong máy | Mọi thay đổi phải được lưu trên điện thoại ngay khi người dùng xác nhận | Không cần mạng | M | T | UR-12 |
| FR-DATA-02 | Đồng bộ hai chiều | Hệ thống phải đồng bộ toàn bộ dữ liệu Kế hoạch với Bảng tính theo hai chiều | Thay đổi trên điện thoại lên Bảng tính; thay đổi trên Bảng tính về điện thoại | M | T | UR-13 |
| FR-DATA-03 | Giải quyết xung đột | Hệ thống phải gộp theo quy tắc: chỉ một bên đổi → lấy bên đổi; cả hai đổi → lần sửa sau cùng; xóa ở một bên, bên kia không đổi → xóa cả hai | Dòng sai định dạng trên Bảng tính: không nhận, giữ nguyên, ghi lý do cạnh dòng · Thiếu cột bắt buộc: bỏ qua cả trang và báo người dùng | M | T | UR-12, UR-13 |
| FR-DATA-04 | Tự đồng bộ | Hệ thống phải tự đồng bộ khi mở ứng dụng, sau mỗi thay đổi (gom trong vài giây) và định kỳ khi đang mở | Người dùng tắt được | S | T | UR-13 |
| FR-DATA-05 | Trạng thái đồng bộ | Hệ thống phải hiển thị lần đồng bộ thành công gần nhất, lỗi gần nhất kèm lý do dễ hiểu | Có số dòng bị từ chối kèm lý do của từng dòng | M | D | UR-12 |
| FR-DATA-06 | Hoàn tác lần nhận | Hệ thống phải cho đưa dữ liệu điện thoại về trước lần nhận từ Bảng tính gần nhất | Không làm mất dòng nào trên Bảng tính | S | T | UR-12 |
| FR-DATA-07 | Sao lưu ra file | Hệ thống phải xuất toàn bộ dữ liệu ra file JSON và nhập lại được | Nhập file thay dữ liệu điện thoại sau khi xác nhận; không làm mất dòng trên Bảng tính | M | T | UR-14 |
| FR-DATA-08 | Khôi phục từ Bảng tính | Hệ thống phải dựng lại toàn bộ dữ liệu trên điện thoại mới từ Bảng tính | Dữ liệu sau khôi phục khớp Bảng tính | M | T | UR-14 |
| FR-DATA-09 | Nhắc sao lưu | Hệ thống nên nhắc xuất file sao lưu khi quá 30 ngày chưa sao lưu | — | C | T | UR-14 |

### 5.13 Cài đặt (`FR-SET`)

| Mã | Tên | Yêu cầu | Tiêu chí nghiệm thu | Ưu tiên | Kiểm chứng | Nguồn |
|---|---|---|---|---|---|---|
| FR-SET-01 | Lịch làm việc | Người dùng phải đặt được: ngày làm việc, các khoảng giờ làm việc, giờ bắt đầu rảnh buổi tối, ngày bắt đầu tuần, độ dài một vòng thời gian | Mặc định vòng 30 phút | M | T | UR-15 |
| FR-SET-02 | Tên nhóm | Người dùng phải đổi được tên hiển thị hai nhóm | Mặc định "Work", "Personal" · Đổi tên không ảnh hưởng dữ liệu | S | T | UR-15 |
| FR-SET-03 | Ngưỡng đạt | Người dùng phải đặt được ngưỡng đạt mặc định cho từng nhóm | Mặc định 85% · Chu kỳ mới lấy mặc định, sửa riêng được | M | T | UR-15 |
| FR-SET-04 | Ngôn ngữ | Giao diện phải có tiếng Việt (mặc định) và tiếng Anh | Đổi ngôn ngữ không cần khởi động lại | S | D | UR-15 |
| FR-SET-05 | Giao diện | Người dùng phải chọn được cỡ chữ, chế độ sáng / tối / theo hệ thống, chủ đề màu và ảnh nền từ máy | Ảnh nền chỉ lưu trong máy | S | D | UR-15 |
| FR-SET-06 | Kết nối Bảng tính | Người dùng phải kết nối, kiểm tra, ngắt kết nối Bảng tính bằng mã kết nối | Từ chối mã của Bảng tính khác loại (ví dụ mã Chi tiêu) | M | D | UR-13 |

---

## 6. Yêu cầu phi chức năng (mức 3b, theo ISO/IEC 25010)

| Mã | Đặc tính | Yêu cầu | Ưu tiên | Kiểm chứng |
|---|---|---|---|---|
| NFR-USE-01 | Tính dễ dùng | Lên kế hoạch một ngày 5 việc từ đề xuất: ≤ 10 thao tác chạm | M | D |
| NFR-USE-02 | Tính dễ dùng | Đánh giá một việc ngày: ≤ 2 thao tác chạm từ màn hình Hôm nay | M | D |
| NFR-USE-03 | Tính dễ dùng | Dùng thoải mái bằng một tay trên màn hình rộng 360 dp; vùng chạm ≥ 44 dp | M | I, D |
| NFR-USE-04 | Tính dễ dùng | Thao tác xóa đều có xác nhận hoặc hoàn tác được | M | T, I |
| NFR-USE-05 | Tính dễ dùng | Mọi thông báo lỗi nói rõ chuyện gì xảy ra và người dùng cần làm gì, bằng ngôn ngữ thường ngày | M | I |
| NFR-USE-06 | Tính dễ tiếp cận | Độ tương phản chữ đạt WCAG 2.2 mức AA ở cả chế độ sáng và tối | S | A |
| NFR-REL-01 | Tin cậy | Không có thao tác nào (đồng bộ, hoàn tác, nhập file, khôi phục, kể cả khi chạy chen nhau) làm mất dữ liệu đã lưu ở điện thoại hoặc Bảng tính mà người dùng không chủ động xóa | M | T |
| NFR-REL-02 | Tin cậy | Ứng dụng bị tắt đột ngột giữa chừng không làm hỏng dữ liệu đã lưu | M | T |
| NFR-REL-03 | Tin cậy | Đồng bộ lỗi giữa chừng thì lần sau chạy lại được, không sinh dòng trùng | M | T |
| NFR-AVA-01 | Sẵn sàng | Mọi chức năng trừ đồng bộ dùng được khi không có mạng | M | D |
| NFR-PER-01 | Hiệu năng | Mở ứng dụng tới màn hình Hôm nay ≤ 2 giây với dữ liệu 10 năm sử dụng, trên điện thoại tầm trung | S | A |
| NFR-PER-02 | Hiệu năng | Mọi thao tác trên màn hình phản hồi ≤ 200 ms | S | A |
| NFR-PER-03 | Hiệu năng | Một lần đồng bộ thường (ít thay đổi) xong ≤ 15 giây | S | A |
| NFR-SEC-01 | Bảo mật | Dữ liệu chỉ nằm trên điện thoại và Bảng tính của người dùng; không gửi tới bất kỳ máy chủ nào khác | M | I |
| NFR-SEC-02 | Bảo mật | Mọi yêu cầu tới Bảng tính phải kèm khóa bí mật; khóa sai thì bị từ chối | M | T |
| NFR-SEC-03 | Bảo mật | Mã nguồn công khai không chứa bí mật nào: khóa kết nối, ID Bảng tính, khóa ký và mật khẩu ký ứng dụng | M | I |
| NFR-MNT-01 | Bảo trì | Mỗi yêu cầu chức năng mức M có ít nhất một test tự động hoặc kịch bản trình diễn ghi mã yêu cầu | M | I |
| NFR-MNT-02 | Bảo trì | Test tự động chạy ở mỗi lần đẩy mã; không được phát hành khi test lỗi | M | I |
| NFR-MNT-03 | Bảo trì | Tên file, thư mục, biến, hàm trong mã nguồn bằng tiếng Anh | S | I |
| NFR-PRT-01 | Khả chuyển | Chạy trên Android 8.0 trở lên | M | D |
| NFR-PRT-02 | Khả chuyển | Có bản chạy trên trình duyệt máy tính để xem thử giao diện (không yêu cầu nhắc việc) | S | D |
| NFR-CMP-01 | Tương thích | Bảng tính đọc được bằng Google Sheets trên máy tính mà không cần cài thêm gì | M | D |
| NFR-UPD-01 | Cập nhật | Cài bản mới đè lên bản cũ không làm mất dữ liệu | M | D |
| NFR-UPD-02 | Cập nhật | Người dùng được báo khi có bản mới và cập nhật bằng ít thao tác nhất có thể | S | D |

---

## 7. Ràng buộc (mức 3c)

| Mã | Ràng buộc |
|---|---|
| CON-01 | Không dùng máy chủ riêng; chỉ dùng dịch vụ miễn phí: Google Sheets / Apps Script, GitHub (mã nguồn, dựng bản cài, trang web) |
| CON-02 | Nền tảng chính là Android, cài bằng file APK (không qua Google Play) |
| CON-03 | Ngôn ngữ lập trình: JavaScript / HTML / CSS, đóng gói Android bằng Capacitor |
| CON-04 | Dữ liệu đang có của người dùng (trên điện thoại và Bảng tính) phải được chuyển đổi đầy đủ sang mọi thay đổi cấu trúc dữ liệu, không mất dòng nào |
| CON-05 | Một người dùng; không có đăng nhập, chia sẻ, hay nhiều người cùng sửa |

---

## 8. Yêu cầu dữ liệu (mức 3d)

| Mã | Yêu cầu | Ưu tiên |
|---|---|---|
| DAT-01 | Dữ liệu được giữ vô thời hạn; không tự xóa dữ liệu cũ (trừ thùng rác sau 30 ngày) | M |
| DAT-02 | Mỗi bản ghi có mã duy nhất ổn định, thời điểm tạo và thời điểm sửa gần nhất | M |
| DAT-03 | Dữ liệu xuất được ở định dạng mở, đọc được không cần ứng dụng (JSON cho file sao lưu; bảng có tiêu đề cột cho Bảng tính) | M |
| DAT-04 | Trên Bảng tính, mỗi loại dữ liệu là một trang, mỗi bản ghi là một dòng, cột có tên tiếng Việt dễ hiểu; ngày dạng ngày thật, giờ dạng HH:MM | M |
| DAT-05 | File sao lưu có số phiên bản định dạng; bản ứng dụng mới đọc được file của mọi bản cũ hơn | M |
| DAT-06 | Thực thể chính: Lĩnh vực cuộc sống, Mốc, Mục tiêu trung hạn, Chu kỳ, Mục tiêu 12 tuần, Nhiệm vụ 12 tuần, Nhiệm vụ tuần, Việc ngày, Khối thời gian, Tổng kết ngày, Tổng kết tuần, Tổng kết chu kỳ, Nhật ký, Cài đặt | M |

---

## 9. Câu hỏi mở

| Mã | Câu hỏi | Trạng thái | Giả định tạm / kết luận |
|---|---|---|---|
| Q-01 | Danh sách mốc gợi ý ban đầu gồm những mốc nào? | Đã chốt (1.4) | 1 năm, 3 năm, 5 năm; người dùng sửa được (FR-LIFE-02) |
| Q-02 | Có cho hai chu kỳ trùng ngày không? | Đã chốt (0.2) | Có, do người dùng quyết định (FR-CYC-05) |
| Q-03 | Cần những thống kê nào? | Đã chốt (0.2) | Chỉ lưới điểm các tuần, có thanh phần trăm (FR-STAT-02); không so sánh chu kỳ |
| Q-04 | Mặc định báo trước bao lâu, và giờ mặc định của các nhắc theo nhịp? | Mở một phần | Báo trước đặt được (FR-NOTI-02), tạm mặc định 10 phút; lên kế hoạch 21:00; tổng kết ngày 21:30; tổng kết tuần Chủ nhật 20:00 |
| Q-05 | Mục tiêu 12 tuần có bắt buộc có mục tiêu trung hạn cha không? | Đã chốt (0.2) | Không bắt buộc; gắn hoặc đổi cha được bất cứ lúc nào (FR-GOAL-01, FR-GOAL-06) |

## 10. Truy vết

Mỗi yêu cầu chức năng ghi nguồn UR ở mục 5; mỗi UR ghi nguồn BR ở mục 4. Mã nguồn và test ghi mã yêu cầu trong chú thích hoặc tên test (ví dụ `test('FR-CYC-04 xóa chu kỳ vào thùng rác')`). Bảng truy vết đầy đủ yêu cầu → test được sinh tự động từ tên test ở bước sắp xếp lại mã.

## 11. Lịch sử thay đổi

| Phiên bản | Ngày | Thay đổi |
|---|---|---|
| 0.1 | 12/12/2026 | Bản nháp đầu tiên: yêu cầu chung + Kế hoạch |
| 0.2 | 12/12/2026 | Yêu cầu chức năng chuyển sang dạng bảng · Chốt Q-02, Q-03, Q-05 · Thêm FR-GOAL-06, FR-NOTI-02/03/06 · Bỏ FR-STAT-03, hạ FR-STAT-04/05 xuống W |
| 1.0 | 12/12/2026 | Người dùng duyệt; Q-01 và một phần Q-04 còn mở |
| 1.1 | 17/12/2026 | Thêm tuần 13 là tuần tổng kết: sửa FR-CYC-01, FR-CYC-06, FR-REV-03, FR-REV-04, FR-STAT-01; thêm thuật ngữ "Tuần tổng kết" |
| 1.2 | 19/12/2026 | FR-STAT-02 đổi từ bảng 12 dòng sang lưới ô tuần |
| 1.3 | 19/12/2026 | FR-STAT-02: ô lưới chia hai nửa, tô màu theo phần trăm (xanh / cam / đỏ) |
| 1.4 | 20/12/2026 | Tầng dài hạn chia theo 7 mặt cuộc sống thay cho nhóm; "Mục tiêu dài hạn" gọi là "Kế hoạch dài hạn"; nhóm tên Work / Personal: sửa FR-LIFE-01..05, FR-GOAL-01, FR-GOAL-06, FR-SET-02; chốt Q-01 |
| 1.5 | 20/12/2026 | Tách khát vọng dài hạn và mục tiêu trung hạn theo 12 Week Year; "Mặt" gọi là "Lĩnh vực", "Kế hoạch dài hạn" gọi là "Mục tiêu trung hạn"; thêm FR-LIFE-06, FR-LIFE-07, FR-LIFE-08, FR-GOAL-07, FR-WEEK-06, FR-STAT-06; sửa FR-LIFE-05 |

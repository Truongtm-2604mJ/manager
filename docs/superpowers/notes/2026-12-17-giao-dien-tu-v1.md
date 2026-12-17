# Đề xuất cập nhật giao diện theo app cũ (v1)

Ngày 2026-12-17. Nguồn: bản v1 trên GitHub Pages (`Truongtm-2604mJ/ct02`), xem bằng Firefox 360 px với dữ liệu thử chỉ nằm trong trình duyệt thử.

Người dùng quyết định: thay đổi nào không đụng tầng nghiệp vụ thì giữ giao diện v2 như hiện tại, làm phase 4b xong trước, rồi xử lý danh sách này sau. Đã kiểm: mọi mục dưới đây chỉ là giao diện. Luật "cuối tuần không có việc Công ty" của v1 đã có trong v2 (`settings.workDays`, `src/plan/service/day.ts`).

## Đề xuất (ưu tiên từ cao xuống)

1. **Bố cục điều hướng.** v1: thanh tab dạng viên thuốc ở đầu (Hôm nay · Tuần · 12 tuần · Cuộc sống · Nhật ký), thanh dưới chỉ có 💰 Chi tiêu và 🎯 Kế hoạch. v2 hiện có Kế hoạch / Chi tiêu ở đầu và sáu mục ở thanh dưới. Đề xuất theo v1: thanh dưới cho hai module, tab con ở đầu, cuộn ngang được ở màn hẹp.
2. **Thẻ (card) và màu.** v1 dùng thẻ bo góc trên nền kem, nhấn màu tím; mỗi nhóm có thẻ màu riêng: Công ty xanh dương, Cá nhân cam. Đề xuất: thêm biến màu nhóm (`--group-work`, `--group-self`) cho cả sáng và tối, đạt AA.
3. **Tên nhóm.** v1: "Công ty / Cá nhân"; v2: "Công việc / Bản thân". Chỉ là chữ trong i18n (khóa nhóm `work` / `self` giữ nguyên).
4. **Đầu ngày, đầu tuần.** v1: tiêu đề ngày ở giữa, nút ‹ › hai bên. Áp cho Hôm nay, Tuần, lịch một ngày.
5. **Lưới 12 tuần.** v1: ô tuần 4 cột (số tuần, ngày đầu tuần), nền xanh lá khi đạt cả hai nhóm, cam hoặc hồng khi có nhóm chưa đạt, có chú thích màu. Có thể thay hoặc bổ sung cho bảng điểm 12 dòng của FR-STAT-02 (phải giữ chữ Đạt / Chưa đạt để không phụ thuộc màu, và vạch ngưỡng).
6. **Sơ đồ ngày / tuần / 12 tuần.** v1 có dải thời gian (timeline) tóm tắt ở đầu Hôm nay, Tuần, 12 tuần. v2 có lịch theo giờ ở Tuần; có thể thêm dải tóm tắt sau.
7. **Biểu mẫu.** v1: nút "← Quay lại" + tiêu đề ở đầu, nhãn trên ô, chọn nhóm bằng công tắc hai nửa (Công ty | Cá nhân), nút Lưu rộng màu tím ở cuối.
8. **Đầu ứng dụng.** v1: "Quản lý · Kế hoạch", nhãn "Chỉ lưu trong máy" (trạng thái đồng bộ), nút 🎨 (giao diện) và ⚙ (cài đặt) ở góc.
9. **Nút biểu tượng.** v1 dùng 🗑, ＋, ☑, ⓘ. Nếu dùng, phải có nhãn chữ hoặc `aria-label` và vùng chạm ≥ 44 px.
10. **Ghi chú ⓘ.** v1 có nút ⓘ giải thích (cách tính điểm, chu kỳ là gì). Có thể thêm vào Chu kỳ và Tuần.

## Không làm theo v1

- v1 chỉ cho một chu kỳ chạy ("Cần kết thúc chu kỳ hiện tại trước"). v2 cho nhiều chu kỳ song song theo FR-CYC-05.

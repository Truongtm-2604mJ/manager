# Giao diện đợt 7 — tối giản Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Bớt chữ, bớt nút trên các trang Hôm nay, Tuần, Chu kỳ, Cuộc sống, Nhật ký (14 mục người dùng đã duyệt).

**Architecture:** Chỉ đổi tầng giao diện (`src/plan/ui/**`, `src/styles.css`, `src/core/i18n/{vi,en}.ts`). Tái dùng `IconButton` (`src/plan/ui/common.tsx`, tone `'plain' | 'danger' | 'add'`), `.screen-head` (flex, tiêu đề + nút ＋), `.go-link`, mẫu "xóa nằm trong form sửa" đã có ở `TaskForm`.

**Tech Stack:** Preact 11, signals, Vitest + Testing Library, Playwright.

**Spec (người dùng duyệt 2026-12-19, "làm hết 14 mục"):**
1. Hôm nay: nút đánh giá rộng "Chưa đánh giá" thành nút gọn: "○" khi chưa đánh giá, hiện % khi đã đánh giá (tên đầy đủ ở aria-label). Bỏ dòng "Đã qua, chưa đánh giá" (lặp với nút).
2. Hôm nay: "Sơ đồ ngày" mặc định thu gọn (▸) như ở Tuần và Chu kỳ.
3. Tuần: "Danh sách / Lịch" thành hai biểu tượng nhỏ ☰ / 📅 (aria-label giữ chữ).
4. Trang chu kỳ: "Sửa chu kỳ" thành ✏️ cạnh tên chu kỳ.
5. Trang chu kỳ: "Xóa chu kỳ" chuyển vào form sửa chu kỳ (giữ xác nhận/xóa dây chuyền hiện có).
6. Trang chu kỳ: mỗi "+ Thêm mục tiêu" thành ＋ ở bên phải tiêu đề nhóm (Công ty / Cá nhân).
7. Trang chu kỳ: bỏ dòng "Ngưỡng đạt: …" (ⓘ và chip đã có).
8. Cuộc sống: bỏ hai nút "Lưu tầm nhìn"; tầm nhìn tự lưu khi rời ô (blur), hiện "Đã lưu" ngắn (role=status).
9. Cuộc sống: "+ Thêm mục tiêu dài hạn" thành ＋ trong tiêu đề "Cây mục tiêu".
10. Cuộc sống: mục tiêu là hàng phẳng (không khung viền); chi tiết ("Chu kỳ … · 0%") ở dòng phụ nhỏ bên dưới, không tràn lộn xộn.
11. Nhật ký: "Viết hôm nay" thành ＋ cạnh tiêu đề.
12. Nhật ký: "Tháng trước / Tháng sau" thành mũi tên ‹ › như đầu trang ngày.
13. Nhật ký: mỗi mục là hàng phẳng: ngày in đậm, nội dung ở dòng dưới.
14. Mọi nơi: "← Quay lại" (`BackBar`) chỉ còn "‹" (aria-label "Quay lại").
Giữ chữ cho: "Lên kế hoạch ngày mai", "Tổng kết ngày/tuần", "Kết thúc chu kỳ".

## Global Constraints

- Mọi chuỗi mới có `vi` và `en`; chữ trong repo bằng tiếng Việt. Xóa khóa i18n không còn dùng.
- Nút chỉ có biểu tượng phải có `aria-label` (và `title`) bằng chữ đầy đủ; vùng chạm ≥ 44 px.
- Tương phản WCAG AA sáng/tối; ở 360 px không tràn ngang.
- Test dùng `within(...)`; `getAll*` chỉ dạng `within(x).getAll*` với số lượng chính xác; `waitFor` luôn có matcher; TDD thật (test mới phải đỏ trước).
- Cập nhật test/e2e cũ đang tìm theo chữ cũ (tìm bằng role + name mới).
- Không dữ liệu thật, không bí mật; không `git add -f` dưới `.superpowers`; không bao giờ mở `../ct02/CLAUDE.local.md`; không sửa `../ct02`.
- Gates: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run check:secrets && npm run build && npm run build:gas` và `npx playwright test --project=chromium`.
- Trailers commit: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` và `Claude-Session: https://claude.ai/code/session_01ESGuqsxGcqhkxvXsSqkbCj`.

## Subagent

Viết mã: `sonnet`, tuần tự. Review từng task: `haiku`. Review cuối: model chính.

## Review Focus

1. Xóa chu kỳ vẫn làm được (từ form sửa, có xác nhận); bấm Hủy không xóa.
2. Tầm nhìn tự lưu: không lưu khi giá trị không đổi; giá trị đã lưu còn sau khi tải lại.
3. Nút đánh giá gọn vẫn mở được bộ chọn % và người dùng bàn phím dùng được.
4. Nhật ký ‹ › vẫn đổi tháng đúng (qua năm: 12 → 1).
5. Nút ＋ thêm mục tiêu theo nhóm tạo mục tiêu đúng nhóm.

---

### Task 1: Hôm nay, Tuần, nút quay lại (mục 1, 2, 3, 14)

**Files:** `src/plan/ui/RatingControl.tsx`, `src/plan/ui/TodayScreen.tsx`, `src/plan/ui/timeline/DayTimeline.tsx` (nếu cần), `src/plan/ui/week/WeekScreen.tsx` (nút Danh sách/Lịch), `src/plan/ui/BackBar.tsx`, `src/styles.css`, i18n vi/en, test tương ứng trong `tests/plan/ui/` và `e2e/`.

- [ ] Test đỏ: nút đánh giá chưa đánh giá có nội dung "○" và tên truy cập chứa tên việc; đã đánh giá hiện "%"; không còn chữ "Đã qua, chưa đánh giá"; sơ đồ ngày ban đầu thu gọn (nút ▸ `aria-expanded="false"`); nút Danh sách/Lịch là biểu tượng ☰/📅 với tên "Danh sách"/"Lịch"; BackBar nội dung "‹", tên "Quay lại".
- [ ] Làm cho xanh, cập nhật test/e2e cũ, chạy toàn bộ gates.
- [ ] Commit `feat(ui): đánh giá gọn, sơ đồ ngày thu gọn, nút biểu tượng ở Tuần và Quay lại`.

### Task 2: Trang chu kỳ (mục 4, 5, 6, 7)

**Files:** `src/plan/ui/cycle/CycleScreen.tsx`, `src/plan/ui/cycle/CycleForm.tsx`, `src/plan/ui/cycle/CascadeDelete.tsx` (tái dùng), `src/styles.css`, i18n, `tests/plan/ui/cycle*.test.tsx`, `e2e/`.

- [ ] Test đỏ: ✏️ (IconButton, tên "Sửa chu kỳ") cùng hàng tên chu kỳ mở form sửa; không còn nút "Xóa chu kỳ" ngoài trang; trong form sửa có nút xóa dẫn tới xác nhận hiện có, Hủy không xóa; ＋ (tên "Thêm mục tiêu Công ty"/"… Cá nhân" — dùng tên nhóm thật từ cài đặt) ở hàng tiêu đề nhóm mở form thêm mục tiêu đúng nhóm; không còn dòng "Ngưỡng đạt".
- [ ] Làm cho xanh, cập nhật test/e2e cũ, gates.
- [ ] Commit `feat(ui): trang chu kỳ gọn: ✏️ sửa, xóa trong form, ＋ theo nhóm`.

### Task 3: Cuộc sống và Nhật ký (mục 8–13)

**Files:** `src/plan/ui/life/LifeScreen.tsx`, `src/plan/ui/life/GoalTree.tsx`, `src/plan/ui/diary/DiaryScreen.tsx`, `src/styles.css`, i18n, `tests/plan/ui/life*.test.tsx`, `tests/plan/ui/diary*.test.tsx`, `e2e/`.

- [ ] Test đỏ: không còn nút "Lưu tầm nhìn"; sửa rồi blur thì lưu và hiện "Đã lưu" (role=status); blur không đổi thì không ghi; ＋ (tên "Thêm mục tiêu dài hạn") trong hàng tiêu đề "Cây mục tiêu"; mục tiêu có dòng phụ chi tiết riêng (class `meta`); Nhật ký: ＋ (tên "Viết hôm nay") cạnh tiêu đề; ‹ › (tên "Tháng trước"/"Tháng sau") đổi tháng, 12→1 qua năm; mỗi mục: ngày `strong` + nội dung dòng dưới, không khung viền.
- [ ] Làm cho xanh, cập nhật test/e2e cũ, gates.
- [ ] Commit `feat(ui): cuộc sống và nhật ký gọn: tự lưu tầm nhìn, ＋ và ‹ ›, hàng phẳng`.

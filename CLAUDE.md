# Manager v2

Ứng dụng quản lý công việc và tài chính cá nhân (PWA + APK Android qua Capacitor). Phiên bản 2.0, viết lại từ đầu.

## Lệnh

- `npm run dev`: chạy dev server (Vite).
- `npm test`: chạy toàn bộ test (Vitest).
- `npm run build`: kiểm tra kiểu rồi build ra `dist/`.
- `npm run lint`, `npm run typecheck`: ESLint và TypeScript.
- `npm run format` / `npm run format:check`: Prettier.
- `npm run check:secrets`: quét bí mật trong repo.

Trước khi commit chạy: `npm run format:check && npm test && npm run check:secrets`.

## Công nghệ

Preact 11, Vite 8, Vitest 5, TypeScript 6, ESLint 10, Capacitor 8 (Android). Node >= 22. App id: `com.truongtm.manager`.

## Cấu trúc và luật phụ thuộc

- `src/core`: nền tảng dùng chung; không được import `plan`, `finance`, `app`.
- `src/plan`: nghiệp vụ công việc; không được import `finance`.
- `src/finance`: nghiệp vụ tài chính; không được import `plan`.
- `src/app`: lắp ráp các module thành ứng dụng.

Luật được ESLint kiểm tra (`eslint.config.js`).

## Subagent (tiết kiệm token)

- Vẫn triển khai theo `superpowers:subagent-driven-development`, nhưng mọi subagent chạy model yếu hơn model chính (truyền `model` khi gọi Agent).
- Viết mã và review từng task: `sonnet`. Tìm kiếm chỉ đọc, sửa máy móc (đổi tên, văn bản, định dạng): `haiku`.
- Chỉ model chính (không phải subagent) làm review cuối phase theo mục Review Focus của kế hoạch.
- Subagent chạy tuần tự, không song song, trừ khi người dùng yêu cầu.
- Các luật trên là mặc định. Kế hoạch của một phase có mục `## Subagent` thì mục đó thắng, cho cả phase hoặc từng task; chọn mục này khi viết kế hoạch.

## Quy ước test

Tên test mang mã yêu cầu trong `docs/requirements.md`, ví dụ `NFR-SEC-03 ký bằng biến môi trường...`. Test nằm trong `tests/`.

## Tài liệu gốc

- `docs/requirements.md`: SRS 1.0.
- `docs/superpowers/specs/2026-12-12-manager-v2-design.md`: thiết kế.
- `docs/superpowers/plans/`: kế hoạch triển khai theo phase.

## CI và dựng APK

- `test.yml`: chạy khi push và PR.
- `pages.yml`: push `main` thì deploy GitHub Pages (cần bật Settings > Pages > Source: GitHub Actions).
- `android.yml`: dựng APK khi `android/release-trigger.txt` đổi trên `main`, hoặc chạy tay (workflow_dispatch). Để phát hành: đổi số trong `android/release-trigger.txt`, rồi đẩy lên `main`. Kết quả là Release `v2.0.<run_number>` kèm `Manager-v2.0.<run_number>.apk`.
- Secrets cần có (Settings > Secrets and variables > Actions): `ANDROID_KEYSTORE_B64` (keystore mã hóa base64) và `ANDROID_KEYSTORE_PASS`.

## Apps Script

- `npm run build:gas` dựng `dist-gas/Plan.gs` (từ `gas/core.js`, `gas/plan.js`, `src/plan/sheet/tables.ts`) và `dist-gas/Finance.gs` (từ `gas/core.js`, `gas/finance.js`, `src/finance/sheet/tables.ts`). Không sửa tay file dựng.
- Chi tiêu dùng một Sheet riêng với mã kết nối riêng (⚙ trong Chi tiêu); cài `Finance.gs` lên Sheet mới theo đúng các bước dưới. Không nối vào Sheet của app cũ.
- Cài lên Sheet: tạo hoặc mở Sheet → Tiện ích (Extensions) → Apps Script → dán toàn bộ `dist-gas/Plan.gs` → Triển khai (Deploy) dạng Ứng dụng web (Thực thi với tư cách: Tôi; Ai có quyền truy cập: Bất kỳ ai) → tải lại Sheet → menu Manager → "Mã kết nối cho điện thoại": lần đầu script hỏi URL ứng dụng web, dán URL lấy từ Triển khai → Quản lý các bản triển khai → URL ứng dụng web (lưu lại; đổi bằng menu "Đổi URL ứng dụng web") → dán mã `<url>#<khóa>` vào app.
- Đổi bảng hoặc script thì dựng lại, dán lại và tạo phiên bản triển khai mới.
- Mã kết nối (URL triển khai kèm khóa) là bí mật: không ghi vào repo, kể cả tài liệu này.

## Bảo mật

Không đưa bí mật (keystore, mật khẩu, token) hay dữ liệu thật vào repo. `scripts/check-secrets.mjs` dùng danh sách cho phép theo đường dẫn chính xác; nếu thêm tài liệu có trích mẫu bí mật thì phải thêm một mục cho phép tương ứng.

## App cũ

App v1 ở `../ct02` chỉ để tham khảo, không được sửa.

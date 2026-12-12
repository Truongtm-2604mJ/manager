# Manager v2 — Giai đoạn 0: Khung dự án — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dựng khung repo `manager`: ứng dụng Preact trống có hai phân hệ (Kế hoạch / Chi tiêu), test, lint, build web, dự án Android Capacitor ký bằng khóa trong GitHub Secrets, và ba workflow (test, Pages, APK).

**Architecture:** Một bản build Vite (`base: './'`) dùng chung cho GitHub Pages và Capacitor. Mã chia `src/core`, `src/plan`, `src/finance`, `src/app`; luật phụ thuộc được ESLint ép. APK dựng trên GitHub Actions, khóa ký lấy từ Secrets, mỗi lần dựng một Release thẻ `v2.0.<run_number>`.

**Tech Stack:** Node ≥ 22, TypeScript (strict), Vite, Preact + @preact/signals, Vitest + jsdom + @testing-library/preact, ESLint (typescript-eslint) + Prettier, Capacitor 6 (Android).

**Spec:** `docs/superpowers/specs/2026-12-12-manager-v2-design.md` (mục 5.2, 5.11, 6 — GĐ 0) và `docs/requirements.md` (FR-NAV-02, NFR-SEC-03, NFR-MNT-01..03, NFR-PRT-01, NFR-UPD-01/02, CON-02/03).

## Global Constraints

- Mã nguồn (tên file, thư mục, biến, hàm, kiểu) bằng tiếng Anh; chữ hiển thị cho người dùng bằng tiếng Việt (NFR-MNT-03).
- TypeScript `strict: true`; không dùng `any` tường minh.
- Mã định danh ứng dụng: `com.truongtm.manager`; tên ứng dụng: `Manager`.
- Phiên bản: `APP_VERSION = '2.0'`; số bản dựng lấy từ biến môi trường `VITE_BUILD` (mặc định `'dev'`); nhãn hiển thị `v2.0.<build>`.
- Luật phụ thuộc: `src/plan` và `src/finance` không import lẫn nhau; `src/core` không import `src/plan`, `src/finance`, `src/app`.
- Không có bí mật trong repo: không file `*.keystore`, `*.jks`, `*.p12`, `.env*`; không mật khẩu ký trong mã hoặc cấu hình (NFR-SEC-03). Khóa ký chỉ nằm trong Secrets `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASS`; alias khóa `manager`.
- Test liên quan yêu cầu có tên bắt đầu bằng mã yêu cầu, ví dụ `FR-NAV-02 …` (NFR-MNT-01).
- Định dạng mã bằng Prettier (`printWidth: 100`, `singleQuote: true`).
- Mỗi commit kết thúc bằng dòng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Bản build mở bằng đường dẫn con (`https://<user>.github.io/manager/`) và bằng `file://`/Capacitor đều tải được JS/CSS — mọi đường dẫn tài nguyên phải tương đối (Task 1: test kiểm `dist/index.html` không chứa `src="/` hay `href="/`).
2. Một file khóa ký hoặc mật khẩu lỡ bị `git add` — kiểm tra bí mật phải chặn ở CI trước khi build (Task 3: test `check-secrets` với file mồi).
3. Thiếu Secrets trên GitHub — workflow APK phải dừng với thông báo rõ "thiếu ANDROID_KEYSTORE_B64", không dựng APK chưa ký (Task 3: bước kiểm tra đầu workflow).
4. Import chéo `plan` ↔ `finance` — lint phải báo lỗi (Task 1: test lint trên file mồi).
5. Cài APK mới đè bản cũ cùng mã định danh phải giữ dữ liệu — `versionCode` phải tăng dần theo `run_number`, không cố định (Task 2: test đọc `build.gradle`).

---

## File Structure

| File | Trách nhiệm |
|---|---|
| `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `.prettierrc.json` | Công cụ |
| `index.html` | Trang vào của Vite |
| `src/main.tsx` | Gắn `<App/>` vào `#app` |
| `src/app/App.tsx` | Khung: thanh chuyển phân hệ + vùng nội dung + nhãn phiên bản |
| `src/app/version.ts` | `APP_VERSION`, `versionLabel()` |
| `src/app/modules.ts` | Danh sách phân hệ `{ id: 'plan' | 'finance', label }` |
| `src/plan/PlanHome.tsx`, `src/finance/FinanceHome.tsx` | Màn hình tạm của từng phân hệ |
| `src/core/README.md` | Ghi chỗ dành cho GĐ 1 (để thư mục tồn tại) |
| `src/styles.css` | CSS nền (vùng chạm ≥ 44px, rộng 360px) |
| `capacitor.config.ts`, `android/` | Dự án Android |
| `scripts/check-secrets.mjs` | Quét file được git theo dõi tìm bí mật |
| `.github/workflows/test.yml`, `pages.yml`, `android.yml` | CI |
| `android/release-trigger.txt` | Đổi số để dựng APK |
| `CLAUDE.md` | Hướng dẫn làm việc trong repo |

---

### Task 1: Công cụ, khung ứng dụng, luật phụ thuộc

**Files:**
- Create: các file công cụ ở bảng trên, `index.html`, `src/main.tsx`, `src/app/App.tsx`, `src/app/version.ts`, `src/app/modules.ts`, `src/plan/PlanHome.tsx`, `src/finance/FinanceHome.tsx`, `src/core/README.md`, `src/styles.css`
- Test: `tests/app/version.test.ts`, `tests/app/shell.test.tsx`, `tests/build/relative-paths.test.ts`, `tests/lint/boundaries.test.ts`, `tests/lint/fixtures/` (file mồi, bị loại khỏi lint thường và khỏi build)

**Interfaces:**
- Produces:
  - `APP_VERSION: '2.0'`; `versionLabel(build?: string): string` → `'v2.0.' + (build ?? import.meta.env.VITE_BUILD ?? 'dev')`
  - `MODULES: readonly { id: 'plan' | 'finance'; label: string }[]` = `[{id:'plan',label:'Kế hoạch'},{id:'finance',label:'Chi tiêu'}]`
  - `App(): JSX.Element` — mặc định mở `plan`; nhớ phân hệ đang chọn trong `localStorage['manager.module']`
  - npm scripts: `dev`, `build` (`tsc --noEmit && vite build`), `preview`, `test` (`vitest run`), `lint` (`eslint .`), `format` (`prettier --write .`), `format:check`, `typecheck`

- [ ] **Step 1: Khởi tạo** — `npm init -y`, đặt `"name": "manager"`, `"private": true`, `"type": "module"`, `"engines": {"node": ">=22"}`; cài các gói ở Tech Stack. `vite.config.ts`: plugin `@preact/preset-vite`, `base: './'`. `tsconfig.json`: `strict`, `jsx: react-jsx`, `jsxImportSource: preact`, `moduleResolution: bundler`, `types: ["vite/client", "vitest/globals"]`. `vitest.config.ts`: `environment: 'jsdom'`, `include: ['tests/**/*.test.{ts,tsx}']`, loại `tests/lint/fixtures/**`.

- [ ] **Step 2: Viết test (đỏ)**

```ts
// tests/app/version.test.ts
test('versionLabel dùng số bản dựng truyền vào', () => expect(versionLabel('17')).toBe('v2.0.17'));
test('versionLabel mặc định là dev khi không có VITE_BUILD', () => expect(versionLabel()).toBe('v2.0.dev'));

// tests/app/shell.test.tsx
test('FR-NAV-02 chuyển giữa Kế hoạch và Chi tiêu bằng một chạm', async () => {
  render(<App />);
  expect(screen.getByRole('tab', { name: 'Kế hoạch' })).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(screen.getByRole('tab', { name: 'Chi tiêu' }));
  expect(screen.getByRole('tab', { name: 'Chi tiêu' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('heading', { name: 'Chi tiêu' })).toBeInTheDocument();
  expect(localStorage.getItem('manager.module')).toBe('finance');
});
test('Khung hiện nhãn phiên bản', () => { render(<App />); expect(screen.getByText(/^v2\.0\./)).toBeInTheDocument(); });
test('Mở lại thì nhớ phân hệ đã chọn', () => {
  localStorage.setItem('manager.module', 'finance'); render(<App />);
  expect(screen.getByRole('tab', { name: 'Chi tiêu' })).toHaveAttribute('aria-selected', 'true');
});
test('Giá trị lạ trong localStorage thì mở Kế hoạch', () => {
  localStorage.setItem('manager.module', 'xyz'); render(<App />);
  expect(screen.getByRole('tab', { name: 'Kế hoạch' })).toHaveAttribute('aria-selected', 'true');
});

// tests/lint/boundaries.test.ts — chạy ESLint API trên tests/lint/fixtures/*
test('plan không được import finance', ...)      // fixtures/src/plan/bad.ts import '../finance/x' → có lỗi no-restricted-imports
test('finance không được import plan', ...)
test('core không được import plan/finance/app', ...)
test('plan import core thì hợp lệ', ...)          // 0 lỗi

// tests/build/relative-paths.test.ts — chạy `vite build` vào thư mục tạm (outDir trong os.tmpdir())
test('index.html sau build chỉ dùng đường dẫn tương đối', () => {
  expect(html).not.toMatch(/(src|href)="\//);
  expect(html).toMatch(/(src|href)="\.\/assets\//);
});
```

Luật lint dùng `no-restricted-imports` với `patterns` theo thư mục (ESLint flat config, khối `files` riêng cho `src/plan/**`, `src/finance/**`, `src/core/**`). Test chạy ESLint với `cwd` trỏ vào `tests/lint/fixtures` có `src/` giả và dùng chính `eslint.config.js` của repo (`overrideConfigFile`).

- [ ] **Step 3: Chạy** `npm test` — Expected: FAIL (chưa có mã).
- [ ] **Step 4: Viết mã** theo Interfaces. Thanh chuyển dùng `role="tablist"`/`role="tab"`/`aria-selected`; mỗi phân hệ hiện `<h1>` đúng nhãn. CSS: nút chạm cao ≥ 44px, `max-width` nội dung không làm tràn ở 360px.
- [ ] **Step 5: Chạy** `npm test && npm run lint && npm run typecheck && npm run format:check && npm run build` — Expected: tất cả đạt.
- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat: khung ứng dụng Preact, test, lint, luật phụ thuộc"`

### Task 2: Dự án Android (Capacitor)

**Files:**
- Create: `capacitor.config.ts`, `android/` (sinh bằng `npx cap add android`), `android/release-trigger.txt` (nội dung `1`)
- Modify: `android/app/build.gradle` (phiên bản + ký), `.gitignore` (thêm các thư mục build Android: `android/app/build/`, `android/build/`, `android/.gradle/`, `android/local.properties`, `android/app/src/main/assets/public/`)
- Test: `tests/android/gradle-config.test.ts`

**Interfaces:**
- Consumes: `npm run build` → `dist/` (Task 1)
- Produces: `android/app/build.gradle` đọc biến môi trường: `BUILD_NUMBER` → `versionCode` (số nguyên, mặc định 1) và `versionName = "2.0." + BUILD_NUMBER`; `KEYSTORE_FILE`, `KEYSTORE_PASS` → `signingConfigs.release` (alias `manager`, cùng mật khẩu cho store và key) — chỉ áp khi `KEYSTORE_FILE` có giá trị.

- [ ] **Step 1: Test (đỏ)**

```ts
// tests/android/gradle-config.test.ts — đọc file dạng chữ
test('applicationId là com.truongtm.manager', () => expect(gradle).toMatch(/applicationId\s+"com\.truongtm\.manager"/));
test('NFR-UPD-01 versionCode lấy từ BUILD_NUMBER, không cố định', () => {
  expect(gradle).toMatch(/versionCode\s+.*BUILD_NUMBER/);
  expect(gradle).not.toMatch(/versionCode\s+\d+\s*$/m);
});
test('versionName có dạng 2.0.<BUILD_NUMBER>', () => expect(gradle).toMatch(/versionName\s+"2\.0\."\s*\+/));
test('NFR-SEC-03 ký bằng biến môi trường, không có mật khẩu trong file', () => {
  expect(gradle).toMatch(/System\.getenv\(["']KEYSTORE_PASS["']\)/);
  expect(gradle).not.toMatch(/storePassword\s+["'][^"']+["']/);
});
test('capacitor.config có appId, appName, webDir', () => expect(cfg).toMatchObject({ appId: 'com.truongtm.manager', appName: 'Manager', webDir: 'dist' }));
test('NFR-PRT-01 minSdkVersion ≤ 26 (Android 8.0)', ...)   // đọc android/variables.gradle
```

- [ ] **Step 2: Chạy** `npx vitest run tests/android` — Expected: FAIL.
- [ ] **Step 3: Làm** — cài `@capacitor/core`, `@capacitor/cli`, `@capacitor/android` (6.x); `capacitor.config.ts`; `npm run build && npx cap add android`; sửa `build.gradle` theo Interfaces; giữ `minSdkVersion` mặc định của Capacitor 6 (22) nếu ≤ 26.
- [ ] **Step 4: Chạy** `npm run build && npx cap sync android && npm test` — Expected: sync không lỗi; test đạt. (Không cần Android SDK trên máy; APK được dựng ở Task 3 trên CI.)
- [ ] **Step 5: Commit** — `git commit -m "feat: dự án Android Capacitor, phiên bản và ký từ biến môi trường"`

### Task 3: Kiểm tra bí mật và ba workflow

**Files:**
- Create: `scripts/check-secrets.mjs`, `.github/workflows/test.yml`, `.github/workflows/pages.yml`, `.github/workflows/android.yml`
- Modify: `package.json` (script `check:secrets`)
- Test: `tests/ci/check-secrets.test.ts`, `tests/ci/workflows.test.ts`

**Interfaces:**
- Produces: `node scripts/check-secrets.mjs [dir]` — quét `git ls-files` trong `dir` (mặc định thư mục hiện tại); thoát mã 1 và in đường dẫn nếu có file đuôi `.keystore`, `.jks`, `.p12`, `.pem`, tên `.env*`, hoặc nội dung khớp `/(storePassword|keyPassword)\s*[=:]?\s*["'][^"']+["']/`, `/-----BEGIN [A-Z ]*PRIVATE KEY-----/`; thoát 0 nếu sạch.

- [ ] **Step 1: Test (đỏ)**

```ts
// tests/ci/check-secrets.test.ts — tạo repo git tạm trong os.tmpdir()
test('NFR-SEC-03 repo sạch thì thoát 0', ...)
test('NFR-SEC-03 có file .keystore được theo dõi thì thoát 1 và in tên file', ...)
test('NFR-SEC-03 có storePassword "abc" trong build.gradle thì thoát 1', ...)
test('NFR-SEC-03 file .keystore chưa git add thì không tính', ...)
test('repo thật hiện tại sạch', () => expect(run(process.cwd()).code).toBe(0));

// tests/ci/workflows.test.ts — parse YAML bằng gói `yaml`
test('test.yml chạy trên push và pull_request, Node 22, các bước: npm ci, check:secrets, lint, typecheck, format:check, test, build', ...)
test('pages.yml chỉ chạy trên main, có npm test trước build, dùng actions/upload-pages-artifact và actions/deploy-pages, VITE_BUILD = run_number', ...)
test('android.yml chạy khi đổi android/release-trigger.txt trên main hoặc workflow_dispatch', ...)
test('android.yml dừng sớm với thông báo khi thiếu ANDROID_KEYSTORE_B64', ...)   // có bước kiểm `if [ -z "$ANDROID_KEYSTORE_B64" ]` + `exit 1` trước bước Gradle
test('NFR-MNT-02 android.yml chạy npm test trước khi dựng', ...)
test('android.yml tạo Release thẻ v2.0.${{ github.run_number }} kèm file .apk', ...)
```

- [ ] **Step 2: Chạy** — Expected: FAIL.
- [ ] **Step 3: Viết** script và ba workflow:
  - `test.yml`: `ubuntu-latest`, `actions/checkout@v4`, `actions/setup-node@v4` (Node 22, cache npm), các bước như test.
  - `pages.yml`: `permissions: pages: write, id-token: write, contents: read`; `concurrency: pages`; build với `VITE_BUILD: ${{ github.run_number }}`; upload `dist`; job deploy.
  - `android.yml`: `permissions: contents: write`; setup Node 22 + Java 17 (temurin) + `android-actions/setup-android@v3`; kiểm Secrets; `npm ci && npm test && npm run build` với `VITE_BUILD`; `npx cap sync android`; giải mã keystore `echo "$ANDROID_KEYSTORE_B64" | base64 -d > $RUNNER_TEMP/release.keystore`; `./gradlew assembleRelease` với `BUILD_NUMBER`, `KEYSTORE_FILE`, `KEYSTORE_PASS`; đổi tên APK `Manager-v2.0.<run>.apk`; `gh release create v2.0.<run> <apk> --title "Manager 2.0.<run>" --notes "Commit ${{ github.sha }}"` với `GH_TOKEN: ${{ github.token }}`.
- [ ] **Step 4: Chạy** `npm test && npm run check:secrets` — Expected: đạt.
- [ ] **Step 5: Commit** — `git commit -m "ci: kiểm tra bí mật, workflow test, Pages, APK"`

### Task 4: Hướng dẫn repo

**Files:**
- Create: `CLAUDE.md`, `README.md`

- [ ] **Step 1: Viết** `CLAUDE.md` (tiếng Việt, ngắn): lệnh (`npm test`, `npm run dev`, `npm run build`, `npm run lint`); cấu trúc `src/core|plan|finance|app` và luật phụ thuộc; quy ước tên test theo mã yêu cầu; tài liệu gốc (`docs/requirements.md`, thiết kế); cách dựng APK (đổi số trong `android/release-trigger.txt`, đẩy `main`); Secrets cần có; "không đưa bí mật hay dữ liệu thật vào repo"; app cũ ở `../ct02` chỉ để tham khảo, không sửa. `README.md`: một đoạn giới thiệu + cách chạy.
- [ ] **Step 2: Chạy** `npm run format:check && npm test` — Expected: đạt.
- [ ] **Step 3: Commit** — `git commit -m "docs: CLAUDE.md và README"`

---

## Việc của người điều phối và người dùng (ngoài các task)

1. **Tạo khóa ký** (người điều phối, sau Task 4): `keytool -genkeypair -v -keystore "../manager-keystore/release.keystore" -alias manager -keyalg RSA -keysize 2048 -validity 10000` với mật khẩu ngẫu nhiên; file nằm **ngoài repo**. Đưa cho người dùng: base64 của file và mật khẩu, kèm cảnh báo phải tự cất giữ (mất khóa = không cập nhật được app).
2. **Người dùng** thêm Secrets `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASS` (GitHub → Settings → Secrets and variables → Actions); bật Pages (Settings → Pages → Source: GitHub Actions); đẩy `main`.
3. Kiểm tra: workflow Test xanh; Pages mở được; Release `v2.0.<n>` có APK; cài APK cạnh app cũ.

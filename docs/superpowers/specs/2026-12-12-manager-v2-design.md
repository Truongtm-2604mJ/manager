# Thiết kế Manager v2 (viết lại toàn bộ)

| Mục | Giá trị |
|---|---|
| Ngày | 12/12/2026 |
| Trạng thái | Đã duyệt 12/12/2026 |
| Đặc tả gốc | `docs/requirements.md` (SRS 1.0, đã duyệt) — tài liệu này nói **làm thế nào**; đặc tả nói **làm gì**. Mâu thuẫn thì đặc tả đúng |
| Ứng dụng cũ | Repo `ct02` (thư mục `../ct02`), vẫn chạy hằng ngày cho tới khi chuyển hẳn |

## 1. Ý định

Người dùng dùng ứng dụng mỗi ngày để lên kế hoạch và tổng kết theo phương pháp 12 Week Year, và để xem số dư tiền. Ứng dụng cũ chạy được nhưng mã lớn lên chắp vá (giao diện Chi tiêu nằm trong một file HTML 82 KB, mã đồng bộ dùng chung nằm lẫn trong phân hệ Kế hoạch, bản dịch tra theo nguyên câu, khóa ký APK nằm trong repo công khai). Đặc tả 1.0 lại đổi mô hình dữ liệu Kế hoạch (mục tiêu dài hạn theo mốc, chu kỳ chạy song song, nhắc việc chọn được). Người dùng chọn **viết lại toàn bộ** trong repo mới `manager`, với TypeScript + Vite + Preact.

## 2. Mục tiêu, không mục tiêu, phản mục tiêu

**Mục tiêu**
- Đáp ứng mọi yêu cầu mức M của SRS 1.0; các mức S làm trong cùng đợt khi không làm chậm mức M.
- Chuyển toàn bộ dữ liệu thật (Kế hoạch + Chi tiêu) từ Sheet cũ sang Sheet mới, không mất dòng nào (CON-04).
- Mã nguồn tiếng Anh, có kiểu dữ liệu chặt, mỗi file một việc, test gắn mã yêu cầu (NFR-MNT-01..03).

**Không mục tiêu (đợt này)**
- Thay đổi nghiệp vụ Chi tiêu (giữ y hệt ứng dụng cũ; chỉ viết lại mã).
- Ứng dụng máy tính, nhiều người dùng, Google Play.
- Các yêu cầu mức W của SRS (FR-STAT-03..05).

**Phản mục tiêu** (xảy ra thì coi như thất bại dù chạy được)
- Mất hoặc làm sai bất kỳ dòng dữ liệu thật nào, trên điện thoại hoặc trên Sheet.
- Sheet cũ bị ứng dụng mới ghi vào.
- Người dùng phải ngừng dùng ứng dụng cũ trong lúc chờ bản mới.
- Có bí mật (khóa ký, mật khẩu, khóa kết nối, ID Sheet) trong repo hoặc lịch sử git.

## 3. Ràng buộc

- CON-01..05 của SRS. Riêng CON-03 được cụ thể hóa: TypeScript (strict), Vite, Preact, Capacitor 6+, Node ≥ 22.
- Không máy chủ riêng; Google Sheets + Apps Script; GitHub (mã, Actions, Pages, Releases).
- Sheet giữ quy ước của ứng dụng cũ để chuyển đổi đơn giản và để người dùng không phải học lại: dòng 1 tiêu đề tiếng Việt; cột đầu `Mã`; ba cột cuối `Xóa`, `Sửa lúc`, `Ghi chú đồng bộ`.
- Bẫy đã biết của Google Sheets phải được xử lý và có test: tự đổi chữ thành ngày/số khi ô không định dạng `@`; `clear()` không xóa data validation; gõ "x" bị tự điền thành "Xóa"; thiếu múi giờ làm `pull` lỗi.

## 4. Các cách đã cân nhắc

| Cách | Mô tả | Đánh đổi | Kết luận |
|---|---|---|---|
| A | Dọn tại chỗ trong `ct02`, giữ JS thuần | Rủi ro thấp; giao diện vẫn nối chuỗi HTML; mô hình dữ liệu mới phải vá vào khung cũ | Không chọn |
| **B** | **Viết lại toàn bộ trong repo mới** | Sạch nhất, đúng đặc tả từ đầu; rủi ro cao nhất ở đồng bộ và chuyển đổi dữ liệu → giảm bằng bộ test giả lập Google mang sang + chạy song song | **Người dùng chọn** |
| D | Viết lại Kế hoạch, giữ lõi đồng bộ cũ | Rủi ro vừa | Không chọn |

Công nghệ: người dùng chọn TypeScript + Vite + Preact (thay vì JS thuần hoặc Svelte) vì kiểu dữ liệu chặt bắt lỗi sớm và Preact nhẹ.

Repo: repo mới `manager` (public) thay vì nhánh trong `ct02`, để có lịch sử sạch, mã ứng dụng mới cài song song được, khóa ký mới nằm trong GitHub Secrets.

## 5. Kiến trúc

### 5.1 Tổng thể

```
Điện thoại (APK Capacitor)            Google                      GitHub
┌──────────────────────────┐    HTTPS   ┌─────────────────────┐    ┌───────────────────┐
│ app shell (Preact)       │──────────▶│ Sheet Kế hoạch v2    │    │ repo manager      │
│ ├─ plan/   (domain + ui) │  key+gzip  │  + Apps Script plan  │    │ Actions: test,    │
│ ├─ finance/(domain + ui) │──────────▶│ Sheet Chi tiêu v2    │    │  build web, APK   │
│ └─ core/                 │            │  + Apps Script fin.  │    │ Pages: bản web    │
│    storage · sync ·      │            └─────────────────────┘    │ Releases: APK     │
│    migrate · i18n · noti │                                       └───────────────────┘
│ IndexedDB (2 DB)         │
└──────────────────────────┘
```

Điện thoại là bản gốc; Sheet là bản để xem và sửa trên máy tính (giữ nguyên nguyên tắc cũ). Hai phân hệ độc lập về dữ liệu: mỗi phân hệ một IndexedDB, một Sheet, một Apps Script.

### 5.2 Cấu trúc thư mục

```
manager/
├─ src/
│  ├─ core/
│  │  ├─ storage/      IndexedDB wrapper, bộ nhớ tạm cho test, kho bản ghi chung (createdAt/updatedAt, gen)
│  │  ├─ migrate/      phiên bản lược đồ + các bước chuyển đổi (DB trong máy, file sao lưu, Sheet)
│  │  ├─ sync/         giao thức với Apps Script, gộp ba bên, bản an toàn, hoàn tác, khôi phục
│  │  ├─ sheet/        mô tả bảng (cột, kiểu, đọc/ghi giá trị ô) — khai báo, dùng chung cho app và script
│  │  ├─ i18n/         khóa dịch có kiểu; vi.ts, en.ts
│  │  ├─ notify/       giao diện thông báo; bản Capacitor + bản giả cho test
│  │  ├─ backup/       xuất/nhập file JSON
│  │  └─ util/         ngày giờ (không phụ thuộc múi giờ máy), id, so sánh
│  ├─ plan/
│  │  ├─ model/        kiểu dữ liệu, quy tắc hợp lệ
│  │  ├─ service/      nghiệp vụ: life, cycle, goal, tactic, week, day, review, score, autofill, reminders
│  │  ├─ sheet/        định nghĩa trang Sheet của Kế hoạch
│  │  └─ ui/           màn hình và thành phần Preact
│  ├─ finance/
│  │  ├─ model/ service/ sheet/ ui/   (cùng khung; nghiệp vụ = ứng dụng cũ)
│  ├─ app/             shell: điều hướng, chuyển phân hệ, cài đặt chung, theme
│  └─ main.tsx
├─ gas/                Apps Script: core.js (chung) + plan.js + finance.js → build ra dist-gas/Plan.gs, Finance.gs
├─ tests/              vitest: unit, sync với Google giả lập, chuyển đổi dữ liệu; tên test mở đầu bằng mã yêu cầu
├─ android/            dự án Capacitor (sinh ra, có commit phần cấu hình)
├─ docs/               requirements.md, thiết kế, kế hoạch
└─ .github/workflows/  test.yml, pages.yml, android.yml
```

Quy tắc phụ thuộc: `plan` và `finance` chỉ dùng `core`, không dùng nhau; `core` không biết `plan`/`finance`; `ui` chỉ gọi `service`, không đụng `storage` trực tiếp.

### 5.3 Lưu trữ trong máy

- IndexedDB `manager-plan` và `manager-finance` (tên mới vì ứng dụng mới có mã định danh riêng; không đụng DB của ứng dụng cũ).
- Mỗi bản ghi: `id` ổn định, `createdAt`, `updatedAt` (ISO), `deletedAt` cho thùng rác (FR-CYC-04, FR-DIARY-03; dọn sau 30 ngày).
- Kho nạp hết vào bộ nhớ khi mở, ghi xuống ngay khi thay đổi (FR-DATA-01). Bộ đếm thế hệ `gen` tăng khi nhập/khôi phục/hoàn tác để lần đồng bộ đang chạy không ghi mốc cũ (bài học từ lỗi mất dữ liệu 07/12).
- Lược đồ có số phiên bản; mở DB cũ hơn thì chạy chuỗi bước chuyển đổi trong `core/migrate` (DAT-05).

### 5.4 Mô hình dữ liệu Kế hoạch (v2)

| Thực thể | Trường chính | Ghi chú |
|---|---|---|
| `Vision` | `group`, `text` | 2 bản ghi (FR-LIFE-01) |
| `Milestone` | `name`, `years` (số hoặc `null` = cả đời), `order` | FR-LIFE-02 |
| `Area` | `group`, `name` | FR-LIFE-03 |
| `LongGoal` | `group`, `milestoneId`, `areaId?`, `parentId?`, `name`, `why`, `due?`, `status` (`active`/`achieved`/`dropped`) | FR-LIFE-04 |
| `Cycle` | `name`, `start` (ngày), `vision`, `thresholds` {work, self}, `status` tính từ ngày + `closedAt` | Cho phép trùng ngày (FR-CYC-05) |
| `Goal` (12 tuần) | `cycleId`, `group`, `longGoalId?`, `areaId?`, `name`, `why`, `metric`, `start`, `current`, `target`, `unit`, `achieved` | FR-GOAL-01/06 |
| `Tactic` (nhiệm vụ 12 tuần) | `goalId`, `kind`, `name`, `desc`, `priority`, `fromWeek`, `toWeek`, `days`, `sessions`, `start?`, `end?`, `active`, `notify?` | FR-TACT, FR-NOTI-06 |
| `WeekTask` | `tacticId`, `week`, `name`, `desc`, `priority`, `steps[]`, `days`, `start?`, `end?` | FR-WEEK |
| `DayTask` | `weekTaskId`, `date`, `start`, `end`, `name`, `desc`, `priority`, `percent?`, `feedback`, `notify?` | FR-DAY, FR-REV-01 |
| `Block` | `cycleId`, `week`, `name`, `color`, `days`, `start`, `end`, `note` | FR-WEEK-04 |
| `DayReview` | id = ngày; `gratitude`, `oneSentence`, `notes`, `freeFrom`, `doneAt?` | FR-REV-02 (thay "Ghi chú ngày") |
| `WeekReview` | id = `cycleId:week`; `good`, `obstacles`, `adjust`, `commit`, `doneAt?` | FR-REV-03 |
| `CycleReview` | id = `cycleId`; `lessons`, `carryOver`, `doneAt?` | FR-REV-04 |
| `DiaryEntry` | id = ngày; `title`, `body` | FR-DIARY |
| `Settings` | lịch làm việc, tên nhóm, ngưỡng mặc định, ngôn ngữ, giao diện, nhắc việc | FR-SET, FR-NOTI |

Quyết định đã chốt khi dựng bảng Sheet Kế hoạch (phase 2):

- Ngưỡng của `Cycle` lưu phẳng: `thresholdWork`, `thresholdSelf` (số 0–100, `null` = dùng ngưỡng mặc định trong Cài đặt), thay cho `thresholds` {work, self}.
- `WeekTask.steps` là `string[]`; bước đã xong có tiền tố `[x] ` (một bước một dòng trong ô Sheet). Phase 3 gom việc đọc/ghi tiền tố vào một hàm, chấp nhận `[x]`/`[X]` và `[ ]`.
- Người dùng không bao giờ thấy hay gõ Mã trên Sheet: cột `Mã` vẫn là cột đầu của mọi trang sửa được nhưng script ẩn nó; bản ghi vẫn có `id` ổn định vì gộp, mốc và đổi tên dựa vào đó. Dòng mới để trống Mã, app cấp ở lần đồng bộ sau.
- Dòng chép dán mang theo Mã cũ: hai dòng trở lên cùng Mã thì một dòng giữ Mã (dòng có ô giống bản ghi trong máy hoặc mốc; không có thì dòng đầu tiên theo thứ tự Sheet), các dòng còn lại thành bản ghi mới, app cấp Mã mới và script ghi vào đúng dòng đó. Dòng chép có dấu Xóa chỉ bị bỏ, không xóa bản gốc. Trang `idFrom` ngoại lệ: Mã suy từ nội dung nên dòng trùng vẫn bị từ chối.
- Cha được chọn bằng tên, mỗi cha một cột tên sửa được (thay cho cột Mã cộng cột tên chỉ đọc); bản ghi con vẫn chỉ lưu `parentId`. Mỗi ô có danh sách thả xuống lấy từ cột tên của trang cha (cho phép dán giá trị khác). Phạm vi tìm: `ColumnDef.ref.scope` liệt kê tiêu đề các cột có ở cả bảng con lẫn bảng cha; chữ ở ô phạm vi của dòng con phải khớp ô cùng tiêu đề của cha, ô phạm vi trống thì không giới hạn. Cột phạm vi là cột thật của con (Nhóm, Chu kỳ) hoặc cột ảo (`virtual`) do script ghi từ chuỗi cha (Chu kỳ, Mục tiêu, Nhiệm vụ 12 tuần, Tuần ở Nhiệm vụ 12 tuần, Nhiệm vụ tuần, Việc ngày), app chỉ đọc để tìm cha, không lưu và không so sánh. Lĩnh vực và mục tiêu dài hạn theo Nhóm; mục tiêu 12 tuần theo Chu kỳ; nhiệm vụ 12 tuần theo Chu kỳ + Mục tiêu; nhiệm vụ tuần theo Chu kỳ + Mục tiêu + Nhiệm vụ 12 tuần + Tuần.
- Thứ tự giải một ô cha của dòng đã có: (a) chữ trong ô bằng tên cha đã ghi lên Sheet lần trước (mốc), bằng tên hiện tại hoặc tên trước lần gộp thì giữ nguyên cha cũ, không tìm lại (nên cha đổi tên ở máy hay ở Sheet trong cùng lần đồng bộ cũng không làm con mất cha); (b) không thì tìm theo tên trong phạm vi: đúng một kết quả là cha mới; không có thì từ chối với `không tìm thấy <bảng cha> "<tên>"`; nhiều kết quả thì từ chối với `tên "<tên>" trùng, hãy chọn thêm <cột phạm vi>`. Cha đổi tên thì lần ghi sau cập nhật ô tên của con, con không đổi trên máy.
- Tên chỉ cần duy nhất trong phạm vi mà con gọi: Mốc, Chu kỳ (toàn cục); Lĩnh vực, mục tiêu dài hạn (trong Nhóm); mục tiêu 12 tuần (trong Chu kỳ, nên được lặp giữa các chu kỳ); nhiệm vụ 12 tuần (trong mục tiêu). Nhiệm vụ tuần được phép trùng tên; trùng chỉ bị báo ở chỗ tra cứu của Việc ngày (dòng Việc ngày không chọn được thì bị từ chối). `validate` kiểm các điều này từng dòng, dựa vào bản ghi đang có trong máy.
- STT: chỉ trang có sẵn trường thứ tự (Mốc, `order`) hiện cột `STT` sửa được; STT không bao giờ dùng để nhận diện dòng và mô hình dữ liệu không thêm trường thứ tự.

Nhóm lưu bằng khóa cố định `work` / `self`; tên hiển thị lấy từ Cài đặt (FR-SET-02). Bản ghi con chỉ lưu mã cha trực tiếp; các mã tổ tiên (`cycleId`, `goalId`, `group`) được tính khi nạp và giữ trong chỉ mục bộ nhớ, không lưu trùng.

### 5.5 Mô hình dữ liệu Chi tiêu

Giữ nguyên thực thể và quy tắc của ứng dụng cũ: `entries`, `periods`, `accounts`, `funds`, `fundRows` và cách tính kỳ, lọ, số dư (xem `../ct02/CLAUDE.md` mục 4 và `../ct02/finance/engine.js`). Viết lại bằng TypeScript; các test của ứng dụng cũ (`ct02/tests/finance-*.test.mjs`) được chuyển sang làm chuẩn so khớp kết quả.

**Bố cục Sheet Chi tiêu không đổi** (người dùng chưa muốn đổi Chi tiêu): Sheet Chi tiêu mới của v2 có đúng bố cục Sheet Chi tiêu hiện tại — 5 trang dữ liệu, trang Kỳ do app ghi giá trị, các trang công thức (Tổng quan, Chi tiết tháng, Phụ) giữ nguyên. Script Chi tiêu v2 dựng được bố cục đó trên Sheet trống và cũng chạy được trên Sheet cũ không cần sửa. *(Quyết định của người viết thiết kế.)*

### 5.6 Đồng bộ

Giữ **giao thức và quy tắc gộp** của ứng dụng cũ (đã được kiểm chứng và sửa lỗi), viết lại bằng TypeScript trong `core/sync`, dùng chung cho hai phân hệ qua cấu hình:

- Lệnh tới Apps Script: `ping`, `digest`, `pull`, `snapshot`, `restore`; JSON, có khóa; gói lớn nén gzip + base64.
- Gộp ba bên từng dòng với mốc lần trước (FR-DATA-03); lần đầu của một máy → Sheet thắng; dòng xóa tay khỏi Sheet → ghi lại; dòng sai → giữ trên Sheet, ghi lý do; trang thiếu cột bắt buộc → bỏ qua trang.
- Bản an toàn trước mỗi lần gộp lưu cả dữ liệu lẫn mốc; hoàn tác trả cả hai (FR-DATA-06). Nhập file / khôi phục xóa mốc → lần sau là "lần đầu".
- Trang xem của Kế hoạch (Tổng quan, Tuần…) do ứng dụng ghi giá trị, không công thức. Chi tiêu giữ các trang công thức sẵn có (mục 5.5).
- Định nghĩa bảng (`core/sheet`) là nguồn duy nhất cho cả app và Apps Script: build sinh phần mô tả cột vào `dist-gas/*.gs`, để hai bên không lệch nhau.

Apps Script v2 (`gas/`): một lõi chung (đọc/ghi bảng, định dạng ô đúng kiểu, `onEdit` ghi `Sửa lúc`, dựng lại trang có **xóa data validation**, khóa, múi giờ, sao lưu vào trang ẩn) + phần riêng mỗi phân hệ. Kiểm thử bằng cách chạy chính file `.gs` trong `node:vm` với Google giả lập (mang từ `ct02/tests/helpers/fake-google.mjs`).

### 5.7 Sheet mới và chuyển dữ liệu từ Sheet cũ

Người dùng chọn: **cả hai phân hệ dùng Sheet mới**; dữ liệu từ Sheet cũ được chuyển sang **sau**, khi ứng dụng mới đã sẵn sàng.

- **Tạo Sheet mới:** người viết (Claude, qua Google Sheets/Drive connector, có sự đồng ý của người dùng) tạo hai Sheet mới "Manager – Kế hoạch" và "Manager – Chi tiêu" khi script v2 tương ứng đã xong (GĐ 2 cho Kế hoạch, GĐ 5 cho Chi tiêu). Script v2 được người dùng dán vào Tiện ích → Apps Script của từng Sheet (connector không tạo được script gắn Sheet); lần chạy đầu script tự dựng các trang, cột, định dạng. Sheet Chi tiêu mới có cùng bố cục và các trang công thức như Sheet Chi tiêu cũ.
- **Ứng dụng v2 không chứa mã chuyển đổi dữ liệu v1.** Chuyển dữ liệu là việc làm một lần, ngoài ứng dụng: đọc Sheet cũ, ghi vào Sheet mới theo bố cục v2 bằng connector (hoặc một script Node trong `tools/migrate/` có test), rồi ứng dụng v2 đồng bộ lần đầu (Sheet thắng) để nhận dữ liệu.
- **Ánh xạ Kế hoạch v1 → v2:** `Công ty/Cá nhân` → `work/self`; tầm nhìn cũ → tầm nhìn nhóm Bản thân; `Lĩnh vực` + `Mục tiêu dài hạn` cũ → `Area` + một `LongGoal` mốc "Cả đời" mỗi lĩnh vực; `Ghi chú ngày` → `DayReview`; `Review tuần` (`Vướng mắc` → `obstacles`); `Nhiệm vụ 12 tuần` → `Tactic`; `Nhiệm vụ tuần` → `WeekTask`; `Việc ngày` → `DayTask`. Mã giữ nguyên.
  - Nhóm của lĩnh vực (v1 không có): chỉ một nhóm dùng → nhóm đó; cả hai dùng → tách thành hai lĩnh vực cùng tên; không ai dùng → `self`. *(Quyết định của người viết thiết kế.)*
  - Bỏ vòng tiến độ (`slots/doneSlots`); `percent` giữ nguyên tuyệt đối, không suy ra từ vòng, nên điểm tính lại khớp ứng dụng cũ. Giá trị đầu của chỉ số kết quả: 0. *(Quyết định của người viết thiết kế.)*
- **Chi tiêu:** sao chép nguyên các dòng của 5 trang dữ liệu (bố cục giống nhau).
- **Kiểm tra sau khi chuyển:** số dòng từng loại cũ = mới; mọi liên kết cha trỏ tới bản ghi tồn tại; điểm tuần/chu kỳ và số dư lọ/tài khoản tính lại khớp ứng dụng cũ. Người dùng xem kết quả kiểm tra trước khi chuyển hẳn.

### 5.8 Chạy thử và chuyển hẳn

1. Ứng dụng v2 có mã định danh `com.truongtm.manager`, khóa ký mới → cài cạnh ứng dụng cũ (`com.truongtm.quanly`).
2. **Chạy thử:** v2 nối với hai Sheet mới. Dữ liệu nhập khi thử là dữ liệu thử; người dùng vẫn ghi dữ liệu thật (nhất là Chi tiêu) vào ứng dụng cũ. Sheet cũ không bị v2 đụng tới.
3. **Chuyển hẳn** (khi người dùng đồng ý): ngừng ghi vào ứng dụng cũ (đồng bộ lần cuối) → xóa dữ liệu thử trong Sheet mới và trong v2 → chuyển dữ liệu (5.7) → kiểm tra → v2 đồng bộ lần đầu → gỡ ứng dụng cũ, lưu trữ repo `ct02`. Sheet cũ giữ lại làm bản lưu trữ, chỉ đọc.

### 5.9 Giao diện

- Preact + Preact Signals cho trạng thái; điều hướng theo `#/...`.
- Thành phần dùng chung: danh sách, thẻ, biểu mẫu, hộp xác nhận, thanh tiến độ (FR-STAT-02), lịch tuần theo giờ.
- Tab Kế hoạch: Hôm nay · Tuần · Chu kỳ · Cuộc sống · Nhật ký · Cài đặt. Phân hệ Chi tiêu giữ các tab cũ: Nhập · Số dư · Tổng kết · Tháng · Quỹ · Cài đặt.
- Đáp ứng NFR-USE-01..06: vùng chạm ≥ 44 dp, màn hình 360 dp, chế độ sáng/tối, tương phản AA.
- i18n theo khóa có kiểu (`t('plan.cycle.delete.confirm', {n})`); thiếu khóa thì build lỗi.

### 5.10 Nhắc việc

`core/notify` với hai bản: Capacitor LocalNotifications (APK) và bản giả (test, web). Hàm thuần tính danh sách nhắc từ dữ liệu + cài đặt (FR-NOTI-01/02/04/06), rồi hẹn lại toàn bộ sau mỗi thay đổi (FR-NOTI-05). Kênh Android mức ưu tiên cao, có âm thanh, rung, hiện màn hình khóa. Sáng màn hình (FR-NOTI-03): dùng full-screen intent khi người dùng bật và cấp quyền; không có quyền thì hướng dẫn mở cài đặt. Màn hình chẩn đoán (FR-NOTI-07): quyền thông báo, báo thức chính xác, tối ưu pin, nút gửi thử.

### 5.11 Build, phát hành, bảo mật

- `npm run build` → `dist/` (web). Pages phục vụ `dist/` qua Actions.
- APK: Actions build web → `cap sync` → Gradle → ký bằng khóa trong **GitHub Secrets** (`ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASS`) → Release có thẻ riêng mỗi bản (`v2.0.<build>`) để Obtainium nhận ra bản mới (NFR-UPD-02).
- Mọi workflow chạy test trước; test lỗi thì không phát hành (NFR-MNT-02).
- `.gitignore` chặn `*.keystore`, `*.jks`, `.env*`, `*.local.md`. Khóa kết nối chỉ nằm trong máy người dùng.

### 5.12 Kiểm thử

- vitest + fake-indexeddb. Tên test bắt đầu bằng mã yêu cầu (`FR-CYC-04 …`); script `npm run trace` liệt kê yêu cầu mức M chưa có test (NFR-MNT-01).
- Bộ Google giả lập chạy Apps Script thật; mang sang mọi tình huống đã từng gây mất dữ liệu ở ứng dụng cũ (hoàn tác, nhập file, khôi phục, chạy chen nhau, dòng Xóa lạ, Sheet tự đổi kiểu).
- Test chuyển đổi dùng dữ liệu mẫu mô phỏng dữ liệu thật (không dùng dữ liệu thật trong repo).
- Kiểm tra giao diện bằng Playwright trên trình duyệt cỡ điện thoại cho các luồng chính (lên kế hoạch ngày, tổng kết ngày, tổng kết tuần).

## 6. Các giai đoạn

Mỗi giai đoạn có kế hoạch triển khai riêng, chạy được và kiểm chứng được khi xong.

| GĐ | Nội dung | Xong khi |
|---|---|---|
| 0 | Khung dự án: Vite + TS + Preact + vitest + Prettier/ESLint; Capacitor; 3 workflow; khóa ký mới trong Secrets | App trống cài được lên điện thoại cạnh app cũ; Pages chạy |
| 1 | `core`: storage, migrate, i18n, util, backup | Test xanh |
| 2 | `core/sync` + `gas/` + Google giả lập; tạo Sheet Kế hoạch mới | Toàn bộ tình huống đồng bộ cũ chạy lại xanh trên mã mới |
| 3 | Kế hoạch: model + service (mọi FR mức M) | Test nghiệp vụ xanh |
| 4 | Kế hoạch: giao diện + nhắc việc | Luồng chính chạy trên điện thoại |
| 5 | Chi tiêu: viết lại, so khớp với ứng dụng cũ; tạo Sheet Chi tiêu mới | Kết quả tính khớp test cũ |
| 6 | Chạy thử trên Sheet mới; công cụ chuyển dữ liệu + kiểm tra | Người dùng xác nhận dữ liệu chuyển thử đủ, đúng |
| 7 | Chuyển hẳn | Người dùng đồng ý; `ct02` lưu trữ |

## 7. Để lại cho người xây

- Chọn thư viện nhỏ cụ thể (ví dụ `idb`), cấu trúc thành phần giao diện, cách vẽ lịch tuần.
- Thiết kế hình ảnh chi tiết (màu, khoảng cách) trong khuôn NFR-USE.
- Chi tiết thuật toán tự đề xuất việc ngày (FR-DAY-02), miễn đúng tiêu chí nghiệm thu.

## 8. Câu hỏi mở

| Mã | Câu hỏi | Giả định tạm |
|---|---|---|
| Q-D1 | Mốc gợi ý ban đầu (SRS Q-01) | 1, 3, 5, 10 năm, Cả đời |
| Q-D2 | Giờ mặc định các nhắc theo nhịp (SRS Q-04) | 21:00 / 21:30 / CN 20:00; báo trước 10 phút |
| Q-D3 | Bỏ việc "tô vòng" tiến độ, chỉ giữ đánh giá %? | Đã quyết: bỏ; `percent` giữ nguyên (mục 5.7) |

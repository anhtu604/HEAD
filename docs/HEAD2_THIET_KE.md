# Thiết kế chi tiết HEAD 2.0

| Mục | Nội dung |
|---|---|
| Tài liệu | Thiết kế chi tiết HEAD 2.0 (C#, SQLite mã hóa, giao diện web nhúng) |
| Phiên bản | 0.3, dự thảo (kết quả P0 trên Windows, macOS, Ubuntu, Phụ lục D) |
| Ngày | 11/12/2026 |
| Phạm vi | Thay thế HEAD 1.0 (Electron) bằng ứng dụng độc lập cho Windows, macOS và Ubuntu |
| Trạng thái | Chờ duyệt. Các mục ghi **[Xác minh P0]** cần thử nghiệm trước khi chốt; kết quả đã có ở Phụ lục D |

---

## 1. Mục tiêu và phạm vi

### 1.1. Mục tiêu

1. Giữ nguyên toàn bộ logic nghiệp vụ của HEAD 1.0: mọi chỉ số, bảng, biểu đồ, cảnh báo và tệp xuất cho cùng kết quả trên cùng dữ liệu đầu vào.
2. Chuyển logic nghiệp vụ sang một thư viện C# độc lập, có tên rõ nghĩa, có kiểm thử tự động. Mục đích là thay khối `src/app.js` khoảng 11.300 dòng dùng tên rút gọn.
3. Lưu dữ liệu ca bệnh trên máy dưới dạng mã hóa, có đăng nhập và quản lý phiên làm việc.
4. Phát hành dạng ứng dụng độc lập (không cần cài .NET) cho Windows, macOS và Ubuntu, có cơ chế cập nhật khi người dùng yêu cầu.
5. Thiết kế lại giao diện theo ngôn ngữ thiết kế của PulseCheck (Data Quality Tool).

### 1.2. Trong phạm vi

- Toàn bộ chức năng của HEAD 1.0: màn chọn tuyến và địa bàn; các tab Tình hình dịch, Chất lượng dữ liệu, Vấn đề, Báo cáo, TT05, Ghép nối, Tử vong A6, Phân tích HMED; các tệp xuất Excel, Word, PowerPoint, HTML nhúng; biên bản hỗ trợ kỹ thuật V29; trợ giúp.
- Cấu hình bốn tuyến XA, TINH, VIEN, TW theo `src/tiers/tiers.json`.
- Tài khoản, mã hóa, phiên làm việc, cập nhật, đóng gói, ký số, CI.

### 1.3. Ngoài phạm vi

- Bộ công cụ Excel `excel-v2.4` (Power Query và VBA). Đã gỡ khỏi mã nguồn ngày 11/12/2026; mã nguồn còn ở tag `v1.0.0-electron`.
- Bảy loại cảnh báo cần dữ liệu HTS/OPC đang ở trạng thái `NOT_IMPLEMENTED`. HEAD 2.0 giữ nguyên trạng thái này.
- Đồng bộ dữ liệu giữa các máy, máy chủ trung tâm, nhiều người dùng trên một máy.

---

## 2. Nguyên tắc thiết kế

| # | Nguyên tắc | Hệ quả thiết kế |
|---|---|---|
| NT1 | **Kết quả số không đổi.** HEAD 1.0 là chuẩn đối chiếu (oracle) cho đến khi HEAD 2.0 đạt khớp hoàn toàn | Mọi thay đổi logic phải qua bộ so khớp tự động (mục 16). Sai lệch đã biết của HEAD 1.0 được chuyển nguyên trạng, chỉ sửa sau khi được duyệt (Phụ lục B) |
| NT2 | **Ngoại tuyến khi phân tích.** Không có thao tác phân tích nào dùng mạng | Thành phần duy nhất được kết nối mạng là bộ cập nhật, chỉ khi người dùng bấm nút, chỉ tới một máy chủ cố định (mục 13) |
| NT3 | **Dữ liệu ca bệnh luôn mã hóa trên đĩa.** | SQLite mã hóa từng trang; khóa dữ liệu chỉ nằm trong bộ nhớ khi phiên đang mở (mục 10, 11) |
| NT4 | **Lớp giao diện không đọc, ghi tệp.** | Chọn tệp, đọc tệp, ghi tệp đều do C# thực hiện qua hộp thoại hệ điều hành. Giao diện web chỉ nhận dữ liệu đã xử lý qua kênh nhắn tin |
| NT5 | **Logic nghiệp vụ không phụ thuộc giao diện.** | `Head.Engine` là thư viện thuần, không truy cập tệp, CSDL hay giao diện, kiểm thử được hoàn toàn |
| NT6 | **Cấu hình là dữ liệu.** | Ngưỡng cảnh báo, tab theo tuyến, phân công Viện giữ trong `tiers.json`, không viết cứng trong mã |
| NT7 | **Duyệt concept trước khi dựng màn hình.** | Mỗi màn hình có mockup và nhận xét ngắn, được duyệt rồi mới lập trình (mục 12.5) |

---

## 3. Các quyết định đã chốt

| Mã | Quyết định | Ngày | Lý do chính |
|---|---|---|---|
| QĐ-01 | Ngôn ngữ chính là C# trên .NET 10 (LTS) | 11/12/2026 | Bền vững, có kiểu tĩnh, hỗ trợ đến 11/2028 |
| QĐ-02 | Giao diện web (React, TypeScript) chạy trong webview hệ điều hành, vỏ C# (phương án B) | 11/12/2026 | Dùng lại trực tiếp token và component của PulseCheck |
| QĐ-03 | SQLite lưu cả dữ liệu ca bệnh, có mã hóa, ảnh hưởng tốc độ thấp | 11/12/2026 | Mở lại dữ liệu không cần nạp tệp |
| QĐ-04 | Có đăng nhập và quản lý phiên | 11/12/2026 | Bảo vệ dữ liệu khi máy đang bật |
| QĐ-05 | Mỗi bản cài một người dùng; không có tài khoản quản trị cố định; tài khoản tạo ở lần chạy đầu | 11/12/2026 | Máy cài HEAD là máy cá nhân |
| QĐ-06 | Quên mật khẩu thì đặt lại ứng dụng và nạp lại dữ liệu; mã khôi phục là tùy chọn | 11/12/2026 | Dữ liệu ca bệnh chỉ là bản sao của HIV INFO |
| QĐ-07 | Cập nhật chỉ khi người dùng bấm nút, từ nguồn phát hành hoặc từ tệp `.headupdate` (sửa 15/12/2026: thêm cập nhật từ tệp cho máy không có mạng) | 11/12/2026 | Giữ nguyên tắc ngoại tuyến |
| QĐ-08 | Không dùng khóa khôi phục do đơn vị giữ | 11/12/2026 | Tránh một khóa mở được mọi máy |
| QĐ-09 | Chưa hỗ trợ tệp `.xls` (Excel 97-2003); HEAD 2.0 báo lỗi và hướng dẫn lưu lại dạng `.xlsx` (KB-01) | 11/12/2026 | HIV INFO xuất `.xlsx`; bộ đọc `.xls` của SheetJS là khối chuyển mã lớn |
| QĐ-10 | Bộ cập nhật tự viết, không dùng Velopack; bản phát hành ký Ed25519, ứng dụng chỉ cài gói có chữ ký đúng (mục 15.1) | 15/12/2026 | Chưa có chứng thư ký mã; gói phải xác thực được dù đặt ở nguồn nào, kể cả tệp chép tay cho máy không có mạng |
| QĐ-11 | Module TT05 (HEAD 2.1.0) xây logic mới, không đối chiếu HEAD 1.0; NT1 không áp dụng cho phần này. Quy tắc kiểm tra, loại chỉ tiêu và chỉ số theo "Bộ quy tắc kiểm tra và tính toán số liệu TT05" do người phụ trách chuyên môn duyệt; kết quả chuẩn là tệp giả của `oracle/make-synth-tt05.cjs` | 21/12/2026 | Chủ dự án: mẫu HEAD 1.0 chỉ để tham khảo (kế hoạch `docs/ke-hoach/2.1.0/KE_HOACH.md`) |

---

## 4. Kiến trúc tổng thể

### 4.1. Sơ đồ thành phần

```
┌─────────────────────────────────────────────────────────────────────┐
│ Tiến trình HEAD (một tiến trình .NET, tự chứa runtime)               │
│                                                                     │
│  ┌──────────────── Webview hệ điều hành ─────────────────────────┐  │
│  │ web/ (React + TypeScript, theme PulseCheck)                   │  │
│  │ Màn hình, bộ lọc, biểu đồ SVG, bản đồ SVG, bảng               │  │
│  │ Không có mạng, không có quyền tệp, không lưu cache            │  │
│  └──────────────▲───────────────────────────┬────────────────────┘  │
│                 │ sự kiện                    │ yêu cầu (JSON)        │
│  ┌──────────────┴───────────────────────────▼────────────────────┐  │
│  │ Head.App: vỏ ứng dụng, cửa sổ, cầu nối, phiên, cập nhật        │  │
│  └───┬───────────────┬───────────────┬───────────────┬───────────┘  │
│      │               │               │               │              │
│  ┌───▼─────────┐ ┌───▼─────────┐ ┌───▼─────────┐ ┌───▼───────────┐  │
│  │ Head.Import │ │ Head.Engine │ │ Head.Export │ │ Head.Data     │  │
│  │ Excel, CSV  │ │ logic thuần │ │ xlsx, docx, │ │ SQLite mã hóa │  │
│  │ nhận diện   │ │ nghiệp vụ   │ │ pptx, HTML  │ │ keystore      │  │
│  │ cột         │ │             │ │             │ │ Head.Security │  │
│  └───┬─────────┘ └───┬─────────┘ └───┬─────────┘ └───┬───────────┘  │
│      └───────────────┴───────┬───────┴───────────────┘              │
│                      ┌───────▼────────┐                             │
│                      │ Head.Domain    │ kiểu dữ liệu, danh mục,     │
│                      │                │ tiers.json, địa giới        │
│                      └────────────────┘                             │
└─────────────────────────────────────────────────────────────────────┘
          │ chỉ khi bấm "Kiểm tra cập nhật"
          ▼
   Máy chủ phát hành (HTTPS, một địa chỉ cố định)
```

### 4.2. Luồng xử lý chính

1. **Khởi động:** Head.App đọc keystore. Chưa có tài khoản thì mở màn khởi tạo; có rồi thì mở màn đăng nhập.
2. **Đăng nhập:** Head.Security sinh khóa từ mật khẩu, mở phong bì lấy khóa dữ liệu, mở CSDL (mục 10).
3. **Chọn tuyến và địa bàn:** đọc từ CSDL; lần đầu thì hiện màn chọn tuyến.
4. **Nạp dữ liệu:** người dùng bấm nạp tệp. Head.App mở hộp thoại hệ điều hành, Head.Import đọc tệp, nhận diện cột, lưu dòng gốc vào CSDL trong một transaction.
5. **Phân tích:** Head.Engine dựng tập dữ liệu trong bộ nhớ: loại ca phụ, gộp trùng 3 bước, chuẩn hóa, 15 cờ lỗi logic, tổng hợp. Kết quả trung gian được giữ trong bộ nhớ của phiên.
6. **Hiển thị:** giao diện gửi yêu cầu (tab, bộ lọc, kỳ báo cáo); Engine trả về số tổng hợp, đặc tả biểu đồ, dữ liệu bản đồ. Danh sách có định danh chỉ trả về theo trang, khi người dùng mở.
7. **Xuất tệp:** giao diện gửi yêu cầu xuất; Head.Export dựng tệp ở luồng nền; Head.App mở hộp thoại chọn thư mục và ghi tệp với tên mặc định như HEAD 1.0 (mục 13).
8. **Khóa phiên:** hết thời gian chờ hoặc người dùng bấm khóa. Head.App xóa dữ liệu ca và khóa dữ liệu khỏi bộ nhớ, đóng CSDL, giao diện chuyển sang màn mở khóa.

---

## 5. Công nghệ và thư viện

Các lựa chọn dưới đây là đề xuất. Mục ghi **[Xác minh P0]** cần thử nghiệm trên cả ba hệ điều hành trước khi chốt.

| Vai trò | Lựa chọn đề xuất | Giấy phép | Ghi chú |
|---|---|---|---|
| Nền tảng | .NET 10 LTS, C# 14 | MIT | Phát hành self-contained theo từng RID |
| Vỏ webview | Photino.NET | Apache-2.0 | WebView2 (Windows), WKWebView (macOS), WebKitGTK (Ubuntu). **[Xác minh P0]**: chặn mạng, tắt cache, custom scheme trên cả ba hệ điều hành |
| SQLite | Microsoft.Data.Sqlite trên SQLitePCLRaw | MIT | |
| Mã hóa SQLite | SQLite3 Multiple Ciphers, lược đồ tương thích SQLCipher 4 (AES-256-CBC, HMAC-SHA512) | MIT | **[Xác minh P0]**: tên gói NuGet bundle, bản dựng cho osx-arm64 và linux-x64, tốc độ |
| Sinh khóa, bọc khóa | NSec (libsodium): Argon2id, XChaCha20-Poly1305 | MIT, ISC | Cùng một cài đặt trên mọi hệ điều hành, không phụ thuộc AES-GCM của hệ điều hành |
| Đọc Excel, CSV | Tự viết trong Head.Import: chép phần đọc xlsx và CSV của SheetJS 0.18.5 (zip bằng `System.IO.Compression`) | | Không dùng Sylvan: cách đọc ô ngày, ô trống, số 0 đầu, định dạng số của SheetJS không tái hiện được bằng thư viện khác. Khớp oracle 100% (P1, mục 9) |
| Ghi xlsx, docx, pptx | Tự viết trong `Head.Export` (không thêm gói); xlsx dùng `XlsxWriter` | — | xlsx chép cách ghi của SheetJS 0.18.5 để tệp giống HEAD 1.0 từng byte (13/12/2026). docx, pptx: chuyển thẳng cách sinh XML đang có trong `nd30-core.js`; dùng Open XML SDK hay tự viết sẽ chốt khi làm |
| Raster SVG sang PNG | Svg.Skia, SkiaSharp | MIT | Dùng cho bản đồ trong PowerPoint |
| Cập nhật | Tự viết trong `Head.Update` (QĐ-10); chữ ký Ed25519 qua NSec | — | Không thêm gói; cập nhật gói đầy đủ, không delta |
| Nhật ký | Serilog, ghi tệp cục bộ | Apache-2.0 | Không ghi định danh (mục 14.4) |
| Kiểm thử C# | xUnit v3 | Apache-2.0 | |
| Giao diện | React 19, TypeScript 5, Vite 7, Tailwind CSS 4, TanStack Table và Virtual | MIT | Cùng phiên bản với PulseCheck |
| Kiểm thử web | Vitest, Testing Library, Playwright (Chromium, cầu nối giả lập) | MIT, Apache-2.0 | |

Không dùng thư viện biểu đồ bên ngoài. Biểu đồ là component SVG tự viết, theo cùng phong cách với `HealthRing`, `PulseBar`, `TrendChart` của PulseCheck (mục 12.3).

---

## 6. Cấu trúc mã nguồn

### 6.1. Bố cục repo (đề xuất)

```
legacy/                 HEAD 1.0 (Electron), chuyển bằng git mv, chỉ dùng làm oracle
oracle/                 Script Node chạy legacy/ và xuất JSON kết quả chuẩn
  datasets/             Tham chiếu tới bộ dữ liệu giả (không chứa dữ liệu thật)
src/
  Head.Domain/          Kiểu dữ liệu, danh mục, tiers.json, địa giới
  Head.Engine/          Logic nghiệp vụ thuần
  Head.Import/          Đọc Excel, CSV, nhận diện cột
  Head.Export/          xlsx, docx, pptx, HTML nhúng
  Head.Data/            CSDL, migration, các kho dữ liệu (cài đặt, nhật ký, bộ dữ liệu, gỡ trùng)
  Head.Security/        Keystore, sinh khóa, khóa con
  Head.Session/         Phiên làm việc: tài khoản, mở khóa, khóa phiên, theo dõi máy ngủ và khóa màn hình
  Head.App/             Vỏ Photino, cầu nối, cập nhật
web/
  app/                  Ứng dụng React chính
  embed/                Runtime cho tệp HTML nhúng (gói riêng, một tệp)
  ui/                   Component dùng chung với PulseCheck (mục 12.2)
tests/
  Head.Engine.Tests/
  Head.Parity.Tests/    So khớp với oracle
  Head.Import.Tests/
  Head.Export.Tests/
  Head.Security.Tests/
  Head.Data.Tests/
  Head.Session.Tests/
build/                  Script đóng gói, ký số
docs/                   Tài liệu (gồm tài liệu này)
.github/workflows/      CI
```

Từ 15/12/2026 repo chỉ còn nhánh `master`, chứa HEAD 2.0; nhánh `develop` đã bỏ. Mỗi bản HEAD 2.0 phát hành được gắn tag `v<phiên bản>` trên đúng commit đã dựng (`docs/PHAT_HANH.md`, mục 2.1). HEAD 1.0 nằm ở tag `v1.0.0-electron`; cần sửa lỗi khẩn cho HEAD 1.0 thì tạo nhánh `head-1.x` từ tag này và phát hành từ nhánh đó, không merge vào `master`.

### 6.2. Quy ước phụ thuộc

- `Head.Domain` không phụ thuộc dự án nào.
- `Head.Engine` chỉ phụ thuộc `Head.Domain`.
- `Head.Import`, `Head.Export`, `Head.Data`, `Head.Security` phụ thuộc `Head.Domain`; `Head.Export` được dùng `Head.Engine` để lấy đặc tả bảng và biểu đồ.
- `Head.Session` chỉ phụ thuộc `Head.Data` và `Head.Security` (ghép keystore với CSDL); không biết gì về Photino hay Engine.
- Chỉ `Head.App` được phụ thuộc tất cả.
- Kiểm tra quy ước bằng kiểm thử kiến trúc trong CI.

---

## 7. Mô hình miền

### 7.1. Nguồn dữ liệu

| Nguồn | Mô tả | Đặc điểm |
|---|---|---|
| HIV INFO | Danh sách ca giám sát ca bệnh | Có thể có cột "Phân loại ca"; dòng "Ca phụ" bị loại trước gộp trùng |
| HMED | Dữ liệu điều trị theo OPC | Nhiều tệp, mỗi tệp theo tài khoản một tỉnh cũ; các sheet `THONG_TIN_BENH_NHAN_`, `DOT_DIEU_TRI`, `LICH_SU_KHAM_`, `XET_NGHIEM_`, `DIEU_TRI_LAO_` |
| Sổ A6 | Sổ tử vong tại trạm y tế xã | Chỉ dùng ở tuyến Xã |
| TT05 | Dữ liệu báo cáo theo Thông tư 05 | Tuyến Tỉnh, Viện, Trung ương |

### 7.2. Thực thể chính

| Thực thể | Nội dung | Tương ứng HEAD 1.0 |
|---|---|---|
| `HivSourceRow` | Dòng gốc, giữ nguyên giá trị ô và số dòng trong tệp | `dt` trước chuẩn hóa |
| `ColumnMap` | Ánh xạ trường chuẩn sang tên cột thực tế | `Ti`, `Xt` |
| `HivRecord` | Bản ghi chuẩn hóa: địa bàn, khu vực, ngày, tuổi, đối tượng, đường lây, trạng thái, ARV, nguyên nhân tử vong, AIDS, cờ lỗi | `Ne` |
| `DedupResult` | Nhóm trùng, bản ghi chính, dòng bị loại, nhật ký 3 bước | `wi`, `HEADDedup` |
| `QualityFlags` | 15 cờ lỗi logic, các mục thiếu thông tin, CCCD | `Ri`, `Re` |
| `FilterState`, `ReportPeriod` | Bộ lọc chung, bộ lọc nâng cao, kỳ báo cáo, ngày chốt | `K`, `A`, `z` |
| `Aggregate` | Kết quả tổng hợp dịch tễ và chất lượng | `Kn`, `Re`, `mn` |
| `ChartSpec` | Đặc tả biểu đồ độc lập với cách vẽ | `ri` |
| `ReportTable` | Bảng báo cáo (19 bảng) | `ci`, `pi` |
| `Alert` | Cảnh báo Đỏ/Vàng | `sa`, `HEADAlerts` |
| `HmedPatient`, `LinkResult`, `DeathReconciliation` | Ghép nối và đối soát | `HEADLink` |
| `TierSelection` | Tuyến và địa bàn | `HEADTier` |

Các trường chuẩn hóa dùng tên tiếng Anh rõ nghĩa trong mã (theo bảng 94 định danh ở `legacy/docs/APP_MAP.md` mục 2). Nhãn hiển thị tiếng Việt nằm trong danh mục.

### 7.3. Dữ liệu tham chiếu nhúng

- `tiers.json`: giữ nguyên nội dung, thêm JSON Schema để kiểm tra khi build.
- `geo.json`, `maprows.json`: ranh giới 34 tỉnh, 3.321 xã và bảng ánh xạ xã. Nhúng làm tài nguyên của `Head.Domain`.
- Danh mục: 16 nhóm đối tượng và từ khóa, 15 mã nguyên nhân tử vong, 63 mã tỉnh trên CCCD, dân số 2025 của 34 tỉnh, phân công 4 Viện.

---

## 8. Lõi nghiệp vụ (Head.Engine)

### 8.1. Danh sách thành phần cần chuyển

| Thành phần C# | Nội dung | Nguồn HEAD 1.0 |
|---|---|---|
| `TextNormalizer` | Bỏ dấu, chuẩn hóa khóa `[a-z0-9]`, tên tỉnh, tên xã ba mức | `at`, `G`, `ne`, `ee`, `H` |
| `CommuneLookup` | Tra xã và khu vực ba mức, đánh dấu nhập nhằng | `Dt` |
| `ViDateParser` | Đọc ngày kiểu Việt Nam, serial Excel 1900/1904, cảnh báo định dạng | `HEADDateUtils.parseViDate`, `bt`, `inspectDateColumns` |
| `ColumnMap` | Nhận diện 43 trường HIV INFO theo tiêu đề (đã làm, khớp oracle) | `Ti` |
| `CaseIntake`, `DateColumnCheck` | Kiểm tra cột bắt buộc, loại "Ca phụ", cảnh báo định dạng ngày (đã làm, khớp oracle) | `Bi`, `isSecondaryCaseValue`, `inspectDateColumns` |
| `Deduplicator` | Gộp trùng 3 bước (CCCD, CMND, XNKĐ), chọn bản ghi chính, điền ô trống, gỡ trùng theo quyết định (đã làm, khớp oracle); xem khóa gộp ở lớp giao diện | `wi`, khối `@dedup-engine` |
| `SuspectHtnsg` | Nhóm nghi trùng Họ tên + Năm sinh + Giới tính sau gộp trùng (đã làm, khớp oracle) | `findSuspectHtnsg` |
| `CccdConflicts` | Trùng CCCD khác người, kèm dòng liên quan và trường khác nhau (đã làm, khớp oracle) | `Oi`, `zzBuildCccdConflictMap` |
| `RecordNormalizer` | Chuẩn hóa từng bản ghi (`CaseRecord`): khu vực, nhóm tuổi, thời gian bắt đầu ARV, nguyên nhân tử vong, giai đoạn nhiễm mới, AIDS (đã làm, khớp oracle trên dữ liệu thô và đã gộp trùng) | `Ne`, `Jn`, `$e`, `Ci`, `be`, `Je`, `lt`, `aidsFilterValue` |
| `LogicFlags` | 15 cờ lỗi logic trên dữ liệu thô (danh sách tên `Tn` có 15 mục; bản trước ghi nhầm 14). Năm hiện tại và ngày xuất dữ liệu là tham số (đã làm, khớp oracle) | `Ri`, `Tn`, `unknownDeathDate` |
| `QualityContext` | Ngày chốt mặc định (Ngày XNKĐ mới nhất sau gộp trùng), ngày tính còn sống/tử vong theo kỳ báo cáo, khoảng 12 tháng tính thời gian chuyển GSCB. Ngày hiện tại là tham số (đã làm, khớp oracle) | `Ee`, `reportLifeCutoff`, `priorYearDate` |
| `QualityAggregator` | Tổng hợp chất lượng dữ liệu: trùng lặp, 7 mục thiếu thông tin, CCCD sai định dạng, cờ logic theo hồ sơ còn sống, XNNM nhóm lao/nghi AIDS, thời gian chuyển GSCB, chất lượng theo xã (đã làm, khớp oracle) | `Re`, `Gi`, `Hi`, `De`, `zzRt`, `An`, `classifyLifeAtCutoff` |
| `FilterOptions`, `CaseFilter`, `FilteredRecords`, `ReportPeriods` | Lựa chọn của 7 bộ lọc chung và 7 bộ lọc nâng cao theo cột HIV INFO, điều kiện lọc, kỳ báo cáo mặc định, nhãn kỳ, điều kiện thuộc kỳ, các tập sau lọc; thứ tự so sánh tiếng Việt `ViCollation` (ICU, số theo giá trị). Còn sống/tử vong tại ngày chốt ở `CaseLife`. Phạm vi tuyến là tham số; 2 bộ lọc HMED làm cùng phần ghép nối (đã làm, khớp oracle) | `ln`, `Hn`, `At`, `dn`, `Le`, `Ae`, `Sa`, `_i`, `In`, `advancedFilterDefinitions`, `setDefaultPeriod`, `periodMatcher`, `jt`, `gn`, `comparisonLabel`, `rt`, `classifyLifeAtCutoff`, `validDeathEvent` |
| `EpiAggregator`, `Kpi`, `AnalysisSummary` | Tổng hợp dịch tễ (còn sống, tử vong, ARV, kết nối điều trị, theo xã, tỉnh, khu vực, ca mới và tử vong theo năm hoặc tháng, giới, tuổi, đường lây, đối tượng, tháp tuổi, nguyên nhân tử vong, chuỗi XNNM), KPI và ghi chú KPI, ghép với tổng hợp chất lượng. Điều trị ARV tại ngày chốt ở `CaseLife`; thứ tự khóa như đối tượng JS ở `JsObject` (đã làm, khớp oracle) | `Kn`, `kn`, `mn`, `reportKpiNotes`, `classifyArvAtCutoff` |
| `ChartSpecBuilder` | Đặc tả 20 biểu đồ tab Tình hình dịch, cascade XNNM | `ri`, `Sn` |
| `ReportTables`, `Population` | 19 bảng báo cáo phần I (tình hình dịch, bảng 1–12) và II (chất lượng dữ liệu, bảng 13–19); dân số theo tập tỉnh đang xem và số người dùng nhập, dùng cho tỷ lệ/100.000 và bảng 12b so sánh 4 Viện ở tuyến trung ương (đã làm, khớp oracle) | `ci`, `pi`, `Rn`, `zzPopVal`, `zzPopProvs` |
| `CommuneShapes`, `MapLayout`, `CommuneMap`, `MapScale` (thư mục `Geo`) | Giải mã địa giới, chiếu tọa độ, khung Côn Đảo, đường SVG rút gọn, ghép hồ sơ vào xã, khu vực của xã, xã trong bộ lọc địa bàn, 11 chỉ số dịch tễ, chế độ cảnh báo dịch PHCR (từ 2.0.2, §13.9) và 4 chỉ số chất lượng theo xã, thang màu đếm ca (đã làm, khớp oracle) | `Be`, `Xe`, `ea`, `_e`, `Ve`, `je`, `Qi`, `Ji`, `Zi`, `ti`, phần tính số của `St` |
| `PhcrEngine` | Cảnh báo dịch xã theo dự thảo HD PHCR (4 cửa sổ 12 tháng, μ, σ, k, `minMonthly`) | khối `@phcr-engine`, `HEADAlerts` |
| `AlertEngine` | 7 loại cảnh báo đang hoạt động, ngưỡng theo tuyến, sắp xếp | `sa`, `_n`, `getTierThreshold` |
| `HmedParser`, `HmedAnalyzer` | Đọc nhiều tệp HMED, gộp trong OPC, nối ca chuyển OPC, phân tích điều trị. **Đã xong P4 phần HMED** (bước H1–H6, 13–14/12/2026). Oracle đã có (bước H1, 13/12/2026): `oracle/make-synth-hmed.cjs` sinh 11 tệp HMED giả, `oracle/hmed-probes.cjs` ghi kết quả đọc, gộp, phân loại, chuẩn bị bản ghi và báo cáo theo 18 bộ lọc (xem `oracle/README.md`). **Đã làm phần đọc và gộp** (bước H2, 13/12/2026): `SpreadsheetImport.ReadWorkbook` (`XlsxReader.ReadAll`) đọc mọi sheet như `XLSX.read(…, {dense: true})` (giá trị thô, ngày giữ dạng số, vùng gộp ô); `src/Head.Engine/Hmed/` gồm `HmedParser` (`parseHmed`, giữ cả lỗi của HEAD 1.0 như đọc "inh" ở lao tiềm ẩn), `HmedMerge` (`mergeHmed`, `formatHmedSummary`), `HmedText` (chuẩn hóa chữ, giấy tờ, ngày, địa chỉ); `Head.Domain/Js/JsArray.cs` chép cách sắp của V8 (TimSort đủ các bước từ bước H6: đoạn tối thiểu, chèn nhị phân, gộp đoạn có galloping; `oracle/sort-probes.cjs` so với V8) và `localeCompare` (ICU, dấu câu trước chữ số), vì hàm so sánh của HEAD 1.0 có thể không nhất quán. Kiểm thử `HmedParityTests` so 11 tệp và 9 kịch bản gộp; đã cài lỗi thử để chắc các nhánh ngưỡng 30 ngày, lý do nghi trùng chính, thứ tự ICU đều được dữ liệu phủ. **Đã làm phần phân tích** (bước H3, 13/12/2026): `HmedStatus` (`episodeAtCutoff`, `classifyHmed`, `hmedArvAtCutoff`, tải lượng virus tại ngày chốt, nhóm đối tượng, nhóm tuổi), `HmedAnalyzer` (`analyzeHmed`, giữ chân 6 và 12 tháng), `HmedReporter` (`prepareRecords` với 63 tỉnh cũ sang 34 tỉnh mới, `filterRecords`, `computeReport`; so tên theo vi-VN, bỏ dấu và hoa thường như `localeCompare` với `sensitivity: "base"`), `HmedInsights` (`buildInsights`, giữ nguyên câu chữ). Kết quả không có trường định danh; bản ghi đã chuẩn bị giữ bệnh nhân gốc ở `Raw` (không ghi ra JSON) cho danh sách định danh ở bước sau. `HmedParityTests` so trạng thái và `analyzeHmed` ở 22 lượt (mỗi kịch bản, mỗi ngày chốt), bản ghi đã chuẩn bị và 396 báo cáo theo 18 bộ lọc; đã cài tám lỗi thử (ngưỡng quá hẹn, so tên, đợt cùng hạng, cách đọc tải lượng virus, mốc giữ chân, nhóm tuổi, lý do bỏ trị ghi sau ngày chốt, câu chữ nhận định), cả tám đều bị phát hiện. **Đã làm màn Phân tích HMED** (bước H4, 13/12/2026): `HmedView` và cầu nối `hmed.run`, xem §12.14. **Đã làm hai tệp xuất** (bước H5, 13/12/2026): `Tong_hop_HMED`, `Trinh_chieu_HMED`, xem §13.7. **Hoàn tất** (bước H6, 14/12/2026): `HmedViewParityTests` so lựa chọn bộ lọc, dòng bộ lọc, bản đồ xã và dòng trạng thái bản đồ với hàm giao diện của HEAD 1.0 (`oracle/hmed-view-probes.cjs`); kiểm thử này tìm ra `JsArray.Sort` lệch V8 với mảng từ 64 phần tử khi hàm so sánh không nhất quán (thứ tự các xã "Không rõ"), đã sửa bằng TimSort đủ bước; dữ liệu giả thêm chuỗi ba cơ sở có đợt không ngày ở cơ sở đầu (bịt lỗ hổng so sánh hạng đợt theo mã ký tự) | `hmed.js` (`prepareRecords`, `computeReport`), `engine.js` (`parseHmed`, `mergeHmed`, `classifyHmed`, `analyzeHmed`) |
| `Linker` | Ghép HIV INFO với HMED theo 5 tầng, khớp nhiều, đối soát chéo, tập hợp nhất. **Đã làm phần ghép** (bước G2, 14/12/2026): `src/Head.Engine/Linkage/` gồm `HivLinkRecord` (`mapHivRecord` trên dòng gốc đã gộp trùng của `CaseIntake`), `Linker` (`keysFor`, `linkRecords`, cả chế độ Sổ A6 gộp hai địa chỉ ở tầng 4), `LinkCheck` (`classifyLifeAtCutoff`, `classifyArvAtCutoff`, `crossCheck`, bảng so sánh song song), `CombinedSet` (`buildCombined`, `summarizeCombined`); khớp oracle ở mọi lượt (`LinkageParityTests`). Oracle đã có (bước G1, 14/12/2026): `oracle/make-synth-linkage.cjs` sinh tệp HIV INFO, HMED, Sổ A6 giả khớp nhau theo từng tầng và từng tình huống tử vong, `oracle/linkage-probes.cjs` ghi kết quả ghép, so sánh từng cặp, bộ dữ liệu chung, chuỗi 95-95-95 theo bộ lọc (cả nguồn TT05) và bốn tệp xuất ở tuyến xã và tuyến tỉnh (xem `oracle/README.md`) | `linkRecords`, `crossCheck`, `buildCombined`, `cascadePopulation`, `cascade959595`, `buildExportWorkbooks` |
| `A6Reconciler` | Đọc Sổ A6, đối soát tử vong TH1–TH6, ánh xạ nguyên nhân. Oracle chung với `Linker` (bước G1). **Đã làm** (bước G3, 14/12/2026): `src/Head.Engine/Linkage/` gồm `A6Register` (`parseA6`, `mergeA6`, dùng chung bộ dò tiêu đề `table()` của `HmedParser`), `DeathCause` (`mapDeathCause`), `DeathReconciler` (`reconcileDeaths`, kèm nhóm Mã VN và cột nhân khẩu tab Ghép nối gắn thêm), `Cascade` (`cascadePopulation`, `cascade959595` cả nguồn TT05 với bản ghi app qua `HivLinkRecord.MapCase`, `quarterEnd`); khớp oracle (`DeathParityTests`, `DeathEdgeParityTests`) | `parseA6`, `mergeA6`, `reconcileDeaths`, `mapDeathCause` |
| `src/Head.Engine/Tt05/` | **Đã làm đợt 0** (G01–G04, 21/12/2026). Đọc và lưu biểu (`Tt05Catalog`, `Tt05Parser`, `Tt05Workbook`), ghép cơ sở (`Tt05Units`), kiểm tra (`Tt05RuleSet` trong `Tt05Rules.cs`, `Tt05Checker`) và gộp tệp (`Tt05Combined`). G04b (21/12/2026): nhận 63 tỉnh trước sáp nhập 2025 là tỉnh (`AreaCatalog.FormerProvinces`, `Tt05Units.CurrentProvince`); tiêu đề kết thúc trước dòng số liệu đầu tiên (có tệp số liệu từ dòng 8); tệp không có nhãn kỳ lấy kỳ từ tên tệp (`Tt05Period.FromFileName`, quy tắc S-09 mức T), không nhận ra thì S-02. G06c dùng [62 quy tắc TT05 0.2](ke-hoach/2.1.0/QUY_TAC_TT05_02.md). So sánh theo cấp, tỉnh và tên. Tra quý trước trong tệp đang kiểm rồi các tệp đang dùng theo thứ tự nạp mới nhất, xét địa giới cũ, mới và không rõ. B4-10 chỉ chạy tại TW khi đủ tỉnh. | Không đối chiếu HEAD 1.0 (QĐ-11). `Tt05ReaderTests` và `Tt05CheckTests` dùng tệp giả và kết quả chuẩn do `oracle/make-synth-tt05.cjs` sinh. G05, G05a, G07 (23/12/2026): `Tt05Series` tra số theo tỉnh hiện nay, `Tt05AnnualParser` đọc báo cáo năm Phụ lục 5, `Tt05Analytics` tính kỳ cộng dồn và chỉ số; dữ liệu ở `tt05-periods.json`, `tt05-annual.json`, `tt05-indicators.json`; đối chứng `oracle/tt05-indicators.cjs`. |
| `EmbedDataBuilder` | Ô tổng hợp 5 chiều, quét rò rỉ định danh | `fa`, `zn`, `ya` |
| `TierPolicy` | Tab theo tuyến, quyền xuất định danh | `tiers.json` |
| `TierRegistry`, `TierScope`, `InstituteComparison`, `Kvpn` | Cấu hình tuyến và phân công 4 Viện; phạm vi hồ sơ theo tuyến và phạm vi so sánh (tuyến xã so với cả tỉnh), áp vào bộ lọc; bản TỈNH/VIỆN theo tuyến; nhãn tuyến; cách so sánh (toàn tỉnh, khu vực và cả nước, cả nước); dòng so sánh 4 Viện; khối số tham chiếu KVPN, cả nước và ghi chú lệch ngày (đã làm, khớp oracle; phần khóa bộ lọc tỉnh, xã theo tuyến làm cùng giao diện bộ lọc) | `isInTierScope`, `isInTierBenchScope`, `getCompareInfo`, `getTierMeta`, `getTierKey`, `buildInstituteComparisonRows`, `En().kvpn`, `kvpnDateMeta`, `kvpnComposeDateNotes`, `syncAutoRefDate` |

### 8.2. Quy tắc khi chuyển mã

1. **Chuyển nguyên trạng trước, cải tiến sau.** Mỗi hàm C# phải cho kết quả bằng hàm JS tương ứng, kể cả các sai lệch đã biết (Phụ lục B).
2. **Không có trạng thái toàn cục.** Hàm nhận đầu vào tường minh (dữ liệu, `ColumnMap`, ngày chốt, bộ lọc, tuyến) và trả kết quả mới.
3. **Hàm thuần có thể chạy song song.** Engine không dùng đồng hồ hệ thống; "ngày hiện tại" và "ngày xuất tệp" được truyền vào.
4. **Bẫy khác biệt giữa JS và C#** phải có kiểm thử riêng:

| Bẫy | JS | C# cần làm |
|---|---|---|
| Làm tròn | `Math.round(2.5) = 3`, `Math.round(-2.5) = -2` | Viết hàm `JsMath.Round` tái hiện đúng; cấm dùng `Math.Round` mặc định (làm tròn kiểu ngân hàng) |
| Định dạng số | `toLocaleString("vi-VN")`, `toFixed` | Hàm định dạng riêng, không phụ thuộc culture của hệ điều hành |
| Ngày giờ | `new Date(y, m-1, d)` theo giờ địa phương; `toISOString()` theo UTC | Dùng `DateOnly` cho ngày lịch; tái hiện riêng các chỗ HEAD 1.0 chuyển sang UTC (nếu có; LECH-01 không còn ở mã hiện tại) |
| Serial Excel | SheetJS xử lý hệ 1900 (có lỗi năm nhuận 1900) và 1904 | Tái hiện đúng quy tắc của SheetJS |
| So sánh, sắp xếp chuỗi | `localeCompare("vi")` | `CompareInfo` với culture `vi-VN` cố định; kiểm thử thứ tự trên danh sách tỉnh, xã thật |
| Chuẩn hóa Unicode | `normalize("NFD")` | `string.Normalize(NormalizationForm.FormD)`; kiểm tra chữ `đ`, `Đ` |
| Biểu thức chính quy | Cú pháp JS, cờ `i`, `u` | Dùng `RegexOptions.CultureInvariant`; kiểm thử từng biểu thức |
| Số thực | Thứ tự cộng dồn | Giữ cùng thứ tự duyệt; so sánh kết quả số thực với sai số 0 ở bước hiển thị |
| Độ lệch chuẩn | SD mẫu (n − 1) hoặc SD tổng thể (n) | Hai hàm riêng, tên rõ ràng |

### 8.3. Hiệu năng của Engine

- Toàn bộ bước tiền xử lý (gộp trùng, chuẩn hóa, cờ lỗi) chạy một lần sau khi nạp hoặc mở dữ liệu, trên luồng nền.
- Đổi bộ lọc chỉ tính lại tổng hợp. Dùng chỉ mục theo tỉnh, xã, năm để tránh duyệt toàn bộ.
- Khắc phục các điểm nóng đã ghi trong `APP_MAP.md` mục 4.2 (vẽ lại toàn bộ bản đồ, danh sách xã O(K²), xuất HTML gọi tổng hợp cho từng ô) mà không đổi kết quả.

---

## 9. Đọc dữ liệu (Head.Import)

1. Người dùng chọn tệp qua hộp thoại hệ điều hành; giao diện không nhận nội dung tệp.
2. CSV: nhận diện BOM và mã hóa (UTF-8, UTF-16LE, UTF-16BE), giống HEAD 1.0.
3. Excel: đọc sheet `DATA`, không có thì đọc sheet đầu (HIV INFO); đọc theo tên sheet cho HMED; tìm dòng tiêu đề trong 30 dòng đầu cho Sổ A6.
   - Bộ đọc (`SpreadsheetImport`) là bản chép phần đọc của SheetJS 0.18.5 với đúng tùy chọn của HEAD 1.0 (`cellDates`, `sheet_to_json` với `defval: ""`, `raw: false`): XML của xlsx, bảng chuỗi dùng chung, định dạng số SSF, ngày theo múi giờ Việt Nam (kể cả các lần đổi múi trước 1975), bộ đọc DSV cho CSV và bộ đọc ngày của V8 (`JsDateParser`).
   - Đã khớp oracle 100%: 54 tệp xlsx, 35 tệp CSV, khoảng 27.000 chuỗi ngày, 29.000 cặp định dạng SSF, 89.000 cặp định dạng số (`ImportParityTests`).
   - Các quirk của HEAD 1.0 được tái hiện (LECH-14 đến LECH-18); các dạng tệp chưa đọc được ghi ở Phụ lục B.1.
4. Nhận diện cột theo các tên chấp nhận ở `legacy/docs/LINKAGE.md` và hàm `Ti` (`ColumnMap`). Sau đó `CaseIntake` kiểm tra cột Tỉnh, Xã bắt buộc, loại ca phụ, cảnh báo định dạng ngày, gộp trùng 3 bước, tìm nhóm nghi trùng và trùng CCCD khác người; đã khớp oracle 100% trên khoảng 850 bộ tiêu đề, 800 bảng gộp trùng và tệp giả 2.000 dòng (`IntakeParityTests`).
5. Từ chối tệp sai cấu trúc kèm thông báo thiếu sheet hoặc cột cụ thể. Bỏ qua tệp trùng theo băm SHA-256 nội dung.
6. "Ngày xuất tệp" lấy từ thời điểm sửa đổi tệp như HEAD 1.0; không có thì dùng ngày hiện tại.
7. Toàn bộ dòng gốc được lưu vào CSDL trong một transaction. Lỗi giữa chừng thì không lưu gì.
8. Tệp gốc không được chép vào thư mục dữ liệu của ứng dụng.

---

## 10. Lưu trữ và mã hóa (Head.Data, Head.Security)

### 10.1. Thư mục dữ liệu

| Hệ điều hành | Thư mục | Ghi chú |
|---|---|---|
| Windows | `%LOCALAPPDATA%\HEAD` | Không dùng `%APPDATA%` (Roaming) để CSDL không bị đồng bộ theo hồ sơ người dùng |
| macOS | `~/Library/Application Support/HEAD` | |
| Ubuntu | `$XDG_DATA_HOME/head`, mặc định `~/.local/share/head` | Quyền thư mục 700 |

Tệp trong thư mục:

| Tệp | Mã hóa | Nội dung |
|---|---|---|
| `head.db` (và `-wal`, `-shm`) | Có, từng trang | Toàn bộ dữ liệu ứng dụng |
| `keystore.json` | Một phần (phong bì) | Tên người dùng, tham số Argon2id, muối, các phong bì khóa |
| `logs/` | Không | Nhật ký kỹ thuật, không có định danh |
| `backup/` | Có | Bản sao `head.db` trước mỗi lần nâng cấp lược đồ |
| `backup/ban-cu/` | Có | Dữ liệu và tệp chạy của bản cũ, giữ lại khi cập nhật (QĐ-T93) |
| `phien-ban.json` | Không | Phiên bản dùng dữ liệu lần gần nhất, kích thước và giờ sửa `head.db` lúc đóng |

### 10.2. Mã hóa CSDL

- Dùng SQLite3 Multiple Ciphers với lược đồ tương thích SQLCipher 4: AES-256-CBC từng trang 4 KB, HMAC-SHA512 từng trang, IV ngẫu nhiên mỗi lần ghi trang.
- Khóa dữ liệu (DEK) là 256 bit ngẫu nhiên, tạo một lần khi lập CSDL bằng bộ sinh số ngẫu nhiên an toàn của hệ điều hành.
- Mở CSDL bằng khóa thô (`PRAGMA key = "x'…'"`) để bỏ bước sinh khóa nội bộ của SQLCipher.
- Cấu hình: `journal_mode=WAL`, `synchronous=NORMAL`, `temp_store=MEMORY`, `foreign_keys=ON`. Tệp WAL cũng được mã hóa.
- Ghi theo lô trong transaction, dùng câu lệnh chuẩn bị sẵn.

### 10.3. Keystore và mô hình phong bì

```
Mật khẩu ──► Argon2id(muối, m, t, p) ──► KEK (32 byte, chỉ trong bộ nhớ)
                                          │
                                          ▼ XChaCha20-Poly1305
keystore.json: phong bì "password" = { kdf, muối, nonce, DEK đã mã hóa }
               phong bì "recovery" (tùy chọn) = cùng cấu trúc, KEK sinh từ mã khôi phục
                                          │
                                          ▼
                              DEK ──► mở head.db
```

Cấu trúc `keystore.json`:

```json
{
  "version": 1,
  "user": { "name": "…", "createdAt": "2026-12-11T08:00:00Z" },
  "envelopes": [
    {
      "kind": "password",
      "kdf": { "alg": "argon2id", "memoryKiB": 65536, "iterations": 3, "parallelism": 1, "salt": "base64" },
      "aead": { "alg": "xchacha20poly1305", "nonce": "base64" },
      "wrappedKey": "base64"
    }
  ],
  "lockout": { "failedCount": 0, "lockedUntil": null }
}
```

- Tham số Argon2id lưu theo từng phong bì để nâng độ khó về sau mà không phá tương thích. Mức khởi điểm 64 MiB, 3 vòng, 1 luồng; hiệu chỉnh để mất khoảng 0,5–1 giây trên máy văn phòng phổ biến **[Xác minh P0]**.
- Mở phong bì thất bại (thẻ xác thực Poly1305 không khớp) nghĩa là sai mật khẩu. Không lưu bản băm mật khẩu riêng.
- Ghi `keystore.json` theo kiểu ghi tệp tạm rồi đổi tên, để không hỏng tệp khi mất điện.
- Bộ đếm khóa tạm (`lockout`) có thể bị sửa vì tệp không mã hóa. Lớp bảo vệ chính chống dò mật khẩu là chi phí Argon2id; bộ đếm chỉ làm chậm người dùng tại chỗ.

### 10.4. Lược đồ CSDL

| Bảng | Nội dung chính |
|---|---|
| `meta` | Phiên bản lược đồ, phiên bản ứng dụng tạo CSDL |
| `settings` | Khóa và giá trị JSON: tuyến và địa bàn, tham số PHCR, dân số nhập tay, số KVPN và cả nước kèm ngày tham chiếu, thời gian tự khóa, giao diện |
| `datasets` | Mỗi lần nạp: loại nguồn, tên tệp (không lưu đường dẫn), băm SHA-256, ngày xuất tệp, thời điểm nạp, số dòng, `ColumnMap`, trạng thái đang dùng |
| `source_rows` | Dòng gốc: `dataset_id`, `sheet`, `row_no`, giá trị ô dạng JSON |
| `dedup_decisions` | Quyết định gỡ trùng: khóa nhóm băm HMAC, lựa chọn, thời điểm |
| `analysis_runs` | Lịch sử phân tích: bộ dữ liệu, tuyến, bộ lọc, ngày chốt, phiên bản bộ quy tắc, KPI tổng hợp (không định danh) |
| `audit_log` | Sự kiện: tạo tài khoản, đăng nhập, sai mật khẩu, khóa, nạp, xuất (chỉ tên tệp và loại), đặt lại |

- Kết quả trung gian (bản ghi chuẩn hóa, cờ lỗi, tổng hợp) không lưu vào CSDL mà tính lại khi mở. Nhờ vậy, khi bộ quy tắc thay đổi qua bản cập nhật, dữ liệu cũ được phân tích lại theo quy tắc mới mà không cần nạp lại.
- Khóa nhóm trong `dedup_decisions` là HMAC-SHA256 của khóa gộp, dùng khóa con sinh từ DEK. Tệp "Xuất cấu hình" vì vậy không chứa họ tên hay số giấy tờ.
- Từ 15/12/2026 (gỡ gộp trùng, mục 12.11 đợt 2) mỗi dòng là một cặp loại trừ. Khóa là HMAC của `code|bước|mã A|mã B` (Mã bệnh nhân đã chuẩn hóa như `normPatientCode`, mã nhỏ trước), áp lại cho mọi tệp HIV INFO có hai mã đó; khi một dòng thiếu mã hoặc hai dòng cùng mã thì là HMAC của `row|bộ dữ liệu|bước|dòng A|dòng B`, chỉ áp cho bộ dữ liệu đó. Cột `choice` chỉ ghi loại và bước (cặp theo dòng thêm số bộ dữ liệu và hai số dòng), không có mã bệnh nhân.
- Migration đánh số tuần tự, chạy trong transaction, sao lưu `head.db` vào `backup/` trước khi chạy. Phiên bản lược đồ là `PRAGMA user_version`; CSDL có lược đồ mới hơn ứng dụng thì không mở (đã làm ở P1: `HeadDatabase`, migration 1 tạo 7 bảng trên).
- `source_rows.cells` là JSON `{"v":[…],"m":[…]}`: `v` là giá trị ô theo thứ tự cột của `datasets.columns` (null là ô JS null), `m` là chỉ số các cột không có khóa trong đối tượng JS. Đọc lại cho đúng bảng như khi nạp (kiểm thử lưu rồi đọc lại toàn bộ tệp giả của oracle).
- Nạp tệp mới cùng loại nguồn đặt bộ mới làm bộ đang dùng và xóa dòng gốc của bộ cũ trong cùng transaction; bộ cũ chỉ còn thông tin tệp (tên, ngày xuất, số dòng, thời điểm nạp) để hiện ở mục "Lần nạp trước" (theo concept Nguồn dữ liệu đã duyệt 12/12/2026). Gỡ tệp cũng chỉ xóa dòng gốc và thôi dùng (`DatasetStore.Retire`).

#### 10.4.1. Đọc dữ liệu đã lưu ở luồng nền (D01, 2.0.3)

Đến 2.0.2, bước `begin` của `analysis.*`, `hmed.*`, `link.*` đọc và giải mã toàn bộ dòng gốc trên luồng giao diện (`Datasets.Load`, `LoadDocuments`). Với khoảng 233 nghìn hồ sơ, Windows báo "Not Responding" và các lệnh khác, kể cả `session.unlock`, hết thời gian chờ 30 giây (T1). Từ 2.0.3, bước `begin` chỉ đọc thông tin bộ dữ liệu và thiết lập (vài dòng); dòng gốc được đọc trong phần tính ở luồng nền.

`SqliteConnection` không an toàn khi nhiều luồng dùng chung. Có hai cách: mở một kết nối chỉ đọc riêng cho luồng nền, hoặc khóa tuần tự mọi truy cập vào kết nối chung. **HEAD chọn kết nối chỉ đọc riêng**, vì:

- Khóa tuần tự không gỡ được chỗ treo: luồng giao diện vẫn phải chờ khóa khi cần CSDL (bước `begin` của một lệnh khác, `prefs.get`, ghi nhật ký), tức là vẫn chờ hết lần đọc vài giây. Khóa phiên cũng phải chờ lần đọc xong mới đóng được kết nối.
- Ở chế độ WAL, kết nối đọc và kết nối ghi chạy song song, không chặn nhau. Kết nối chính vẫn chỉ dùng trên luồng giao diện; luồng nền không bao giờ chạm vào nó.

Cách làm (`DatabaseReaders`, `DatabaseReader` trong `Head.Data`; `SessionManager.OpenReader`; `SessionScope.Read` trong `Head.App`):

- Kết nối đọc mở bằng cùng khóa (DEK đang giữ trong `SessionManager`, chỉ khi phiên mở), cùng tệp `head.db` đã ở chế độ WAL, đặt `PRAGMA query_only = ON`. Nó mở ngay trước lần đọc và đóng ngay sau đó, không giữ lâu.
- `SessionScope.Read` kiểm tra thẻ phiên (`SessionToken`) trước khi mở và ngay sau khi đóng kết nối. Phiên khóa giữa chừng thì ném `locked`: kết quả bị bỏ, không ghi vào bộ nhớ đệm. Từ lúc mở tới lúc đóng kết nối đọc, luồng nền không gọi tới `SessionManager`, vì khóa phiên giữ khóa của nó trong lúc chờ kết nối đọc đóng.
- Khóa phiên (`HeadDatabase.Dispose`) thu hồi mọi kết nối đọc trước: báo hủy, ngắt câu lệnh đang chạy (`sqlite3_interrupt`), chờ chúng đóng, rồi mới đóng kết nối chính. Vòng đọc kiểm tra lệnh hủy sau mỗi 256 dòng nên dừng gần như ngay. Nhờ vậy kết nối chính là kết nối đóng cuối cùng (SQLite checkpoint và xóa `head.db-wal`), và tệp không còn bị giữ khi đặt lại ứng dụng.
- Lần ghi lớn khi nạp tệp (`EncryptedDatabase.BulkWrite`) đổi chế độ nhật ký WAL sang DELETE, việc này cần dùng riêng tệp. Đo thử: chỉ cần một kết nối khác đang mở, kể cả khi rảnh, là lệnh đổi chế độ chờ đủ 30 giây rồi lỗi "database is locked". Vì vậy `DatasetStore.Save` và `SaveDocuments` gọi `DatabaseReaders.Exclusive()` trước: thu hồi và chờ các kết nối đọc đóng, không cho mở kết nối mới cho đến khi ghi xong. Lần đọc bị thu hồi theo cách này sẽ đọc lại sau khi nạp xong (tối đa 3 lần).
- Dòng gốc được đọc và giải mã theo khối 4.096 dòng, lấy thẳng byte UTF-8 của ô (`DatasetStore.ReadTable`), để không giữ cùng lúc cả bộ JSON lẫn bảng đã giải mã. Giá trị lặp lại trong cùng cột dùng chung một chuỗi (§17.2). Hai cách này giảm RAM đỉnh và giảm thời gian GC dừng mọi luồng, kể cả luồng giao diện.
- Chính sách bảo mật không đổi: bộ nhớ đệm phân tích vẫn bị xóa khi khóa phiên. Việc giữ bộ đệm qua lần tự khóa là quyết định riêng của người dùng, chưa làm.
- `WorkBridge.LoadHmedSources` (đọc HMED trên kết nối chính) chỉ được phép thử gọi, không nằm trên đường phân tích, nên giữ nguyên.

Số đo ở §17.2.

---

## 11. Tài khoản và phiên làm việc

### 11.1. Khởi tạo lần đầu

1. Màn chào giới thiệu ngắn, rồi tạo tài khoản: tên hiển thị, mật khẩu, nhập lại mật khẩu.
2. Quy tắc mật khẩu: tối thiểu 10 ký tự; không bắt buộc ký tự đặc biệt; từ chối mật khẩu nằm trong danh sách mật khẩu phổ biến nhúng sẵn.
3. Tùy chọn tạo mã khôi phục: 24 ký tự Base32 chia nhóm 4, hiển thị một lần, yêu cầu gõ lại 2 nhóm để xác nhận đã lưu.
4. Tạo DEK, tạo CSDL, đóng phong bì, ghi keystore.
5. Chuyển sang chọn tuyến và địa bàn.

### 11.2. Đăng nhập và mở khóa

- Đăng nhập: nhập mật khẩu (tên người dùng hiện sẵn vì mỗi máy một người).
- Sai mật khẩu: sau 5 lần sai liên tiếp, chờ 30 giây; mỗi 5 lần sai tiếp theo, thời gian chờ tăng gấp đôi, tối đa 15 phút.
- Mở bằng mã khôi phục: mở được CSDL rồi bắt buộc đặt mật khẩu mới.
- Lần nhập sai không ghi được vào `audit_log` vì CSDL còn khóa: bộ đếm nằm trong keystore, và số lần sai trước đó được ghi cùng sự kiện đăng nhập thành công kế tiếp (`failedBefore`).

### 11.3. Phiên làm việc

| Sự kiện | Hành động |
|---|---|
| Không thao tác quá thời gian chờ (mặc định 15 phút, cho chọn 5–60 phút) | Khóa phiên |
| Người dùng bấm "Khóa ngay" | Khóa phiên |
| Máy ngủ hoặc khóa màn hình | Khóa phiên (cách nhận biết theo hệ điều hành ở bảng dưới) |
| Đóng cửa sổ | Khóa phiên, đóng CSDL, thoát (trong trình xử lý sự kiện đóng cửa sổ, mục 12.1) |

Nhận biết máy ngủ và khóa màn hình (`SystemLockMonitor`, không dùng gói ngoài):

| Hệ điều hành | Máy ngủ | Khóa màn hình |
|---|---|---|
| Windows | Cửa sổ ẩn nhận `WM_POWERBROADCAST`/`PBT_APMSUSPEND` (trước khi ngủ) | `WTSRegisterSessionNotification`, `WM_WTSSESSION_CHANGE`/`WTS_SESSION_LOCK` |
| macOS | Bước nhảy đồng hồ (khi thức dậy) | Hỏi `CGSessionCopyCurrentDictionary` (khóa `CGSSessionScreenIsLocked`) mỗi 2 giây |
| Ubuntu | `gdbus monitor` logind `PrepareForSleep (true,)` (trước khi ngủ) | `gdbus monitor`: logind `Session.Lock`, `ScreenSaver.ActiveChanged (true,)` (GNOME và freedesktop) |
| Cả ba | Bước nhảy đồng hồ: bộ hẹn giờ 5 giây, khoảng cách giữa hai lần chạy vượt 65 giây thì coi là vừa ngủ dậy | |

- Ngưỡng 65 giây để App Nap của macOS (dồn bộ hẹn giờ của ứng dụng chạy nền) không bị hiểu nhầm là ngủ.
- Không có `gdbus` hoặc thiếu API thì vẫn còn bước nhảy đồng hồ và tự khóa khi không thao tác.
- Đã thử trên Windows bằng thông điệp giả lập gửi tới cửa sổ ẩn. Trên macOS và Ubuntu cần thử trên máy thật (Phụ lục D.5).

Khóa phiên gồm:
1. Giao diện xóa toàn bộ dữ liệu đang hiển thị và chuyển sang màn mở khóa.
2. Engine bỏ tham chiếu tới dữ liệu ca trong bộ nhớ.
3. Đóng mọi kết nối CSDL. Các kết nối đều tắt pooling.
4. Ghi đè DEK và KEK bằng số 0 (`CryptographicOperations.ZeroMemory`).

Giới hạn cần nêu rõ: chuỗi .NET (họ tên, số giấy tờ) không ghi đè được ngay; bộ thu gom rác sẽ thu hồi sau. Vì vậy khuyến nghị người dùng bật mã hóa toàn ổ đĩa (BitLocker, FileVault, LUKS) để che cả tệp hoán đổi bộ nhớ.

### 11.4. Đổi mật khẩu, xuất cấu hình, đặt lại

- **Đổi mật khẩu:** nhập mật khẩu cũ, mật khẩu mới; mở phong bì bằng KEK cũ, đóng lại bằng KEK mới. CSDL không đổi.
- **Tạo lại mã khôi phục:** thay phong bì `recovery`; mã cũ hết hiệu lực.
- **Xuất cấu hình:** tệp JSON gồm tuyến, địa bàn, tham số PHCR, số nhập tay. Quyết định gỡ trùng chỉ được xuất khi người dùng đặt mật khẩu riêng cho tệp; phần này được mã hóa bằng khóa sinh từ mật khẩu đó.
- **Nhập cấu hình:** áp các giá trị trên sau khi xác nhận.
- **Đặt lại ứng dụng:** dành cho trường hợp quên mật khẩu. Yêu cầu gõ cụm xác nhận, sau đó xóa `head.db`, tệp WAL, `backup/`, `keystore.json`, rồi quay về khởi tạo lần đầu. Không xóa nhật ký kỹ thuật.

Phần lõi đã làm ở P1 (`Head.Session.SessionManager`, chưa có giao diện): tạo tài khoản, mở khóa bằng mật khẩu hoặc mã khôi phục kèm thời gian chờ, khóa phiên (4 bước ở mục 11.3, thêm khóa con gỡ trùng), tự khóa, đổi mật khẩu, tạo lại và bỏ mã khôi phục, đặt lại với cụm xác nhận "XÓA TOÀN BỘ DỮ LIỆU". Khi tạo tài khoản mà còn `head.db` sót lại không có keystore (không mở được nữa), tệp cũ bị xóa. Xuất và nhập cấu hình làm cùng giao diện cài đặt.

---

## 12. Giao diện

### 12.1. Vỏ webview và cầu nối

- Tài nguyên giao diện được nhúng trong tệp chạy (tài nguyên nhúng `web/…`) và phục vụ từ bộ nhớ, không mở cổng mạng cục bộ. Nguồn gốc của giao diện: `http://head.localhost/` trên Windows, `app://head/` trên macOS và Ubuntu. WebView2 không điều hướng tới scheme tự đặt, nên trên Windows HEAD chặn mọi yêu cầu `http://` và chỉ trả lời máy chủ `head.localhost` (đã xác minh ở P0, Phụ lục D).
- Chính sách bảo mật nội dung (CSP), đặt trong `index.html`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`.
- Chặn mọi điều hướng ra ngoài nguồn gốc của giao diện. Chặn mọi yêu cầu mạng trong webview và ghi vào `audit_log`. Các lớp chặn:
  1. CSP: chặn tải tài nguyên (fetch, ảnh, script, khung, biểu mẫu) trên cả ba hệ điều hành.
  2. `offline-guard.js`, nạp trước mọi mã khác: chặn điều hướng cả trang qua Navigation API (có trên cả WebView2, WKWebView và WebKitGTK, đã xác minh), chặn bấm liên kết ra ngoài (kể cả `target=_blank`) và `window.open`; mỗi lần chặn gửi về C# để ghi nhật ký.
  3. Chỉ trên Windows: cờ Chromium của WebView2 (proxy `127.0.0.1:9`, phân giải tên miền về NOTFOUND, như `offline-lock.js` của HEAD 1.0). Photino không cho đặt proxy hay chặn điều hướng từ C# trên macOS và Ubuntu.
- Thư mục dữ liệu webview là một thư mục ngẫu nhiên trong `<thư mục dữ liệu>/webview-tmp/`, tạo mới mỗi lần chạy và xóa khi thoát; thư mục còn sót do lần chạy trước bị dừng đột ngột được xóa khi khởi động. Theo từng hệ điều hành:
  - Windows: WebView2 ghi mọi dữ liệu vào thư mục này, nên cache, `localStorage`, `IndexedDB` không sống qua phiên.
  - Ubuntu: HEAD trỏ `XDG_DATA_HOME` và `XDG_CACHE_HOME` của tiến trình (bằng `setenv`, trước khi GTK khởi động) vào thư mục này; WebKitGTK không giữ gì qua phiên.
  - macOS: WKWebView ghi vào kho mặc định của ứng dụng và Photino không cho đổi chỗ; dữ liệu trang còn trên đĩa giữa các phiên. `offline-guard.js` xóa `localStorage`, `sessionStorage`, IndexedDB, Cache Storage ngay khi trang khởi động.
  - Giao diện không dùng các kho lưu trữ này; dữ liệu ca chỉ đi qua cầu nối.
- Trên macOS, Photino kết thúc tiến trình khi đóng cửa sổ: mã sau `WaitForClose()` không chạy và mã thoát luôn là 0. Mọi việc khi đóng (khóa phiên, xóa khóa khỏi bộ nhớ, đóng CSDL, xóa thư mục tạm) phải làm trong trình xử lý sự kiện đóng cửa sổ, không đặt sau `WaitForClose()`.
- Tắt DevTools ở bản phát hành.
- Mỗi thư mục dữ liệu chỉ một HEAD chạy (`SingleInstance`, dựng 15/12/2026). Hai tiến trình cùng mở `head.db` thì phiên, tự khóa và việc ghi giẫm lên nhau.
  - Khóa: tệp `head.lock` trong thư mục dữ liệu, mở độc quyền (`FileShare.None`; trên macOS và Ubuntu .NET dùng `flock`). Hệ điều hành nhả khóa khi tiến trình thoát, kể cả khi bị tắt ngang, nên không có khóa sót lại. Khóa theo thư mục dữ liệu chứ không theo tệp chạy: hai bản HEAD đặt ở hai chỗ vẫn dùng chung dữ liệu nên cũng bị chặn; `--data-dir` khác thì chạy song song được (kiểm thử, CI).
  - Mở lần thứ hai: bản mới gửi "show" qua kênh nội bộ (named pipe trên Windows, Unix socket trên macOS và Ubuntu; tên là mã băm của đường dẫn thư mục dữ liệu; chỉ người dùng hiện tại kết nối được), rồi thoát với mã 0. Bản đang chạy bỏ thu nhỏ và đưa cửa sổ lên trước (Windows: `AllowSetForegroundWindow` ở bản mới, `SetForegroundWindow` ở bản đang chạy; macOS, Ubuntu: tạm đặt cửa sổ trên cùng). Không kết nối được trong 3 giây (bản kia đang khởi động hoặc bị treo) thì bản mới chỉ ghi một dòng vào stderr và thoát.
  - Khởi động lại để cập nhật hoặc quay về bản cũ (mục 15.1): bản cũ nhả khóa ngay trước khi chạy bản mới (phiên đã khóa, CSDL đã đóng) và chạy bản mới kèm `--restarted`; bản mới chờ khóa tối đa 15 giây thay vì coi mình là bản thứ hai.
  - Đã thử thật trên Windows: mở hai lần thì bản sau thoát sau khoảng 0,35 giây và cửa sổ đang thu nhỏ của bản đầu hiện lên; cập nhật từ tệp `.headupdate` vẫn khởi động lại đúng. Chưa thử trên macOS và Ubuntu.

**Giao thức cầu nối:** tin nhắn JSON qua `window.external.sendMessage` và `receiveMessage` của Photino.

- Phương thức phiên (đã có ở P1): `session.status`, `session.create`, `session.unlock`, `session.unlockRecovery`, `session.setNewPassword`, `session.changePassword`, `session.regenerateRecovery`, `session.removeRecovery`, `session.setIdleMinutes`, `session.touch`, `session.lock`, `session.reset`. Lỗi trả về `{id, error: {code, message}}` với mã như `password.tooshort`, `password.wrong`, `reset.phrase`, `locked`.
- Sự kiện `{event: "session.locked", reason}` khi phiên bị khóa (thao tác, không thao tác, máy ngủ, khóa màn hình).
- Yêu cầu mạng hoặc điều hướng bị chặn được ghi vào `audit_log` (`network.blocked`, chỉ scheme và máy chủ) khi phiên đang mở.

```json
{ "id": 42, "method": "dashboard.get", "params": { "filters": { … }, "period": { … } } }
{ "id": 42, "result": { "kpi": { … }, "charts": [ … ] } }
{ "id": 43, "method": "quality.listRecords", "params": { "item": "flag3", "page": 1, "pageSize": 200 } }
{ "event": "session.locked" }
```

- Mỗi phương thức có kiểu tham số và kết quả khai báo bằng C#; kiểu TypeScript được sinh tự động từ C# khi build, để hai phía không lệch nhau.
- Chỉ gửi số tổng hợp và đặc tả biểu đồ cho màn hình tổng quan. Danh sách có định danh chỉ gửi theo trang, khi người dùng mở, và chỉ khi tuyến cho phép.
- Giao diện không giữ dữ liệu ca sau khi đóng danh sách.

### 12.2. Dùng lại thiết kế PulseCheck

| Thành phần | Cách dùng lại |
|---|---|
| Token màu sáng, tối (`--color-brand`, `--color-ink #3a4a5c`, `--color-muted`, `--color-canvas`, `--color-surface`, `--color-rail`, `--color-hud`, các cặp `ok`, `warn`, `alarm`, `stop` kèm `-wash`) | Chép nguyên khối token vào `web/ui`; giữ quy tắc dùng `surface`, `rail`, `hud`, không dùng `bg-white` |
| Phông Quicksand với độ đậm tăng một bậc (400, 500, 600, 700) | **Nhúng tệp phông vào ứng dụng** (giấy phép SIL OFL), không tải từ Google Fonts vì HEAD chạy ngoại tuyến |
| Thang chữ 9 bậc, không chữ in hoa giãn cách | Giữ nguyên. Thay các tiêu đề tab in hoa của HEAD 1.0 bằng chữ thường |
| `HealthRing`, `StatusDot`, `StatStrip`, `PulseBar`, `PulseLine`, `TrendChart` | Dùng lại cho KPI, tỷ lệ, xếp hạng, xu hướng |
| `DataTable` (TanStack, tự co cột, không cuộn ngang), `ListItem`, `KeyValueList` | Dùng cho mọi bảng và danh sách |
| `Segmented`, `Tooltip`, `TabStrip`, `Dialog`, `Menu`, `SelectBox`, `Switch`, `Toast` | Dùng lại nguyên |
| Chế độ Sáng, Tối, Tự động | Giữ nguyên cơ chế `data-theme` |

Cách chia sẻ: trước mắt chép các component vào `web/ui` kèm ghi chú nguồn. Khi cả hai sản phẩm ổn định, tách thành gói dùng chung. Tên "PulseCheck" và biểu tượng của PulseCheck không xuất hiện trong HEAD; HEAD giữ tên, logo và `branding.json` riêng.

### 12.3. Biểu đồ và bản đồ

- Engine trả `ChartSpec` (loại biểu đồ, nhãn, chuỗi số, trục, chú giải). Một đặc tả dùng cho cả màn hình và tệp xuất.
- Web vẽ bằng component SVG tự viết, đủ các loại HEAD 1.0 đang dùng: cột, cột ngang, tháp tuổi, cột chồng 100%, miền chồng 100%, kết hợp hai trục, treemap.
- Bản đồ: Engine chiếu tọa độ và trả đường SVG theo xã (lưu đệm theo tỉnh); web chỉ đổi màu khi đổi chỉ số hoặc bộ lọc, không dựng lại toàn bộ.
- Trong tệp Office, biểu đồ là biểu đồ gốc của Excel và PowerPoint (sửa được), sinh từ cùng `ChartSpec`. Bản đồ là ảnh PNG raster từ SVG bằng Svg.Skia.

### 12.4. Danh sách màn hình

| Màn hình | Nội dung | Tuyến |
|---|---|---|
| Khởi tạo lần đầu | Tạo tài khoản, mã khôi phục tùy chọn | Mọi tuyến |
| Đăng nhập, mở khóa | Mật khẩu, mở bằng mã khôi phục, đặt lại ứng dụng | Mọi tuyến |
| Chọn tuyến và địa bàn | Thay màn chào hiện tại: thẻ 4 tuyến, chọn tỉnh, xã hoặc Viện, bản đồ minh họa | Mọi tuyến |
| Nguồn dữ liệu | Danh sách bộ dữ liệu đã nạp theo nguồn (ngày xuất, số dòng, cảnh báo), nạp mới, thay, gỡ | Mọi tuyến |
| Tình hình dịch | KPI, Phễu dữ liệu, Thẻ dân số (nhập tay được), so sánh Cả nước, Khu vực, Tỉnh, 20 biểu đồ (nhãn số liệu chống chồng, xuất Excel từng biểu đồ), bản đồ theo xã và cảnh báo dịch PHCR | Mọi tuyến |
| Chất lượng dữ liệu | Thiếu thông tin, CCCD, XNNM, 15 cờ lỗi, bảng so sánh khu vực và cả nước, bản đồ chất lượng, danh sách hồ sơ, gộp trùng | Mọi tuyến; danh sách định danh ở XA, TINH, TW (theo `LECH-22`, chặn VIEN) |
| Vấn đề | Cảnh báo Đỏ/Vàng, PHCR theo xã/tỉnh, tham số PHCR | Mọi tuyến |
| Báo cáo | 19 bảng, Phụ lục 4 TT07 (Word và Excel, 6 tùy chọn công thức Đ1–Đ6 theo quý/năm), xuất Excel, Word NĐ30, PowerPoint, HTML nhúng, biên bản V29 | Theo `tiers.json` |
| TT05 | Báo cáo Thông tư 05 | TINH, VIEN, TW |
| Ghép nối | HIV INFO và HMED, khớp nhiều, đối soát | XA, TINH, TW (từ 2.0.3, `LECH-33`) |
| Tử vong A6 | Đối soát Sổ A6 | XA |
| Phân tích HMED | Điều trị ARV từ các tệp HMED (§12.14); HEAD 1.0 không phân biệt đầy đủ, tổng hợp | Mọi tuyến |
| Cài đặt | Giao diện, thời gian tự khóa, nhật ký xuất dữ liệu định danh, đổi mật khẩu, mã khôi phục, kiểm tra cập nhật, thông tin ứng dụng và bản quyền | Mọi tuyến |
| Giới thiệu, trợ giúp | Phiên bản, bản quyền (đã hiện ở Chọn tuyến và Cài đặt), nội dung trợ giúp từ `help.js` và `tips.js` | Mọi tuyến |

Bố cục: thanh điều hướng dọc (`rail`) bên trái nhóm các tab theo tuyến; vùng nội dung bên phải; thanh bộ lọc dùng chung ở đầu vùng nội dung. Kích thước cửa sổ tối thiểu 1100 × 700 như HEAD 1.0.

### 12.5. Quy trình thiết kế màn hình

1. Concept (mockup và nhận xét ngắn) cho ba màn hình đại diện: Chọn tuyến, Tình hình dịch, Chất lượng dữ liệu.
2. Người dùng duyệt, rồi mới dựng.
3. Các màn hình còn lại theo cùng quy trình, mỗi lần một nhóm.
4. Lời văn trên giao diện: tiếng Việt trang trọng, ngắn; không có câu giới thiệu đầu trang; thuật ngữ giải thích bằng chú thích ở tiêu đề cột, tối đa một câu; nút hành động bắt đầu bằng "Chọn" khi phù hợp.

### 12.6. Concept đã duyệt (12/12/2026)

Canvas thiết kế (số liệu minh họa của "Tỉnh An Hòa" giả): bản lưu trong `docs/concept/`, chỉ có trên máy, không đưa lên repo (15 tệp `.dc.html` và `canvas.json`, lưu 13/12/2026; bản trên Claude đã xóa)

| Nhóm | Màn hình | Trạng thái |
|---|---|---|
| Tài khoản, phiên | Khởi tạo lần đầu, Mở khóa (kèm mã khôi phục, đặt lại ứng dụng), Chọn tuyến và địa bàn | Đã duyệt 12/12/2026 |
| Phân tích đại diện | Tình hình dịch, Chất lượng dữ liệu | Đã duyệt 12/12/2026 |
| Các màn còn lại | Vấn đề, Báo cáo, Nguồn dữ liệu, Cài đặt | Đã duyệt 12/12/2026 |
| Đối chiếu, TT05 | TT05, Ghép nối HMED, Tử vong A6 (vẽ ở tuyến xã), Phân tích HMED, khung trượt danh sách hồ sơ | Đã duyệt 12/12/2026 |
| Trợ giúp | Hướng dẫn sử dụng (khung bên phải, mở từ nút Góp ý hoặc F1) | Dựng ở 2.0.3 (D14, §12.19), theo khung các màn trên |

Quyết định đi kèm:

- Giao diện dùng token màu, phông Quicksand và kiểu hiển thị của PulseCheck (dải chỉ số, vòng tỷ lệ, thanh xếp hạng mảnh), có giao diện sáng, tối và tự động. Không hiện tên hay biểu tượng PulseCheck.
- Thanh điều hướng bên trái chia nhóm: Theo dõi (Tình hình dịch, Chất lượng dữ liệu, Vấn đề), Báo cáo (Báo cáo, TT05), Đối chiếu (Ghép nối, Phân tích HMED, Tử vong A6), Máy này (Nguồn dữ liệu, Cài đặt). Tab hiện theo `TierPolicy`.
- Bộ lọc dùng chung dạng viên lọc, áp dụng ngay khi chọn; bỏ nút "Áp dụng lọc" của HEAD 1.0. Viên đã khác mặc định được tô màu.
- Màn Chọn tuyến cho phép nạp nhiều nguồn. G10a (LECH-44) thay điều kiện cần HIV INFO. Chỉ cần chọn đủ tuyến và địa bàn để vào khung chính.
- Bấm một mục chất lượng hoặc cảnh báo mở danh sách hồ sơ ở khung trượt bên phải ở tuyến có quyền xem định danh (XA, TINH, và TW theo `LECH-22`).
- Cờ lỗi logic không có hồ sơ được gấp lại sau nút "Hiện … cờ không có hồ sơ".
- Biên bản V29 chưa có trên màn Báo cáo cho đến khi trả lời CH-04.
- Màn TT05 có phần "Kiểm tra, đối chiếu": X-01 so số đang điều trị ARV cuối kỳ ở Bảng 4 (cột 65) với HMED tại ngày 14 tháng cuối quý, theo cơ sở của đợt điều trị tại ngày đó. Tính trạng thái “Đang điều trị” hoặc “Chuyển đến” theo `LinkCheck.IsManaged`. Báo quý thiếu số và để trống tỷ lệ. Đối chiếu với kết quả sau ghép HIV INFO và HMED thuộc C-02 ở đợt sau.
- G07b–G07d đã triển khai, chờ nghiệm thu. [Thiết kế chi tiết](ke-hoach/2.1.0/DOI_CHIEU_NGUON.md). `tt05.sources` trả số tổng hợp cho tệp đã chọn. `tt05.sourceFacilities` và `tt05.setSourceFacilities` xem và lưu ghép cơ sở. `tt05.sourceCases` chỉ lấy mã theo một ô. `tt05.exportSourceCases` yêu cầu xác nhận, tách khỏi `tt05.exportCheck`. Không tự thay tệp tỉnh bằng tệp liệt kê. Theo quyết định của chủ dự án, riêng trong TT05, tuyến Viện được xem và xuất mã từ HMED và HIV INFO đã nạp như tuyến Tỉnh. Không thay đổi `allowIdentifiedExports` ở các màn khác.
- G11 đã nghiệm thu. [Báo cáo](ke-hoach/2.1.0/G11_BAO_CAO.md). `tt05.view` trả thẻ số, biểu đồ, bảng, khối 95-95-95 theo năm, kỳ, địa bàn. `tt05.compare` xếp đơn vị theo một chỉ số. `tt05.annual` nêu tình trạng tệp báo cáo năm. `tt05.exportChart` xuất một biểu đồ ra Excel. Phần dựng ở `Tt05Dashboard`, giao diện chỉ trình bày. Báo cáo năm là nguồn riêng `tt05year`.
- Màn Ghép nối mở đầu bằng "Việc cần làm ưu tiên" (đối soát tử vong, khớp nhiều, lệch trạng thái, CCCD OPC, chưa ghép được); tầng 2–5 hiện màu cảnh báo vì là nghi trùng.
- Khung trượt danh sách hồ sơ: tìm theo mã hoặc họ tên, chép mã hồ sơ, xuất danh sách có định danh kèm lời nhắc; bấm một dòng hiện chi tiết và các mục chất lượng khác của hồ sơ đó.

### 12.7. Giao diện đã dựng (P2, bước 1, 12/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Thành phần dùng chung | `web/app/src/ui/controls.tsx`, `ui/icons.tsx` | Button, Field (ô mật khẩu có nút hiện/ẩn), Switch, Segmented, Card, Dialog, Avatar; biểu tượng HEAD và biểu tượng điều hướng. Token `--radius-card` 18px, `--radius-sheet` 24px; lớp `press`, `fade-in` (tắt khi giảm chuyển động) |
| Icon ứng dụng (duyệt 15/12/2026) | `tools/icon/make_icons.py`, `src/Head.App/Assets/`, `Program.AppIcon` | Ô bo góc nền xanh CDC (#005eaa), đường nhịp đập trắng của biểu tượng HEAD. Script Python (Pillow) vẽ từng cỡ riêng: cỡ 16–48 px lề hẹp hơn, nét dày hơn và canh vào lưới điểm ảnh. `head.ico` (9 cỡ, 16–256 px) gắn vào `HEAD.exe` (`ApplicationIcon`) và cửa sổ Windows; `head.png` (256 px) cho cửa sổ Ubuntu; `head.icns` (lề theo lưới icon của macOS) dành cho gói ứng dụng ở giai đoạn P5; `head-1024.png` cho trình cài và tài liệu. Kiểm thử `AppIconTests` |
| Thanh tiêu đề (duyệt 15/12/2026, phương án A của `docs/concept/ThanhTieuDe.html`) | `src/Head.App/WindowFrame.cs`, `shell/TitleBar.tsx`, `shell/AccountMenu.tsx`, `ui/Tooltip.tsx` | Thanh cao 44 px liền màu với bên dưới: đoạn trái màu và bề rộng của thanh điều hướng (nút thu gọn Ctrl+B, biểu tượng và tên HEAD), đoạn phải màu nền trang (vị trí màn đang xem, thẻ tuyến bấm để đổi tuyến, thẻ ngày dữ liệu đang dùng bấm để mở Nguồn dữ liệu hoặc thẻ việc đang chạy, nút Khóa ngay Ctrl+L, menu tài khoản: chế độ màu, Đổi mật khẩu, Mã khôi phục, Cài đặt, Khóa ngay). HEAD không có đăng xuất: khóa phiên thay cho đăng xuất. Thanh điều hướng thu gọn còn 72 px (chỉ biểu tượng, chú thích khi rê chuột), nhớ ở prefs `ui.rail`; nội dung cuộn riêng dưới thanh. Windows: C# gộp thanh tiêu đề của hệ thống vào trang (xử lý WM_NCCALCSIZE), giữ viền đổi cỡ, bóng, Snap khi kéo lên mép màn hình; kéo và đổi cỡ mép trên bằng WM_NCLBUTTONDOWN; lệnh `window.state|minimize|toggleMaximize|close|drag|resize`, sự kiện `window.state`; bảng Snap khi rê chuột lên nút phóng to của Windows 11 không có. Các màn tài khoản, Chọn tuyến dùng thanh trong suốt chỉ có chỗ kéo và nút cửa sổ. macOS, Ubuntu giữ thanh tiêu đề của hệ điều hành (`host.info.frame = native`), thanh của HEAD không có nút cửa sổ. |
| Màn tài khoản (duyệt 15/12/2026, `docs/concept/DangNhap.html`, theo phong cách màn đăng nhập của loop) | `screens/auth/AuthLayout.tsx`, `AuthArtwork.tsx`, `Unlock.tsx`, `Setup.tsx`; `Field tone="auth"` | Khởi tạo, Mở khóa (cùng một màn cho lúc mở ứng dụng và khi phiên đã khóa, chỉ khác dòng phụ), Quên mật khẩu, Mã khôi phục, Đặt lại ứng dụng, Đặt mật khẩu mới. Cửa sổ từ 768 px: nửa trái là sản phẩm (biểu tượng trong ô, tên, dòng lớn "Giám sát dịch HIV" dưới vạch mảnh, hình nền vẽ từ biểu tượng HEAD: khung bo góc đồng tâm, đường nhịp đập, ánh sáng, viền tối), đứng yên cao bằng cửa sổ; nửa phải một thẻ lấn 88 px sang nửa trái, đầu thẻ có vạch mảnh, tiêu đề 27 px, ô nền màu trang cao 44 px, nút có vạch chạy khi chờ, lỗi treo dưới thẻ để nút không bị dời; góc dưới phải chip "Dữ liệu trên máy được mã hóa". Ba điều cần biết của màn Khởi tạo (mỗi máy một tài khoản, dữ liệu mã hóa bằng khóa sinh từ mật khẩu, quên mật khẩu mà không có mã khôi phục thì nạp lại) không in sẵn trên màn: nút dấu hỏi cuối dòng bước mở popover (đổi 15/12/2026 theo ý người dùng). Hẹp hơn 768 px: dải xanh ở trên, thẻ lấn lên dải 28 px, lỗi nằm trong thẻ, nút cửa sổ màu chữ trên nền xanh. Trang cao theo cửa sổ (dvh), thẻ cao hơn cửa sổ thì cột thẻ cuộn mà đầu thẻ không bị cắt; cửa sổ thấp (dưới 760 px) thu gọn khoảng cách của nửa trái. |
| Thanh cuộn (15/12/2026) | `web/app/src/index.css` (`--scroll-thumb*`, `::-webkit-scrollbar`) | Một kiểu cho mọi vùng cuộn: mảnh, bo tròn, không mũi tên, rãnh trong suốt; ngón cuộn màu chữ pha trong suốt (24%), trỏ chuột vào thì to hơn và đậm hơn (42%), đang kéo 56%; trên nền xanh của thanh điều hướng (`bg-rail`) dùng màu chữ trên nền xanh. Sáng và tối tự theo màu chữ. Dùng `::-webkit-scrollbar` (WebView2, WKWebView, WebKitGTK đều hiểu); không đặt `scrollbar-color` cho Chromium vì có nó thì Chromium bỏ qua `::-webkit-scrollbar`. |
| Bản đồ theo xã (duyệt 15/12/2026, `docs/concept/BanDoToanQuoc.html`; khác HEAD 1.0) | `Geo/MapLayout.cs` (`CreateView`, `MapInset`, `MapLabel`), `analysis.mapShapes` (`insets`, `labels`), `work/communeMap.ts` (`mapStrokes`), `ui/CommuneMap.tsx`, `work/mapPicture.ts` | Bản đồ toàn quốc trước đây mờ vì 3.321 xã đều có viền trắng 0,6 phủ gần hết màu tô. Nay mỗi tỉnh vẽ nét ranh (màu `--color-map-border`) rồi tô màu xã (nét cùng màu tô lấp khe), nên ranh tỉnh và đường bờ hiện ra mà không cần thêm dữ liệu; lưới xã mảnh, nhạt khi trên 600 xã, rõ như cũ khi ít xã; đặc khu (đảo) có nét cùng màu dày hơn để không biến mất. Đảo xa (Trường Sa, Hoàng Sa, Côn Đảo) chỉ vào khung riêng 160 × 140 khi giữ nó làm tỷ lệ còn dưới 3/4 (Khánh Hòa, Đà Nẵng, TP. Hồ Chí Minh); khung đặt ở góc không có đất liền, thiếu góc thì thu hẹp đất liền chừa cột phải; toàn quốc vẽ mọi đảo đúng chỗ. Hoàng Sa, Trường Sa vẽ đúng chỗ có tên "Quần đảo Hoàng Sa (Đà Nẵng)", "Quần đảo Trường Sa (Khánh Hòa)", có cả hai thì thêm "Biển Đông" (`--color-map-label`). Ảnh bản đồ khi xuất (Excel biểu đồ, trình chiếu, HMED) vẽ cùng cách, nét dày gấp 2,5. Báo cáo HTML nhúng (15/12/2026) cũng vẽ như vậy: `EmbedData` lấy đường, khung bao từ `CreateView` (cùng thứ tự xã) và thêm `insets`, `labels`; `EmbedPage` vá đúng hai chỗ vẽ, tô bản đồ trong mã chạy và một luật kiểu của HEAD 1.0 (chỗ vá thiếu thì báo lỗi). Phép thử so khớp HEAD 1.0 dùng `head10Map: true` và bản nguyên văn `Head10RuntimeScript`, `Head10StyleSheet`. |
| Chỉ báo khi mở dữ liệu (duyệt 15/12/2026, `docs/concept/DangTai.html`, phương án A) | `ui/LoadingView.tsx`, `work/loadProgress.ts`, `work/useLoadProgress.ts`, `shell/AppShell.tsx`; C#: `Progress` của `AnalysisBridge`, `HmedBridge`, `LinkBridge`, `IntakeOptions.Progress`, `BridgeHost.NotifyProgress` | Lần mở đầu (Tình hình dịch và các màn phân tích, Phân tích HMED, Ghép nối, Tử vong A6): thanh điều hướng, thanh tiêu đề hiện ngay; vùng chính là khung xương của màn sắp mở có vệt sáng lướt, trên đó là thẻ tiến độ (tên tệp, số dòng; các bước có dấu tích và thời gian; thanh tiến độ; "Đã chạy … giây", "Lần trước khoảng … giây"); chip trên thanh tiêu đề "Đang mở dữ liệu" có vòng tiến độ. C# báo bước thật qua sự kiện `load.progress { job, stage }` (chỉ tên việc, tên bước), chỉ khi thật sự nạp: `hivinfo` `dedup`, `check` (gộp trùng xong, `CaseIntake` báo), `compute`; `hmed` `merge`, `compute`; `link` (chỉ `link.run`) `hiv`, `hmed`, `link`. Bước giải mã chạy trên luồng giao diện của C# nên không có sự kiện, giao diện tính từ lúc gửi yêu cầu. Thanh tiến độ đi theo trọng số bước (số đo Phụ lục D.6), trong bước nhích theo số giây của lần mở trước (prefs `ui.loadSeconds.<việc>`, số nguyên 1–900, chỉ nhớ khi có kết quả), chưa có thì nhích chậm dần, không tới hết bước khi chưa có sự kiện. Dưới 0,3 giây không hiện gì; xong thì cả màn hiện dần. Lỗi: thẻ "Dừng ở bước …" với Thử lại, Mở Nguồn dữ liệu; đang thử lại là đang mở. Giảm chuyển động: không có hiệu ứng chạy. Cùng đợt: prefs `ui.rail` (thu gọn thanh điều hướng) trước đây giao diện ghi nhưng C# chưa cho phép nên không được nhớ, nay đã thêm. Máy chủ giả mô phỏng các bước (`?loadms=<hệ số>`, `?load=fail`) |
| Đủ biểu đồ Tình hình dịch (duyệt 15/12/2026, `docs/concept/TinhHinhDichDayDu.html`) | `screens/analysis/Epidemic.tsx`, `screens/analysis/CompareCard.tsx`, `ui/trendCharts.tsx`, `work/kvpn.ts`; C#: `AnalysisBridge.Kvpn.cs` (`ScreenChartsJson`, `CompareJson`, `analysis.kvpnSet`) | Màn có đủ 20 biểu đồ của tab Tình hình dịch HEAD 1.0 và biểu đồ theo tháng. `analysis.run` gửi thêm `epi.charts` (đặc tả của `EpiCharts.Epidemic` cho 14 biểu đồ, bỏ màu, tiêu đề theo tuyến; cùng số với tệp xuất), `epi.compare` (khối so sánh) và `epi.provinces` (tuyến Viện, trung ương). Bố cục: thẻ ca mới và tử vong có nút "Theo năm \| Theo tháng" và đường tỷ lệ tử vong/ca mới (%) theo trục phải; mục Tình hình chung: so với khu vực và cả nước (trừ tuyến xã, đã có thẻ So với toàn tỉnh), phân bố theo khu vực tỉnh cũ (Viện, trung ương: theo tỉnh, 10 dòng và "Xem tất cả"), hai năm cuối kỳ (có % thay đổi khi so được), xu hướng ca mới theo nhóm đối tượng; mục Ca mới phát hiện có nút "Trong kỳ \| Theo năm" (theo năm: tỷ trọng giới, nhóm tuổi, đường lây, nhóm đối tượng từng năm) và xu hướng tại các xã trọng điểm (quá 8 địa bàn thì thành danh sách có cột nhỏ theo năm); Người nhiễm còn sống: tháp tuổi, nhóm đối tượng, dân tộc (5 nhóm, "Xem 12 nhóm" như HEAD 1.0); Tử vong: nhóm tuổi theo năm, nhóm đối tượng, nguyên nhân tử vong (tệp không có cột thì ghi rõ). Tuyến Viện, trung ương xếp hạng theo tỉnh. Số khu vực, cả nước: HEAD 1.0 giữ trong ô nhập đến khi đổi cách so sánh và điền sẵn số KVPN cho tỉnh thuộc Viện Pasteur TP.HCM; HEAD 2.0 lưu số người dùng nhập theo cách so sánh của tuyến (cài đặt `kvpn.<khóa so sánh>`, ví dụ `kvpn.TINH:IPHCM`), không điền sẵn số; số nguyên 0–99.999.999, ngày yyyy-mm-dd hoặc trống (trống: ngày tính như HEAD 1.0); tuyến xã không nhập. Số đã lưu dùng cho màn hình và mọi tệp xuất (sổ báo cáo, biểu đồ Excel, trình chiếu, NĐ30, trang nhúng). Đo trên tệp giả 69.146 dòng: phần đặc tả biểu đồ không làm `analysis.run` chậm thêm đo được (tuyến tỉnh khoảng 0,15–0,3 giây, trung ương 0,55–1,1 giây, như trước) |
| Khởi tạo lần đầu | `screens/auth/Setup.tsx` | Gọi `session.create`; điều kiện mật khẩu hiện ngay khi gõ; mã khôi phục hiện một lần, xác nhận bằng nhóm 2 và 5. Không có nút "Chép mã" vì webview tắt quyền ghi clipboard |
| Mở khóa | `screens/auth/Unlock.tsx` | Dòng "Phiên đã khóa lúc … vì …" từ `lastLockReason`, `lastLockedAt`; báo số lần còn thử; đếm lùi khi phải chờ; mã khôi phục; đặt lại ứng dụng; đặt mật khẩu mới sau khi mở bằng mã khôi phục |
| Khung chính | `shell/AppShell.tsx` | Thanh điều hướng theo nhóm, mục theo tuyến (`navFor`); chưa chọn tuyến thì ẩn TT05, Ghép nối, Tử vong A6; nút Khóa ngay. Các màn phân tích hiện trạng thái trống đến khi dựng |
| Cài đặt | `shell/Settings.tsx` | Chế độ màu (lưu `prefs` `ui.theme`), tự khóa 5–60 phút, đổi mật khẩu, tạo hoặc bỏ mã khôi phục, phiên bản, đặt lại ứng dụng |
| Trạng thái phiên | `session/session.ts`, `session/useSession.ts` | Nghe sự kiện `session.locked` (dựng lại màn từ đầu), báo `session.touch` tối đa 20 giây một lần khi người dùng thao tác |

Thay đổi phía C#: `SessionManager.LastLockReason`, `LastLockedAt`; cầu nối `prefs.get`, `prefs.set` (chỉ khóa `ui.theme`); sự kiện `session.locked` gửi đúng khuôn `{ event, payload }`; `host.info` có `selfCheck` (bật khi chạy với `--report`), để màn tự kiểm tra P0 chỉ chạy trong shell-smoke.

Phát triển giao diện: `npm run dev` trong `web/app` dùng máy chủ giả trong bộ nhớ (`src/dev/mockHost.ts`, không vào bản dựng) thay cho C#; thêm `?state=locked` hoặc `?state=unlocked` để bắt đầu ở trạng thái đó; Ctrl+Shift+L giả lập máy ngủ. Khi chạy dev, CSP được bỏ vì chặn mã nạp nóng của Vite; bản dựng giữ nguyên CSP.

### 12.8. Chọn tuyến và nguồn dữ liệu (P2, bước 2, 12/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Cầu nối `tier.*` | `src/Head.App/WorkBridge.cs` | `tier.catalog` (34 tỉnh, 4 Viện), `tier.communes` (xã của một tỉnh), `tier.get`, `tier.set`. Địa bàn được kiểm tra theo danh mục; tên tỉnh, xã lấy từ danh mục, không lấy từ giao diện. Lưu ở `settings` khóa `tier` |
| Danh mục địa bàn | `src/Head.Engine/Geo/AreaCatalog.cs` | Đọc từ `maprows.json` nhúng (3.321 xã có mã); sắp theo tên riêng, bỏ tiền tố "Tỉnh", "Thành phố", "Xã", "Phường", "Đặc khu" |
| Cầu nối `data.*` | `WorkBridge.cs`, `WorkBridge.Hmed.cs`, `BridgeHost.Import` trong `Program.cs` | `data.list` (bộ dữ liệu, dung lượng CSDL), `data.remove` (gỡ: xóa dòng gốc, giữ thông tin tệp), `data.removeAll` (gỡ mọi tệp đang dùng của một nguồn), `data.import`: hộp thoại chọn tệp của hệ điều hành (.xlsx, .csv), đọc và chạy các bước nạp của HEAD 1.0 ở luồng nền để kiểm tra, rồi lưu trên luồng giao diện. Tệp không phân tích được (thiếu cột Tỉnh/TP, Xã/Phường hiện tại, không có dòng) bị từ chối trước khi lưu. Ngày xuất tệp là ngày sửa tệp theo giờ Việt Nam. Mỗi lúc một lần nạp. Nạp được HIV INFO và HMED. **HMED** (bước H2): chọn nhiều tệp .xlsx, `mode` thay (`replace`) hoặc thêm (`append`) như việc `load` của màn Ghép nối HEAD 1.0; bỏ qua tệp trùng tên và kích thước hoặc trùng nội dung (SHA-256), từ chối tệp lỗi kèm lý do của `parseHmed`; thay mà không tệp nào đọc được thì giữ tệp cũ. Mỗi tệp đọc được là một bộ dữ liệu đang dùng (`DatasetStore.SaveDocuments`, nhiều bộ cùng dùng): `source_rows` giữ kết quả `parseHmed` dạng JSON (nhóm `meta` và `patients`), không giữ dòng gốc; cột `column_map` giữ thông tin tệp không định danh (kích thước, số bệnh nhân, cơ sở, tỉnh cũ, ngày khám mới nhất, sheet). `LoadHmedSources` đọc lại theo thứ tự nạp cho `mergeHmed`. Gỡ tệp HMED không bỏ phân tích HIV INFO đang giữ. **Sổ A6** (bước G4, chỉ tuyến xã, `WorkBridge.A6.cs`): nạp như HMED (nhiều tệp .xlsx, thay hoặc thêm, bỏ tệp trùng); mỗi tệp được đọc bằng `parseA6` khi nạp, tệp không có tiêu đề bị từ chối kèm lý do của HEAD 1.0; `source_rows` giữ mỗi dòng Sổ A6 đã đọc dạng JSON, `column_map` giữ kích thước, số dòng, khoảng ngày tử vong và tối đa ba xã/phường. Ở tuyến khác `data.import` trả `data.forbidden` |
| Màn Chọn tuyến | `web/app/src/screens/tier/TierPicker.tsx`, `ui/Picker.tsx` | Bốn thẻ tuyến và ô chọn địa bàn. Khi đủ địa bàn, có thể nạp tệp theo tuyến hoặc vào ngay. Xem LECH-44. |
| Màn Nguồn dữ liệu | `web/app/src/shell/Sources.tsx` | Thẻ theo nguồn của tuyến (HIV INFO; HMED; A6 ở tuyến xã; TT05 ở mọi tuyến), tệp đang dùng (ngày xuất, số dòng, thời điểm nạp, dấu vân tệp), nạp tệp mới, gỡ có hỏi lại, lần nạp trước. Thẻ HMED (bước H2) theo danh sách tệp của màn Ghép nối HEAD 1.0: số tệp, bệnh nhân trong các tệp (chưa gộp), ngày khám mới nhất, mỗi tệp một mục (tỉnh và tối đa hai cơ sở, số bệnh nhân, ngày khám đến, Gỡ); nút Thêm tệp, Thay tất cả, Gỡ tất cả; thông báo tệp trùng bị bỏ qua và tệp bị từ chối kèm lý do. Thẻ Sổ A6 (bước G4) dùng chung khung với thẻ HMED: số tệp, dòng tử vong, ngày tử vong mới nhất, mỗi tệp một mục (xã/phường, số dòng, khoảng ngày tử vong). TT05 hiện thẻ chỉ đọc. Phía C# đã nhận nạp tệp TT05. Nút nạp trên giao diện sẽ bật ở đợt 3 (G10–G12). |
| Khung chính, Cài đặt | `shell/AppShell.tsx`, `shell/Settings.tsx` | Thanh điều hướng theo tuyến đã lưu; dải "Tuyến công tác" bấm được để đổi tuyến; Cài đặt có thẻ "Tuyến công tác" với nút Đổi tuyến (thêm so với concept, vì màn Chọn tuyến ghi "có thể đổi tuyến trong Cài đặt") |

Kiểm thử: `tests/Head.App.Tests` (kiểm tra địa bàn, nạp tệp CSV giả, thay tệp, gỡ tệp, phiên khóa; `HmedImportTests`: thay, thêm, bỏ tệp trùng, từ chối tệp lỗi, gỡ, đọc lại từ CSDL cho đúng kết quả gộp như đọc thẳng tệp HMED giả), `tests/Head.Data.Tests/DatasetHistoryTests.cs`, `web/app/src/work/work.test.ts`. Đã gọi thử `tier.*`, `data.list`, `data.import` (nguồn chưa hỗ trợ) trên cửa sổ HEAD thật qua cổng gỡ lỗi; hộp thoại chọn tệp thật chưa được bấm thử.

Máy chủ giả khi phát triển có danh mục tỉnh, xã bịa; thêm `&data=1` để có sẵn tuyến và tệp giả, `&import=invalid` để thử lỗi nạp tệp.

### 12.9. Tình hình dịch và Chất lượng dữ liệu (P3, bước 1, 12/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Cầu nối `analysis.run` | `src/Head.App/AnalysisBridge.cs`, `BridgeHost.Analyze` trong `Program.cs` | Tham số `{ filter, period, cutoff }`. Đọc dòng gốc của bộ HIV INFO đang dùng trên luồng giao diện, chạy các bước nạp và tổng hợp (`CaseIntake`, `FilteredRecords`, `AnalysisSummary`) ở luồng nền. Kết quả chỉ có số tổng hợp và nhãn, không có dòng hồ sơ. Bộ dữ liệu đã nạp giữ trong bộ nhớ của phiên; bỏ khi khóa phiên, nạp, gỡ tệp hoặc đổi tuyến. Phạm vi tuyến tính sẵn một lần cho mọi bản ghi |
| Bộ lọc | `screens/analysis/FilterBar.tsx`, `ui/PillMenu.tsx` | Bộ lọc chung theo tuyến: tuyến xã không lọc địa bàn, tuyến tỉnh lọc khu vực và xã, tuyến Viện và trung ương lọc thêm tỉnh. Kỳ báo cáo (năm, tháng, Cùng kỳ hoặc Cả năm) ở Tình hình dịch; Ngày chốt ở Chất lượng. Một truy vấn dùng chung cho hai màn |
| Tình hình dịch | `screens/analysis/Epidemic.tsx`, `ui/charts.tsx` | Lũy tích, còn sống (trên 100.000 dân khi địa bàn là tỉnh), tử vong, ca mới trong kỳ, tỷ lệ điều trị ARV; ca mới và tử vong theo năm; xã nhiều ca còn sống (tuyến xã: so với toàn tỉnh); ca mới trong kỳ theo nhóm tuổi, giới, đường lây, đối tượng; tháp tuổi và dân tộc của người còn sống. Ngày 15/12/2026 bổ sung đủ các biểu đồ của HEAD 1.0 (xem dòng "Đủ biểu đồ Tình hình dịch" ở mục 12.7) |
| Chất lượng dữ liệu | `screens/analysis/Quality.tsx` | Tỷ lệ hồ sơ còn sống không có vấn đề, gộp trùng, CCCD sai định dạng, trùng CCCD khác người, 8 mục thiếu thông tin (mục thiếu cột ghi "Tệp không có cột này"), 15 cờ lỗi logic, nhóm nghi trùng, ca phụ, chuỗi xét nghiệm nhiễm mới; từ 15/12/2026 thêm các mục còn lại của tab Chất lượng HEAD 1.0 (xem cuối 12.11) |

Các mục bổ sung sau bước đầu này đều đã hoàn thành đến bản 2.0.2 (§12.11, §13.9): bộ lọc nâng cao (7 tiêu chí), bảng so sánh khu vực và cả nước ở cả Tình hình dịch và Chất lượng dữ liệu, dân số nhập tay (`analysis.populationSet`), Phễu dữ liệu, Thẻ dân số, nút Xuất Excel từng biểu đồ/bản đồ và nhãn số liệu chống chồng. Màn xếp hạng xã hiện tỷ lệ trong số còn sống của địa bàn thay cho tỷ lệ trên 100.000 dân, vì chưa có dân số theo xã.

Số đo trên tệp giả 60.000 dòng, bản Release, máy phát triển: đổi bộ lọc 175–380 ms; mở lần đầu sau khi mở khóa khoảng 8 giây; nạp tệp CSV mới khoảng 15 giây. Hai số sau đã giảm sau khi tối ưu lớp đọc tệp, `CaseIntake` và bước ghi CSDL (Phụ lục D.6). Sau khi nạp tệp, kết quả nạp được chuyển thẳng cho `analysis.run` (`AnalysisBridge.Adopt`), nên lần phân tích đầu không đọc lại CSDL; đổi tuyến cũng dùng lại kết quả nạp, chỉ tính lại phần theo tuyến.

Kiểm thử: `tests/Head.App.Tests/AnalysisBridgeTests.cs` (phạm vi tuyến, bộ lọc, kỳ, ngày chốt, so với tỉnh, kết quả không có trường định danh, khóa phiên xóa dữ liệu trong bộ nhớ), `web/app/src/work/analysis.test.ts`. Máy chủ giả có `analysis.run` với số bịa theo concept.

### 12.10. Bản đồ theo xã (P3, bước 2, 13/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Địa giới | `src/Head.Engine/Data/geo.json` (chép nguyên `legacy/src/data/geo.json`, nhúng vào Head.Engine; địa giới 2 cấp, nguồn ở đoạn dưới bảng), `Geo/CommuneShapes.cs` | Dòng JSON tên, mã tỉnh, xã và số điểm của từng vòng, sau đó là tọa độ nén (varint zigzag, độ chênh, chia `q`). Hai tệp được đánh dấu `binary` trong `.gitattributes` để git không đổi ký tự xuống dòng. Giải mã một lần cho cả tiến trình (địa giới, không phải dữ liệu hồ sơ) |
| Chiếu và đường SVG | `Geo/MapLayout.cs` | Như `Xe`: khung 730 × 610 tại (28, 70) của hình 1040 × 720, hệ số cos vĩ độ giữa khung, lề 12, Côn Đảo (26732) trong khung riêng 160 × 140 tại (590, 535). Đường SVG đủ (`toFixed(1)`) và đường rút gọn của `ea` (số nguyên, độ chênh). Giữ lại tối đa 8 tập tỉnh |
| Ghép hồ sơ, chỉ số | `Geo/CommuneMap.cs`, `Geo/MapResult.cs` | Tỉnh của bản đồ theo bộ lọc tỉnh hoặc theo hồ sơ (`_e`); ghép xã theo mã rồi theo tên ba mức (`Ve`); xã trong bộ lọc địa bàn (khu vực, xã); 11 chỉ số dịch tễ trên dữ liệu phân tích (`Qi`); 4 chỉ số chất lượng trên dữ liệu thô còn sống tại ngày tính còn sống (thiếu cả CCCD/CMND, đường lây, HTCT, cờ lỗi hoặc trùng; vị từ ở `QualityAggregator.MapIssue`); thang màu đếm ca (`ti`) |
| Cầu nối | `AnalysisBridge.cs` | `analysis.run` trả thêm `map.epi`, `map.quality`: khóa tập tỉnh, xã trong bộ lọc, khóa "Tỉnh\|Xã" của hồ sơ trong từng xã, giá trị theo thứ tự xã, thang màu. `analysis.mapShapes { key }` trả hình xã (đường rút gọn, khung bao, tên, tỉnh, khu vực); cả nước khoảng 330 KB. Web giữ hình theo khóa, đổi chỉ số hay bộ lọc chỉ tô lại màu |
| Giao diện | `ui/CommuneMap.tsx`, `screens/analysis/MapCards.tsx`, `work/communeMap.ts` | Tình hình dịch: bản đồ (chọn 1 trong 11 chỉ số, mặc định Lũy tích như HEAD 1.0) cạnh xếp hạng xã, rồi biểu đồ theo năm cạnh mười xã cao nhất theo chỉ số bản đồ. Chất lượng dữ liệu: bản đồ chất lượng (mặc định cờ lỗi hoặc trùng; chỉ số mà tệp không có cột thì không chọn được) cạnh mười xã có tỷ lệ cao nhất. Chú thích khi trỏ, bấm xã để lọc theo xã (bấm lại để bỏ; tuyến xã không lọc), xã ngoài bộ lọc tô gạch chéo. Màu `--color-q1..5` (concept), `--color-r1..5` (thang chất lượng của HEAD 1.0), `--color-map-*`, có bản sáng và tối |

Nguồn địa giới (kiểm tra 13/12/2026): `geo.json` là bản rút gọn số đỉnh của bộ shapefile địa giới 2 cấp sau sáp nhập (34 tỉnh/TP; 3.321 đơn vị cấp xã gồm 2.621 xã, 687 phường, 13 đặc khu; WGS 84), lấy từ trang gis.vn (Bản đồ hành chính Việt Nam). Công cụ `tools/geo/check-geo.cjs <thư mục shapefile xã>` (đọc shapefile bằng `tools/geo/shapefile.cjs`, không dùng gói ngoài) xác nhận: mã, tên, loại, tỉnh của cả 3.321 đơn vị khớp; số vòng khớp (5.997); 223.763 đỉnh của `geo.json` (3,1% trong 7.279.802 đỉnh) đều là đỉnh của shapefile sau khi làm tròn 1/4000 độ. Vì vậy không cần dựng lại `geo.json`; chạy lại công cụ khi có bản địa giới mới. Shapefile không lưu trong kho (xã 111 MB). Trang nguồn không nêu giấy phép sử dụng: cần thống nhất với đơn vị cung cấp trước khi phát hành bản đồ dựng từ dữ liệu này. Danh mục xã (`maprows.json`) ghi mã Xã Ia Mơ (Gia Lai) là 23737, shapefile ghi 23938; hồ sơ vẫn ghép được theo tên.

Kiểm thử: `tests/Head.Parity.Tests/MapParityTests.cs` so với HEAD 1.0 qua `oracle/epi-probes.cjs` (địa giới của 80 tập tỉnh, 188 lượt có bản đồ dịch tễ và chất lượng, trong đó 41 lượt lọc khu vực, 37 lượt lọc xã; thang màu); `AnalysisBridgeTests.Map_puts_records_into_communes_with_shapes_in_the_same_order`; `web/app/src/work/communeMap.test.ts`. Đã thử làm sai phần xã thuộc khu vực theo danh mục: kiểm thử phát hiện.

Chế độ cảnh báo dịch PHCR trên bản đồ Tình hình dịch (công tắc chuyển giữa chỉ số thường và Cảnh báo dịch PHCR, xuất ảnh PNG riêng) và ảnh bản đồ trong tệp xuất đều đã hoàn thành (§13.4–13.5, §13.9).

**Lớp tỉnh (17/12/2026, concept `docs/concept/BanDoTinh.html` đã duyệt; HEAD 1.0 không có).** Bản đồ từ 2 tỉnh (Tình hình dịch và Chất lượng dữ liệu) có nút **Tỉnh | Xã** cạnh nút chọn chỉ số; một tỉnh thì chỉ có lớp xã như trước. Lựa chọn chung cho hai màn và ảnh xuất, nhớ ở prefs `ui.mapLayer` (`province`, `commune`), lần đầu là lớp tỉnh.

Đủ 34 tỉnh (duyệt 17/12/2026, khác HEAD 1.0): ở tuyến Trung ương và Viện, khi chưa lọc Tỉnh/TP, bản đồ trên màn (cả hai lớp) vẽ đủ các tỉnh của địa giới theo thứ tự trong `geo.json`; tỉnh không có hồ sơ có số 0. HEAD 1.0 chỉ vẽ tỉnh có hồ sơ, nên dữ liệu ít tỉnh ở xa nhau cho bản đồ nhỏ, trống. `CommuneMap.Epidemic`, `CommuneMap.Quality` có tham số `allProvinces` (mặc định tắt như HEAD 1.0); cầu nối bật theo `AnalysisBridge.DrawsAllProvinces`. Bảng số của trang bản đồ trong tệp Excel biểu đồ và báo cáo HTML nhúng vẫn tính như HEAD 1.0. Tuyến tỉnh, tuyến xã và khi có lọc Tỉnh/TP không đổi.

| Phần | Tệp | Ghi chú |
|---|---|---|
| Số theo tỉnh | `Geo/CommuneMap.cs` (`ProvinceMatcher`), `Geo/MapResult.cs` (`MapProvinceLayer`) | Chỉ tính khi bản đồ có từ 2 tỉnh. Hồ sơ tính theo Tỉnh/TP của chính nó (bước tìm tỉnh của `Ve`: theo tên rồi theo mã), kể cả hồ sơ biết tỉnh mà không ghép được xã; hồ sơ không thuộc tỉnh nào của bản đồ đếm riêng (`Unknown`). Chỉ số dịch tễ tính lại bằng `Value` trên hồ sơ của tỉnh (tỷ lệ ARV = đang điều trị / còn sống của tỉnh); chất lượng là số có vấn đề / số còn sống của tỉnh. Tỉnh trong bộ lọc địa bàn khi có ít nhất một xã trong bộ lọc. `FilterValues`: các giá trị Tỉnh/TP của hồ sơ thuộc tỉnh, để bấm tỉnh thì lọc. |
| Cầu nối | `AnalysisBridge.cs` | `map.epi.byProvince`, `map.quality.byProvince`: `provinces` (tên tỉnh như `province` của hình xã), `unknown`, `inFilter`, `filterValues`, `metrics` (thang đếm ca tính lại trên số của tỉnh) hoặc `fields`. Không thêm dữ liệu địa giới. |
| Giao diện | `screens/analysis/MapCards.tsx`, `ui/CommuneMap.tsx` (`groups`), `work/communeMap.ts` (`epiLayer`, `qualityLayer`, `unitProvinces`, `unitFills`, `provinceNotes`), `shell/AppShell.tsx` | Lớp tỉnh vẽ lại chính hình các xã: mọi xã của tỉnh cùng màu của tỉnh, không có lưới xã, ranh tỉnh có sẵn từ cách vẽ của `mapStrokes`, nên hai lớp khớp mép tuyệt đối. (Gộp xã thành tỉnh bằng cách khử cạnh chung không dùng được: khoảng một nửa số cạnh giữa hai xã kề nhau không trùng đỉnh.) Rê chuột: viền màu nhấn quanh cả tỉnh, chú thích tên tỉnh và số. Bấm tỉnh (chỉ khi tuyến có bộ lọc Tỉnh/TP): Tỉnh/TP của Bộ lọc chung chuyển về tỉnh đó, bản đồ còn một tỉnh và hiện các xã; bỏ lọc thì quay về lớp đã nhớ. Tiêu đề, chú giải, ghi chú ("Tính theo Tỉnh/TP của hồ sơ, gồm cả N hồ sơ chưa ghép được vào ranh giới xã", "N hồ sơ chưa xác định được Tỉnh/TP"), gợi ý bấm và thẻ cao nhất ("Tỉnh/TP cao nhất theo bản đồ", "Tỉnh/TP tỷ lệ cao nhất") theo lớp. |
| Ảnh xuất | `work/mapPicture.ts` | `epiMapPicture`, `qualityMapPicture` vẽ theo lớp đã chọn (Excel biểu đồ HEAD_BieuDo, trình chiếu). Báo cáo HTML nhúng chạy mã của HEAD 1.0 nên giữ lớp xã. |

Kiểm thử: `MapParityTests.CheckProvinceLayer` (mọi lượt của oracle: có lớp tỉnh đúng khi từ 2 tỉnh; hồ sơ chia hết vào các tỉnh và nhóm chưa rõ tỉnh; số của tỉnh không nhỏ hơn tổng các xã, bằng tổng khi mọi hồ sơ của tỉnh ghép được xã; tỷ lệ khớp số đếm), `AnalysisBridgeTests.Map_of_two_provinces_has_a_province_layer_counting_records_by_province`, `SessionPreferenceTests` (`ui.mapLayer`), `communeMap.test.ts`. Đủ 34 tỉnh: các lượt oracle chưa lọc tỉnh chạy lại với `allProvinces` và qua cùng các bất biến; phép thử cầu nối kiểm tra 34 tỉnh, 32 tỉnh số 0, lọc hai tỉnh thì còn hai tỉnh, tuyến tỉnh như cũ. Máy chủ giả: tuyến Trung ương, Viện có bản đồ 4 tỉnh bịa (khóa mã tỉnh nối dấu phẩy).

### 12.11. Danh sách hồ sơ của Chất lượng dữ liệu (P3, bước 3, 13/12/2026; mở rộng tuyến Trung ương theo `LECH-22`, 17/12/2026)

Ở tuyến xã, tuyến tỉnh và tuyến Trung ương, bấm một mục có hồ sơ của màn Chất lượng dữ liệu (dòng thiếu thông tin, cờ lỗi logic, hồ sơ đã gộp, nhóm nghi trùng, số gộp trùng, CCCD sai định dạng, CCCD trùng khác người, liên kết "Xem … hồ sơ có vấn đề" dưới vòng tỷ lệ) để mở khung trượt bên phải liệt kê hồ sơ của mục đó, như concept đã duyệt.

| Phần | Tệp | Ghi chú |
|---|---|---|
| Danh sách mục | `src/Head.Engine/Quality/QualityAggregator.Lists.cs` | Chép `zzQItems` của HEAD 1.0: nhóm gộp trùng và cờ (gộp trùng theo từng bước, CCCD trùng khác người, nghi trùng họ tên + năm sinh + giới, hồ sơ có cờ), A. thiếu thông tin (còn sống), B. xét nghiệm nhiễm mới (trên dữ liệu phân tích), C. 15 cờ lỗi logic và cờ bất kỳ, D. thời gian chuyển GSCB (4 khoảng). Mỗi mục có mã ổn định (`missing.0`, `logic.3`, `transfer.1`…), tập nền (thô, còn sống tại ngày tính còn sống, phân tích) và vị từ trên hồ sơ. Cờ 5, 12, 13, 14 tính trên mọi hồ sơ thô như HEAD 1.0. Nội dung cần rà soát (`logicErrorDetail`) và lý do trùng (`zzDupReasons`) chép nguyên chữ. `LoadedAnalysis` giữ thêm `DuplicateDetails` (bảng gộp trùng, CCCD trùng khác người, nhóm nghi trùng theo số dòng) |
| Cầu nối | `src/Head.App/AnalysisBridge.Records.cs` | `analysis.records { filter, period, cutoff, item, search, commune, page }`: mục, tổng số, số khớp, trang 50 hồ sơ, xã kèm số hồ sơ, dòng (số dòng, mã, họ tên, năm sinh, giới, xã hiện tại, ngày XNKĐ, nội dung cần rà soát hoặc lý do trùng). Tìm theo mã hoặc họ tên không phân biệt dấu, hoa thường, khoảng trắng. `analysis.record { …, item, src }`: thông tin chính của hồ sơ (số CCCD, CMND, hiện trạng cư trú, đối tượng, đường lây, dân tộc, trạng thái, cơ sở điều trị; chỉ các cột tệp có), mọi cờ kèm nội dung cần rà soát, lý do trùng và các mục chất lượng khác chứa hồ sơ. Cả hai từ chối (`analysis.forbidden`) khi tuyến của phiên không được xem định danh (`allowIdentifiedExports` trong `tiers.json`: tuyến Viện; tuyến Trung ương được mở theo `LECH-22`); tuyến lấy từ phiên, không từ tham số. `analysis.run` vẫn không trả trường cá nhân; mã mục nằm ở `quality.missing[].id`, `quality.logic[].id` |
| Giao diện | `screens/analysis/RecordsPanel.tsx`, `work/records.ts`, `screens/analysis/Quality.tsx` | Khung trượt (760 px, nền mờ phía sau): nhóm và tên mục, số hồ sơ, tập dữ liệu, ngày chốt; ô tìm (chờ 250 ms sau khi gõ); chọn xã (khi có hơn một xã); bảng 6 cột, dòng có nội dung cần rà soát hiện ngay dưới; bấm dòng để xem khung chi tiết (trường trống ghi "Trống"; các mục khác bấm để mở mục đó); nhắc danh sách có định danh; chuyển trang. Esc đóng khung (đang mở bảng chọn xã thì đóng bảng chọn trước). Danh sách chỉ nằm trong trạng thái của khung, mất khi đóng hoặc khi phiên khóa. Ở tuyến Viện các mục không bấm được |

Kiểm thử: `tests/Head.Parity.Tests/QualityListParityTests.cs` so danh sách của mọi mục trong 188 lượt với HEAD 1.0 (`oracle/epi-probes.cjs`, mục `lists`; số hồ sơ, mã băm danh sách số dòng) và nội dung cần rà soát, lý do trùng của 959 hồ sơ trong hai tệp giả, đủ 15 loại cờ khi tính cả bảng ngẫu nhiên. Đã thử làm sai ranh giới khoảng "≤7 ngày" và chữ "Trạng thái ĐT": kiểm thử phát hiện. `AnalysisBridgeTests`: tuyến Viện bị từ chối, tuyến Trung ương xem và xuất được danh sách định danh kèm nhật ký xuất (`export.identified`); tìm, lọc xã, chi tiết, lý do gộp trùng ở tuyến tỉnh. `web/app/src/work/records.test.ts`. Nhóm nghi trùng hơn 2 hồ sơ chưa có trong dữ liệu thử; thứ tự hồ sơ cùng nhóm đã đối chiếu bằng đọc mã (sắp theo số dòng, bỏ chính hồ sơ).

Nút "Xuất Excel" của khung (mục của màn Chất lượng, không có ở mục của màn Vấn đề) và hai thẻ xuất cuối màn Chất lượng: §13.2. Chưa có: nút "Chép mã hồ sơ" (webview tắt quyền ghi bộ nhớ tạm từ JavaScript; lệnh cầu nối `app.copyText` đã có từ màn Báo cáo, §12.13).

**Bổ sung đợt 1 (15/12/2026, concept `docs/concept/ChatLuongDot1.html` đã duyệt).** Màn Chất lượng hiện thêm các mục tab Chất lượng HEAD 1.0 có mà màn chưa hiện. Số liệu lấy từ phần C# đã tính sẵn (không tính lại), mục nào tệp không có cột thì gửi `null` và thẻ ghi rõ cột thiếu.

| Phần | Tệp | Ghi chú |
|---|---|---|
| Cầu nối | `src/Head.App/AnalysisBridge.QualityMore.cs`, `AnalysisBridge.cs` | `quality` của `analysis.run` thêm: `dateWarnings` (câu cảnh báo cột ngày sai định dạng, như màn Nguồn dữ liệu), `suspectFlag` (cột Nghi trùng), `recent { tested, tbAids, rtri, rtriNoConclusion }` (bảng 15 của sổ báo cáo, B1 và B4), `sites [{ site, year, count }]` (B3, như bảng 16), `transfer { base, labels, counts[4] }` (D, như bảng 19), `communes` (C1, như bảng 18: 10 xã có hồ sơ có cờ nhiều nhất, khóa xã để lọc, khu vực lấy từ hồ sơ thô), `xnnm.byYear` (chuỗi XNNM của từng năm phát hiện trong kỳ, B2). `ReportTables.TopCommunes` dùng chung cho bảng 18 và màn |
| Giao diện | `screens/analysis/Quality.tsx`, `work/quality.ts` | Khung cảnh báo cột ngày ở đầu màn; dòng "Toàn bộ hồ sơ thô: … hồ sơ có ít nhất 1 cờ" dưới vòng tỷ lệ (mục `anyIssue`); dòng "Nghi trùng theo cờ HIV INFO" trong thẻ Gộp trùng; dòng "Hồ sơ còn sống có ít nhất 1 lỗi logic" đầu thẻ Cờ lỗi logic (`logicAny`); thẻ Thời gian chuyển GSCB (thanh 4 màu, 4 số, `transfer.0..3`) cạnh thẻ Cờ lỗi logic. Mục "Xét nghiệm nhiễm mới": chuỗi XNNM có chọn Cả kỳ hoặc từng năm (nút chuyển đến 6 năm, bảng chọn khi nhiều hơn), thẻ "Điểm cần rà soát" (B1 `xnnm.tb`, B4 `xnnm.rtri`), bảng nơi lấy máu × năm XNKĐ (8 nơi nhiều nhất, "Xem tất cả"). Mục "Theo xã, phường": bản đồ, xếp hạng và bảng 10 xã (ô tỷ lệ tô theo mức của bản đồ chất lượng; bấm tên xã để lọc như bấm trên bản đồ, trừ tuyến xã; tuyến Viện, Trung ương ghi tên tỉnh dưới tên xã). Các số mới mở danh sách hồ sơ ở tuyến xã, tỉnh và Trung ương như các mục cũ |

Kiểm thử: `AnalysisBridgeTests` (tệp không có cột: các mục gửi `null`, bảng 10 xã sắp đúng và lọc được theo xã; tệp đủ cột: mỗi số mới bằng tổng của danh sách hồ sơ cùng mục, nơi lấy máu, cộng các năm của chuỗi XNNM bằng cả kỳ, một ngày dạng mm/dd sinh cảnh báo), `web/app/src/work/quality.test.ts`.

**Bổ sung đợt 2 (15/12/2026, concept `docs/concept/ChatLuongDot2.html` đã duyệt: 1A, 2A, 3B).** Rà soát và gỡ gộp trùng như khung "Danh sách gộp trùng" của HEAD 1.0, và công tắc giữ ca phụ.

| Phần | Tệp | Ghi chú |
|---|---|---|
| Lõi | `src/Head.Engine/Intake/DedupDecisions.cs`, `DedupMask.cs`, `DedupDecisionFile.cs`, `CaseIntake.cs`, `DedupList.cs` | `IntakeOptions.Decisions`: quyết định đã lưu (cặp Mã bệnh nhân, cặp dòng). `DedupResolution.Resolve` gộp không loại trừ (bản gốc), rồi đổi cặp mã thành cặp dòng cho mọi dòng mang hai mã đó khi hai dòng cùng dồn vào một nhóm, gộp lại, lặp đến khi không có cặp mới (gỡ một cặp có thể làm dòng rơi vào nhóm khác ở bước sau). `IntakeResult` thêm `DedupBaseline`, `Exclusions`, `Unmerged` (dòng đã gỡ: có trong gộp gốc, không còn trong gộp mới, như `recomputeFromDedup`), `KeepSecondary`. `DedupDecisions.PairsForRemoval`, `Merge` là `buildPairsForRemoval`, `mergeExclusions`; `DedupMask` là các hàm che của `HEADDedup`; `DedupDecisionFile` đọc, ghi tệp `head-dedup-exclusions` phiên bản 1. `DedupList.Rows` thêm trạng thái "Chọn gỡ (chưa áp dụng)", "Đã gỡ", "Ca chính (nhóm đã gỡ)" như `exportDedupExcel` |
| Lưu trữ | `src/Head.App/DedupSettings.cs`, `src/Head.Data/Stores.cs` | Quyết định lưu trong `dedup_decisions` (mục 10.4); "Hoàn tác tất cả" xóa hết. Thiết lập `analysis.keepSecondary` (`prefs.*`, `off`/`on`). Bộ dữ liệu đang giữ trong bộ nhớ mang dấu của quyết định và thiết lập; dấu đổi thì nạp lại; kết quả nạp lúc nhập tệp chỉ dùng lại khi chưa có quyết định và không giữ ca phụ |
| Cầu nối | `src/Head.App/AnalysisBridge.Dedup.cs`, `Program.cs` | `analysis.dedupGroups` (bước, tìm, trang 20 nhóm, `reveal`): mã nhóm `bước\|dòng ca chính`; tuyến được xem định danh (xã, tỉnh, Trung ương theo `LECH-22`) thấy mã bệnh nhân, khóa gộp che đến khi bật "Hiện định danh"; tuyến Viện luôn che và chỉ tìm theo số dòng. `analysis.dedupApply` (mọi tuyến, như HEAD 1.0) và `analysis.dedupImport` (hộp thoại chọn .json) nạp dữ liệu và tính cặp ở luồng nền, ghi CSDL trên luồng giao diện. `analysis.dedupUndo`. `analysis.exportDedupDecisions` (tệp `HEAD_quyet_dinh_go_trung_yyyymmdd.json`) và `analysis.exportDedup` (kèm `pending`) ở tuyến xã, tỉnh và Trung ương (chặn tuyến Viện). `quality` thêm `unmerged`, `exclusions`, `keepSecondary`, `dedup.groups`. Số đã gỡ và giữ ca phụ đi vào bảng 13, sheet "Bo loc" của sổ báo cáo, báo cáo NĐ30, trang nhúng web |
| Giao diện | `screens/analysis/DedupPanel.tsx`, `Quality.tsx`, `shell/Settings.tsx`, `shell/AppShell.tsx`, `work/dedup.ts` | Khung trượt "Rà soát gộp trùng" (bước, tìm, "Hiện định danh" có xác nhận và giữ trong phiên, menu ⋯ xuất Excel, xuất và nạp .json; thẻ nhóm 8 cột với "Gỡ khỏi nhóm", "Gỡ cả nhóm"; thanh áp dụng có "Bỏ chọn", "Hoàn tác tất cả" có xác nhận, "Áp dụng gỡ trùng"). Dải "Đã gỡ … bản ghi khỏi gộp trùng theo quyết định người dùng" (Rà soát, Hoàn tác tất cả), nút "Rà soát gộp trùng" và dòng "Đã gỡ khỏi gộp trùng" trong thẻ Gộp trùng, bảng "Gộp trùng theo bước" ở tuyến Viện, ghi chú trên chip dữ liệu của thanh tiêu đề. Cài đặt › Dữ liệu: "Giữ ca phụ khi phân tích" |

Khác HEAD 1.0: quyết định lưu trong máy và tự áp lại khi nạp tệp mới (HEAD 1.0 chỉ giữ trong lần mở, muốn giữ thì xuất, nạp .json); "Hoàn tác tất cả" có hộp xác nhận vì xóa cả quyết định của các tệp trước; ô "Gỡ khỏi nhóm" chỉ có ở dòng đã gộp ở bước của nhóm (HEAD 1.0 hiện ở mọi dòng phụ nhưng chỉ dùng các dòng này); giữ ca phụ là công tắc trong Cài đặt (HEAD 1.0 chỉ có cờ ẩn cho kiểm thử).

Kiểm thử: `DedupDecisionParityTests` so với `oracle/dedup-decision-probes.cjs` (che định danh, cặp loại trừ của lựa chọn ngẫu nhiên trên 464 bảng, gộp lại và số đã gỡ, tệp quyết định xuất, nạp và các tệp lỗi; áp lại theo cặp mã cho cùng kết quả gộp với nạp tệp của HEAD 1.0), `DedupReviewBridgeTests` (che theo tuyến, cấm xuất, nạp .json ở tuyến Viện, mở cho tuyến Trung ương theo `LECH-22`, áp dụng, lưu qua lần mở lại và tệp mới, bảng 13, hoàn tác, tệp quyết định đi và về, danh sách gộp trùng có trạng thái, giữ ca phụ), `web/app/src/work/dedup.test.ts`.

### 12.12. Màn Vấn đề (P3, bước 4, 13/12/2026)

Chép tab Vấn đề của HEAD 1.0 (hàm `sa`, bộ máy PHCR `HEADAlerts`) theo concept đã duyệt: cảnh báo Đỏ/Vàng theo Bộ lọc chung, kỳ báo cáo và ngày chốt, với ngưỡng của tuyến đang chọn.

| Phần | Tệp | Ghi chú |
|---|---|---|
| PHCR | `src/Head.Engine/Issues/Phcr.cs` | Dự thảo HD PHCR 01/12/2026 (chưa ban hành): tháng T (chọn tay, hoặc tháng của ngày chốt nếu là ngày cuối tháng, ngược lại tháng trước; không có ngày chốt thì theo ngày chẩn đoán muộn nhất, rồi hôm nay), bốn cửa sổ 12 tháng A, B, C, X; Đỏ khi đủ 48 tháng nền và X > TB + 2 SD và X > TB + k (so sánh lớn hơn chặt, sai số 1e-9); Vàng khi ca tháng T ≥ ngưỡng tháng của tỉnh (gợi ý 15 tỉnh của dự thảo, người dùng nhập đè hoặc tắt). SD mẫu hoặc tổng thể. Khóa tỉnh bỏ dấu, bỏ tiền tố "Tỉnh", "Thành phố", "TP" như `normalizeProvinceKey`. Lời cảnh báo chép nguyên `formatPhcrMessage` |
| Cảnh báo | `src/Head.Engine/Issues/IssueFinder.cs`, `IssueCatalog.cs` | Bảy loại tính được: xu hướng ca mới chung, PHCR theo xã, ca mới chưa kết nối ARV (cần cột ngày ARV), tử vong sớm sau chẩn đoán, xã nhiều hiện trạng cư trú cần rà soát (theo tỉnh ở tuyến Viện, Trung ương), lỗi logic, bản ghi trùng. Ngưỡng đọc từ `thresholds` của `tiers.json` (`TierConfig.Thresholds`), giá trị thiếu lấy mặc định như HEAD 1.0; các chế độ `small_sample_hybrid`, `percent`, `count`, `count_yellow_percent_red`. "Tập trung ở đâu" (`Vn`), "Kiểm tra trước khi kết luận" (`Gt`), câu hỏi cần tìm hiểu và nguồn đối chiếu chép nguyên. Sắp xếp: Đỏ trước, trọng số, nhóm |
| Cầu nối | `src/Head.App/AnalysisBridge.Issues.cs` | `analysis.issues { filter, period, cutoff }`: cảnh báo (mã mục danh sách `issue.MÃ` hoặc `issue.MÃ.<khóa xã/tỉnh>`; bản ghi trùng trỏ về mục `dup` của Chất lượng), các loại không có cảnh báo, ngưỡng của tuyến, PHCR (tham số, tháng T, cửa sổ, số xã, tỉnh kèm ngưỡng tháng gợi ý và đang dùng, tóm tắt theo tỉnh ở tuyến Viện, Trung ương). Không có trường cá nhân. `analysis.phcrSet`: làm sạch như `sanitizePhcrStateForPref` rồi lưu ở cài đặt `phcr.params` (CSDL mã hóa của máy). `analysis.records`, `analysis.record` nhận mã mục `issue.…` (danh sách là các hồ sơ của cảnh báo, theo thứ tự tập nền), mở ở tuyến xã, tỉnh và Trung ương (`LECH-22`), chặn ở tuyến Viện |
| Giao diện | `screens/analysis/Issues.tsx`, `work/issues.ts` | Số Đỏ, Vàng; lọc theo mức (Segmented) và nhóm; dòng cảnh báo có tiêu đề, nhóm, lời mô tả, số đếm, "Xem hồ sơ ›" (tuyến xã, tỉnh, Trung ương), "Gợi ý rà soát" mở bốn mục gợi ý; thẻ Tham số PHCR (nút Chỉnh mở hộp thoại: k, độ lệch chuẩn, tháng T, ngưỡng tháng theo tỉnh, về mặc định); thẻ Ngưỡng của tuyến; bảng PHCR theo tỉnh ở tuyến Viện, Trung ương. Màn dùng chung Bộ lọc chung, kỳ báo cáo và ngày chốt với Tình hình dịch. Bố cục từ 15/12/2026 (`docs/concept/VanDeBoCuc.html`, phương án A): danh sách cảnh báo trải đủ chiều rộng, mỗi cảnh báo ghi ngưỡng vàng, đỏ của chính nó dưới lời mô tả; tiếp theo là bảng PHCR theo tỉnh; thẻ Tham số PHCR (5/12) và Ngưỡng của tuyến (7/12, bảng một dòng mỗi cảnh báo: tên, vàng, đỏ) chung một hàng ở cuối. Trước đó hai thẻ này nằm ở cột phải (4/12) cao hơn danh sách khi có ít cảnh báo, đẩy bảng PHCR theo tỉnh xuống sâu |

Khác concept: biểu đồ của cảnh báo PHCR là bốn cột A, B, C, X (mỗi cột 12 tháng) với hai đường TB + 2 SD và TB + k, không phải 12 cột tháng so với "ngưỡng tháng TB + 2 SD": phương pháp của dự thảo so tổng 12 tháng, không có ngưỡng theo tháng. Số cảnh báo trên mục "Vấn đề" của thanh điều hướng chưa làm (cần tính cảnh báo cả khi đang ở màn khác).

Kiểm thử: `tests/Head.Parity.Tests/IssueParityTests.cs` so với HEAD 1.0 (`oracle/epi-probes.cjs`, mục `issues`, `phcr`, `phcrUnits`) trên 188 lượt thường và 208 lượt riêng của màn Vấn đề (ngưỡng ngẫu nhiên đủ mọi chế độ, tham số PHCR ngẫu nhiên): mã, mức, nhóm, trọng số, lời mô tả, hồ sơ liên quan (số, mã băm), "Tập trung ở đâu", "Kiểm tra trước khi kết luận"; PHCR của 9.883 lượt xã (số đếm, TB, SD, ngưỡng, mức, tiêu chí), thứ tự xã cảnh báo, tóm tắt theo tỉnh; 400 bộ số của `evaluatePhcrCounts` và `formatPhcrMessage`, khóa tỉnh, ngưỡng tháng, đọc tháng, tháng T mặc định. Mỗi mã có cả Đỏ và Vàng trong dữ liệu thử. Đã thử làm sai biểu thức hiện trạng cư trú và ngưỡng Đỏ của bản ghi trùng: kiểm thử phát hiện. Ranh giới đúng 365 ngày của tử vong sớm chưa có trong dữ liệu thử (đối chiếu bằng đọc mã: `≤ 365 ngày`). `AnalysisBridgeTests`: cảnh báo ở tuyến tỉnh, không lộ định danh, tham số PHCR làm sạch và lưu, danh sách hồ sơ của cảnh báo PHCR, tuyến Trung ương xem được và tuyến Viện bị từ chối danh sách. `web/app/src/work/issues.test.ts`.

### 12.13. Màn Báo cáo (P3, bước 5, 13/12/2026)

Theo concept đã duyệt (`docs/concept/BaoCao.dc.html`): thẻ xuất tệp, mục lục các bảng của tab Báo cáo HEAD 1.0 và bảng đang chọn, theo Bộ lọc chung (có kỳ báo cáo) và ngày chốt như màn Tình hình dịch.

| Phần | Tệp | Ghi chú |
|---|---|---|
| Cầu nối | `src/Head.App/AnalysisBridge.Reports.cs` | `analysis.reports { filter, period, cutoff }`: bảng 1–12 (`ReportTables.Epidemic`, 12b ở tuyến trung ương) và 13–19 (`ReportTables.Quality`; 16, 18, 19 chỉ khi tệp có cột tương ứng), tên tệp mặc định, dòng bộ lọc đang áp dụng. Chỉ số tổng hợp và tên địa bàn, mọi tuyến đều xem được. Dân số lấy theo `Population.Estimate` có hỗ trợ dân số nhập tay (`analysis.populationSet`, §13.9); lựa chọn giữ ca phụ và gỡ gộp trùng đã áp đầy đủ (§12.11 đợt 2). Phần nạp dữ liệu của `Begin` tách thành `Loader` để lệnh xuất dùng chung; lựa chọn của bộ lọc tách thành `FilterLists` (dùng cho cả `FiltersJson` và trang "Bo loc") |
| Chép bảng | `src/Head.App/Clipboard.cs`, `app.copyText { text }` trong `Program.cs` | Webview tắt quyền dùng bộ nhớ tạm từ JavaScript (giữ nguyên), nên giao diện chép qua cầu nối. Windows: user32 (CF_UNICODETEXT, cửa sổ HEAD làm chủ); macOS: `pbcopy`; Linux: `wl-copy` hoặc `xclip`, `xsel` nếu máy có, không có thì báo lỗi rõ. Chỉ ghi, không đọc bộ nhớ tạm; chỉ khi phiên mở; tối đa 2 triệu ký tự. Bảng chép dạng tiêu đề, dòng trống, tiêu đề cột, các dòng, cách nhau bằng tab, số không nhóm hàng nghìn, dấu phẩy thập phân |
| Giao diện | `screens/analysis/Reports.tsx`, `work/reports.ts` | Các thẻ xuất tệp (Báo cáo 19 bảng, Biểu đồ Excel, Trình chiếu, Trang nhúng web, Báo cáo NĐ30 Word/Excel), thẻ "Phụ lục 4 – TT07" (chọn quý/năm, khung Công thức Đ1–Đ6, xem trước bảng 5 cột, xuất Word/Excel, §13.9), mục lục 19 bảng và thẻ bảng xem trước ("Chép bảng"). Mục "Báo cáo" của thanh điều hướng dùng chung Bộ lọc chung và ngày chốt với các màn phân tích |

Kiểm thử: `AnalysisBridgeTests.Reports_give_the_tables_and_export_the_workbook_with_its_filter_sheet` (bảng của tệp mẫu, dòng bộ lọc, không lộ định danh, tệp xuất có trang "Bo loc" với tuyến, nguồn, bộ lọc, ghi chú số tham chiếu; ghi không đè, nhật ký không có đường dẫn, nhớ thư mục, từ chối đường dẫn mạng, phiên khóa). `web/app/src/work/reports.test.ts` và `reports.c12.test.tsx`. Ghi bộ nhớ tạm đã thử trên Windows (chữ Việt, tab, xuống dòng); macOS, Linux chưa thử.

Toàn bộ các tệp xuất của §13.1–13.9 (báo cáo 19 bảng, danh sách chất lượng/gộp trùng, báo cáo NĐ30, biểu đồ ra Excel kể cả từng biểu đồ/bản đồ, trình chiếu, trang HTML nhúng, tổng hợp và trình chiếu HMED, bốn sổ đối soát Ghép nối/A6 và Phụ lục 4 TT07 Word/Excel) đều đã hoàn thành.

### 12.14. Màn Phân tích HMED (P4, bước H4, 13/12/2026)

Theo concept `docs/concept/PhanTichHmed.dc.html` (đã duyệt), nội dung theo tab Phân tích HMED của HEAD 1.0 (`hmed.js`, `hmed.html`).

| Phần | Tệp | Ghi chú |
|---|---|---|
| Lựa chọn bộ lọc, bản đồ | `src/Head.Engine/Hmed/HmedView.cs` | `Options` chép `initFilterControls`, `cascadeCommunes`: cơ sở, tỉnh thường trú (Không rõ cuối), xã thường trú theo các tỉnh đang chọn (ghi tên tỉnh rút gọn khi chọn không đúng một tỉnh), giới, nhóm tuổi, nhóm đối tượng. `Map` chép phần bản đồ xã: các tỉnh có bệnh nhân đang quản lý, mặc định tỉnh của cơ sở rồi tỉnh đầu; ghép xã theo ba bậc tên (thứ tự dấu, bỏ tiền tố, `NormAdmin`; tên trùng bỏ qua), 10 xã nhiều nhất, bước thang (1, 2, 5, 10, 20, 25, 50, … 5.000) và năm nhãn chú giải |
| Cầu nối | `src/Head.App/HmedBridge.cs`, `BridgeHost.Analyze` trong `Program.cs` | `hmed.run { cutoff?, filter?, mapProvince? }`. Trên luồng giao diện đọc danh sách tệp HMED đang dùng và (khi chưa có trong bộ nhớ) tài liệu đã lưu; ở luồng nền gộp (`HmedMerge`), chuẩn bị bản ghi tại ngày chốt, tính báo cáo theo bộ lọc, lựa chọn bộ lọc và bản đồ. Kết quả gộp giữ theo tập tệp và năm hiện tại, bản ghi đã chuẩn bị giữ theo ngày chốt; bỏ khi khóa phiên. Ngày chốt mặc định là ngày khám mới nhất của kết quả gộp. Lỗi: `hmed.noData`, `hmed.invalid`. Kết quả không có trường định danh |
| Giao diện | `web/app/src/screens/analysis/Hmed.tsx`, `work/hmed.ts`, `work/useHmed.ts`, `AppShell.tsx` | Viên Ngày chốt (mặc định, chọn ngày), sáu bộ lọc nhiều mục và khoảng ngày bắt đầu ARV; dải chỉ số (tổng, đang quản lý, bỏ trị/mất dấu, mới điều trị trong kỳ, vòng có XN TLVR 12 tháng); trạng thái theo cơ sở (15 cơ sở, phần còn lại gộp "Cơ sở khác"), cơ cấu trạng thái, bắt đầu ARV theo quý (20 quý gần nhất) hoặc năm, quá hạn tái khám, giữ chân 6/12/24 tháng theo năm bắt đầu (ô "chưa đủ" khi chưa đủ thời gian quan sát), tháp tuổi, nhóm đối tượng, tải lượng vi rút theo năm, lao và lao tiềm ẩn, tỉnh thường trú, bản đồ xã, chất lượng dữ liệu HMED (ngưỡng tô màu như HEAD 1.0), nhận định. Chưa có tệp HMED: lời nhắn và nút mở Nguồn dữ liệu |

Khác concept và HEAD 1.0: không có công tắc Đầy đủ/Tổng hợp. `tiers.json` có `hmedMode` (đầy đủ ở tuyến xã, tỉnh; tổng hợp ở Viện, Trung ương) nhưng mã HEAD 1.0 không dùng, số liệu mọi tuyến như nhau; màn chỉ có số tổng hợp nên mọi tuyến xem như nhau. Hai thẻ xuất (Tong_hop_HMED, Trinh_chieu_HMED) ở cuối màn, xem §13.7. `PillMenu` tự lật bảng nổi sang phía kia khi không đủ chỗ; `YearChart` ghi nhãn trục cách quãng khi cột hẹp.

Kiểm thử: `tests/Head.App.Tests/HmedBridgeTests.cs` (nạp tệp HMED giả qua `WorkBridge`; `hmed.run` khớp kết quả tính thẳng bằng `HmedMerge`, `HmedReporter` (đã khớp HEAD 1.0 ở `HmedParityTests`) và `HmedView` (đã khớp ở `HmedViewParityTests`, bước H6); ngày chốt, bộ lọc, xã theo tỉnh, tỉnh của bản đồ; không có UUID, họ tên; tham số sai, chưa có tệp, thêm tệp, phương thức lạ, khóa phiên), `web/app/src/work/hmed.test.ts`. Máy chủ giả có `hmed.run` (`dev/mockHmed.ts`). Đã thử trên trình duyệt với máy chủ giả: đủ các phần, lọc, đổi ngày chốt, khoảng ARV, đổi tỉnh bản đồ, trạng thái chưa có tệp; không có lỗi.

### 12.15. Màn Ghép nối HMED và Tử vong A6 (bước G4, 14/12/2026)

Theo concept `docs/concept/GhepNoi.dc.html`, `docs/concept/TuVongA6.dc.html` (đã duyệt), nội dung theo hai tab Ghép nối, Tử vong A6 của HEAD 1.0 (`linkage/ui.html`, `ui.js`). Ghép nối ở tuyến xã và tuyến tỉnh; Tử vong A6 chỉ ở tuyến xã; chuỗi 95-95-95 chỉ ở tuyến tỉnh (`hideCascade` của tuyến xã).

| Phần | Tệp | Ghi chú |
|---|---|---|
| Cầu nối | `src/Head.App/LinkBridge.cs`, `BridgeHost.Analyze` trong `Program.cs` | `link.run { cutoff?, localProvince?, dataCutoff? }` chạy như việc `link` của bộ xử lý nền HEAD 1.0: hồ sơ HIV INFO sau gộp trùng (toàn bộ tệp, không theo địa bàn) qua `HivLinkRecord.Map`, gộp HMED (dùng lại `HmedBridge`), Sổ A6 đã lưu (tuyến xã, theo thứ tự nạp), rồi `Linker.Link`, `CombinedSet.Build`, `DeathReconciler` (kèm nhóm Mã VN, nhân khẩu), `LinkCheck.Comparisons`, `Cascade.Population` (tuyến tỉnh). Ngày chốt mặc định là ngày khám mới nhất của HMED, không có HMED thì ngày chốt HIV INFO; `dataCutoff` là ngày chốt đang chọn ở các màn phân tích. Kết quả giữ theo tập tệp, tuyến, ngày chốt và tỉnh tham chiếu; bỏ khi khóa phiên. `link.cascade { …, filters, estimate }` tính chuỗi theo bộ lọc (địa bàn hiện tại/thường trú, tỉnh, xã, giới, nhóm tuổi) và số ước tính, kèm lựa chọn bộ lọc. `link.rows { …, list, filter, offset, limit }` trả một trang của một danh sách (từ bước G6, §17.1). Tuyến được kiểm tra ở C#: Viện, Trung ương nhận `link.forbidden`; tuyến xã gọi `link.cascade` cũng vậy. Lỗi khác: `link.noSource` (chưa có HMED, và ở tuyến xã chưa có cả Sổ A6), `link.invalid`, `analysis.noData` |
| Dữ liệu định danh | `LinkBridge.RunJson`, `LinkBridge.RowsJson` (`LinkBridge.Rows.cs`) | Danh sách (so sánh song song, CMND 9 số, rà soát CCCD, chưa ghép được, tử vong) có họ tên, mã hồ sơ HIV INFO và mã OPC như concept đã duyệt; chỉ trả ở các tuyến được dùng màn này (xã, tỉnh; Trung ương từ 2.0.3). `link.run` chỉ trả số tổng và số dòng của từng danh sách theo từng bộ lọc (`counts`), không có trường định danh; các dòng lấy theo trang qua `link.rows` |
| Màn Ghép nối | `web/app/src/screens/analysis/Link.tsx`, `LinkTable.tsx`, `work/link.ts`, `work/useLink.ts`, `AppShell.tsx` | Đầu màn: dòng nguồn, viên Tỉnh tham chiếu (chỉ khi HMED thuộc từ hai tỉnh), viên Ngày chốt. Dải số (có ở cả hai, chỉ HIV INFO, chỉ HMED, khớp nhiều); Việc cần làm ưu tiên (`renderSummary`: rà soát cập nhật tử vong, ca tử vong cần xác minh ở tuyến xã hoặc lệch tử vong HIV INFO – OPC ở tuyến tỉnh, khớp nhiều, lệch trạng thái, rà soát CCCD/CMND, chưa ghép được; bấm để cuộn tới mục, mục tử vong ở tuyến xã mở màn Tử vong A6 đúng phạm vi); tầng ghép (bấm để lọc bảng so sánh); trạng thái quản lý OPC (toàn bộ, đã ghép); chuỗi 95-95-95 và bảng cách tính với bộ lọc, ước tính (tuyến tỉnh); bộ dữ liệu chung và kết nối điều trị; so sánh song song (nút cảnh báo, lọc theo tầng, cờ và đề xuất); đối soát tử vong HIV INFO – OPC (khi không dùng Sổ A6); lệch trạng thái; chưa ghép được; rà soát CCCD/CMND; quy tắc áp dụng. Bảng lấy 50 dòng mỗi lần qua `link.rows` (bộ lọc chạy ở C#), bấm để lấy thêm. Không có HMED (tuyến xã chỉ có Sổ A6): lời nhắn và nút mở Nguồn dữ liệu |
| Màn Tử vong A6 | `web/app/src/screens/analysis/A6.tsx` | Dùng chung kết quả `link.run`. Sáu số (tử vong HIV INFO, OPC, Sổ A6, khớp ba nguồn, cần xác minh, bỏ trị/mất dấu cần rà soát); lối tắt HIV INFO cần rà soát cập nhật tử vong; ma trận TH1–TH6 (bấm để lọc), việc cần làm theo trường hợp, ghi chú dòng Sổ A6 chưa ghép, khớp nhiều, sau ngày chốt; danh sách rà soát lọc theo phạm vi của HEAD 1.0 thêm "Nguyên nhân cần xem lại" của concept |

Chưa làm ở bước này: nguồn TT05 cho chuỗi 95-95-95 (chờ module TT05). Bốn tệp xuất đối soát: bước G5, §13.8.

**Tuyến Trung ương (D02, 2.0.3, 18/12/2026; `LECH-33`, phương án A của `docs/ke-hoach/2.0.3/T4_GHEP_NOI_TW.md`).** `LinkBridge.Allowed` gồm `XA`, `TINH`, `TW`; tuyến Viện vẫn bị từ chối (`link.forbidden`: "Ghép nối chỉ dùng ở tuyến xã, tuyến tỉnh và tuyến Trung ương."). Sổ A6 và sổ đối soát tử vong A6 vẫn chỉ ở tuyến xã. Mục "Ghép nối HMED" hiện ở tuyến Trung ương (`AppShell.tsx`, `navFor`).

| Phần | Tệp | Ghi chú |
|---|---|---|
| Tỉnh tham chiếu | `LinkBridge.cs` (`PicksReference`, `National`, `ReferenceChoices`, `TierJson`), `CombinedSet.Build(..., national)` | Mặc định **"Toàn quốc"** = tỉnh tham chiếu trống: không chia trong tỉnh / ngoại tỉnh ở nhóm "Có ở HMED, không có ở HIV INFO" (cột thẩm quyền ghi "Không rõ"), kể cả khi các tệp HMED chỉ thuộc một tỉnh (tuyến tỉnh khi đó lấy tỉnh đó làm tỉnh tham chiếu như HEAD 1.0). Chọn được **một tỉnh** trong `source.provinceChoices`: các tỉnh của HMED (`hmedProvinces`) và của HIV INFO (nơi ở hiện tại, thường trú), gộp theo tên đã chuẩn hóa, xếp theo tiếng Việt; chọn một tỉnh thì kết quả bằng tuyến tỉnh với cùng tỉnh tham chiếu. Nhiều tỉnh một lúc: chưa làm. `tier` của `link.run` thêm `reference`, `national`, `provinceKey` |
| Chuỗi 95-95-95 | `LinkBridge.ShowsCascade`, `web/app/src/work/useLink.ts` (`useCascade`), `Link.tsx` (`cascadeScope`) | Bật ở tuyến Trung ương. Mẫu số (`Cascade.Population`) là mọi người nhiễm trong HIV INFO đã nạp, không phụ thuộc tỉnh tham chiếu (như tuyến tỉnh), nên ở "Toàn quốc" là toàn bộ dữ liệu đã nạp, mọi tỉnh: hiện kèm ghi chú phạm vi "chỉ là số cả nước khi đã nạp dữ liệu cả nước". Chọn một tỉnh thì giao diện lọc sẵn bộ lọc tỉnh (nơi ở hiện tại) theo `provinceKey`; người dùng đổi được |
| Xuất định danh | `AnalysisBridge.Reports.cs` (`Exported`) | Ba sổ `reconciliation`, `warnings`, `combined` ở tuyến Trung ương ghi `export.identified` đủ 5 trường như C05 (`tier`, `tierLabel`, `account`, `type`, `rows`); `deaths` bị từ chối |
| Giao diện | `Link.tsx` (`LocalProvincePill`), `work/link.ts`, `dev/mockLink.ts`, `dev/mockHost.ts` | Viên "Tỉnh tham chiếu" luôn hiện ở tuyến Trung ương, mặc định "Toàn quốc". Ảnh: `docs/ke-hoach/2.0.3/anh/D02_tw_ghep_noi_toan_quoc.png`, `D02_tw_ghep_noi_mot_tinh.png`, `D02_tw_nhat_ky_xuat.png` (dữ liệu giả) |

Kiểm thử: `LinkBridgeTests` (`Trung_uong_links_with_national_or_one_reference_province`, `Trung_uong_national_never_splits_by_reference_province`, `Trung_uong_exports_log_identified_with_five_fields`; tuyến Viện và sổ A6 vẫn bị từ chối), `web/app/src/screens/analysis/link.d02.test.tsx`. Kết quả tuyến xã, tỉnh không đổi: `LinkageParityTests`, `oracle/linkage-probes.cjs` giữ nguyên.

Kiểm thử: `tests/Head.App.Tests/LinkBridgeTests.cs` nạp các tệp HIV INFO, HMED, Sổ A6 giả của `oracle/make-synth-linkage.cjs` qua `WorkBridge` rồi so `link.run`, `link.cascade` với kết quả HEAD 1.0 của cả 9 lượt trong `oracle/out/linkage.oracle.json` (cặp ghép, so sánh song song, bộ dữ liệu chung, kết nối điều trị, đối soát tử vong, 16 bộ lọc chuỗi 95-95-95 mỗi lượt tuyến tỉnh; tệp Sổ A6 lỗi bị từ chối khi nạp với lý do của HEAD 1.0); kiểm tra tuyến, thiếu nguồn, tham số sai, khóa phiên. Cài sáu lỗi thử vào `LinkBridge` (bỏ nhân khẩu tử vong, bỏ tỉnh tham chiếu, sai ngày chốt dữ liệu, bỏ ước tính, đảo thứ tự Sổ A6, sai ngày chốt mặc định): kiểm thử bắt cả sáu. `web/app/src/work/link.test.ts` kiểm các hàm hiển thị (lệch tử vong hai nguồn, phạm vi danh sách, việc cần làm theo tuyến, lọc so sánh, chuỗi 95-95-95, dòng nguồn Sổ A6). Máy chủ giả có `link.run`, `link.rows` (từ bước G6), `link.cascade`, nạp Sổ A6 (`dev/mockLink.ts`; `&data=1&tier=XA` để vào tuyến xã có sẵn Sổ A6). Đã thử trên trình duyệt với máy chủ giả ở tuyến tỉnh và tuyến xã: đủ các mục, lối tắt sang Tử vong A6, nạp thêm Sổ A6 và tệp bị từ chối; không có lỗi.


### 12.16. Bản đồ: tầng Trung ương → tỉnh → xã (D10, 2.0.3, 18/12/2026)

Ở tuyến Trung ương và tuyến Viện, trên bản đồ dịch tễ và bản đồ chất lượng có thanh đường dẫn "Toàn quốc › Tỉnh X › Xã Y" (gốc ở tuyến Viện là vùng của Viện) và nút "Lên một tầng". Tuyến xã, tỉnh không có thanh này. Ảnh: `docs/ke-hoach/2.0.3/anh/D10_tang_toan_quoc.png`, `D10_tang_tinh.png` (dữ liệu giả).

| Phần | Tệp | Ghi chú |
|---|---|---|
| Tầng | `web/app/src/work/mapDrill.ts` | Mỗi tầng là một lần bấm trên bản đồ: bấm tỉnh (lớp tỉnh) đặt Tỉnh/TP của Bộ lọc chung, bấm xã đặt bộ lọc xã (như trước). Ngăn xếp nhớ giá trị bộ lọc trước mỗi lần bấm; "Lên một tầng", hoặc bấm một mục của đường dẫn, trả lại đúng bộ lọc đó (ví dụ ba tỉnh đã chọn trước khi bấm một tỉnh). Bộ lọc đổi ở thanh Bộ lọc thì tầng không còn khớp bị bỏ, và tầng được suy ra lại từ bộ lọc: bản đồ còn một tỉnh thì có tầng tỉnh (lên thì bỏ lọc tỉnh); có lọc xã thì có tầng "Xã đã lọc" |
| Nhớ khi đổi màn | `shell/AppShell.tsx` | Ngăn xếp giữ ở khung chính, cạnh Bộ lọc chung (dùng chung cho Tình hình dịch, Chất lượng dữ liệu, Báo cáo). Đổi tệp HIV INFO hoặc đổi tuyến thì về gốc |
| Thẻ bản đồ | `screens/analysis/MapCards.tsx` (`DrillBar`, `usePick`) | Thanh đường dẫn nằm trên bản đồ; mục cuối là tầng đang xem, các mục trước bấm được; nút "Lên một tầng" tắt ở gốc |
| Ảnh và tệp Excel | `work/mapPicture.ts`, `AnalysisBridge.Charts.cs` (`MapPicture`, `MapSheet`) | Ảnh gửi kèm `layer` (lớp đang vẽ) và `path` (tầng đang xem, tối đa 300 ký tự, không có ký tự điều khiển; sai thì `invalid_params`). Ảnh ghi tầng ở dòng trên chú giải. Trang Excel của bản đồ ghi "Tầng: …" ở đầu dòng ghi chú; ở lớp tỉnh, bảng có một dòng mỗi Tỉnh/TP trong bộ lọc (tiêu đề "Bản đồ chỉ số HIV theo tỉnh/thành phố"), số tính theo Tỉnh/TP của hồ sơ như lớp tỉnh trên màn (`LECH-36`); ở lớp xã và chế độ PHCR, bảng theo xã như trước. Thiếu hai trường (bản cũ) thì như 2.0.2. Màn Báo cáo dùng cùng lớp và tầng (`MapChoice.path`) |

Tập tỉnh của tệp Excel biểu đồ giữ như HEAD 1.0 (chỉ tỉnh có hồ sơ, `DrawsAllProvinces`), kể cả khi bản đồ trên màn ở tuyến Trung ương vẽ đủ 34 tỉnh: bảng lớp tỉnh của tệp chỉ có các tỉnh có hồ sơ. Câu hỏi mở cho chủ dự án (báo cáo đợt 4).

Kiểm thử: `web/app/src/work/mapDrill.test.ts` (tuyến có tầng, khớp và bỏ tầng khi bộ lọc đổi, lên một tầng trả lại bộ lọc cũ), `AnalysisBridgeTests.D10_map_sheet_follows_layer_and_level_being_viewed` (lớp tỉnh theo tỉnh, lớp xã theo xã kèm tầng, bản cũ không đổi, PHCR luôn theo xã, tham số sai bị từ chối).

### 12.17. Bản đồ: tự chỉnh màu và thang đo (D11, 2.0.3, 18/12/2026)

Viên "Màu, thang" cạnh viên Chỉ số của bản đồ dịch tễ và bản đồ chất lượng mở khung chỉnh: bảng màu (4 bảng mỗi bản đồ), cách chia thang (Mặc định, Chia đều, Phân vị, Tự nhập), số mức 4–7, các ngưỡng khi tự nhập; nút "Mặc định" trả về màu và thang như trước. Chế độ Cảnh báo dịch (PHCR) không có viên này: màu đỏ, vàng, xám mang nghĩa nghiệp vụ.

| Phần | Tệp | Ghi chú |
|---|---|---|
| Kiểu và thang | `web/app/src/work/mapStyle.ts`, `communeMap.ts` (`mapPaint`, `metricFill`, `qualityFill`, `metricLegend`, `qualityLegend`) | Ba kiểu riêng: bản đồ dịch tễ chỉ số đếm ca (`epiCount`), chỉ số tỷ lệ (`epiPercent`), bản đồ chất lượng (`quality`). Kiểu mặc định (cách chia Mặc định, bảng màu đầu) giữ đúng biến màu và thang như HEAD 1.0; kiểu khác là `LECH-37`. Cách chia Mặc định với bảng màu khác: giữ thang 5 mức, đổi màu. Chia đều: tỷ lệ chia 0–100%, đếm ca chia 0 tới số lớn nhất đang vẽ. Phân vị: ngưỡng tại các phân vị của giá trị đang vẽ (trong bộ lọc; đếm ca bỏ số 0 vì 0 ca có màu riêng); ngưỡng trùng được gộp nên có thể ít mức hơn. Tự nhập: ngưỡng dưới của mức 2 trở đi. Nhãn chú giải "<a", "a–<b", "≥c" |
| Bảng màu | `mapStyle.ts` (`PALETTES`) | Xanh dương, Xanh lá, Cam đỏ, Tím (theo ColorBrewer Blues, Greens, OrRd, Purples), Xanh – vàng – đỏ (mặc định của bản đồ chất lượng). Mã màu cố định, dùng chung cho giao diện sáng, tối và ảnh xuất. Phép thử kiểm: độ sáng giảm dần, hai mức kề nhau có tỷ lệ tương phản ≥ 1,15, mức đậm nhất ≥ 4,5 với nền trắng, ở mọi số mức 4–7 |
| Lưu theo tài khoản | `SessionBridge.cs`, `MapStyles.cs`, `work/useMapStyles.ts` | `prefs.set` khóa `ui.mapStyle.epiCount`, `ui.mapStyle.epiPercent`, `ui.mapStyle.quality` với chuỗi JSON `{ palette, method, levels, thresholds }`, lưu trong CSDL mã hóa của tài khoản. C# kiểm cùng quy tắc với giao diện (`styleError`): bảng màu của bản đồ, cách chia, số mức 4–7; tự nhập thì đủ số mức − 1 ngưỡng không âm (tỷ lệ không quá 100), **tăng dần**; sai thì `invalid_params` kèm lý do |
| Giao diện | `screens/analysis/MapStylePanel.tsx`, `MapCards.tsx` | Khung chỉnh báo lỗi ngay khi ngưỡng không tăng dần và tắt nút "Áp dụng" |
| Ảnh xuất | `work/mapPicture.ts` | Ảnh bản đồ (Excel biểu đồ, trình chiếu, màn Báo cáo) vẽ màu và chú giải theo kiểu đã chọn |

Kiểm thử: `web/app/src/work/mapStyle.test.ts` (ngưỡng không tăng dần bị từ chối ở giao diện và máy chủ giả, bảng màu đọc được, chia đều, phân vị, tự nhập, màu và chú giải theo kiểu, mặc định không đổi), `SessionPreferenceTests.D11_*` (lưu theo tài khoản; 12 trường hợp sai bị từ chối, trong đó ngưỡng không tăng dần).

### 12.18. Bản đồ: chép ảnh vào bộ nhớ tạm (D12, 2.0.3, 18/12/2026)

Nút "⧉ Chép ảnh" nằm ngay sau nút "⤓ Excel" của bản đồ dịch tễ và bản đồ chất lượng. Ảnh chép là đúng ảnh gửi kèm tệp Excel (rộng 1800 điểm, nền trắng, cùng chỉ số, lớp, tầng `LECH-36`, màu và thang `LECH-37`), để dán vào Word, PowerPoint, Zalo. Webview **vẫn tắt** quyền dùng bộ nhớ tạm từ JavaScript (`SetJavascriptClipboardAccessEnabled(false)`, §12.7): giao diện gửi ảnh qua cầu nối, C# ghi vào bộ nhớ tạm của hệ điều hành. Chỉ ghi, không đọc bộ nhớ tạm.

| Phần | Tệp | Ghi chú |
|---|---|---|
| Lệnh cầu nối | `Program.cs` (`app.copyImage { png }`), `ClipboardImage.cs` | `png` là tệp PNG dạng base64. Chỉ khi phiên mở (`locked`); thiếu, không phải PNG, quá 16 MB thì `invalid_params`; hệ điều hành không nhận thì `clipboard.failed` "Không chép được ảnh. Thử lại sau giây lát." |
| Windows | `ClipboardImage.cs` (user32) | Ghi hai định dạng trong một lần mở: "PNG" (định dạng đăng ký, Office, trình duyệt, Zalo đọc được) và CF_DIB 24 bit (Paint, ứng dụng cũ). CF_DIB dựng bằng bộ giải PNG tối thiểu (`PngImage`: 8 bit, RGB hoặc RGBA, không xen dòng, đúng kiểu ảnh canvas tạo ra); ảnh kiểu khác thì chỉ ghi "PNG" |
| macOS | `ClipboardImage.cs` (`MacPasteboard`) | NSPasteboard chung, kiểu `public.png`, gọi qua `objc_msgSend`; không ghi tệp tạm |
| Ubuntu, Linux | `ClipboardImage.cs` | Wayland: `wl-copy --type image/png`; X11: `xclip -selection clipboard -t image/png`. `xsel` (dùng được cho "Chép bảng") không ghi được ảnh |
| Ẩn nút | `host.info` → `clipboardImage`, `AppShell.tsx` → `canCopyImage` | Nút chỉ hiện khi `clipboardImage` là true. Windows, macOS luôn true. **Linux không có `wl-copy` (Wayland) hay `xclip` (X11) thì ẩn nút**: không có cách ghi ảnh vào bộ nhớ tạm mà không thêm gói hay mở quyền bộ nhớ tạm cho webview. Cài một trong hai gói (`sudo apt install wl-clipboard` hoặc `xclip`) rồi mở lại HEAD thì nút hiện |
| Giao diện | `ChartExcelButton.tsx` (`ChartCopyButton`, `copyPicture`), `MapCards.tsx` | Dùng chung khóa nút và thanh báo với xuất Excel; xong báo "Đã chép ảnh bản đồ. Dán (Ctrl+V) vào Word, PowerPoint hay tin nhắn.", lỗi báo "Không chép được ảnh: …" |

HEAD 1.0 không có nút này; số liệu và ảnh không đổi nên không có mã LECH. Kiểm thử: `ClipboardImageTests` (giải PNG qua cả năm bộ lọc, RGB và RGBA; từ chối PNG không giải được; CF_DIB dòng dưới lên, BGR, trộn nền trắng; từ chối tệp không phải PNG, quá lớn; ghi thật qua `xclip` rồi đọc lại đúng từng byte khi máy có X11 và `xclip`), `web/app/src/screens/analysis/copyImage.d12.test.tsx`. Đã thử trên Ubuntu X11 (Xvfb, `xclip`); Windows, macOS chưa thử trên máy thật.

### 12.19. Hướng dẫn sử dụng và phiên bản 2.0.3 (D14, 18/12/2026)

Hộp thoại của nút Góp ý có thêm nút "Hướng dẫn sử dụng". Phím F1 ở mọi màn sau khi mở khóa cũng mở hướng dẫn. Hướng dẫn mở dạng khung bên phải, cùng kiểu khung trượt danh sách hồ sơ, và nhảy tới mục của màn đang xem. Nội dung là chữ tĩnh trong gói giao diện: không gọi cầu nối, không cần mạng, không có dữ liệu thật hay ảnh có định danh.

| Phần | Tệp | Ghi chú |
|---|---|---|
| Nội dung | `web/app/src/help/helpContent.ts` | Khung mục lấy từ HEAD 1.0 (`legacy/src/modules/help/help.js`, `tips.js`; không sửa `legacy/`), viết lại cho 2.0.3. Có 15 mục: Giới thiệu, Bắt đầu nhanh, Chuẩn bị dữ liệu, Bộ lọc chung và kỳ báo cáo, Tình hình dịch, Bản đồ và PHCR, Chất lượng dữ liệu, Báo cáo, Ghép nối, Phân tích HMED, Thông tư 05, Tử vong A6, An toàn dữ liệu, Xử lý sự cố, Phiên bản. Các mục nói về: định danh ở tuyến Trung ương (`LECH-22`); mẫu query HIV INFO; Phụ lục 4 TT07; PHCR (đỏ, vàng, xám, không đổi màu được); dân số và số ước tính theo địa bàn (`LECH-27`, `LECH-34`); 95-95-95; biểu đồ khi kỳ nằm trong một năm (`LECH-35`); ghép nối ở tuyến Trung ương (`LECH-33`); tầng, màu, chép ảnh của bản đồ (D10–D12); xử lý lỗi (nạp lại bộ dữ liệu nạp bằng bản trước 2.0.2, cửa sổ chậm khi dữ liệu lớn theo §17.2) |
| Ẩn theo tuyến | `helpFor(tier)` | Mục hoặc đoạn có `tiers` chỉ hiện ở các tuyến đó, như `data-help-tiers` của HEAD 1.0. Ví dụ: Thông tư 05 ẩn ở tuyến Xã; Tử vong A6 chỉ có ở tuyến Xã; Ghép nối ẩn ở tuyến Viện; thẻ 95-95-95 ẩn ở tuyến Xã; tầng bản đồ chỉ có ở tuyến Viện và Trung ương |
| Khung | `web/app/src/help/HelpPanel.tsx`, `shell/Feedback.tsx`, `shell/AppShell.tsx` | Mục lục bên trái. Ô tìm không phân biệt dấu. Esc hoặc bấm ra ngoài để đóng |
| Phiên bản | `Directory.Build.props`, `web/app/package.json`, `ui/brand.ts` | 2.0.3. README bỏ "trợ giúp" khỏi mục "Chưa có" |

Ảnh: `docs/ke-hoach/2.0.3/anh/D14_huong_dan.png` (tuyến Trung ương, dữ liệu giả).

Kiểm thử: `web/app/src/help/help.d14.test.tsx` kiểm năm điều:

- mục và đoạn ẩn đúng theo từng tuyến;
- có đủ các chủ đề của 2.0.3;
- nội dung không có dãy số dài (mã ca, CCCD, số điện thoại) và không có địa chỉ thư;
- khung mở đúng mục của màn, tìm không phân biệt dấu, Esc đóng khung;
- nút Góp ý mở được hướng dẫn mà không gọi cầu nối.
---

### 12.20. Nâng cấp thao tác bàn phím và cửa sổ nhỏ (UX01, 26/12/2026)

Rà soát 18 màn ở cửa sổ tối thiểu 1100 × 700, sáng và tối, theo bộ quy tắc UX của `ui-ux-pro-max-skill` (ưu tiên 1, 2, 5, 9, 10), axe-core và Chromium. Giữ nguyên concept đã duyệt ở §12.6: không đổi token màu, phông, thang chữ, nhóm điều hướng. Bộ quy tắc đó gợi ý bảng màu và phông khác (Fira Sans); không áp dụng vì trái §12.2. Không đổi C#, cầu nối và cách tính số liệu.

| Vấn đề đo được | Cách sửa | Tệp |
|---|---|---|
| Tab thoát ra sau hộp thoại (Đổi mật khẩu: lần thứ 7; Hướng dẫn: lần thứ 1); đóng xong mất tiêu điểm | `useModalFocus`: đưa tiêu điểm vào, Tab đi vòng, đóng thì về nút đã mở. Dùng cho `Dialog`, Hướng dẫn, danh sách hồ sơ, gộp trùng. Hộp thoại không có `autoFocus` thì chính khung nhận tiêu điểm, để Enter không bấm nhầm nút đầu. Đang mở hộp thoại thì F1 không mở Hướng dẫn (trước đây hiện khuất phía sau) | `ui/focus.ts` |
| 20 lần Tab mới tới nội dung | Nút "Đến nội dung chính", chỉ hiện khi nhận tiêu điểm | `shell/AppShell.tsx` |
| Nhóm lựa chọn không nhận phím mũi tên | `onRadioKey`: mũi tên, Home, End chuyển tiêu điểm; Enter hoặc phím cách mới chọn, vì nhiều lựa chọn chạy lại phân tích | `ui/focus.ts` |
| Vòng tiêu điểm 1 px, trùng màu trên thanh điều hướng, mất ở chế độ tương phản cao của Windows | Vòng 2 px, trắng trên nền xanh, có viền cho chế độ tương phản cao | `index.css` |
| Chữ phụ của thẻ tuyến đang chọn 4,18:1 | Dùng `--color-muted-chosen` có sẵn (từ 4,5:1) | `TierPicker.tsx` |
| Nhãn biểu đồ rộng co còn 7,5 px | `useFitWidth`: vẽ theo chỗ thật có thay vì co SVG (nay 9,5 px trở lên) | `ui/useFitWidth.ts` |
| Tiêu đề màn, tiêu đề thẻ bị ép thành 2–3 dòng; tên màn trên thanh tiêu đề bị cắt | Tiêu đề không co, nút xuống hàng; dưới 1240 px ẩn tên nhóm | `AppShell.tsx`, `ui/controls.tsx` |
| Ô chỉ số xuống hàng dính nhau, thừa vạch bên trái | `StatStrip` dùng chung cho 5 màn | `ui/controls.tsx` |
| Thanh điều hướng phải cuộn khi cửa sổ cao 700 px | Thu gọn khoảng cách ở cửa sổ thấp (`short:`) | `AppShell.tsx` |
| Bảng rà soát theo đơn vị mất cột tên khi cuộn ngang; ô đánh dấu 13 px | Ghim cột tên, cột số hẹp lại; ô đánh dấu 16 px | `ReviewCard.tsx`, `index.css` |

Ảnh trước và sau: `docs/ke-hoach/2.0.3/anh/UX01_truoc_sau.png` (dữ liệu giả).

Kiểm thử: `ui/focus.test.tsx` (vào khung, đi vòng, trả tiêu điểm, hộp thoại chồng nhau, nút mở không còn, phím mũi tên không tự chọn), `ui/useFitWidth.test.tsx`.

Chưa làm: nhãn 9,5–10,5 px trong biểu đồ còn nhỏ, tăng cỡ thì phải chỉnh lại cách chống chồng nhãn (C10); chưa thử trên WebView2, WKWebView, WebKitGTK và trình đọc màn hình thật.

### 12.21. Rà giao diện các màn mới của 2.1.0 (UX02, 26/12/2026)

Rà Thông tư 05 (bốn tuyến, mọi thẻ con), Báo cáo tỉnh, Chỉ tiêu và số ước tính, Ngưỡng kiểm tra ở 1100 × 700, sáng và tối, bằng dữ liệu giả của `src/dev`. Không đổi C#, cầu nối, cách tính số liệu, token màu.

| Vấn đề | Cách sửa | Tệp |
|---|---|---|
| Có từ ba nguồn thì tên màn trên thanh tiêu đề bị ép còn một chữ | Tên màn không co; nhãn tuyến và nhãn dữ liệu co lại, tên đầy đủ vẫn có trong nhãn cho trình đọc màn hình | `AppShell.tsx`, `TitleBar.tsx`, `Tooltip.tsx` |
| Mục điều hướng khi rê chuột chỉ đạt tương phản 3,72:1 | Chữ chuyển trắng khi rê chuột | `AppShell.tsx` |
| Hàng thẻ con không nhận phím mũi tên | `Tabs` dùng chung cho ba màn, cùng quy ước với nhóm lựa chọn (§12.20) | `ui/controls.tsx` |
| Bốn thẻ tuyến xã xếp lệch 3 + 1 | Hai cột, từ 1280 px thì bốn cột | `Tt05Commune.tsx` |
| Tiêu đề thẻ số nhảy từ cấp 1 sang cấp 3 | Dùng cấp 2 | `Tt05.tsx`, `Tt05Commune.tsx` |
| Cột Tuyến trong nhật ký xuất bị cắt chữ | Chia lại bề rộng cột | `Settings.tsx` |
| Màu Chuỗi 95-95-95 ghi cứng, không đổi theo giao diện tối | Dùng token `muted`, `s-a`, `q4`, `ok` | `Epidemic.tsx` |

Kiểm thử: `ui/focus.test.tsx` (hàng thẻ con).

### 12.22. Biểu đồ ca mới phát hiện và tử vong (UX03, 26/12/2026)

Mockup duyệt 26/12/2026, phương án A: một khung, cột nhạt. Dùng chung `YearChart` với thẻ Bắt đầu điều trị ARV ở màn Phân tích HMED. Số liệu, tệp Excel và tệp trình chiếu không đổi.

- Cột dùng `s-c`, viền `s-a` 1 px để rõ mép trên nền trắng; ô chú giải có cùng viền.
- Có đường tỷ lệ thì số ca mới nằm ở chân cột. Có điểm nào của một trong hai đường cách chân dưới 23 đơn vị thì cả biểu đồ ghi số ở đầu cột, để các số thẳng hàng. Không có đường tỷ lệ (theo tháng, HMED) thì số ở đầu cột như trước.
- `LabelPlacer.avoidLine`: nhãn chọn chỗ không bị đường đi qua; hết chỗ thì vẫn hiện số, nhờ viền halo.
- Tỷ lệ giữ nét đứt và trục phải, chấm rỗng.

Ảnh trước và sau: `docs/ke-hoach/2.1.0/anh/UX03_truoc_sau.png` (dữ liệu giả). Kiểm thử: `ui/yearChart.test.tsx`.

### 12.23. Đầu màn Tình hình dịch và mục lục ghim (UX04, 26/12/2026)

Mockup duyệt 26/12/2026, phương án A. Trang dài khoảng 9.200 px ở cửa sổ nhỏ nhất (1100 × 700), trước đây chỉ có cách cuộn. Số liệu và cách tính không đổi.

- **Mục lục ghim** (`SectionNav`): Tổng quan, Bản đồ, Diễn biến, So sánh, Ca mới, Còn sống, Tử vong. Hàng bám mép trên vùng cuộn, tô mục đang xem (`aria-current`), giữ luôn công tắc Nhãn số liệu. Bấm thì cuộn tới phần đó và đưa tiêu điểm vào tiêu đề; máy đặt giảm chuyển động thì nhảy thẳng. Vùng cuộn có `scroll-pt` để phần tử được Tab tới không nằm dưới hàng này.
- Vừa bấm mục nào thì tô mục đó tới khi người dùng tự cuộn: ở màn hình lớn, hai phần cuối cùng nằm trong một màn nên vị trí cuộn không phân biệt được.
- **Phễu dữ liệu** thu còn một dòng: dòng trong phạm vi, số ca được tính, số đã bỏ. "Xem 6 bước" mở từng bước, bấm bước để xem danh sách như trước (tuyến Viện vẫn không mở được danh sách). Công tắc Gộp trùng bằng HEAD của tuyến Trung ương luôn hiện.
- **Ngày chốt** chuyển lên dòng nguồn dữ liệu cạnh tên màn.
- **Năm chỉ số một hàng** khi dải hẹp hơn 850 px: bỏ vòng ARV, vì số phần trăm đã có ngay bên cạnh. Ngưỡng tính theo bề rộng dải (container query), không theo cửa sổ.

Ảnh trước và sau: `docs/ke-hoach/2.1.0/anh/UX04_truoc_sau.png` (tuyến Trung ương, 1100 × 700, dữ liệu giả). Kiểm thử: `sectionNav.test.tsx`, `epidemic.c03.test.tsx`.

### 12.24. Màn Chất lượng dữ liệu và đầu thẻ bản đồ (UX05, 26/12/2026)

Mockup duyệt 26/12/2026: bản đồ phương án B, có mục lục. Số liệu và cách tính không đổi.

- **Chất lượng dữ liệu** theo thứ tự: tổng quan (tỷ lệ hồ sơ không có vấn đề, trùng, CCCD), cảnh báo cột ngày, rồi mới tới Rà soát theo trách nhiệm. Mục lục ghim dùng lại `SectionNav` (§12.23): Tổng quan, Rà soát, Thiếu, trùng, Lỗi logic, Nhiễm mới, Bản đồ.
- **Thẻ bản đồ** ở cả hai màn: Excel và Chép ảnh lên hàng tiêu đề (`aside`), các nút chọn xuống hàng dưới (`Card` có thêm `tools`). Đầu thẻ còn hai hàng ở mọi tuyến, từ 1100 px, kể cả khi chọn chỉ số có tên dài nhất.
- Để đủ chỗ: viên Chỉ số tự co, tên cắt bằng "…" và hiện đủ khi rê chuột (`PillMenu shrink`); viên "Màu, thang" chỉ ghi giá trị khi khác mặc định, tên đọc của nút vẫn đủ (`hideValue`).
- Bảng rà soát có `isolate`: hàng tiêu đề dính của bảng không đè lên mục lục ghim.

Ảnh trước và sau: `docs/ke-hoach/2.1.0/anh/UX05_truoc_sau.png` (dữ liệu giả). Kiểm thử: `sectionNav.test.tsx`, `mapHeader.test.tsx`.

### 12.25. Câu kết luận, tăng giảm theo nhóm, số cần thêm (UX06, 27/12/2026)

Mockup duyệt 27/12/2026: 1A, 2B và thẻ 95-95-95. Ba phần đều ở màn Tình hình dịch. Không số cũ nào đổi; báo cáo Word, trình chiếu và Excel 19 bảng giữ nguyên.

- **Câu kết luận** dưới tên bốn thẻ Ca mới "Trong kỳ" (`work/conclusion.ts`), kèm cột hoặc thanh được nêu tô đậm. Quá nửa thì "chiếm", không thì "cao nhất". Không có câu khi: dưới 20 ca, "Không rõ" từ 20% trở lên, đồng hạng, hoặc nhóm lớn nhất là "Khác". Ngưỡng 20 ca như cảnh báo kết nối ARV (`IssueFinder`); ngưỡng 20% **chưa có căn cứ chuyên môn, chờ người phụ trách chốt**.
- **Thẻ "Ca mới tăng, giảm ở nhóm nào"** (`MovementCard.tsx`, `NewCaseMovement.cs`), cạnh "Hai năm cuối kỳ": theo đối tượng, tuổi, đường lây, địa bàn (Tỉnh theo xã, Viện và Trung ương theo tỉnh, Xã không có). Cùng số và cùng quy tắc cùng kỳ hoặc cả năm với "Hai năm cuối kỳ"; mỗi cách chia cộng lại đúng tổng. Thanh hai phía từ 0, không dùng thác nước vì phải cắt trục. Quá 7 nhóm thì hiện 3 tăng, 3 giảm nhiều nhất và gộp phần còn lại; Excel (`newMovement`) có đủ. Nhóm chênh dưới 5 ca thì chỉ báo tổng. Ẩn thẻ khi một trong hai năm dưới 20 ca; năm cuối chưa đủ 12 tháng mà so cả năm thì nói lý do.
- **Chuỗi 95-95-95** thêm cột "Cần thêm": 95% mẫu số, làm tròn lên, dùng lại `Tt05Goal95.Lacking`. Tính riêng từng bước, không cộng. Tệp không có số ARV hoặc tải lượng thì ghi "chưa có", không báo thiếu. Phần chưa ức chế tách ba loại: chưa có tải lượng trong 12 tháng, có kết quả nhưng chưa ức chế, kết quả không đọc được. Bảng Excel của thẻ có thêm cột này. Bố cục theo bề rộng thẻ, không theo cửa sổ.

Màu tăng, giảm là xanh đậm, xanh nhạt, không dùng xanh lá và đỏ: ca mới tăng có thể do xét nghiệm nhiều hơn.

Ảnh trước và sau: `docs/ke-hoach/2.1.0/anh/UX06_truoc_sau.png` (dữ liệu giả). Kiểm thử: `conclusion.test.ts`, `movement.test.tsx`, `AnalysisBridgeTests` (UX06), `UpgradeTests`.

## 13. Xuất tệp (Head.Export)

| Tệp | Tên tệp hiện tại | Cách làm trong HEAD 2.0 |
|---|---|---|
| Báo cáo 19 bảng | `Bao_cao_HIV_YYYYMMDD.xlsx` | **Đã làm** (13.1): `XlsxWriter` + `ReportWorkbook`, sheet "Bo loc" đầu tiên |
| Báo cáo theo tuyến (Word, Excel NĐ30) | `Bao_cao_HIV_tuyen_xa_…`, `…_tuyen_tinh_…`, `…_khu_vuc_…`, `…_toan_quoc_…` | **Đã làm** (13.3): `Nd30Payload` + `Nd30Xa`, `Nd30Tier`, chép cách sinh XML của `nd30-core.js`, `report-xa.js`, `report-tier.js` |
| Biểu đồ ra Excel | `HEAD_BieuDo_…` | **Đã làm** (13.4): `EpiCharts` + `ChartWorkbook`, biểu đồ gốc Excel, bản đồ là ảnh do giao diện vẽ |
| Danh sách chất lượng | `Danh_sach_chat_luong_du_lieu_…` | **Đã làm** (13.2): `QualityWorkbook`, sheet "Muc luc" rồi mỗi mục một sheet, ô gây lỗi tô đỏ; chỉ tuyến được xuất định danh |
| Gộp trùng | `HEAD_DS_gop_trung_…` | **Đã làm** (13.2): `DedupList` + `DedupWorkbook`; chỉ tuyến được xuất định danh |
| Quyết định gỡ trùng | `HEAD_quyet_dinh_go_trung_…` | **Đã làm** (§12.11 đợt 2): `DedupDecisionFile`, `analysis.exportDedupDecisions`; chỉ tuyến được xuất định danh (`XA`, `TINH`, `TW`) |
| Phụ lục 4 TT07 (Word, Excel) | `Phu_luc_4_TT07_…` | **Đã làm** (§13.9): `Tt07Appendix4` + `Tt07Export` (dùng lại `Nd30Word` và `XlsxWriter`), 6 tùy chọn công thức Đ1–Đ6 theo quý/năm; cả 4 tuyến |
| Trình chiếu | `Trinh_chieu_HIV_…`, `Trinh_chieu_HMED_…` | **Đã làm** `Trinh_chieu_HIV` (13.5): `SlideDeck` + `PptxChart`, chép cách ghi của PptxGenJS 4.0.1 (không dùng Open XML SDK); **đã làm** `Trinh_chieu_HMED` (13.7): `HmedDeck` dùng chung `SlideDeck` |
| Tổng hợp HMED | `Tong_hop_HMED_…` | **Đã làm** (13.7): `HmedWorkbook`, `XlsxWriter` rồi nhúng ảnh biểu đồ như `embedPngsIntoXlsx` |
| TT05 | `<tên gốc>_kiem_tra.xlsx` | **Đã làm đợt 0**. `src/Head.Export/Tt05/Tt05CheckWorkbook.cs` dùng `XlsxWriter` của `Head.Export` để xuất kết quả kiểm tra. G06 ghi phiên bản, danh mục quy tắc, ngưỡng, mẫu số tối thiểu, dấu hiệu thay đổi và cột góp ý dưới các phát hiện trên trang đầu. G07d thêm trang Đối chiếu nguồn chỉ ghi số tổng hợp. `TT05_Ca_da_dem.xlsx` chỉ có mã ca, yêu cầu xác nhận riêng và ghi nhật ký xuất định danh. |
| Ghép nối, đối soát | `HEAD_Danh_sach_doi_soat_…`, `HEAD_Ca_chua_khop_Canh_bao_…`, `HEAD_Bo_du_lieu_chung_…`, `HEAD_Doi_soat_tu_vong_A6_…` | **Đã làm** (13.8): `LinkWorkbooks`, `XlsxWriter`; chỉ tuyến xã, tuyến tỉnh; sổ tử vong chỉ tuyến xã |
| HTML nhúng | `HIV_Dashboard_Nhung_Web_…` | **Đã làm** (13.6): mã chạy và kiểu chép nguyên văn từ HEAD 1.0, vá riêng phần vẽ bản đồ (15/12/2026); C# dựng số liệu ô tổng hợp (`EmbedData`), quét rò rỉ định danh, nén gzip và Base64 (`EmbedPage`) |
| Biên bản V29 | Mẫu `bien_ban_v29.html` | Xem câu hỏi mở CH-04 |

Quy tắc chung:
- Tên tệp mặc định giữ như HEAD 1.0 để người dùng không phải làm quen lại.
- Mọi tệp xuất đi qua tập dữ liệu đã lọc, giống HEAD 1.0.
- Kiểm tra quyền xuất định danh ở C# (không chỉ ẩn nút trên giao diện).
- Chỉ ghi vào ổ cục bộ; từ chối đường dẫn mạng UNC như HEAD 1.0.
- Ghi `audit_log`: loại tệp, tên tệp, số dòng; không ghi đường dẫn đầy đủ. Tệp có định danh ghi loại `export.identified` gồm 5 trường (thời điểm, tuyến, tài khoản, loại tệp, số dòng; `LECH-22`).

### 13.1. Báo cáo 19 bảng (13/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Ghi xlsx | `src/Head.Export/Xlsx/XlsxWriter.cs`, `Xlsx/Parts/theme1.xml`, `metadata.xml` | Chép cách ghi của SheetJS 0.18.5 (`XLSX.write` của HEAD 1.0): thứ tự phần trong gói zip, ô chữ `t="str"` không có bảng chuỗi dùng chung, `xml:space="preserve"`, thoát ký tự điều khiển `_xhhhh_`, định dạng số 56 luôn có và định dạng riêng từ số 60, độ rộng cột theo `wch`, ngày theo mốc 1899 có lệch giờ địa phương (+30 giây như SheetJS), `ignoredErrors`. Hai phần cố định nhúng nguyên byte (`.gitattributes` đánh dấu `binary` để Git không đổi xuống dòng). Ngày giờ trong zip cố định (1980-01-01): cùng dữ liệu cho cùng tệp |
| Dựng sổ | `src/Head.Export/Reports/ReportWorkbook.cs` | Chép `la()`: trang "Bo loc" (tiêu đề theo tuyến, tuyến công tác, đơn vị, phạm vi so sánh, số đối chiếu KVPN hoặc ghi chú khi còn trống, nguồn, mốc tính còn sống, ngày chốt, ngày tạo theo giờ Việt Nam bỏ phần mili giây, bộ lọc đang áp dụng theo `mi`/`ln`, kỳ báo cáo, so sánh theo năm, ghi chú gộp trùng), rồi mỗi bảng một trang; tên trang theo `n()`; độ rộng cột 10–45. `FilterSummary` chép `mi` ("Loại ca …" khi chỉ bỏ 1–2 mục, "a, b, c và n mục khác") |
| Lưu tệp | `Program.cs` (`ExportReport`), `src/Head.App/ExportTarget.cs` | Photino 4.0.16 không điền sẵn được tên tệp trong hộp thoại lưu trên cả ba hệ điều hành, nên người dùng chọn thư mục và HEAD đặt tên `Bao_cao_HIV_yyyymmdd.xlsx` như HEAD 1.0; trùng tên thì thêm " (2)", " (3)"…, không ghi đè. Từ chối đường dẫn UNC và ổ mạng. Dựng tệp ở luồng nền, mỗi lúc một lần xuất. Nhật ký `export`: loại `report19`, tên tệp, số trang, số dòng, không có đường dẫn. Thư mục lần trước lưu ở cài đặt `export.folder` (CSDL mã hóa) để hộp thoại mở sẵn ở đó |

Khác HEAD 1.0: ở tuyến xã HEAD 1.0 xuất báo cáo tuyến xã (`HEADReportXa`) thay cho 19 bảng; HEAD 2.0 xuất 19 bảng ở mọi tuyến, báo cáo tuyến xã NĐ30 làm cùng các báo cáo theo tuyến. Số tham chiếu khu vực, cả nước lấy từ số người dùng đã lưu cho tuyến (thẻ "So với khu vực và cả nước" của màn Tình hình dịch); chưa nhập thì trang "Bo loc" ghi chú số còn trống (tuyến xã dùng số toàn tỉnh tính từ tệp). Bảng định dạng số của SheetJS trong HEAD 1.0 còn giữ định dạng của tệp đã nạp; HEAD 2.0 không chép điều này (xem `oracle/README.md`).

Kiểm thử: `tests/Head.Parity.Tests/ExportParityTests.cs` so 33 sổ do SheetJS của HEAD 1.0 ghi (`oracle/export-probes.cjs`: 28 lượt báo cáo từ `epi.oracle.json` với nguồn, bộ lọc, ngày giả; tên trang khó; chữ, số, ngày, hình dạng bảng) với `XlsxWriter`: mọi phần giống từng byte; đọc lại gói zip. `FilterSummaryTests` (10 trường hợp của `mi`, thứ tự `ln`). Chưa mở thử tệp bằng Excel, LibreOffice trên máy này; tệp giống từng byte với tệp HEAD 1.0 vẫn mở được.

### 13.2. Danh sách chất lượng và danh sách gộp trùng (13/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Bảng của mục | `src/Head.Engine/Quality/QualityAggregator.Table.cs` | Chép `zzBuildQualityTable(item, rows, true)`: cột STT, Mã BN (mục có cột lỗi logic, tuyến được xuất định danh), dòng trong tệp, số lỗi, tên lỗi, nội dung cần rà soát, cột gây lỗi, cột địa bàn, bước gộp trùng (mục gộp trùng), các cột còn lại; cột ngày đọc được thành ô ngày; mục "có ít nhất 1 cờ" sắp nhiều cờ trước, rồi tỉnh, xã theo thứ tự tiếng Việt, số dòng; ô gây lỗi theo `zzRowHighlightKeys`. Tên trang theo `zzSheetName` |
| Ghi xlsx | `src/Head.Export/Xlsx/XlsxWriter.cs` | Thêm bộ lọc tự động (`autoFilter` và tên `_xlnm._FilterDatabase` như SheetJS), cố định cột và hàng tiêu đề, ô tô đỏ, như bước chỉnh tệp `patchQualityXlsxBytes` của HEAD 1.0 (thêm phông chữ đỏ đậm, nền hồng, nhân đôi kiểu ô, đổi `s` của ô tô đỏ; JSZip thêm hai mục thư mục `xl/`, `xl/worksheets/` cuối gói) |
| Dựng sổ | `src/Head.Export/Reports/QualityWorkbook.cs`, `DedupWorkbook.cs`, `src/Head.Engine/Intake/DedupList.cs` | `zzQExport`: trang "Muc luc" (tuyến, đơn vị, nguồn, mốc tính còn sống, ngày chốt, ngày tạo, chú thích ô tô đỏ, bộ lọc, mục lục) rồi mỗi mục có hồ sơ một trang. `exportDedupExcel`: các nhóm đã gộp có hồ sơ trong dữ liệu thô sau lọc (`dn()`), mỗi thành viên một dòng, khóa đầy đủ (họ tên, giới, năm sinh, giá trị bước), Ngày XNKĐ là ô ngày hoặc chữ gốc ("—" khi trống); trạng thái phản ánh đầy đủ quyết định gỡ trùng ("Đang gộp", "Chọn gỡ (chưa áp dụng)", "Đã gỡ", "Ca chính (nhóm đã gỡ)", §12.11 đợt 2) |
| Cầu nối | `src/Head.App/AnalysisBridge.Reports.cs`, `Program.cs` (`SaveExport`) | `analysis.exportQuality { filter, period, cutoff, item? }` (có `item`: chỉ mục đó, như `zzQExport([mục])`; mục của màn Vấn đề và mục `funnel.*` bị từ chối), `analysis.exportDedup { filter, period, cutoff, pending? }`. Từ chối (`analysis.forbidden`) khi tuyến của phiên không được xuất định danh (tuyến Viện; tuyến xã, tỉnh và Trung ương được phép theo `LECH-22`); tuyến lấy từ phiên. Lưu như §13.1; ghi nhật ký `export.identified` loại `qualityList`, `dedupList` |
| Giao diện | `screens/analysis/ExportCard.tsx`, `Quality.tsx`, `RecordsPanel.tsx`, `Reports.tsx` | Thẻ xuất dùng chung (màn Báo cáo dùng lại). Cuối màn Chất lượng ở tuyến xã, tỉnh và Trung ương (`LECH-22`): hai thẻ và lời nhắc tệp có định danh. Khung danh sách hồ sơ có nút "Xuất Excel" cho mục đang xem (ẩn cho mục `funnel.*`) |

Kiểm thử: `QualityListParityTests` so bảng xuất của 6.588 mục trong 188 lượt với `zzBuildQualityTable` (`oracle/epi-probes.cjs`, mục `qualityTables`: tiêu đề, ô, ô tô đỏ, tên trang; bảng đầy đủ khi ít dòng, mã băm khi nhiều). `ExportParityTests` so 132 sổ danh sách chất lượng (dựng bằng SheetJS và `patchQualityXlsxBytes` với JSZip 3.10.1 của HEAD 1.0) và 6 sổ gộp trùng (hai tệp giả × ba phạm vi): mọi phần giống từng byte. Đã thử làm sai thứ tự sắp hồ sơ, cột tô đỏ của cờ 15, kiểu ô tô đỏ, chữ "—" của Ngày XNKĐ trống: kiểm thử phát hiện. `AnalysisBridgeTests`: từ chối khi chưa chọn tuyến và ở tuyến Viện, cho phép tuyến xã, tỉnh và Trung ương (`LECH-22`) kèm nhật ký `export.identified`, sổ cả danh sách, một mục, mục không có, gộp trùng theo bộ lọc.

### 13.3. Báo cáo theo NĐ30 (13/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Số liệu báo cáo | `src/Head.Engine/Reports/Nd30Payload.cs` | Chép `collectXaReportPayload` và `collectTierReportPayload(headerOverride)` của `app.js`, dùng lại `FilteredRecords`, `AnalysisSummary`, `Kpi`, `ReportTables`, `EpiReportContext` (5 năm gần nhất), `Population`, `Kvpn`, `IssueFinder`, `Phcr`, `TierScope`. Tuyến xã: xã của tuyến (không có thì xã đầu tiên), 5 năm theo giới, PHCR của xã theo tháng T mặc định, phần rà soát. Tuyến tỉnh: phân bố, 5 năm; Viện, trung ương: bảng tỉnh, bảng Viện, vấn đề PHCR gộp theo tỉnh. Không có ngày chốt thì không lập được (trả null). Chuỗi 95-95-95 luôn "chưa có", HMED, TT05 luôn chưa nạp vì phần NĐ30 chưa nối hai nguồn này. Thêm `QualityAggregator.SuspectDuplicates` (`summarizeSuspectDuplicates`), `ResidenceForReview`, `Population.Of` |
| Ghi tệp | `src/Head.Export/Nd30/` (`Nd30Word.cs`, `Nd30Xa.cs`, `Nd30Tier.cs`, `Nd30Format.cs`, `StoreZip.cs`, `JsNode.cs`) | Chép `nd30-core.js`, `report-xa.js`, `report-tier.js`: tệp Word là gói zip không nén, không ghi giờ (khổ A4, thể thức NĐ30, bảng, biểu đồ gốc Word có sổ Excel nhúng do SheetJS nén); tệp Excel ghi bằng `XlsxWriter` (thêm định dạng số theo ô, ô gộp). Số liệu đọc theo ngữ nghĩa JavaScript (`JsNode`: chuỗi rỗng, `undefined`, số dạng chữ) như mô-đun gốc |
| Cầu nối | `src/Head.App/AnalysisBridge.Nd30.cs`, `AnalysisBridge.Reports.cs` | `analysis.reports` thêm `nd30`: loại báo cáo theo tuyến của phiên (tuyến xã; tuyến tỉnh, khu vực, toàn quốc), tên tệp Word, Excel, thể thức đang dùng và mặc định (`defaultHeaderConfig`). `analysis.exportNd30 { filter, period, cutoff, format: "docx"\|"xlsx", header? }`: báo cáo chỉ có số tổng hợp nên mọi tuyến đều xuất được; thể thức tối đa 200 ký tự mỗi ô, ô trống dùng mặc định; thể thức giữ trong bộ nhớ của phiên theo tuyến (như HEAD 1.0 giữ theo trang), mất khi khóa phiên. Lưu như §13.1; nhật ký loại `nd30Xa`, `nd30Tier` |
| Giao diện | `screens/analysis/Reports.tsx`, `ExportCard.tsx`, `work/reports.ts` | Màn Báo cáo có thêm hai thẻ (DOCX, XLSX) mang tên báo cáo của tuyến. Báo cáo tuyến mở hộp thoại "Thể thức NĐ30" (cơ quan chủ quản, cơ quan ban hành, chức danh người ký; Khôi phục mặc định, Hủy, Xuất báo cáo); báo cáo tuyến xã xuất ngay như HEAD 1.0 |

Khác HEAD 1.0: HEAD 1.0 ở tuyến xã thay sổ 19 bảng bằng báo cáo tuyến xã; HEAD 2.0 giữ sổ 19 bảng ở mọi tuyến và thêm hai thẻ NĐ30. Khối so sánh dùng số khu vực, cả nước đã lưu cho tuyến (như sổ báo cáo); lựa chọn giữ ca phụ, gỡ gộp trùng (§12.11 đợt 2) và dân số nhập tay (§13.9) đều được áp dụng. Dòng bộ lọc của trang thông tin lấy từ `FilterRows` (như trang "Bo loc" của §13.1) thay cho cách HEAD 1.0 đọc lại ô chọn trên giao diện.

Kiểm thử: `Nd30RenderParityTests` so 139 tệp (67 tuyến xã, 72 tuyến tỉnh, Viện, trung ương; Word và Excel) do ba mô-đun của HEAD 1.0 ghi (`oracle/nd30-probes.cjs`: số liệu của 177 lượt trong `epi.oracle.json` và các bộ số liệu dựng tay cho thể thức nhập tay, PHCR có cảnh báo, chuỗi 95-95-95 có số liệu, HMED đã ghép, nhiều tỉnh, ký tự đặc biệt): mọi phần giống từng byte, sổ Excel nhúng so theo phần sau khi giải nén. `Nd30PayloadParityTests` (chạy trong `EpiOnFiles`) so số liệu báo cáo của 188 lượt với `collectXaReportPayload`, `collectTierReportPayload` (lượt không có ngày chốt: cả hai cùng không lập được). Đã thử làm sai cờ HMED của báo cáo tuyến xã: kiểm thử phát hiện. `AnalysisBridgeTests.Nd30_reports_follow_the_session_tier_keep_the_header_and_hold_no_identities`: tuyến tỉnh, trung ương, xã; thể thức được giữ và mất khi khóa phiên; định dạng, thể thức sai bị từ chối; tệp không có mã, họ tên. Chưa mở thử tệp bằng Word, Excel trên máy này; tệp giống từng byte với tệp HEAD 1.0.

### 13.4. Biểu đồ ra Excel (13/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Số liệu biểu đồ | `src/Head.Engine/Reports/EpiCharts.cs`, `ChartText.cs` | Chép `mn()`/`ri` và phần chuẩn hóa biểu đồ của `chartExcelExport`: các biểu đồ của Tình hình dịch và cascade XNNM theo nhóm (`Yn`), tiêu đề theo tuyến và cách so sánh, kỳ, cảnh báo, bảng số, cột phần trăm. Cùng số liệu dùng cho trình chiếu (13.5) và mục lục trang nhúng (13.6) |
| Ghi tệp | `src/Head.Export/Reports/ChartWorkbook.cs`, `Xlsx/XlsxWriter.cs` | Chép `buildChartXlsx`: trang "Bo loc" (tuyến, bộ lọc, kỳ, so sánh theo năm, ngày chốt, mốc tính còn sống, giờ xuất), mỗi biểu đồ một trang có bảng số và biểu đồ gốc Excel (cột, cột chồng, đường, tròn; `xl/charts`, `xl/drawings`), trang bản đồ có ảnh PNG và bảng số theo xã. Tên `HEAD_BieuDo_<mã tuyến>_yyyymmdd.xlsx` theo giờ Việt Nam |
| Ảnh bản đồ | `web/app/src/work/mapPicture.ts`, `ui/CommuneMap.tsx` | Giao diện vẽ bản đồ theo xã thành SVG rồi PNG (rộng 1.800 điểm ảnh, màu của giao diện sáng, chú giải, ô hải đảo) theo chỉ số đang chọn trên màn Tình hình dịch, Chất lượng dữ liệu (lựa chọn giữ ở `AppShell`); C# chỉ nhận ảnh PNG đúng chữ ký, tối đa 8 MB (`MapPicture`) |
| Cầu nối | `src/Head.App/AnalysisBridge.Charts.cs`, `AnalysisBridge.Reports.cs` | `analysis.exportCharts { filter, period, cutoff, maps?: { epi?, quality? } }`, mỗi ảnh `{ metric, png, ratio }`; chỉ số lạ, ảnh không phải PNG bị từ chối. Chỉ có số tổng hợp nên mọi tuyến đều xuất được. Lưu như §13.1; nhật ký loại `charts` |

Kiểm thử: `ChartParityTests` (chạy trong `EpiOnFiles`, `EpiOnTables`) so số liệu biểu đồ và slide của mọi lượt với `chartExcelExport`, `ua()`. `ChartWorkbookParityTests` so 21 tệp do `buildChartXlsx` của HEAD 1.0 ghi bằng SheetJS 0.18.5 và JSZip 3.10.1 (`oracle/chart-probes.cjs`: biểu đồ của các lượt, trang bản đồ, tên trang khó, ô đặc biệt): cùng danh sách phần theo thứ tự và cùng nội dung từng phần đã giải nén (JSZip nén lại và ghi giờ hiện tại). `mapPicture.test.ts`: màu khớp `index.css`, chú giải, ảnh PNG.

### 13.5. Trình chiếu (13/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Ghi tệp | `src/Head.Export/Pptx/SlideDeck.cs`, `PptxChart.cs`, `Pptx/Parts/*.xml` | Chép phần dựng slide của `ua()` và cách ghi của PptxGenJS 4.0.1: bìa, Tổng quan (8 thẻ KPI và ghi chú), bản đồ chỉ số theo xã (ảnh do giao diện vẽ, khi có), mỗi biểu đồ có số liệu một slide với biểu đồ gốc PowerPoint và sổ Excel nhúng. Phần cố định nhúng nguyên byte (`.gitattributes` đánh dấu `binary`). Tên `Trinh_chieu_HIV_yyyymmdd.pptx` theo giờ Việt Nam |
| Cầu nối | `src/Head.App/AnalysisBridge.Charts.cs` | `analysis.exportSlides { filter, period, cutoff, maps?: { epi? } }`. Tỷ lệ /100.000 dân theo dân số của tập tỉnh trong bộ lọc ("—" khi chưa có). Mọi tuyến đều xuất được. Nhật ký loại `slides` |
| Giao diện | `screens/analysis/Reports.tsx`, `ExportCard.tsx` | Màn Báo cáo có thẻ "Biểu đồ Excel" (XLSX) và "Trình chiếu" (PPTX); bấm thẻ thì vẽ ảnh bản đồ trước rồi mới lập tệp; bản đồ không vẽ được thì tệp không có trang, slide bản đồ |

Khác HEAD 1.0: điểm đánh dấu của biểu đồ đường tô màu của chính loạt số liệu (PptxGenJS 4.0.1 tô màu khác); kiểm thử chuẩn hóa điểm này trước khi so.

Kiểm thử: `SlideDeckParityTests` so 16 tệp do PptxGenJS 4.0.1 của HEAD 1.0 ghi (`oracle/pptx-probes.cjs`, đồng hồ đóng băng): cùng danh sách phần, cùng nội dung từng phần, ảnh so theo base64, sổ Excel nhúng so theo phần sau khi giải nén; mở lại cả tệp; tên tệp theo giờ Việt Nam. Đã thử làm sai độ rộng khoảng cách cột và số chuỗi dùng chung của sổ nhúng: kiểm thử phát hiện. `AnalysisBridgeTests.Chart_workbook_and_slides_hold_only_aggregates_and_take_the_map_picture`: số trang, số slide, ảnh, không có mã, họ tên; ảnh sai, chỉ số lạ bị từ chối; tuyến Trung ương xuất được.

### 13.6. Trang HTML nhúng web (13/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Số liệu trang | `src/Head.Engine/Reports/EmbedData.cs` | Chép `fa()`: tiêu đề, ngày chốt, mốc tính còn sống, bốn phần chọn, các năm, kỳ, bộ lọc đang áp dụng, giá trị của bốn chiều (cư trú, giới, nhóm tuổi, đối tượng), danh mục xã, cột có trong tệp, khối KVPN, dân số, ngày so sánh, ô so sánh của bản VIỆN, mục lục biểu đồ, mỗi ô xã × bốn chiều một bộ số (`Kn` theo tháng đã bỏ phần theo xã/tỉnh, số đến cùng ngày khi ngày chốt chưa hết tháng, `Re` chất lượng dữ liệu, số theo xã), bản đồ rút gọn và dòng nguồn. Rút gọn số 0, mảng toàn 0, đối tượng rỗng như `zn` |
| Kiểm tra định danh | `EmbedData.IdentityScan` | Chép `ya()`: gom mọi chuỗi và tên khóa của số liệu (trừ tên xã, tỉnh, khu vực, đường vẽ của bản đồ) và tiêu đề; chặn khi gặp số CCCD, CMND, BHYT (từ 9 ký tự, có dãy 6 chữ số) hoặc họ tên thật (có khoảng trắng, có chữ, không phải tên giữ chỗ, xuất hiện không quá 2 lần trong tệp) của một hồ sơ thô. Bị chặn thì không trả mã, không lập tệp |
| Ghi trang | `src/Head.Export/Embed/EmbedPage.cs`, `Embed/runtime.js`, `Embed/style.css` | Mã chạy (`pa`) và kiểu (`ma`) chép nguyên văn từ HEAD 1.0 (lấy từ `embedRuntime` của `epi.oracle.json`; giữ ký tự xuống dòng LF như mã gốc trong git, `.gitattributes` đánh dấu `binary`; oracle đưa `legacy/src/app.js` về LF trước khi chạy để bản checkout CRLF trên Windows không làm lệch). Số liệu JSON nén gzip (GZipStream của .NET) rồi Base64 trong thẻ `script` kiểu `application/octet-stream`; mã nhúng (`Un`) và trang đứng riêng (`ba`) giữ đúng khuôn của HEAD 1.0. Tên `HIV_Dashboard_Nhung_Web_yyyymmdd.html` theo giờ Việt Nam |
| Cầu nối | `src/Head.App/AnalysisBridge.Embed.cs` | `analysis.embedCode { filter, period, cutoff, embed? }` trả mã nhúng, số xã, số ô, dung lượng; giao diện chép qua `app.copyText`. `analysis.exportEmbed { …, embed? }` lưu trang như §13.1, nhật ký loại `embedHtml`. `embed = { title, kpi, map, charts, quality }` (mặc định như HEAD 1.0: ba phần đầu bật). Bị chặn: lỗi `analysis.identified` "Đã chặn xuất: phát hiện dữ liệu định danh (…)". Mọi tuyến đều xuất được |
| Giao diện | `screens/analysis/Reports.tsx` | Thẻ "Trang nhúng web" (HTML) mở hộp thoại: tiêu đề hiển thị, bốn công tắc (KPI tổng hợp, bản đồ theo xã/phường, biểu đồ tình hình dịch, chất lượng dữ liệu), "Chép mã nhúng", "Lưu tệp .html". Tùy chọn giữ khi đóng, mở lại hộp thoại |

Khác HEAD 1.0: HEAD 2.0 kết nối trực tiếp dân số nhập tay (`analysis.populationSet`, §13.9) và quyết định gỡ gộp trùng (§12.11 đợt 2). HEAD 1.0 hiện mã trong ô chữ để xem trước; HEAD 2.0 chỉ chép hoặc lưu.

Kiểm thử: `EmbedParityTests` (chạy trong `EpiOnFiles`, `EpiOnTables`) so số liệu trang của 48 lượt (mỗi lượt thứ tư; đủ năm biến thể tiêu đề và bốn phần, có bản VIỆN, có và không có bản đồ, có số đến cùng ngày, có bản ghi đã gỡ) với `fa()` theo khóa đã sắp (mã chạy đọc theo khóa), từng ô một; kiểm tra định danh so với `ya()` (có lượt bị chặn vì họ tên, CCCD, CMND, BHYT). Mã chạy, kiểu giống nguyên văn `embedRuntime`; khuôn mã nhúng, trang, nén và giải nén, tên tệp. Đã thử làm sai số tử vong của ô so sánh VIỆN, độ dài từ tối thiểu, ngưỡng số lần họ tên, bỏ CMND: kiểm thử phát hiện. `AnalysisBridgeTests.Embed_page_holds_only_aggregates_and_is_blocked_when_identities_leak`: mã nhúng, trang, tắt bản đồ, chặn họ tên và CCCD trong tiêu đề, tùy chọn sai, tuyến Trung ương. Đã mở trang do C# lập trong trình duyệt: KPI, bộ lọc, bản đồ, biểu đồ hiện đủ, không có lỗi.

### 13.7. Tổng hợp HMED và trình chiếu HMED (P4, bước H5, 13/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Sổ Excel | `src/Head.Export/Hmed/HmedWorkbook.cs`, `Xlsx/ZipParts.cs` | Chép `buildExcelSheetsData` và `exportExcel` của `hmed.js`: 8 trang (`Tong_quan` với nguồn, phiên bản, tuyến, bộ lọc; `Trang_thai_Co_so`; `Xu_huong_ARV`; `Tuoi_Gioi_Doi_tuong`; `Giu_chan_Qua_han`; `TLVR_Lao`; `Dia_ban_Tinh_Xa`; `Chat_luong_DL`), độ rộng cột như `autoCols`. Ảnh biểu đồ đặt bên phải bảng của trang tương ứng như `embedPngsIntoXlsx` (cột bắt đầu, khung 760 điểm ảnh, khoảng cách giữa ảnh, số thứ tự ảnh chung cả sổ); `ZipParts` (tách ra từ `ChartWorkbook`) giữ thứ tự phần như JSZip sau SheetJS. Tên `Tong_hop_HMED_yyyymmdd.xlsx` theo ngày chốt |
| Trình chiếu | `src/Head.Export/Hmed/HmedDeck.cs`, `Pptx/SlideDeck.cs` | Chép phần dựng slide của `exportPpt`: bìa, 11 thẻ KPI, mỗi ảnh biểu đồ một slide (lao tiềm ẩn chỉ khi có số liệu; thiếu ảnh thì bỏ slide), slide cuối có bảng chỉ số và 4 nhận định đầu. `SlideDeck` thêm hình bảng (`Table`, cách ghi của PptxGenJS 4.0.1), phông của hộp chữ và chủ đề mặc định Calibri (bộ trình chiếu dịch tễ dùng chủ đề Aptos). Tên `Trinh_chieu_HMED_yyyymmdd.pptx` |
| Cầu nối | `src/Head.App/HmedBridge.cs` (`BeginExport`, `ChartPictures`), `Program.cs` (`SaveExport`) | `hmed.exportExcel`, `hmed.exportSlides { cutoff?, filter?, mapProvince?, trendMode?, images? }`. Cùng phân tích như `hmed.run`; dòng bộ lọc (`HmedExportText.FilterRows`) và dòng trạng thái bản đồ (`MapStatus`) như `getFilterSummaryRows` và dòng trạng thái bản đồ của HEAD 1.0. `images` theo khóa biểu đồ (`trend`, `status`, `facility`, `pyramid`, `risk`, `retention`, `overdue`, `vl`, `tb`, `ltbi`, `province`, `map`), mỗi ảnh `{ png (base64), ratio }`: khóa lạ, không phải PNG, quá 8 MB, tỷ lệ ngoài 0,05–20 bị từ chối (`hmed.invalid`). Lưu như §13.1 (chọn thư mục, nhớ thư mục, nhật ký loại `hmedSummary`, `hmedSlides`). Chỉ số tổng hợp nên mọi tuyến đều xuất được |
| Giao diện | `screens/analysis/Hmed.tsx`, `work/hmedPictures.ts`, `work/mapPicture.ts` | Phần "Xuất tệp" cuối màn: thẻ "Tổng hợp Excel" (XLSX) và "Trình chiếu" (PPTX). Bấm thẻ thì vẽ 12 ảnh biểu đồ từ báo cáo (SVG rời, màu giao diện sáng, rộng 1520 điểm ảnh) và ảnh bản đồ xã của tỉnh đang chọn, rồi mới lập tệp. Chế độ quý/năm của biểu đồ bắt đầu ARV được đưa lên màn để ảnh và phụ đề slide theo chế độ đang xem |

Khác HEAD 1.0: HEAD 1.0 chụp biểu đồ Chart.js đang hiện; HEAD 2.0 vẽ lại từng biểu đồ thành ảnh màu sáng từ cùng số liệu, nên ảnh không phụ thuộc giao diện tối hay kích thước cửa sổ. Như HEAD 1.0, chế độ xu hướng chỉ đổi phụ đề slide xu hướng, không đổi sổ Excel.

Kiểm thử: `HmedExportParityTests` so 58 lượt (`oracle/hmed-export-probes.cjs`: 9 kịch bản, nhiều ngày chốt, bộ lọc có tên xã chứa ký tự đặc biệt, ba tuyến, hai phiên bản, thiếu ảnh, tỷ lệ ảnh khác nhau, ba dòng trạng thái bản đồ, xu hướng theo năm): cùng danh sách phần và thứ tự, cùng nội dung từng phần của cả sổ Excel và tệp trình chiếu, số slide; tên tệp. `SlideDeckParityTests` vẫn khớp sau khi thêm bảng và chủ đề. `HmedViewParityTests` (bước H6) so `HmedExportText.FilterRows` với `getFilterSummaryRows` và `MapStatus` với dòng trạng thái bản đồ của HEAD 1.0. `HmedBridgeTests`: lập hai tệp (số trang, ảnh, bản vẽ, tên tệp, số slide, chủ đề Calibri, chế độ xu hướng chỉ đổi slide xu hướng); ảnh sai, chế độ sai, phương thức lạ bị từ chối. `web/app/src/work/hmedPictures.test.ts`: tên tệp, đủ khóa ảnh, SVG không dùng biến CSS, thoát ký tự, 20 quý, tô bản đồ. Đã thử trên trình duyệt với máy chủ giả: hai thẻ, 12 ảnh gửi kèm (xem bằng mắt), thông báo đã lưu.

### 13.8. Bốn sổ đối soát của Ghép nối và Tử vong A6 (bước G5, 14/12/2026)

| Phần | Tệp | Ghi chú |
|---|---|---|
| Dựng sổ | `src/Head.Export/Linkage/LinkWorkbooks.cs` | Chép `buildExportWorkbooks` của `linkage/engine.js` và phần chỉnh sổ của lệnh `export` trong bộ xử lý nền (`linkage/ui.js`). Danh sách đối soát: `Tong_hop_trang_thai`, `Danh_sach_quan_ly_hien_tai` (tình trạng BHYT tại ngày chốt), `Doi_soat_tu_vong_3_file`, `Canh_bao_A6_chua_cap_nhat_DT` (sắp theo tỉnh, xã thứ tự tiếng Việt), `Lech_trang_thai_OPC_DT`, `Chua_ghep_duoc`. Ca chưa khớp và cảnh báo: `Canh_bao_Doi_CCCD`, `Lech_Dia_chi_Thuong_tru`, `Lech_Dia_chi_Hien_tai`, `Lech_Doi_tuong`, `Lech_Ngay_XNKD`. Bộ dữ liệu chung: `Ghi chu`, `Bo_du_lieu_chung`. Đối soát tử vong A6: `Ghi chu`, `Doi_soat_tu_vong_A6`. Năm cột định danh đầu mỗi danh sách (mã HIV INFO, mã OPC, họ tên, năm sinh, giới; ưu tiên bên HIV INFO); chuỗi ngày yyyy-mm-dd thành ô ngày dd/mm/yyyy; bộ lọc tự động khi có dòng; độ rộng cột theo tiêu đề. Tuyến không dùng Sổ A6 (tỉnh): bỏ trang cảnh báo A6, trang tử vong đổi thành `Doi_soat_tu_vong_HIV_OPC` bỏ mười cột A6, hướng xử lý và cảnh báo nhắc Sổ A6 được viết lại như HEAD 1.0 (ô trống thành chuỗi rỗng như `sheet_to_json` với `defval: ""`); ghi chú của Bộ dữ liệu chung bỏ dòng nguồn Sổ A6; sổ tử vong A6 báo "Tuyến hiện tại không sử dụng Sổ A6." |
| Cầu nối | `src/Head.App/LinkBridge.cs` (`BeginExport`), `Program.cs` (`SaveExport`) | `link.export { kind, cutoff?, localProvince?, dataCutoff? }`, `kind` là `reconciliation`, `warnings`, `combined`, `deaths`. Dùng lại kết quả ghép đang giữ khi cùng tham số với `link.run`. Kiểm tra ở C#: chỉ tuyến xã, tỉnh (`link.forbidden`), tuyến được xuất định danh, sổ tử vong A6 chỉ ở tuyến xã và khi Sổ A6 có ca tử vong (`link.noA6Deaths`, như nút bị khóa của HEAD 1.0); loại sai là `link.invalid`. Nguồn trong ghi chú là tên tệp HIV INFO đang dùng, các tệp HMED và Sổ A6 đang dùng theo thứ tự nạp. Tên tệp như HEAD 1.0: `HEAD_Danh_sach_doi_soat_`, `HEAD_Ca_chua_khop_Canh_bao_`, `HEAD_Bo_du_lieu_chung_`, `HEAD_Doi_soat_tu_vong_A6_` cộng ngày yyyy-mm-dd (giờ Việt Nam). Lưu như §13.1; nhật ký loại `link-<kind>` |
| Giao diện | `screens/analysis/LinkExports.tsx`, `Link.tsx`, `A6.tsx`, `work/link.ts` (`LINK_EXPORTS`, `linkExportFileName`) | Phần "Xuất tệp" cuối màn Ghép nối (ba thẻ) và cuối màn Tử vong A6 (một thẻ), gửi ngày chốt và tỉnh tham chiếu đang xem; lời nhắc tệp có họ tên và mã hồ sơ chỉ lưu trên máy được phép |

Khác HEAD 1.0: không có hộp thoại xác nhận trước khi xuất; như danh sách chất lượng (§13.2), lời nhắc nằm ngay dưới các thẻ và hộp thoại chọn thư mục là bước xác nhận. Dòng "Nguồn số đang điều trị" của ghi chú luôn là "Bản ghi sau ghép HIV INFO – HMED" (HEAD 1.0 ghi thêm số của chuỗi 95-95-95 lần xem gần nhất ở tuyến tỉnh).

Kiểm thử: `LinkExportParityTests` so bảy sổ của oracle (`oracle/linkage-probes.cjs`, lượt tuyến xã: bốn sổ; lượt tuyến tỉnh: ba sổ và lỗi sổ tử vong) với tệp HEAD 1.0 ghi ra: cùng danh sách phần, cùng nội dung từng phần; thêm hai sổ của mục `exportEdges` (ba hồ sơ HMED sửa tay: hạn BHYT đúng ngày chốt, thẻ không có hạn, hạn không có thẻ, năm sinh khác HIV INFO hoặc trống, CCCD và CMND 9 số khác nhau). Cài mười lỗi thử (ghi chú giữ nguồn Sổ A6, bỏ điều kiện thiếu ngày tử vong, tỷ lệ không nhân 100, hạn BHYT tính cả ngày chốt, bỏ sắp theo xã, năm sinh ưu tiên HMED, giữ cảnh báo Sổ A6, đọc CMND trước CCCD, sai chữ chuyển đến, sai độ rộng cột): kiểm thử bắt cả mười. `LinkBridgeTests` lập bảy sổ qua cầu nối sau khi nạp tệp như người dùng và so với oracle; kiểm tra thiếu nguồn, không có ca tử vong A6, loại sai, tuyến Viện, Trung ương, tuyến tỉnh với sổ tử vong, khóa phiên. `web/app/src/work/link.test.ts`: tên tệp. Đã thử trên trình duyệt với máy chủ giả ở tuyến tỉnh và tuyến xã: thẻ hiện cuối hai màn, thông báo đã lưu, không có lỗi.

### 13.9. Nâng cấp HEAD 2.0.2 (17/12/2026)

Đợt hoàn thiện `2.0.2` đóng các sai lệch, bổ sung hỗ trợ mẫu query HIV INFO 71 cột, bổ sung các chức năng phân tích/xuất còn thiếu và xây dựng báo cáo Phụ lục 4 Thông tư 07/2023/TT-BYT (mới hoàn toàn so với HEAD 1.0), giữ nguyên 15/15 oracle so khớp HEAD 1.0.

| Hạng mục | Tệp chính | Nội dung |
|---|---|---|
| Đọc ô ngày `.xlsx` (`LECH-21`) | `src/Head.Import/Ssf/Ssf.cs`, `Xlsx/XlsxReader.cs` | Nhận diện ô ngày định dạng tháng-trước-ngày (`m/d/yy`, `mm-dd-yy`, `m/d/yyyy h:mm`…) khi `raw: false` và đổi sang `dd/mm/yyyy` theo serial, không ảnh hưởng định dạng ngày-trước-tháng, ISO `yyyy-mm-dd`, ô chữ, `ReadAll` và CSV |
| Mẫu query HIV INFO 71 cột (`KB-06`, `KB-07`, `KB-08`) | `src/Head.Engine/Columns/ColumnMap.cs`, `Intake/CaseIntake.cs`, `Quality/QualityAggregator.cs` | Mở rộng danh sách nhận diện tên cột không dấu/rút gọn ở cuối mỗi trường (`Tinh HT`, `Tinh TT`, `Xa TT`, `Ngay XNKD`, `Trang Thai NN`, `Ngay ARV đầu tiên`, `Ngay chuyen quan ly`…), thêm `provinceDx` (`Tinh XNKĐ`) và cột `dataEntryDate` riêng (`Ngay nhap lieu`, giữ bí danh `transferSurveillanceDate` khi thiếu); `Ca phụ` ghi mã ca chính (khác rỗng là ca phụ); `Số giấy tờ` ánh xạ vào `cccd` để gộp trùng/kiểm trùng nhưng tắt kiểm tra "Sai định dạng CCCD" |
| Phễu dữ liệu, Thẻ dân số và báo thiếu cột | `src/Head.Engine/Epi/DataFunnel.cs`, `AnalysisBridge.cs`, `AnalysisBridge.Records.cs`, `Epidemic.tsx`, `RecordsPanel.tsx` | Đếm 6 bước Phễu dữ liệu (`funnel.read`, `secondary`, `dedup`, `missingDx`, `outOfCutoff`, `counted`), bấm mở danh sách định danh (tuyến được phép, ẩn nút xuất Excel); Thẻ dân số (tỷ lệ /100.000 dân, Số xã/phường, Chưa xác định địa bàn); KPI thiếu cột trả cờ thiếu kèm tên cột cần thay vì hiện `0` hoặc `0%` |
| Bộ nhớ đệm theo thế hệ phiên (`C04 ⚑`) | `src/Head.App/SessionCache.cs`, `AnalysisBridge.cs`, `HmedBridge.cs`, `LinkBridge.cs`, `Program.cs` | Đưa lớp `SessionCache<T>` dùng chung theo thế hệ phiên (thay cách giữ dữ liệu riêng ở `AnalysisBridge`, `HmedBridge`, `LinkBridge`), tự xả toàn bộ bộ nhớ đệm và chốt chặn tác vụ nền/ghi tệp khi phiên bị khóa hoặc đổi thế hệ |
| Tuyến Trung ương xem/xuất định danh và nhật ký xuất (`LECH-22`) | `src/Head.Engine/Data/tiers.json`, `Head.Data/Stores.cs`, `AnalysisBridge.Reports.cs`, `SessionBridge.cs`, `Settings.tsx` | Bật `TW.allowIdentifiedExports = true` (giữ `VIEN = false`, giữ Ghép nối/A6 chỉ cho `XA`/`TINH`; từ 2.0.3 Ghép nối mở cho `TW` theo `LECH-33`); ghi nhật ký `audit_log` loại `export.identified` gồm 5 trường (thời điểm, tuyến, tài khoản, loại tệp, số dòng; không lưu nội dung hồ sơ hay đường dẫn), xem qua `session.identifiedExports` trong Cài đặt |
| Bộ lọc HTCT và 7 bộ lọc nâng cao | `src/Head.Engine/Filters/FilterOptions.cs`, `CaseFilter.cs`, `AnalysisBridge.cs`, `FilterBar.tsx` | Hiển thị đủ giá trị HTCT thực tế trong tệp (khóa `residence`) và 7 bộ lọc nâng cao (Đường lây, Dân tộc, Tình trạng sống, Trạng thái ARV, AIDS, Nơi phát hiện, Cơ sở điều trị) áp đồng bộ cho màn hình, danh sách và mọi tệp xuất |
| Dân số nhập tay và bảng so sánh Chất lượng | `src/Head.Engine/Reports/Population.cs`, `AnalysisBridge.Population.cs`, `Epidemic.tsx`, `Quality.tsx` | `analysis.populationSet` lưu/xóa dân số nhập tay theo khóa tập tỉnh (`population.overrides`), nút `↺ Mặc định` trên Thẻ dân số, đồng bộ vào tỷ lệ /100.000 dân ở màn hình, 19 bảng, biểu đồ Excel, NĐ30, trình chiếu và trang nhúng; đưa bảng so sánh khu vực và cả nước lên màn Chất lượng (tuyến `TINH`, `VIEN`, `TW`, ẩn ở `XA`), đồng bộ `analysis.kvpnSet` |
| PHCR trên bản đồ Tình hình dịch và bảng PHCR trên Vấn đề | `src/Head.Engine/Issues/Phcr.cs`, `src/Head.App/AnalysisBridge.cs`, `MapCards.tsx`, `Issues.tsx`, `work/mapPicture.ts` | Tính trạng thái PHCR theo xã qua `Phcr.EvaluateMap` với 4 mức `Đỏ/Vàng/Xanh/Xám` cho chế độ `Cảnh báo dịch (PHCR)` ngay trên bản đồ Tình hình dịch kèm bộ lọc nhanh; bảng tóm tắt PHCR theo xã/tỉnh trên `Issues.tsx` và bảng 12 cột PHCR khi xuất Biểu đồ Excel |
| Xuất Excel từng biểu đồ và hai bản đồ | `src/Head.Engine/Reports/EpiCharts.cs`, `AnalysisBridge.Charts.cs`, `AnalysisBridge.Reports.cs`, `Epidemic.tsx`, `Quality.tsx` | Tham số `only` trên `analysis.exportCharts` hỗ trợ 22 mã biểu đồ và 2 bản đồ (`mapSvg` kể cả chế độ PHCR, `qmapSvg`): xuất sổ 2 sheet (`Mục lục` + đúng 1 biểu đồ/bản đồ), nút `⤓ Excel` đặt trực tiếp trên từng thẻ biểu đồ và hai thẻ bản đồ |
| Nhãn số liệu chống chồng trên biểu đồ | `web/app/src/ui/charts.tsx`, `ui/trendCharts.tsx`, `ui/chartLabels.tsx`, `shell/AppShell.tsx`, `Epidemic.tsx`, `Hmed.tsx` | Hiển thị nhãn số liệu ngay trên biểu đồ, thuật toán né chồng/ẩn nhãn không đủ chỗ (`ui/chartLabels.tsx`), công tắc `Nhãn số liệu` (mặc định bật) lưu `prefs` khóa `ui.chartLabels` |
| Phụ lục 4 Thông tư 07/2023/TT-BYT (tính toán, xuất Word/Excel và giao diện) | `src/Head.Engine/Reports/Tt07Appendix4.cs`, `Columns/ColumnMap.cs`, `Head.Export/Nd30/Nd30Word.cs`, `Head.Export/Reports/Tt07Export.cs`, `Head.App/AnalysisBridge.Tt07.cs`, `AnalysisBridge.Reports.cs`, `web/app/src/screens/analysis/Reports.tsx`, `work/reports.ts` | Tính Phụ lục 4 theo quý (Mục I–III) và năm (bỏ Mục I), chốt trần `effectiveCutoff = min(periodEnd, cutoff)`, đủ 6 tùy chọn công thức Đ1–Đ6 (lưu theo tuyến trong `db.Settings` khóa `"tt07.pl4." + TierScope.Key(tier)`, chốt Phương án A cho Đ4 khớp 4 đẳng thức KPI ở cùng ngày chốt), cô lập thiếu cột trả `"Không đủ dữ liệu"` (tuyệt đối không trả `0`); mở rộng `RecentTestDateNames` giữ nguyên `ColumnMap.Entries()`; xuất Word `.docx` (tái sử dụng `Nd30Word`, thêm `colSpan = 1` giữ nguyên từng byte `Nd30RenderParityTests`) và Excel `.xlsx` cùng nội dung kèm `"Kính gửi"` theo 4 tuyến, `"Thời gian chốt số liệu"`, chú thích Đ1–Đ6 + số ca giới tính không rõ và chữ ký; thẻ `"Phụ lục 4 – TT07"` trên màn Báo cáo với bộ chọn Quý/Năm, khung `"Công thức"` Đ1–Đ6, sửa thể thức và nút xuất Word/Excel |
| Bản quyền, phiên bản và tài liệu `2.0.2` | `Directory.Build.props`, `web/app/package.json`, `src/Head.App/Program.cs`, `web/app/src/ui/brand.ts`, `TierPicker.tsx`, `Settings.tsx`, `README.md`, `docs/HEAD2_THIET_KE.md` | Nâng `<Version>2.0.2</Version>`, hiển thị dòng bản quyền đầy đủ và `"Người phát triển: Vương Đình Anh Tú"` ở Chọn tuyến, Cài đặt (`Thông tin ứng dụng`), `host.info` và `README.md` |

---

## 14. Ngoại tuyến, mạng, nhật ký

### 14.1. Chặn mạng

- Engine, Import, Export, Data không có mã truy cập mạng. Kiểm thử kiến trúc trong CI chặn tham chiếu tới `System.Net.Http` ngoài thành phần cập nhật.
- Webview: CSP `connect-src 'none'`, chặn yêu cầu và điều hướng (mục 12.1).
- Bộ cập nhật chỉ gọi tới các địa chỉ cố định khai báo lúc build (mục 15.1), chỉ khi người dùng bấm nút, không gửi thông tin nào về người dùng, tuyến hay địa bàn.
- Nút "Góp ý" ở thanh điều hướng (thêm 15/12/2026): lệnh cầu nối `app.openFeedback` (`src/Head.App/Feedback.cs`) mở biểu mẫu góp ý (Google Form, địa chỉ cố định trong C#) bằng trình duyệt mặc định của máy, sau khi người dùng xác nhận ở hộp thoại nhắc không ghi thông tin định danh. HEAD không tự kết nối mạng và không gửi gì kèm; giao diện không nhận địa chỉ nên không mở được trang khác; webview vẫn chặn điều hướng ra ngoài.

### 14.2. Kiểm tra ngoại tuyến tự động

Chuyển `offline-check.cjs` thành bước CI cho HEAD 2.0: quét gói web tìm URL và API mạng, kiểm tra CSP, chạy ứng dụng ở chế độ kiểm thử và xác nhận không có yêu cầu mạng nào.

### 14.3. Nhật ký kiểm tra ngoại tuyến

Mỗi yêu cầu mạng bị chặn ghi một dòng (thời gian UTC, giao thức, máy chủ), giống `offline-audit.log` hiện tại, nhưng lưu trong `audit_log` của CSDL.

### 14.4. Nhật ký kỹ thuật

Nhật ký Serilog chỉ ghi sự kiện, thời gian xử lý, số dòng, mã lỗi. Không ghi giá trị ô, họ tên, số giấy tờ, đường dẫn tệp đầy đủ. Kiểm thử tự động quét nhật ký sau khi chạy bộ dữ liệu giả để phát hiện định danh lọt vào.

---

## 15. Cập nhật, đóng gói và phát hành

### 15.1. Cập nhật (QĐ-10; concept `docs/concept/CapNhat.html` duyệt 15/12/2026, đã dựng)

Bộ cập nhật tự viết. Độ tin cậy của bản phát hành nằm ở chữ ký Ed25519 của HEAD, không ở máy chủ: gói đặt ở đâu (máy
chủ, bản sao, tệp chép qua USB hay thư điện tử) cũng được kiểm tra như nhau, ai thay tệp trên đường đi thì ứng dụng từ chối.

**Thành phần**

| Phần | Vai trò |
|---|---|
| `src/Head.Update` | Đọc tệp mô tả, kiểm tra chữ ký và băm, so phiên bản, tệp cập nhật ngoại tuyến, chuẩn bị và hoán đổi tệp chạy. Không có giao diện, kiểm thử được |
| `tools/Head.Release` | Công cụ của người phát hành: `keygen` (sinh cặp khóa, khóa riêng mã hóa bằng mật khẩu như phong bì khóa ở mục 11), `pack` (từ `dist/` ra thư mục phát hành và tệp cập nhật ngoại tuyến), `verify` |
| `Head.App` (`UpdateBridge`) | Các lệnh `update.*` cho giao diện; tải qua `HttpClient` của C# (webview vẫn chặn mạng) |
| `web/app` | Thẻ Cập nhật trong Cài đặt, hộp xác nhận, thông báo sau khi cập nhật |

**Định dạng phát hành**

- `release.json`: tệp mô tả, ký nguyên văn từng byte (không chuẩn hóa JSON). Gồm `format` (1), `product` ("HEAD"),
  `channel` ("stable"), `version` (SemVer), `published`, `notes` (các dòng ghi chú tiếng Việt), `minimumVersion` (bản cũ
  hơn mức này thì hiện cảnh báo nên cập nhật, không chặn dùng), `packages` theo RID (`win-x64`, `osx-arm64`, `osx-x64`,
  `linux-x64`: tên tệp, cỡ, SHA-256). Chừa chỗ cho gói dữ liệu (danh mục xã, tuyến) tách khỏi ứng dụng về sau.
- `release.json.sig`: chữ ký Ed25519 (64 byte, base64) kèm mã khóa (`keyId`, 8 byte đầu SHA-256 của khóa công khai).
- Gói: đúng các tệp của `build/publish.ps1` (mục 15.2).
- Tệp cập nhật ngoại tuyến `HEAD_<version>_<os>_<arch>.headupdate`: zip gồm `release.json`, `release.json.sig` và gói của
  một hệ điều hành, để gửi qua USB, thư điện tử cho máy không có mạng.

**Khóa ký**

- Ứng dụng nhúng hai khóa công khai: khóa chính và khóa dự phòng. Khóa riêng của mỗi khóa là một tệp mã hóa bằng mật khẩu
  (Argon2id, XChaCha20-Poly1305), người phát hành giữ ngoại tuyến, cất hai nơi khác nhau. Không đưa khóa riêng lên CI hay repo.
- Mất hoặc lộ khóa chính: ký bằng khóa dự phòng một bản mới nhúng cặp khóa mới. Mất cả hai: các bản đã cài không nhận cập
  nhật nữa, phải cài lại bằng tay.
- Khóa thật do người phát hành tự sinh trên máy của mình; kiểm thử dùng khóa riêng của bộ kiểm thử.

**Luồng**

1. Người dùng mở Cài đặt › Cập nhật, chọn "Kiểm tra cập nhật" (mạng) hoặc "Cập nhật từ tệp" (tệp `.headupdate`).
2. Ứng dụng lấy `release.json` và chữ ký từ địa chỉ đầu tiên trả lời được trong danh sách khai báo lúc build (nguồn chính
   và bản sao, CH-01), qua HTTPS, proxy của hệ thống. Yêu cầu không mang thông tin về người dùng, tuyến, địa bàn hay máy.
3. Kiểm tra chữ ký bằng một trong hai khóa nhúng; chỉ nhận `product` HEAD, kênh đang dùng và phiên bản mới hơn bản đang
   chạy (chặn quay về bản cũ có lỗ hổng).
4. Có bản mới: hiện phiên bản, ngày, cỡ, ghi chú. Người dùng chọn tải; tải vào `updates/staged/` trong thư mục dữ liệu
   (kèm tệp mô tả, chữ ký và nguồn), có tiến độ, hủy được; kiểm tra cỡ và SHA-256 theo tệp mô tả đã ký. Bản đã tải được
   kiểm tra lại khi mở ứng dụng và ngay trước khi cài.
5. "Khởi động lại để cập nhật": phiên làm việc khóa như khi tự khóa; ứng dụng đổi tên tệp chạy đang dùng thành bản cũ, đặt
   tệp mới vào đúng chỗ (Windows, Ubuntu: tệp chạy; macOS: cả gói `HEAD.app`), nhả khóa thư mục dữ liệu (mục 12.1),
   chạy bản mới kèm `--restarted` rồi thoát. Tệp do ứng dụng
   tự tải không mang dấu "tải từ Internet" nên Gatekeeper, SmartScreen không hỏi lại.
6. Lần chạy đầu của bản mới: sao lưu `head.db`, chạy migration (mục 10.4) khi mở khóa. Đạt: xóa bản cũ, báo "Đã cập nhật
   lên HEAD …" (thông báo nhỏ, tự ẩn; "Xem thay đổi" mở ghi chú). Migration lỗi: `HeadDatabase` chép bản sao lưu đè lên
   `head.db` (lỗi `db.migration`), màn Mở khóa hỏi "Quay về bản …": đặt lại tệp chạy cũ, chạy bản cũ; bản cũ báo "Chưa cập
   nhật được" một lần. Trạng thái nằm ở `updates/state.json` (`applied` → `confirmed` hoặc `rolledBack`, xóa sau khi báo).
7. Thư mục chứa HEAD không ghi được (ví dụ cài trong Program Files hay Applications không có quyền): báo và chỉ chỗ tải
   gói để thay bằng tay.

**Quy trình phát hành:** tăng `<Version>`, chạy `build/publish.ps1`, chạy `tools/Head.Release pack` (nhập mật khẩu khóa,
ghi chú phát hành), đưa thư mục phát hành lên nguồn, gửi tệp `.headupdate` cho đơn vị không có mạng. Chi tiết, kể cả việc
sinh khóa lần đầu: `docs/PHAT_HANH.md`.

**Lựa chọn đã duyệt (15/12/2026, cả bốn theo đề xuất A):** nguồn phát hành là repo GitHub công khai `anhtu604/HEAD-releases`
chỉ chứa bản phát hành (CH-01; repo chính `anhtu604/HEAD` vẫn riêng tư; khai báo ở `src/Head.Update/sources.json`, thêm máy
chủ của đơn vị làm bản sao về sau không cần đổi mã); có cập nhật từ tệp (sửa QĐ-07); nhúng hai khóa, chính và dự phòng;
`minimumVersion` chỉ cảnh báo trong thẻ Cập nhật.

**Đã dựng (15/12/2026):** `Head.Update`, `Head.Release` (`keygen`, `trust`, `pack`, `verify`), `UpdateBridge`
(`update.status`, `check`, `download` với sự kiện `update.progress`, `cancel`, `openFile`, `discard`, `apply`, `rollback`,
`ack`; sự kiện `update.changed` khi việc nền xong), thẻ Cập nhật thay thẻ Phiên bản trong Cài đặt, hộp xác nhận cài từ tệp,
thông báo sau khi cập nhật, hộp "Chưa cập nhật được". Chỉ bản phát hành một tệp mới cập nhật tại chỗ; bản dựng phát triển
hiện lý do và khóa các nút. `keys.json` còn rỗng cho đến khi người phát hành sinh khóa thật: khi đó ứng dụng báo chưa nhận
được bản cập nhật. Kiểm thử: `tests/Head.Update.Tests` (SemVer, chữ ký với khóa chính, dự phòng, khóa lạ, sửa byte; tệp
khóa và mật khẩu sai; tệp mô tả sai sản phẩm, kênh, tên tệp; tệp `.headupdate` cũ hơn, sai hệ điều hành, gói bị thay, chữ
ký lạ; cài, xác nhận cho tệp chạy và gói `.app`, quay về bản cũ; nguồn mạng giả với nguồn dự phòng, tải lệch mã băm, mất mạng),
`HeadDatabaseTests` (migration lỗi trả về bản sao lưu), `web/app/src/work/update.test.ts`, máy chủ giả `?update=` (dev).
Thử thật trên Windows với khóa thử (`-p:HeadUpdateKeys=`): bản 2.0.98 cài tệp `.headupdate` của 2.0.99, tự khởi động bản
mới, mở khóa đạt, xóa bản cũ. Lần thử đầu tìm ra lỗi: sau khi đổi tên tệp chạy một tệp, bản cũ không nạp thêm được thư
viện từ gói (đường dẫn đã là bản mới), nên không chạy được bản mới; `UpdateInstaller.PreloadAssemblies` nạp sẵn trước khi
hoán đổi. Chưa thử thật: quay về bản cũ sau migration lỗi (chưa có migration thứ hai), macOS và Ubuntu (cần máy thật).

### 15.2. Gói phát hành

| Hệ điều hành | RID | Định dạng | Ký số |
|---|---|---|---|
| Windows 10 22H2, Windows 11 | `win-x64` | Bản chạy một tệp; trình cài (lối tắt, gỡ cài đặt) chốt ở P5 | Chứng thư ký mã Authenticode (OV hoặc EV, khóa trên HSM hoặc dịch vụ ký đám mây) |
| macOS 13 trở lên | `osx-arm64`, `osx-x64` | `HEAD.app` nén zip, cập nhật bằng bộ cập nhật (mục 15.1) | Developer ID và notarization (cần tài khoản Apple Developer) |
| Ubuntu 22.04, 24.04 LTS | `linux-x64` | Bản chạy một tệp hoặc AppImage; `.deb` khai báo phụ thuộc `libwebkit2gtk-4.1-0` | Ký gói bằng GPG |

- Windows cần WebView2 Runtime. Windows 11 có sẵn; với máy Windows 10 không có, cần quyết định nhúng bản Fixed Version (tăng kích thước gói) hay yêu cầu cài trước (câu hỏi mở CH-02).
- Phiên bản theo SemVer, bắt đầu `2.0.0`. Tên tệp phát hành `HEAD_<version>_<os>_<arch>`.
- Bản chạy một tệp (15/12/2026): `build/publish.ps1` (Windows PowerShell 5.1 hoặc PowerShell 7) dựng `win-x64`, `osx-arm64`, `osx-x64`, `linux-x64` vào `dist/` (không đưa lên repo), mỗi bản một tệp duy nhất `HEAD_<version>_<windows|macos|linux>_<arch>`, tự mang theo .NET (`PublishSingleFile`, `SelfContained`, `IncludeNativeLibrariesForSelfExtract`, nén assembly), kèm `SHA256SUMS.txt`; phiên bản lấy từ `Directory.Build.props`. Giao diện web và icon nhúng trong tệp: `Program.AppIcon` ghi icon nhúng vào thư mục tạm của lần chạy khi không có thư mục `Assets` cạnh tệp chạy. Thư viện gốc (Photino, SQLite3MC, libsodium) được .NET giải nén vào thư mục tạm của người dùng ở lần chạy đầu. Bản macOS (15/12/2026) là gói `HEAD.app` nén zip, `HEAD_<version>_macos_<arm64|x64>.zip`, dựng được trên cả Windows: `tools/Head.MacApp` đặt tệp chạy vào gói (Info.plist, `head.icns`, định danh tạm `vn.head.desktop`, chốt ở P5), ký tạm cả gói như `codesign --sign -` (chữ ký gắn Info.plist và `_CodeSignature/CodeResources`; thiếu phần này Gatekeeper báo gói hỏng), ghi zip có quyền Unix rồi tự đọc lại để kiểm tra. Workflow chạy tay `.github/workflows/publish.yml` ("Bản chạy một tệp") dựng các bản trên runner của từng hệ điều hành; bản macOS còn được `codesign --verify --strict` của Apple kiểm tra. Cỡ tệp khoảng 40 MB (zip macOS khoảng 33–35 MB); tệp Ubuntu tải từ Actions hoặc chép từ Windows sang cần `chmod +x`. Bản macOS chưa có chữ ký Developer ID nên Gatekeeper hỏi khi mở lần đầu (Cài đặt hệ thống › Quyền riêng tư và bảo mật › Vẫn mở) cho đến giai đoạn P5.

### 15.3. CI trên GitHub Actions

| Job | Runner | Nội dung |
|---|---|---|
| `engine` | ubuntu | Build, kiểm thử C#, kiểm thử kiến trúc |
| `parity` | ubuntu | Chạy oracle (Node, `TZ=Asia/Ho_Chi_Minh`) và so khớp với Engine |
| `web` | ubuntu | Typecheck, lint, Vitest, Playwright với cầu nối giả lập |
| `package-*` | windows, macos, ubuntu | Đóng gói, ký số (khi có secret), chạy thử khởi động |
| `release` | ubuntu | Khi gắn tag `v2.*`: đẩy gói lên nguồn phát hành |

---

## 16. Kiểm thử và đối chiếu với HEAD 1.0

### 16.1. Oracle

- `oracle/` chạy mã JS trong `legacy/` trên Node (giống các tệp `test-*.cjs` hiện có), với cùng múi giờ máy người dùng.
- Xuất JSON cho từng bước: dòng sau loại ca phụ; nhóm trùng và bản ghi chính; bản ghi chuẩn hóa; 15 cờ theo dòng; các mục chất lượng; KPI; 20 đặc tả biểu đồ; 19 bảng; 11 chỉ số bản đồ theo xã; cảnh báo và PHCR; kết quả ghép nối, HMED, A6, TT05; dữ liệu HTML nhúng.
- Bộ dữ liệu: dữ liệu giả từ `make-synth-linkage.cjs`, `make-synth-tt05.cjs`, `make-hmed-split.cjs`; bộ hồi quy hcm2 đang dùng (các script này cần tệp mẫu `legacy/testdata` không có trong repo, nên HMED dùng `oracle/make-synth-hmed.cjs`, ghép nối và Sổ A6 dùng `oracle/make-synth-linkage.cjs` tự sinh toàn bộ); các bộ bổ sung cho từng trường hợp biên (ngày lỗi, CSV UTF-16, thiếu cột, ca phụ). Không dùng dữ liệu thật trong repo.
- Ma trận chạy: 4 tuyến × các bộ lọc tiêu biểu × kỳ báo cáo × ngày chốt mặc định và tùy chọn.

### 16.2. Tiêu chí khớp

- Số đếm, chuỗi hiển thị, thứ tự sắp xếp: khớp tuyệt đối.
- Số thực trung gian: khớp tuyệt đối sau khi làm tròn theo cách hiển thị.
- Tệp Office: so khớp nội dung ô và bảng (không so từng byte).
- Mọi khác biệt được chấp nhận phải nằm trong danh sách "khác biệt đã duyệt" có mã LECH tương ứng.

### 16.3. Các lớp kiểm thử khác

| Lớp | Nội dung |
|---|---|
| Đơn vị | Từng hàm Engine, đặc biệt các bẫy ở mục 8.2 |
| Import | Mỗi định dạng tệp, mã hóa ký tự, ô ngày |
| Bảo mật | Sai mật khẩu, đổi mật khẩu, mã khôi phục, keystore hỏng, CSDL bị sửa (HMAC trang báo lỗi), khóa phiên xóa dữ liệu |
| Hiệu năng | Đo theo mục 17 trên máy tham chiếu bằng `tools/Head.Bench`; CI chạy thử chế độ `link` trên dữ liệu giả nhân 3 lần (ghép song song phải cho cùng kết quả với chạy lần lượt, kết quả `link.run` không vượt 256 KB) |
| Giao diện | Component, luồng chính với cầu nối giả lập, kiểm tra cả hai chế độ sáng và tối |
| Chạy song song | Giai đoạn P6: cùng dữ liệu thật trên HEAD 1.0 và HEAD 2.0, đối chiếu tại máy người dùng |

---

## 17. Mục tiêu hiệu năng

Các con số dưới đây là mục tiêu khởi điểm, chốt lại sau khi đo ở P0 trên máy văn phòng phổ biến (4 nhân, 8 GB RAM, SSD) với 200.000 dòng HIV INFO giả.

| Thao tác | Mục tiêu |
|---|---|
| Đăng nhập, mở khóa (gồm Argon2id) | ≤ 1,5 giây |
| Nạp và ghi 200.000 dòng vào CSDL mã hóa | ≤ 10 giây |
| Mở lại dữ liệu đã lưu và tiền xử lý | ≤ 8 giây |
| Đổi bộ lọc, cập nhật tab Tình hình dịch | ≤ 300 mili giây |
| Đổi chỉ số bản đồ | ≤ 150 mili giây |
| Xuất báo cáo Excel 19 bảng | ≤ 3 giây |
| Bộ nhớ khi mở 200.000 dòng | ≤ 1,5 GB |
| Ghép 200.000 hồ sơ HIV INFO với 160.000 bệnh nhân HMED (cả việc ghép của `link.run`) | ≤ 30 giây (duyệt 14/12/2026, §17.1) |
| Xuất một sổ đối soát của Ghép nối, Tử vong A6 ở cỡ trên | ≤ 10 giây (duyệt 14/12/2026, §17.1) |

Không đặt mục tiêu tỷ lệ chênh lệch giữa CSDL mã hóa và không mã hóa (quyết định 11/12/2026, sau số đo P0 ở Phụ lục D). Chi phí mã hóa được đánh giá qua các mục tiêu thời gian ở bảng trên, đo trên CSDL mã hóa.

Số đo nạp và mở lại 200.000 dòng sau lần tối ưu 12/12/2026 ở Phụ lục D.6: mở lại đạt 8 giây; nạp tệp .csv mới đạt 10 giây ở
lượt máy ít tải, tệp .xlsx chưa đạt (12–15 giây); bộ nhớ chưa đạt.

### 17.1. Ghép nối và bốn sổ đối soát (bước G6, 14/12/2026)

Đo bằng `dotnet run -c Release --project tools/Head.Bench -- link [số bản sao] [số lượt]` (`LinkBench.cs`): các tệp giả của
`oracle/make-synth-linkage.cjs` (1.094 hồ sơ HIV INFO, 876 bệnh nhân HMED, 140 dòng Sổ A6) nhân 180 lần thành 196.920 hồ sơ
HIV INFO, 157.680 bệnh nhân HMED, 25.200 dòng Sổ A6. Mỗi bản sao đổi họ tên, số giấy tờ, số BHYT, mã hồ sơ theo cùng một cách
ở cả ba nguồn, nên kết quả của tệp gốc lặp lại trong từng bản sao mà không ghép chéo: 99.180 cặp, 4.320 nhóm khớp nhiều,
39.420 ca tử vong, giống nhau ở HEAD 1.0 và HEAD 2.0. Cùng cách nhân bản chạy trên lõi HEAD 1.0 (`engine.js`) bằng Node để
so sánh. Máy đo có tải khác (Docker, trình duyệt), số đo dao động khoảng 20%.

| Việc | HEAD 1.0 (Node) | HEAD 2.0 |
|---|---|---|
| Ghép 5 tầng | 22,8 giây | 5,3–7,5 giây |
| Bộ dữ liệu chung | 19,8 giây | 3,6–5,7 giây |
| Đối soát tử vong | 26,9 giây | 8,0–8,2 giây (hai lần ghép Sổ A6 chạy song song; trước đó 7,7–10,9 giây) |
| So sánh từng cặp | 17,6 giây | 4,6–7,4 giây |
| Quần thể 95-95-95 | 12,2 giây | 0,9–2,0 giây |
| Cả việc ghép của `link.run` | 99,3 giây (cộng các bước) | 22,3–25,7 giây (song song); 30,6–31,7 giây nếu chạy lần lượt ở cùng lượt đo |
| Kết quả gửi giao diện | 264,5 MB (bản sao có cấu trúc của bộ xử lý nền) | khoảng 5 KB, 0,2–0,3 giây; mỗi trang 50 dòng của `link.rows` 3–60 mili giây, 11–57 KB |
| Sổ `HEAD_Danh_sach_doi_soat` (16,3 MB) | 47,7 giây | 6,2–7,2 giây |
| Sổ `HEAD_Ca_chua_khop_Canh_bao` (4,6 MB) | 23,9 giây | 1,5–2,1 giây |
| Sổ `HEAD_Bo_du_lieu_chung` (26,8 MB) | 52,5 giây | 6,3–7,7 giây |
| Sổ `HEAD_Doi_soat_tu_vong_A6` (1,6 MB) | 11,2 giây | 0,4–0,8 giây |
| Bộ nhớ sau khi ghép và xuất | | khoảng 760 MB |

Hai thay đổi sau lần đo đầu:

- Danh sách theo trang. Ở lần đo đầu, `link.run` gửi đủ các danh sách một lần: 193,1 MB JSON qua cầu nối (so sánh song
  song 89,6 MB, chưa ghép được 43,9 MB, tử vong 41,3 MB, rà soát CCCD 13,8 MB, CMND 9 số 4,4 MB), trong khi mỗi bảng chỉ hiện
  50 dòng một lần. Nay `link.run` chỉ trả số tổng và số dòng theo từng bộ lọc (`counts`: cảnh báo của bảng so sánh, lệch
  trạng thái, CMND 9 số, rà soát CCCD, chưa ghép được theo nguồn, lệch tử vong hai nguồn, 13 phạm vi của danh sách tử vong);
  `link.rows` trả từng trang, lọc ở C# theo đúng các bộ lọc của HEAD 1.0 (`renderComparison`, `isTwoSourceDeathDiscrepancy`,
  `deathMatches`). Giao diện lấy trang đầu khi mở bảng hoặc đổi bộ lọc, "Hiện thêm" lấy trang kế tiếp, và gửi lại đúng tham
  số của lần ghép đang xem (không ghép lại khi vừa đổi ngày chốt). `LinkBridgeTests` lấy mọi trang của danh sách so sánh và
  danh sách tử vong rồi so với oracle như trước, và kiểm số đếm của `link.run` bằng tổng dòng của `link.rows` ở mọi bộ lọc,
  cả 8 lượt.
- Chạy song song. Sau khi ghép 5 tầng, bộ dữ liệu chung, so sánh từng cặp và trạng thái OPC chạy cùng lúc với đối soát tử vong
  (rồi quần thể 95-95-95) trong `LinkBridge.Compute`; các bước này chỉ đọc dữ liệu vào. Trong `DeathReconciler`, hai lần
  ghép Sổ A6 (với HIV INFO, với HMED) cũng chạy song song.

Mục tiêu đã duyệt (14/12/2026), ghi ở bảng đầu mục 17: ghép 200.000 hồ sơ HIV INFO với 160.000 bệnh nhân HMED ≤ 30 giây; mỗi sổ đối soát ≤ 10 giây;
kết quả `link.run` không lớn theo số hồ sơ. Việc có thể làm tiếp nếu cần nhanh hơn: tính khóa ghép của HIV INFO, HMED một lần
và dùng lại cho hai lần ghép Sổ A6; đo bộ nhớ (760 MB, phần lớn là các tệp gốc nhân bản giữ trong bộ nhớ của công cụ đo).

### 17.2. Đọc dữ liệu đã lưu ở luồng nền (D01, 2.0.3, 18/12/2026)

Đo bằng `dotnet run -c Release --project tools/Head.Bench -- read 250000 3` (`ReadBench.cs`, `Synth71.cs`): 250.000 ca giả theo mẫu query 71 cột (hạt giống 20261218), lưu vào CSDL mã hóa của một tài khoản thử (tệp 1,1 GB), rồi chạy `analysis.run` qua `AnalysisBridge` như `BridgeHost.Analyze`, bộ nhớ đệm trống (như sau lần tự khóa). Luồng chính của lần đo đóng vai luồng giao diện: chạy bước `begin`, rồi gọi `session.status` mỗi 10 mili giây trong lúc luồng nền chạy, rồi chốt và tuần tự hóa JSON. Máy đo: 4 nhân, Ubuntu 24.04, .NET 10.0.16, dùng chung với các việc khác; số đo dao động khoảng 15%.

| Việc | 2.0.2 | 2.0.3 |
|---|---|---|
| Đọc và giải mã 250.000 dòng | 7,6–9,5 giây, **trên luồng giao diện** | 7,4–8,4 giây, ở luồng nền (kết nối đọc riêng) |
| Bước `begin` trên luồng giao diện | gồm cả lần đọc trên | 1 mili giây (35 mili giây ở lượt đầu, gồm dịch JIT) |
| Chốt và tuần tự hóa kết quả (70 KB) trên luồng giao diện | | 1–2 mili giây |
| Cả `analysis.run` (đọc, gộp trùng, kiểm tra, tính theo tuyến) | | 16,3–18,9 giây, ở luồng nền |
| `session.status` trong lúc phân tích | chờ tới khi đọc xong | 1.245–1.469 lần gọi, lần lâu nhất 48–93 mili giây |
| Độ trễ lớn nhất của luồng giao diện (gồm lúc GC dừng mọi luồng) | 7,6–9,5 giây | 219–334 mili giây; riêng bước đọc 154–224 mili giây |
| RAM đỉnh của cả `analysis.run` | | 2,1 GB (3,7 GB trước khi dùng chung chuỗi theo cột) |

- Việc của luồng giao diện còn dưới 40 mili giây ở mọi lượt. Phần trễ còn lại là các lần GC dừng mọi luồng (lần dài nhất 191–236 mili giây; khoảng 31 lần GC thế hệ 0, 11 lần thế hệ 1 mỗi lượt), chủ yếu ở bước gộp trùng (`CaseIntake`) và bước đọc. Mục tiêu "dưới 200 mili giây" vì vậy **chưa đạt** ở các lần GC này. Windows chỉ báo "Not Responding" khi cửa sổ không xử lý tin nhắn quá 5 giây, nên lỗi T1 đã hết; giảm tiếp độ trễ do GC là việc riêng (giảm cấp phát ở `CaseIntake`, hoặc chỉnh GC), cần đo lại sau khi làm.
- Đã thử các nút chỉnh GC (`gcServer=0`, `GCgen0size`, `GCgen0MaxBudget`, `GCHeapAffinitizeMask`): không cải thiện rõ, có nút làm chậm cả lượt; giữ nguyên cấu hình Server GC.
- Dùng chung chuỗi theo cột (`DatasetStore.ReadTable`): mỗi cột giữ tối đa 2.048 giá trị khác nhau, mỗi giá trị tối đa 64 ký tự. Cột ít giá trị (tỉnh, giới, trạng thái) dùng chung hoàn toàn; cột nhiều giá trị riêng (họ tên, số giấy tờ) đầy bộ nhanh rồi thôi thêm. Bảng đọc được giống hệt bảng đọc theo cách cũ (kiểm thử `StorageRoundTripTests`, `DatabaseReaderTests`).

#### 17.2.1. Thời gian khóa phiên trong lúc đọc nền (D01 bổ sung, 18/12/2026)

`session.lock` không trả về ngay. Nó phải:
- thu hồi mọi kết nối đọc (`sqlite3_interrupt`, cờ hủy);
- chờ chúng tự đóng;
- đóng kết nối chính: SQLite checkpoint rồi xóa tệp WAL, không giữ kết nối trong pool;
- ghi đè khóa CSDL bằng số 0.

Không chuyển bước nào sang chạy nền, vì khi `session.lock` trả về thì khóa không còn trong bộ nhớ và không còn kết nối nào mở tệp. Số đo từng phần nằm ở `SessionManager.LastLockTimings`; phép thử in số này khi trượt.

Đo bằng một phép thử thăm dò tạm (không gộp vào PR): khóa phiên 40 lần trong lúc có một lần đọc nền, chạy chung với cả bộ phép thử trên máy CI của GitHub (commit `c07a72a`, nhánh đo).

| Máy | Khóa phiên: trung vị / p90 / lớn nhất | Chờ lần đọc dừng | Đóng kết nối đọc | Đóng kết nối chính |
|---|---|---|---|---|
| Windows (CI) | 69,5 / 110,8 / 165,5 ms | 0,1–0,3 ms | 0,1–0,2 ms | 52–162 ms |
| Ubuntu (CI) | 13,0 / 28,0 / 106,0 ms | 0,9–7,7 ms | 0,1 ms | 4–96 ms (lần 96 ms trùng GC dừng 92 ms) |
| macOS (CI) | 15,2 / 23,9 / 41,4 ms | 0,1–2,1 ms | 0,0–0,2 ms | 0,9–35,5 ms |
| Ubuntu (máy dev, cả bộ `Head.App.Tests`) | khoảng 3 ms, lớn nhất 12 ms | dưới 2 ms | dưới 1,2 ms | 1–4,5 ms |

- **Phần chậm là đóng kết nối chính** (checkpoint WAL, xóa tệp WAL; trên Windows là thao tác tệp), cộng thêm GC dừng mọi luồng khi các lớp phép thử khác chạy song song. Chờ câu lệnh bị ngắt và `Close` kết nối đọc chỉ dưới 1 ms trong phép thử. Các lần trượt 205–243 ms trước đây trên CI Windows thuộc phần đóng kết nối chính.
- **Đã rút ở phía kết nối đọc.** Với dữ liệu thật, lần đọc có thể đang giải mã một khối 4.096 dòng, lúc chưa kiểm cờ hủy. `ReadTable` nay cho bước giải mã song song của khối dừng theo cờ hủy (`ParallelOptions.CancellationToken`).
  - Đo trên bảng giả 120.000 dòng, 60 cột, máy dev: từ lúc thu hồi tới lúc lần đọc dừng, lớn nhất 38,7 ms trước khi sửa (16 lần), 9,3 ms sau khi sửa (32 lần).
- **E03 bổ sung, 19/12/2026.** CI Windows tại c9d9133 ghi nhận 3.986,1 ms ở bước đóng chính, trong đó số đo gộp cả việc quét pool toàn tiến trình. Chờ đọc dừng và đóng kết nối đọc mỗi bước 0,1 ms. Cả hai loại kết nối đã đặt `Pooling=false`, nên chỉ cần `Dispose` đồng bộ. Bỏ `ClearAllPools` để tránh tranh chấp với các CSDL khác. Vẫn checkpoint và xóa WAL trước khi trả về. Kiểm tra mở độc quyền tệp sau khi đóng và đọc lại bản ghi. Chạy nhóm đo riêng với các lớp khác trong Head.App.Tests để tránh tranh chấp I/O. Vẫn tạo luồng đọc đồng thời và khóa ngay trong lúc đọc. Không thay đổi ngân sách thời gian.
- **Ngân sách thời gian trong phép thử.** `BackgroundReadTests` dùng hai ngân sách:
  - 200 ms (`UiBudgetMs`) cho `session.status`, bước `begin` và `analysis.mapShapes`: các lệnh này không chờ luồng nào khác.
  - 1.000 ms (`LockBudgetMs`) cho `session.lock` và `SessionManager.Lock`, bằng ngân sách của `session.unlock`.

  Windows chỉ báo "Not Responding" sau 5 giây. Phép thử vẫn kiểm điều kiện an toàn: kết nối đọc đã đóng (không hết thời gian chờ 5 giây), và phiên đã khóa ngay khi `session.lock` trả về.
- **Độ ổn định:** chạy riêng lớp `BackgroundReadTests` 30 lần liên tiếp, chế độ Release, máy dev: 30/30 đạt.

### 17.3. Ghép nối ở tuyến Trung ương (D02, 2.0.3, 18/12/2026)

Đo bằng `dotnet run -c Release --project tools/Head.Bench -- linktw 250000 100000 2` (`LinkTwBench.cs`, `Synth71.cs`): 250.000 ca HIV INFO giả theo mẫu query 71 cột và 100.000 bệnh nhân HMED giả ở 8 tỉnh (8 tệp, khoảng 12.500 bệnh nhân mỗi tệp; 85% lấy định danh từ HIV INFO), hạt giống 20261218, lưu vào CSDL mã hóa. Tuyến Trung ương; mỗi lượt xả bộ nhớ đệm của cả ba màn (như sau lần tự khóa) nên đo đủ: đọc HIV INFO và HMED đã lưu (D01), gộp trùng, gộp HMED, ghép 5 tầng, bộ dữ liệu chung, đối soát, chuỗi 95-95-95. Đo độ trễ luồng giao diện như §17.2 (`session.status` mỗi 10 mili giây trong lúc chạy). Máy đo: 4 nhân, Ubuntu 24.04, .NET 10.

| Lượt | Tổng (luồng nền) | Riêng bước ghép (`elapsedMs`) | `begin` / chốt + JSON | `session.status` lâu nhất | Luồng giao diện bị chặn lâu nhất (gồm GC) | RAM đỉnh |
|---|---|---|---|---|---|---|
| 1, "Toàn quốc" (gồm dịch JIT) | 60,2 giây | 33,0 giây | 19 / 0 mili giây | 121 mili giây | 201 mili giây | 3,43 GB |
| 2, "Toàn quốc" | 61,6 giây | 36,5 giây | 1 / 0 mili giây | 85 mili giây | 198 mili giây | 3,39 GB |
| 2, một tỉnh | 67,0 giây | 38,8 giây | 1 / 0 mili giây | 91 mili giây | 314 mili giây | 3,38 GB |

- Kết quả: 64.028 cặp, 8.316 nhóm khớp nhiều, 176.769 ca chỉ HIV INFO, 19.477 bệnh nhân chỉ HMED; 8 tỉnh chọn được. Tỉnh tham chiếu không đổi kết quả ghép, chỉ đổi cột thẩm quyền và bộ lọc 95-95-95.
- Toàn bộ việc nặng ở luồng nền; giao diện vẫn phản hồi (5.100–5.600 lần `session.status` trong lúc chạy). Phần trễ còn lại là các lần GC dừng mọi luồng (lần dài nhất 196–298 mili giây, tổng 5,2–6,7 giây mỗi lượt), như §17.2: mục tiêu dưới 200 mili giây chưa đạt ở lượt chọn một tỉnh.
- Phần ngoài bước ghép (khoảng 25–28 giây) là đọc và gộp trùng HIV INFO và gộp HMED; khi bộ nhớ đệm còn (không khóa phiên giữa hai lần) chỉ chạy lại bước ghép.
- RAM đỉnh 3,4 GB với 250.000 × 100.000: cần máy có từ 8 GB RAM cho cỡ dữ liệu toàn quốc này.

---

## 18. Bảo mật và quyền riêng tư

| Mối đe dọa | Biện pháp | Phần còn lại |
|---|---|---|
| Mất máy, chép trộm `head.db` | Mã hóa từng trang, khóa sinh từ mật khẩu qua Argon2id | Mật khẩu yếu vẫn có thể bị dò; danh sách mật khẩu phổ biến giảm rủi ro |
| Người khác dùng máy khi chủ máy rời đi | Tự khóa phiên, "Khóa ngay" | Khoảng thời gian trước khi tự khóa |
| Dữ liệu rò qua cache webview | Tắt cache và lưu trữ webview, dữ liệu chỉ qua cầu nối | Cần xác minh trên cả ba hệ điều hành |
| Dữ liệu trong bộ nhớ, tệp hoán đổi | Xóa khi khóa phiên; khuyến nghị mã hóa toàn ổ đĩa | Chuỗi .NET không ghi đè ngay được |
| Phần mềm độc hại có quyền quản trị trên máy | Ngoài phạm vi | |
| Tệp xuất có định danh | Chỉ tuyến XA, TINH được xuất; kiểm tra ở C#; ghi nhật ký | Tệp nằm ngoài sự quản lý của ứng dụng |
| Gói cập nhật giả mạo | Chữ ký Ed25519 trên tệp mô tả bản phát hành, băm SHA-256 từng gói, chỉ nhận phiên bản mới hơn (mục 15.1); ký mã theo hệ điều hành khi có chứng thư | Mất khóa riêng: dùng khóa dự phòng đã nhúng sẵn |
| Sửa `head.db` để thay số liệu | HMAC từng trang làm hỏng trang bị sửa | |
| Quên mật khẩu | Mã khôi phục tùy chọn; đặt lại ứng dụng | Mất quyết định gỡ trùng và lịch sử nếu không có mã khôi phục và không xuất cấu hình |

---

## 19. Lộ trình

| Giai đoạn | Nội dung | Điều kiện hoàn thành |
|---|---|---|
| **P0. Nền móng** | Sắp xếp repo (`legacy/`); oracle JSON; solution C# và gói web rỗng; CI ba hệ điều hành; thử nghiệm Photino (chặn mạng, tắt cache, cầu nối); thử nghiệm SQLite mã hóa và đo tốc độ; Argon2id và keystore | Bản rỗng chạy được trên cả ba hệ điều hành; số đo hiệu năng; các mục **[Xác minh P0]** được chốt |
| **P1. Lõi dữ liệu** | Import, chuẩn hóa văn bản, ngày, nhận diện cột, ca phụ, gộp trùng, chuẩn hóa bản ghi, 15 cờ, KPI, 19 bảng | Khớp oracle 100% |
| **P2. Concept giao diện** | Mockup Chọn tuyến, Tình hình dịch, Chất lượng dữ liệu; tài khoản và phiên | Người dùng duyệt concept |
| **P3. Ba tab chính và xuất** | Tình hình dịch, Chất lượng, Vấn đề, Báo cáo; PHCR; bản đồ; xuất xlsx, docx, pptx, HTML | Khớp oracle; tệp mở được trong Office |
| **P4. Module mở rộng** | Ghép nối, HMED, A6, TT05, biên bản V29, trợ giúp. Đã xong HMED (H1–H6) và Ghép nối, Sổ A6 (G1–G6, 14/12/2026) | Khớp oracle |
| **P5. Phát hành** | Bộ cập nhật ký Ed25519 (QĐ-10), ký mã theo hệ điều hành, nguồn phát hành, trình cài | Cài, cập nhật, migration chạy đúng trên ba hệ điều hành |
| **P6. Chạy song song** | Dùng thử với dữ liệu thật tại một số đơn vị, đối chiếu với HEAD 1.0 | Không còn khác biệt chưa giải thích; quyết định ngừng HEAD 1.0 |

Trong suốt P0–P6, HEAD 1.0 vẫn là bản người dùng đang dùng.

---

## 20. Rủi ro

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Kết quả số lệch âm thầm khi chuyển mã | Cao | Oracle cho từng bước; cấm sáp nhập mã khi bộ so khớp lỗi |
| Webview khác nhau giữa ba hệ điều hành (Chromium và WebKit) | Trung bình | Chỉ dùng tính năng web phổ biến; kiểm thử hiển thị trên cả ba hệ điều hành ở mỗi giai đoạn |
| Photino thiếu khả năng chặn mạng hoặc tắt cache trên một hệ điều hành | Trung bình | Thử nghiệm ở P0; phương án dự phòng là đổi vỏ webview, giữ nguyên Engine và web |
| Gói SQLite mã hóa thiếu bản dựng cho một nền tảng | Trung bình | Thử nghiệm ở P0; phương án dự phòng là tự build SQLite3 Multiple Ciphers trong CI |
| Đọc Excel khác SheetJS | Thấp | Đã chép bộ đọc của SheetJS 0.18.5 và so khớp oracle trên tệp mẫu nhiều dạng (mục 9) |
| Chưa có chứng thư ký mã và tài khoản Apple Developer | Trung bình | Chuẩn bị sớm; phát hành thử nội bộ không ký trong lúc chờ |
| Khối lượng chuyển mã lớn (khoảng 30.000 dòng JS) | Cao | Chia theo thành phần ở mục 8.1; mỗi thành phần có tiêu chí khớp riêng |
| Người dùng quên mật khẩu, mất dữ liệu làm việc | Thấp | Mã khôi phục tùy chọn; xuất cấu hình; nhắc định kỳ |

---

## 21. Câu hỏi mở

| Mã | Câu hỏi | Cần trả lời trước |
|---|---|---|
| CH-01 | Nguồn phát hành: repo công khai chỉ chứa bản phát hành, hay máy chủ tĩnh của đơn vị? Đã chọn 15/12/2026: repo công khai `anhtu604/HEAD-releases` (mục 15.1) | P5 |
| CH-02 | Windows 10 thiếu WebView2: nhúng bản Fixed Version hay yêu cầu cài trước? | P5 |
| CH-03 | Đơn vị nào đứng tên chứng thư ký mã Windows và tài khoản Apple Developer? | P5 |
| CH-04 | Biên bản V29 hiện là tệp HTML ngoài repo chứa biên bản thật. HEAD 2.0 chuyển thành mẫu trong ứng dụng (không chứa dữ liệu thật) hay giữ dạng tệp nạp ngoài? | P4 |
| CH-05 | Sửa các sai lệch đã biết ở Phụ lục B ngay sau khi đạt khớp, hay giữ nguyên đến khi có yêu cầu nghiệp vụ? | Sau P3 |
| CH-06 | Có cần giao diện tiếng Anh không? Thiết kế vẫn tách chuỗi ra tệp ngôn ngữ để bổ sung về sau | P2 |
| CH-07 | Lịch sử phân tích (`analysis_runs`) giữ bao lâu? | P3 |

---

## Phụ lục A. Đối chiếu HEAD 1.0 với HEAD 2.0

| HEAD 1.0 | HEAD 2.0 |
|---|---|
| `desktop/main.js`, `preload.js` | `Head.App` (vỏ, cầu nối, hộp thoại tệp) |
| `desktop/offline-lock.js` | CSP, chặn yêu cầu webview, kiểm thử kiến trúc (mục 14) |
| `preferences.json` | Bảng `settings` trong CSDL mã hóa |
| `src/app.js` | `Head.Engine` (logic), `web/app` (giao diện) |
| `src/welcome/` | Màn Chọn tuyến và địa bàn |
| `src/modules/linkage/engine.js` | `Head.Engine`: `Linker`, `LinkCheck`, `CombinedSet`, `HivLinkRecord`, `A6Register`, `DeathReconciler`, `DeathCause`, `Cascade` (Ghép nối, Sổ A6), `HmedParser`, `HmedMerge`, `HmedStatus`, `HmedAnalyzer` (HMED); `Head.Export`: `LinkWorkbooks`; `Head.App`: `LinkBridge` (việc `link` của bộ xử lý nền) |
| `src/modules/linkage/ui.js`, `hmed/hmed.js`, `tt05/tt05.js` | Phần logic vào `Head.Engine`, phần giao diện vào `web/app` |
| `src/modules/report/*`, `report-xa`, `report-tier` | `Head.Export` |
| `src/modules/help/*` | Nội dung trợ giúp trong `web/app` |
| `src/tiers/tiers.json` | Nhúng vào `Head.Engine` (`src/Head.Engine/Data/tiers.json`, như danh mục xã; giữ nguyên mọi cấu hình so với `legacy/src/tiers/tiers.json` ngoại trừ khóa `tiers.TW.allowIdentifiedExports = true` theo `LECH-22`, được kiểm thử so khớp tự động) |
| `src/data/geo.json`, `maprows.json` | Nhúng vào `Head.Domain` |
| `src/vendor/xlsx.js` | Phần đọc xlsx, CSV chép sang `Head.Import`; phần ghi thay bằng Open XML SDK |
| `src/vendor/chart.js`, `pptxgen.js` | Không dùng; thay bằng component SVG, Open XML SDK |
| Chuỗi runtime HTML nhúng `pa` (bản sao thủ công) | `web/embed`, dựng tự động từ mã dùng chung |
| `scripts/build.mjs`, `dist.cjs`, `verify.cjs` | `build/publish.ps1`, `tools/Head.MacApp`, `tools/Head.Release`, CI |
| `scripts/test-*.cjs`, `scripts/e2e/*` | Chuyển thành nguồn cho `oracle/`; kiểm thử mới ở `tests/` |

## Phụ lục B. Sai lệch đã biết của HEAD 1.0

Các mục dưới đây được ghi ở `legacy/docs/APP_MAP.md`. HEAD 2.0 tái hiện nguyên trạng để đạt khớp với oracle. Mỗi mục chỉ được sửa khi có quyết định riêng; khi sửa, cập nhật danh sách khác biệt đã duyệt.

| Mã | Sai lệch | Vị trí HEAD 1.0 |
|---|---|---|
| LECH-01 | Gộp trùng bước 3 dùng ngày theo UTC trong khi ngày đọc theo giờ địa phương; ở UTC+7, ngày có thể lùi 1 ngày, cùng một ngày có thể tạo hai khóa. Không còn ở mã trong `legacy/`: `wi` truyền `me` (ngày theo giờ địa phương) làm `formatIso`; oracle xác nhận ngày 11/12/2026. Mô tả ở `APP_MAP.md` thuộc bản cũ | `wi` |
| LECH-02 | Mẫu số "Sai định dạng CCCD" loại các giá trị "Không rõ", nhưng tử số vẫn tính, tỷ lệ có thể vượt 100% | `Re`, `Hi` |
| LECH-03 | Top 10 nơi XNNM tách tên cơ sở và năm bằng dấu cách; tên cơ sở có dấu cách bị tách sai | `de` |
| LECH-04 | Điều kiện năm XNKĐ từ 2017 ở mục B.3 không nêu trong hướng dẫn sử dụng | `Re` |
| LECH-05 | Cờ 4 và cờ 10 không kiểm tra sự có mặt của cột; thiếu cột làm mọi hồ sơ bị gắn cờ | `Ri` |
| LECH-06 | Cờ 2 và cờ 8 nhận diện MSM, NCMT hẹp hơn bảng phân loại đối tượng | `Li`, `Fi` |
| LECH-07 | Số "Tử vong" ở KPI bằng tổng trừ còn sống, khác cách đếm ở một số biểu đồ và bản đồ | `kn` |
| LECH-08 | Bảng 1 tab Báo cáo đếm "chưa xác định địa bàn" thiếu các ca có tên xã nhưng chưa ánh xạ khu vực | `ci` |
| LECH-09 | Bản đồ chất lượng "thiếu giấy tờ" yêu cầu có cả hai cột CCCD và CMND, chặt hơn mục A.1; phụ đề in tháng thay vì ngày chốt | `St` |
| LECH-10 | `XA_HTCT` không tính ô trống, "chưa rõ", "không rõ", khác cách tính ở bảng C1 | `sa` |
| LECH-11 | Kiểm tra XNNM trong "Kiểm tra trước khi kết luận" dùng biểu thức không khớp giá trị "Nhiễm mới", "Nhiễm lâu" | `Gt` |
| LECH-12 | Biên 12 tháng của `CHUA_ARV` đóng hai đầu, khác các chỉ số 12 tháng khác | `sa` |
| LECH-13 | Thời gian chuyển GSCB đưa giá trị âm vào nhóm "≤ 7 ngày" | `Re` |
| LECH-14 | CSV: ô dạng ngày được bộ đọc ngày của V8 hiểu theo tháng/ngày/năm rồi viết lại dạng m/d/yy: "03/04/2026" thành "3/4/26" (4 tháng 3), "2026-04-03" thành "4/3/26", "13/04/2026" giữ nguyên chữ; "1/2" thành năm 2001, "1.2.3" thành ngày (**HEAD 2.0.3 xử lý mặc định tại `LECH-38`**, giữ `normalizeDates: false` để đối chiếu oracle) | `ki`, SheetJS `fuzzydate` |
| LECH-15 | xlsx: vùng đọc theo thẻ `<dimension>` của sheet; vùng khai báo rộng hơn dữ liệu sinh cột "__EMPTY…", hẹp hơn thì mất cột, dòng | SheetJS `sheet_to_json` |
| LECH-16 | xlsx: ô lỗi `#NULL!` cho giá trị null, các mã lỗi khác cho chữ của mã lỗi; ô lỗi không làm dòng thành dòng có dữ liệu | SheetJS `sheet_to_json` |
| LECH-17 | xlsx: số định dạng General hiển thị theo SSF: CCCD lưu dạng số thành "1.23457E+11", số lớn thành "1E+21" | SheetJS `safe_format` |
| LECH-18 | xlsx: một ô lỗi cấu trúc (chỉ số chuỗi dùng chung vượt bảng, công thức mảng thiếu `ref`, công thức dùng chung dời ra trái cột A, thẻ định dạng chữ lạ) làm mất cả sheet, tệp được đọc như không có dòng nào | SheetJS `parse_ws_xml` |
| LECH-19 | HMED: dò sheet lao tiềm ẩn theo biểu thức `inh\|3hp\|3rh` trên tiêu đề cột, nên "inh" khớp cả chữ "tinh" (ví dụ cột tỉnh) | `extractLatentTbByUuid` (`linkage/engine.js`) |
| LECH-20 | Hàm so sánh không nhất quán: "Không rõ" trả về 1 cả khi so với chính "Không rõ" (lựa chọn tỉnh, xã của Phân tích HMED), `compareRankedRows` xét riêng ca chuyển đi. Thứ tự các mục "Không rõ" khi đó do từng bước TimSort của V8 quyết định; HEAD 2.0 chép đủ TimSort (`JsArray`) để giữ đúng thứ tự | `cascadeCommunes`, `initFilterControls` (`hmed.js`), `compareRankedRows` |
| LECH-21 | xlsx: ô ngày định dạng tháng-trước-ngày (mã 14 `m/d/yy`, `mm-dd-yy`, `m/d/yyyy h:mm`…) được SheetJS (`raw: false`) xuất chữ theo tháng/ngày (`1/15/13`), khiến `ViDateParser` báo lỗi hoặc đảo ngày/tháng trên tệp query HIV INFO. **HEAD 2.0 xử lý (duyệt 17/12/2026):** tại `XlsxReader.BuildCell`, nhận diện định dạng tháng-trước-ngày (`Ssf.IsMonthFirstDate`) và đổi chữ sang `dd/mm/yyyy` theo giá trị serial qua `Ssf.FormatDdMmYyyy` (bỏ phần giờ); giữ nguyên định dạng ngày-trước-tháng, ISO `yyyy-mm-dd`, ô chữ, General, `ReadAll` và CSV (CSV được chuẩn hóa riêng từ 2.0.3 tại `LECH-38`) | SheetJS `safe_format` với định dạng 14 |
| LECH-22 | Quyền xem và xuất danh sách định danh ở tuyến Trung ương: HEAD 1.0 đặt `tiers.TW.allowIdentifiedExports = false` (ẩn danh sách hồ sơ, che định danh gỡ trùng và cấm xuất tệp định danh ở cả tuyến Viện lẫn Trung ương). **HEAD 2.0 xử lý (phương án A, duyệt 17/12/2026):** bật `tiers.TW.allowIdentifiedExports = true` trong `src/Head.Engine/Data/tiers.json` để tuyến Trung ương xem và xuất danh sách định danh kèm nhật ký xuất định danh trong CSDL mã hóa (`audit_log`, loại `export.identified`, 5 trường: thời điểm, tuyến, tài khoản, loại tệp, số dòng; xem ở Cài đặt); giữ nguyên `tiers.VIEN.allowIdentifiedExports = false` và giữ màn Ghép nối HMED / Sổ A6 chỉ cho tuyến xã và tỉnh | `src/tiers/tiers.json` (`TW.allowIdentifiedExports`) |
| LECH-23 | Phụ lục 4 áp dụng Khu vực theo địa chỉ đã chọn ở Đ5. Tra theo tên hoặc mã tỉnh/xã, báo thiếu dữ liệu khi không có cột cần thiết. | Phụ lục 4 mới trong HEAD 2.0 |
| LECH-24 | Bỏ chọn toàn bộ trả tập hồ sơ rỗng cho bộ lọc đang chọn. Đặt lại khôi phục trạng thái Tất cả. | `CheckList`, bộ lọc HIV INFO và HMED |
| LECH-25 | Cột Ca phụ chỉ loại dòng có mã liên kết. Cờ và giá trị thay thế được giữ để tránh loại nhầm ca chính. | KB-07, nhập dữ liệu HIV INFO |
| LECH-26 | Ô ngày ISO trong sổ hệ 1904 giữ ngày lịch khi chuẩn hóa định dạng tháng-trước-ngày. Mốc 1904 áp dụng cho ô số. | SheetJS, định dạng ngày trong sổ hệ 1904 |
| LECH-27 | Dân số cấp tỉnh đã lưu trong `population.overrides` vẫn giữ nguyên khóa tập tỉnh và giá trị. Tuyến xã, bộ lọc xã và bộ lọc khu vực dùng khóa riêng theo phạm vi trong cùng từ điển. Khi chưa có dân số cho phạm vi đó, KPI và các đầu ra hiển thị “—” ở ô tỷ lệ. | `zzPopVal` |
| LECH-28 | Phụ lục 4 từ chối kỳ bắt đầu sau ngày chốt ở cả xem trước và xuất tệp. | Phụ lục 4 mới trong HEAD 2.0 |
| LECH-29 | Phụ lục 4 tính kết luận ngoại tỉnh và nhiễm mới từ tập giá trị dương tính chuẩn hóa. | Phụ lục 4 mới trong HEAD 2.0 |
| LECH-30 | Chỉ chép hoặc xuất Phụ lục 4 khi bản xem trước đã khớp với yêu cầu hiện tại. | Phụ lục 4 mới trong HEAD 2.0 |
| LECH-31 | Dọn tệp mới ghi nếu thao tác xuất chưa ghi được nhật ký hoặc không thể hoàn tất trên luồng giao diện. | `export.identified` trong HEAD 2.0 |
| LECH-32 | Báo cáo HMED ghi “0 mục” khi người dùng bỏ chọn toàn bộ theo LECH-24. | Dòng bộ lọc của sổ và trình chiếu HMED |
| LECH-33 | Ghép nối HMED ở tuyến Trung ương: HEAD 1.0 không có màn Ghép nối ở tuyến này. **HEAD 2.0 (D02, 2.0.3, phương án A của `T4_GHEP_NOI_TW.md`):** mở Ghép nối và chuỗi 95-95-95 cho `TW` (giữ Sổ A6 chỉ ở `XA`, giữ chặn `VIEN`); tỉnh tham chiếu mặc định "Toàn quốc" (trống) và **không** lấy tỉnh duy nhất của các tệp HMED như tuyến tỉnh (`CombinedSet.Build` tham số `national`), nên với HMED một tỉnh, bệnh nhân chỉ có ở HMED ghi thẩm quyền "Không rõ" thay vì "Trong tỉnh"/"Ngoại tỉnh"; chọn một tỉnh thì giống tuyến tỉnh. Ba sổ xuất ghi nhật ký `export.identified` 5 trường. Tuyến xã, tỉnh không đổi (§12.15) | `linkage/` (`buildCombined` lấy tỉnh duy nhất của HMED khi trống tỉnh tham chiếu); `tiers.json` (không có `TW` trong các tuyến dùng Ghép nối) |
| LECH-34 | Thẻ Chuỗi 95-95-95 ở Tình hình dịch cho Tỉnh, Viện và TW dùng HIV INFO sau gộp trùng, bộ lọc chung và ngày chốt. Số ước tính nhập tay lưu riêng theo địa bàn: số chưa ghi năm trong `plhiv.estimates`, số có năm (từ 2.1.0) trong `plhiv.estimatesByYear`. Quy tắc nhận số theo tỉnh ở `PlhivArea`, xem `ke-hoach/2.1.0/3B/SO_UOC_TINH.md`. Tệp Excel chỉ có số tổng hợp. | HEAD 1.0 chỉ có chuỗi ở Ghép nối. |
| LECH-35 | Kỳ trong một năm ở cả hai chế độ so sánh hiển thị miền chồng theo tháng cho năm biểu đồ ca mới và tử vong theo tuổi. Ca tử vong thiếu ngày được ghi chú riêng. Ẩn xu hướng năm trùng biểu đồ tháng, xếp hạng xã bằng cột ngang. Áp dụng trên màn hình, Excel, PowerPoint và HTML nhúng. | HEAD 1.0 vẫn vẽ theo năm khi kỳ chỉ có một năm. |
| LECH-36 | Trang bản đồ của tệp Excel biểu đồ theo lớp và tầng đang xem (D10, 2.0.3): ảnh gửi kèm lớp tỉnh thì bảng một dòng mỗi Tỉnh/TP (tính theo Tỉnh/TP của hồ sơ, gồm hồ sơ chưa ghép được xã) thay vì một dòng mỗi xã; dòng ghi chú bắt đầu bằng "Tầng: Toàn quốc › …" ở tuyến Trung ương, Viện. Lớp xã, chế độ PHCR và bản gửi không có hai trường này giữ như HEAD 1.0 | `chartExcelMap` (luôn theo xã; HEAD 1.0 không có lớp tỉnh, tầng) |
| LECH-37 | Người dùng tự chọn bảng màu, cách chia thang (chia đều, phân vị, tự nhập) và số mức 4–7 cho bản đồ dịch tễ và bản đồ chất lượng (D11, 2.0.3), lưu theo tài khoản; màn hình, chú giải và ảnh xuất vẽ theo lựa chọn. Kiểu mặc định và chế độ PHCR giữ màu, thang như HEAD 1.0 | `communeMap` (màu và thang cố định) |
| LECH-38 | CSV: trong `CsvReader.ClassifyCell` (`normalizeDates = true`), ô dạng ngày `yyyy-mm-dd` hoặc khớp `FuzzyDate` được chuẩn hóa sang `dd/mm/yyyy` qua `Ssf.FormatDdMmYyyy` (tương đồng `LECH-21`), còn chuỗi dạng ngày Việt Nam `d/m/y` (`dd/mm/yyyy`, `d-m-yyyy`, `d/m/yy`, kể cả phần giờ) được phân tích chặt theo thứ tự ngày/tháng/năm (`05/06/2013` là 5/6/2013, không đảo thành 6/5); chuỗi có dạng `d/m/y` nhưng sai lịch hoặc đảo tháng/ngày (như `01/15/2013`, `31/02/2024`) được giữ nguyên dạng chữ để `DateColumnCheck` tiếp tục cảnh báo. Tham số `normalizeDates: false` giữ nguyên hành vi `LECH-14` để đối chiếu oracle. | `CsvReader.ClassifyCell` tái hiện `ki` / SheetJS `fuzzydate` (`m/d/yy`) |
| LECH-39 | Nhận diện nơi sàng lọc, bộ lọc nâng cao và đối chiếu tỉnh sàng lọc – XNKĐ: `ColumnMap` bổ sung bí danh cột sàng lọc (`Noi lay mau`, `Tỉnh NLM`, `Huyện NLM`, `Tinh XNSL`/`ID Tinh XNSL`, `ID Tinh XNKĐ`) nhưng không phát vào `Entries()` để giữ nguyên đối chiếu oracle; bổ sung hai bộ lọc nâng cao `"Nơi sàng lọc"` (`screeningFacility`) và `"Tỉnh sàng lọc"` (`screeningProvince`, ưu tiên `Tỉnh NLM` rồi đến `Tinh XNSL`/`ID Tinh XNSL`); thêm thẻ `"Nơi sàng lọc và nơi xét nghiệm khẳng định"` ở màn Chất lượng dữ liệu đối chiếu các cặp `Tỉnh sàng lọc – Tỉnh XNKĐ` (nêu rõ số và tỷ lệ ca khác tỉnh, tự ẩn không báo lỗi khi tệp thiếu cột). | Chỉ có Bảng 16 (`Nơi lấy máu` cho nhóm lao/nghi AIDS đồng ý làm RTRI); chưa có lọc và bảng đối chiếu tỉnh sàng lọc – XNKĐ |
| LECH-40 | Tệp HIV INFO thiếu Ngày XNKĐ mở Ghép cột. Người dùng có thể tiếp tục với `allowMissingDx: true`, giữ chỉ số phụ thuộc Ngày XNKĐ trống như HEAD 1.0. | Nạp HIV INFO |
| LECH-41 | TW có thể tắt gộp trùng HEAD theo tài khoản. Vẫn loại ca phụ, giữ danh sách nghi trùng, ghi rõ chế độ trên màn hình và tệp xuất. | HEAD 1.0 luôn gộp trùng. |
| LECH-42 | Thẻ Rà soát theo trách nhiệm và sổ Excel theo địa bàn dùng các quy tắc chất lượng và cảnh báo hiện có. Viện chỉ nhận số tổng hợp. | HEAD 1.0 không có gói rà soát. |
| LECH-43 | Nhận thêm Nong do virus sau KQXN TLVR trong ColumnMap. Ghép nối dùng chung bí danh với ColumnMap cho mẫu query 76 cột, gồm IDQL, ngày ARV, TLVR, thường trú, trạng thái và cơ sở điều trị. Khi không có cột CCCD hay CMND riêng, Ghép nối tách Số giấy tờ thành CCCD (12 số) hoặc CMND (9 số), giữ tắt kiểm tra định dạng CCCD cho cột hỗn hợp (KB-08). Xem E05_QUERY76.md (E06). | HEAD 1.0 thiếu các bí danh này. Không thay đổi công thức 95. |
| LECH-44 | G10a thay điều kiện vào khung chính. Đủ tuyến và địa bàn là vào được. Khi mở, mở lại hoặc gỡ HIV INFO, ưu tiên Tình hình dịch nếu có HIV INFO. Nếu thiếu, xét tệp đang dùng nạp sau cùng thuộc tuyến, theo ID tăng dần. HMED mở Phân tích HMED, TT05 mở Thông tư 05, Sổ A6 hoặc chưa có tệp mở Nguồn dữ liệu. Mục thiếu nguồn vẫn truy cập được để nạp thêm. Không đổi quyền tại backend. [Bảng nguồn và phép thử](ke-hoach/2.1.0/G10a.md) |
| LECH-45 | G10b mở Thông tư 05 cho tuyến xã, thay phần "tuyến xã không có TT05" của thiết kế ban đầu. Màn riêng gồm Tổng quan, Theo đơn vị, Kiểm tra số liệu. `tt05.commune { period? }` trả đủ số và câu chữ, giao diện không tính lại. Tệp xã lưu bằng loại `tt05xa` kèm mã xã; Thay tất cả và Gỡ tất cả chỉ tác động tệp của xã đang chọn. [Cách làm và ảnh](ke-hoach/2.1.0/G10b.md). Chờ nghiệm thu |
| LECH-46 | Báo cáo Word từ Thông tư 05 mở cho tuyến Viện và Trung ương, dùng cùng tên lệnh với tuyến Tỉnh (`tt05.provinceCheck`, `tt05.exportProvince`, `tt05.goals`, `tt05.saveGoals`, `tt05.goalsImport`, `tt05.goalsTemplate`). Phía C# chọn báo cáo theo tuyến và từ chối tỉnh, Viện ngoài địa bàn. Số người nhiễm ước tính theo tỉnh lưu ở `plhiv.estimatesByYear`. [Cách làm và ảnh](ke-hoach/2.1.0/4A/README.md). Chờ nghiệm thu | HEAD 1.0 không có báo cáo này. |
| LECH-47 | Cài đặt có thẻ "Ngưỡng kiểm tra Thông tư 05" cho 6 quy tắc của QĐ-T55. Lưu ở khóa cài đặt `tt05.thresholds`, riêng từng máy, chỉ lưu ngưỡng khác mặc định. `tt05.thresholds` đọc, `tt05.setThresholds { values \| reset }` lưu; C# kiểm giới hạn 0,1 đến 100 và danh sách mã. Word Viện và Trung ương nêu từng ngưỡng khác mặc định ở mục V. [Cách làm và ảnh](ke-hoach/2.1.0/4C/README.md) |
| LECH-48 | Ô Tổng của Bảng 1 được đọc ở một chỗ (`Tt05HarmTotals`) cho cả bốn tuyến. `Tt05Series` dùng cách đọc này, `Tt05Checks` và Excel góp ý dùng ô gốc. Word để trống số cộng dồn và số cuối kỳ khi thiếu quý cuối (QĐ-T84, QĐ-T85). Màn hình giữ số của quý mới nhất (QĐ-T18). Câu nhận xét ghi đúng quý của từng số, số khác quý thì tách câu, số chưa có gom vào một câu "Chưa có số …" |
| LECH-49 | Thêm báo cáo Word một quý cho tuyến xã: `tt05.exportCommune { period }`, nút "Xuất Word" ở màn Thông tư 05 của xã. `CommuneReport` chỉ trình bày số của `Tt05CommuneView`. Tuyến khác gọi lệnh này bị từ chối |
| LECH-50 | `tt05.exportProvince` nhận thêm `format`: `word` (mặc định), `excel`, `pptx`. Tuyến xã chỉ nhận `word`. Excel do `ReportWorkbook`, PowerPoint do `ReportDeck` ghi, cùng số với Word. Thiếu quý cuối thì để trống (QĐ-T87). [Cách làm và ảnh](ke-hoach/2.1.0/4B/README.md). Chờ nghiệm thu |
| LECH-51 | Màn Kiểm tra số liệu của Thông tư 05 làm lại (QĐ-T92): danh sách theo đơn vị, khung chi tiết đọc bằng `tt05.finding { id, compareId?, index, code, from? }`. `tt05.findings` thêm `short`, `topic`, `vs`, `alerts`; ghi chú trong `alerts` không còn nằm trong `notices`. [Kết quả](ke-hoach/2.1.0/KIEM_TRA_SO_LIEU_KET_QUA.md). Chờ nghiệm thu |
| LECH-52 | Khi cập nhật, HEAD giữ lại bản cũ (QĐ-T93, phần A). `VersionArchive` chạy ngay sau khi lấy `head.lock`; `session.status` thêm `preparing`, `archiveError`; `update.status` thêm `archive`; `update.apply` nhận `discardPrevious`. Đổi mật khẩu, mã khôi phục thì thay `keystore.json` trong các bản lưu. Mục 15.1 bước 6: tệp chạy cũ chỉ bị xóa khi đã nằm trong bản lưu. [Kết quả](ke-hoach/2.1.0/LUU_BAN_CU_KET_QUA.md). Chờ nghiệm thu |

### B.1. Khác biệt của HEAD 2.0 ở lớp đọc tệp và chuẩn hóa bản ghi

HEAD 2.0 báo lỗi rõ thay vì đọc như HEAD 1.0 ở các trường hợp sau. Oracle đánh dấu các tệp mẫu tương ứng bằng trường `lech`.

| Mã | Khác biệt | HEAD 1.0 | Trạng thái |
|---|---|---|---|
| KB-01 | Chưa đọc tệp `.xls` (BIFF), `.xlsb`, ODS, Numbers; thông báo lỗi hướng dẫn lưu lại dạng `.xlsx` | SheetJS đọc được; ô `<input>` của HEAD 1.0 nhận `.xls` | Đã duyệt 11/12/2026 (QĐ-09) |
| KB-02 | Tệp CSV có nội dung mở đầu như HTML (`<`), DIF (`TABL`), dBASE, BIFF, RTF, Lotus, SocialCalc bị từ chối | SheetJS đọc theo dạng đó, thường ra bảng rỗng hoặc lỗi | Chờ duyệt |
| KB-03 | Tệp không phải zip mà không có đuôi `.csv` bị từ chối | SheetJS thử đọc như văn bản theo bảng mã Latin-1 | Chờ duyệt |
| KB-04 | `utf8read` theo bản chạy trong Worker của trình duyệt (như HEAD 1.0 thật); oracle chạy Node dùng `Buffer`. Hai bản chỉ khác nhau với ô `t="str"` chứa thực thể số lớn hơn U+00FF, nên tệp mẫu tránh trường hợp này | | Chờ duyệt |
| KB-05 | Nguyên nhân tử vong ghi đúng tên một thuộc tính có sẵn của đối tượng JS (ví dụ "constructor", "toString"): HEAD 2.0 giữ nguyên chữ | `Je` tra bảng `zzDC[r]` nên trả về một hàm thay vì chuỗi | Chờ duyệt |
| KB-06 | Nhận diện mẫu query HIV INFO 71 cột (tên cột không dấu/rút gọn thêm vào cuối danh sách chấp nhận của `ColumnMap`), thêm trường `provinceDx` (`Tỉnh XN khẳng định`, `Tinh XNKĐ`) và cột `dataEntryDate` riêng (`Ngày nhập liệu`, `Ngay nhap lieu`, vẫn giữ bí danh `transferSurveillanceDate` khi tệp không có cột riêng) | Không nhận các cột mẫu query; `dataEntryDate` luôn là bí danh của `transferSurveillanceDate` | Đã duyệt 17/12/2026 |
| KB-07 | Cột `Ca phụ` của mẫu query ghi mã HIV INFO của ca chính (ô khác rỗng là ca phụ, ô rỗng là ca chính); các cột `Phân loại ca…` vẫn giữ quy tắc `ViDateParser.IsSecondaryCase` | Chỉ nhận chữ `"Ca phụ"` qua `isSecondary` | Đã duyệt 17/12/2026 |
| KB-08 | Cột `Số giấy tờ` của mẫu query được ánh xạ sang `cccd` để dùng làm giấy tờ chung cho gộp trùng bước 1, trùng CCCD khác người, cờ logic và mục thiếu giấy tờ; tắt kiểm tra `"Sai định dạng CCCD"` (vì chứa lẫn CCCD và CMND 9/12 số) | Không nhận cột `Số giấy tờ` | Đã duyệt 17/12/2026 |

## Phụ lục C. Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| Oracle | Bản HEAD 1.0 dùng để sinh kết quả chuẩn cho việc so khớp |
| DEK | Khóa dữ liệu, dùng mã hóa CSDL |
| KEK | Khóa mở phong bì, sinh từ mật khẩu hoặc mã khôi phục |
| Phong bì | DEK đã được mã hóa bằng một KEK |
| Argon2id | Hàm sinh khóa từ mật khẩu, tốn bộ nhớ và thời gian để chống dò mật khẩu |
| Webview | Thành phần hiển thị web của hệ điều hành, nhúng trong ứng dụng |
| Cầu nối | Kênh nhắn tin JSON giữa C# và giao diện web |
| RID | Mã nền tảng đích của .NET, ví dụ `win-x64`, `osx-arm64` |

## Phụ lục D. Kết quả xác minh P0

Đo ngày 11/12/2026 trên máy phát triển (22 nhân, Windows 11, .NET 10.0.16) với dữ liệu giả. Máy này nhanh hơn nhiều so
với máy văn phòng tham chiếu ở mục 17, nên các con số cần đo lại trên máy tham chiếu. macOS và Ubuntu được kiểm tra qua
CI (`.github/workflows/ci.yml`); số đo tốc độ ở D.3 mới có trên Windows.

### D.1. Thư viện và gói

| Mục | Kết quả |
|---|---|
| SQLite mã hóa | `Microsoft.Data.Sqlite.Core` 11.0.1 với `SQLite3MC.PCLRaw.bundle` 2.8.0; khởi tạo bằng `SQLitePCL.Batteries_V2.Init()`. Gói có bản dựng cho win-x64, osx-arm64, osx-x64, linux-x64. Lược đồ SQLCipher 4 (`PRAGMA cipher='sqlcipher'; PRAGMA legacy=4`). Tệp `.db` và `-wal` không chứa văn bản rõ; sai khóa báo lỗi SQLITE_NOTADB |
| Argon2id, AEAD | `NSec.Cryptography` 26.4.0: Argon2id và XChaCha20-Poly1305 cho phong bì khóa |
| Vỏ webview | `Photino.NET` 4.0.16 (kéo theo `Photino.Native` 4.0.22, có bản dựng cho win, osx, linux x64 và arm64) |
| Kiểm thử .NET | xunit.v3 trên Microsoft Testing Platform (`dotnet test --solution Head.slnx`); 23 bài đạt |

### D.2. Vỏ ứng dụng

Windows đo trên máy phát triển; cả ba hệ điều hành đo trên CI (lần chạy cho commit `33be704`). Mỗi máy mở HEAD hai lần
liên tiếp; giao diện thử thoát tới một máy chủ cục bộ ghi nhận mọi yêu cầu, kèm một yêu cầu đối chứng để chứng minh
máy chủ ghi nhận được (`tools/ci/shell-smoke.sh`).

| Kiểm tra | Windows 11 (WebView2) | macOS 26.7 arm64 (WKWebView) | Ubuntu 26.04 (WebKitGTK) |
|---|---|---|---|
| Phục vụ giao diện nhúng | Đạt, `http://head.localhost/` (scheme `app://` không điều hướng được trong WebView2) | Đạt, `app://head/` | Đạt, `app://head/` |
| Cầu nối JSON hai chiều | Đạt | Đạt | Đạt |
| `fetch` và ảnh từ mạng trong trang | Bị chặn | Bị chặn | Bị chặn |
| Điều hướng ra ngoài (`window.open`, liên kết `_blank`, liên kết `_self`, gán `location`) | Bị chặn cả bốn | Bị chặn cả bốn | Bị chặn cả bốn |
| Yêu cầu tới máy chủ thử thoát | 0 | 0 | 0 |
| Navigation API trong webview | Có | Có | Có |
| Lưu trữ của webview ở lần chạy thứ hai | Không còn gì | Còn trên đĩa (1 khóa `localStorage`), đã xóa khi trang khởi động | Không còn gì |
| Thư mục tạm còn sót sau khi đóng | 0 | 1 (tiến trình kết thúc trước khi kịp xóa; lần chạy sau xóa) | 0 |
| Mã thoát phản ánh kết quả | Có | Không, luôn là 0 | Có |

Ngoài ra trên Windows, thử điều hướng không có CSP che qua cổng gỡ lỗi: `https://` lỗi `ERR_PROXY_CONNECTION_FAILED`,
`http://` lỗi `ERR_BLOCKED_BY_CLIENT`, cả `127.0.0.1` cũng bị chặn. Phông Quicksand nhúng qua `@fontsource/quicksand`
(SIL OFL), có bộ ký tự tiếng Việt; bản dựng không tải gì từ mạng. SQLite mã hóa và keystore đạt kiểm thử trên cả ba hệ
điều hành.

### D.3. Tốc độ

| Thao tác | Kết quả |
|---|---|
| Tạo keystore (Argon2id 64 MiB, 3 vòng) | khoảng 100 ms |
| Mở khóa (Argon2id và mở phong bì), trung vị | 67–83 ms; còn nhiều dư địa để tăng tham số khi đo trên máy tham chiếu |
| Ghi 200.000 dòng (156 MB), WAL | thường 1,77–2,07 s; mã hóa 3,34–3,71 s (+80% đến +89%) |
| Ghi 200.000 dòng, WAL, bộ đệm 256 MB | thường 1,49–1,62 s; mã hóa 3,17–3,44 s |
| Ghi 200.000 dòng, nhật ký DELETE, bộ đệm 256 MB | thường 0,78–0,86 s; mã hóa 1,46–1,48 s |
| Đọc lại và phân tích JSON 200.000 dòng | thường 0,5–1,0 s; mã hóa 0,96–1,14 s (dao động theo bộ đệm tệp của hệ điều hành) |

Nhận xét:

- Trong cùng một chế độ ghi, mã hóa vẫn tốn thêm khoảng 80%; đây là chi phí CPU của AES-256 và HMAC-SHA512 trên từng
  trang, không giảm được bằng cấu hình. Vì vậy mục tiêu tỷ lệ "≤ 20%" ban đầu không đạt.
- Khi nhập dữ liệu, chuyển tạm sang nhật ký DELETE với bộ đệm 256 MB rồi trả về WAL: ghi có mã hóa còn 1,5 giây, nhanh hơn
  cả ghi không mã hóa với cấu hình mặc định, và rất xa mục tiêu 10 giây. Head.Data dùng cách này cho bước nhập từ
  12/12/2026 (`EncryptedDatabase.BulkWrite`, kèm `synchronous = FULL` trong lúc ghi).
- Đã quyết định (11/12/2026): bỏ mục tiêu tỷ lệ "≤ 20%", chỉ giữ các mục tiêu thời gian của mục 17 (nhập ≤ 10 s, mở lại
  ≤ 8 s), đo trên máy tham chiếu.

### D.4. Oracle

- `oracle/run.cjs` chạy các bước dữ liệu của `Bi()` trong HEAD 1.0 (loại ca phụ, cảnh báo định dạng ngày, gộp trùng 3
  bước, nghi trùng HTNSG, chuẩn hóa bản ghi, trùng CCCD khác người, cờ logic, ngày chốt), có nạp bảng ánh xạ xã như bản
  dựng của HEAD 1.0.
- Trên tệp giả 2.141 dòng: 40 ca phụ, 96 nhóm trùng (27 theo CCCD, 10 theo CMND, 59 theo Ngày XNKĐ), 2.003 dòng sau gộp
  trùng. Chạy lại cho JSON giống hệt từng byte; tệp `.xlsx` và `.csv` UTF-16 cho cùng các trường dẫn xuất.
- Tệp giả chưa kích hoạt được 8 trong 15 cờ logic; các bảng ngẫu nhiên của `pipeline-probes.cjs` phủ đủ 15 cờ (mỗi cờ
  khoảng 100 lần trở lên) và mọi nhánh của tổng hợp chất lượng, nên không cần sửa bộ sinh tệp giả.

### D.5. Còn phải xác minh

| Mục | Cách xác minh |
|---|---|
| Tham số Argon2id và các số đo ở D.3 | Đo trên máy văn phòng tham chiếu (4 nhân, 8 GB RAM) |
| Khóa phiên khi máy ngủ hoặc khóa màn hình trên macOS và Ubuntu | Đã làm ở P1 (mục 11.3), chưa thử trên máy thật: cho máy ngủ, khóa màn hình (macOS ⌃⌘Q; Ubuntu Super+L, `loginctl lock-session`) khi phiên đang mở, kiểm tra phiên bị khóa |
| Việc khi đóng cửa sổ trên macOS | Đã chuyển khóa phiên và đóng CSDL vào trình xử lý sự kiện đóng cửa sổ ở P1. `shell-smoke.sh` chạy với `--data-dir` và `--session-probe` (tài khoản thử, mật khẩu ngẫu nhiên, phiên để mở) rồi kiểm tra sau khi thoát không còn `head.db-wal`. Đã đạt trên Windows; chờ CI macOS. Thư mục tạm webview trên macOS vẫn do lần chạy sau xóa |

### D.6. Tốc độ nạp tệp HIV INFO (12/12/2026)

Đo bằng `tools/Head.Bench` (`dotnet run -c Release --project tools/Head.Bench -- pipeline <tệp> [số lượt] [read|lean|steps]`)
trên tệp giả do `node oracle/make-synth-hivinfo.cjs --rows <số dòng> --seed 20261212 --out <thư mục>` sinh ra (có sẵn
trùng CCCD, CMND, Ngày XNKĐ, ca phụ, ngày sai), 29 cột. Máy phát triển: 22 luồng, 32 GB RAM, Windows 11, nhưng máy ảo
Docker dùng chung chiếm khoảng 10 luồng và 10 GB trong suốt lúc đo, nên số đo dao động tới gấp đôi giữa các lượt; bảng
ghi khoảng thấp nhất đến cao nhất của các lượt. Heap .NET giới hạn 3–3,25 GB (`DOTNET_GCHeapHardLimit`) để không lấn bộ
nhớ của máy ảo.

64.389 dòng (.xlsx 30 MB, .csv UTF-16 38 MB):

| Bước | Trước | Sau |
|---|---|---|
| Đọc .xlsx | 11,8–12,3 s | 1,8–3,1 s |
| Đọc .csv | 3,4 s | 0,8–1,3 s |
| `CaseIntake.Prepare` | 3,4–3,6 s | 0,8–1,6 s |
| Lưu vào CSDL mã hóa | 1,6–2,1 s | 1,1–1,8 s |
| Đọc lại dòng gốc | 1,1–1,6 s | 0,4–0,85 s |

214.774 dòng (.xlsx 102 MB, .csv 128 MB), chỉ đo sau khi tối ưu:

| Bước | .xlsx | .csv |
|---|---|---|
| Đọc tệp | 5,2–6,3 s | 2,2–2,7 s |
| `CaseIntake.Prepare` | 3,2–5,1 s | 2,4–5,6 s |
| Lưu vào CSDL mã hóa | 3,5–3,8 s | 2,9–3,7 s |
| Đọc lại dòng gốc | 0,9–1,6 s | 1,35–2,1 s |
| Bộ nhớ đỉnh của tiến trình đo (bảng, kết quả nạp, CSDL) | 2,0–2,9 GB | 1,3–2,5 GB |

Đo riêng từng bước nạp (tuần tự) ở 200.000 dòng: 15 cờ 1,45 s, gộp trùng 3 bước 0,76 s (trước 2,2 s), nghi trùng 0,7 s,
chuẩn hóa 0,55–0,7 s mỗi lần. Trong bước đọc .xlsx: giải nén 1–1,8 s, quét ô song song 0,9–1,6 s, dựng ô tuần tự 2,5–3,3 s
(định dạng SSF 0,6–0,9 s, ghi ô 0,5–0,7 s), chuyển thành dòng 0,4–0,7 s. Lưu: mã hóa JSON 0,3 s, chèn dòng 1,1–1,7 s, commit
(ghi trang có mã hóa) 1,3–1,7 s.

So với mục 17: mở lại (đọc dòng gốc rồi nạp) 3,8–7,7 s, đạt 8 giây. Nạp tệp mới (đọc, nạp, lưu): .csv 7,5–12 s, đạt 10 giây
ở các lượt máy ít tải; .xlsx 12–15 s, chưa đạt. Bộ nhớ chưa đạt 1,5 GB. Lần phân tích đầu sau khi nạp không còn tốn thêm
thời gian nạp lại (xem 12.9).

Các thay đổi, đều giữ nguyên kết quả (138 bài kiểm thử .NET đạt, trong đó 63 bài của `Head.Parity.Tests` so với HEAD 1.0 và so bộ quét với regex):

- `JsRegex` dịch regex sang chế độ biên dịch (`RegexOptions.Compiled`), không đổi ngữ nghĩa so khớp.
- Bộ đọc .xlsx: bộ quét viết tay `XmlScan` thay các regex chạy trên từng dòng, từng ô (tách dòng, tách ô, thuộc tính,
  thẻ `v`, nhận biết công thức); `XmlScanParityTests` so với chính các regex đó trên 60.000 chuỗi ngẫu nhiên. Ba thuộc
  tính r, t, s của ô đọc thẳng không tạo bảng thuộc tính khi thẻ ô ở dạng thường gặp (`XmlText.TryCellAttributes`, dạng
  khác dùng cách cũ). Đổi chuỗi sang số (giá trị ô số, chỉ số chuỗi dùng chung) làm ngay khi quét. Quét thẳng
  trên chuỗi tệp, không chép nội dung `sheetData`, tách dòng dần theo khối 2.048 dòng. Sheet không có công thức thì quét
  ô song song trong mỗi khối; dựng ô (kiểu, định dạng, công thức, ghi vào bảng ô) vẫn tuần tự theo thứ tự trong tệp;
  bài kiểm thử so hai cách trên mọi tệp .xlsx của oracle. Giữ kết quả định dạng SSF theo (định dạng, giá trị) và kết quả
  `IsDate` theo định dạng trong mỗi lần đọc.
- Bảng ô của sheet (.xlsx và .csv): thay bảng ô kiểu SheetJS (mỗi ô một đối tượng và một chuỗi địa chỉ, 6,2 triệu ô ở
  200.000 dòng) bằng lưới theo dòng, cột, mỗi ô chỉ giữ phần `sheet_to_json` cần (loại ô, chữ của ô), tính ngay khi ghi ô.
  Địa chỉ không ở dạng chuẩn (chữ thường, số 0 ở đầu, "$"…) vẫn giữ theo chuỗi như SheetJS; bài kiểm thử so hai cách
  tra. Chữ của ô (format_cell) tính khi ghi cho cùng kết quả vì chỉ dùng định dạng mã 0 và 14, hai mã không đổi trong lúc
  đọc sheet.
- Bộ đọc .csv: giữ kiểu, giá trị của ô theo chuỗi trong mỗi lần đọc; chữ cột của địa chỉ ô tính một lần mỗi cột.
  `JsNumber.ToString` có đường nhanh cho số nguyên dương dưới 10^15; `JsNumber.ParseInt` cộng dồn bằng long khi giá trị
  còn dưới 2^53, chỉ dùng BigInteger khi lớn hơn (`JsNumberParseIntTests` so với cách cũ).
- `CaseIntake`: các bước chỉ đọc dòng đầu vào chạy đồng thời; kết quả và lỗi lấy theo đúng thứ tự của HEAD 1.0
  (`Concurrent`). Chuẩn hóa bản ghi và 15 cờ chạy song song theo dòng. Khu vực theo (tỉnh, xã, mã) và `AlnumKey` trong
  `LogicFlags` được giữ trong đối tượng của lần nạp, không ở biến tĩnh, nên không còn trong bộ nhớ sau khi khóa phiên.
  `TextNormalizer.Clean` có đường nhanh khi chuỗi không có ký tự cần bỏ. Gộp trùng tính phần họ tên|giới|năm sinh của
  khóa một lần mỗi dòng (ba ô này không đổi qua các bước) và tính khóa của từng bước song song, gom nhóm vẫn theo thứ tự.
- Head.Data: chế độ ghi lớn ở D.3 khi lưu bộ dữ liệu; mã hóa và giải mã JSON của dòng gốc chạy song song theo khối.
- Head.App: bật Server GC (.NET 10 dùng DATAS, số heap co giãn theo tải). Khi không làm gì, cửa sổ HEAD dùng 52 MB so với
  50 MB của GC mặc định, nhiều luồng hơn (41 so với 18).

Việc còn lại để đạt 10 giây khi nạp .xlsx và 1,5 GB bộ nhớ: đo trên máy tham chiếu không có tải khác; cho bước lưu (chèn
dòng, commit, khoảng 3 giây) chạy cùng lúc với `CaseIntake.Prepare` (lỗi của tệp chỉ phát sinh ở bước nhận diện cột, trước
mọi việc nặng, nhưng phải giữ nguyên dữ liệu cũ khi bước nạp hỏng giữa chừng); dựng ô .xlsx (định dạng SSF, ghi ô) song song
khi sheet không có công thức.

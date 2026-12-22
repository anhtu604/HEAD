<p align="center">
  <img src="src/Head.App/Assets/head.png" alt="Biểu tượng HEAD" width="96">
</p>

<h1 align="center">HEAD</h1>

<p align="center">
  <strong>Phân tích dữ liệu ca nhiễm HIV ngoại tuyến, trên máy tính của từng cán bộ, cho bốn tuyến từ xã đến Trung ương.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.0.3-blue" alt="Phiên bản 2.0.3">
  <img src="https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white" alt=".NET 10">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/SQLite-SQLCipher%204-003B57?logo=sqlite&logoColor=white" alt="SQLite mã hóa">
  <img src="https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Ubuntu-lightgrey" alt="Windows, macOS, Ubuntu">
</p>

<p align="center">
  <a href="#chạy-từ-mã-nguồn">Chạy</a> ·
  <a href="#dựng-bản-phát-hành">Dựng bản phát hành</a> ·
  <a href="#chức-năng">Chức năng</a> ·
  <a href="#phát-triển">Phát triển</a>
</p>

HEAD (HIV Epidemic Analytics Dashboard) đọc tệp xuất từ HIV INFO, HMED và Sổ A6, rồi dựng tình hình dịch, chất lượng dữ liệu, cảnh báo, ghép nối nguồn và các báo cáo Excel, Word, PowerPoint, HTML. HEAD 2.0 thay HEAD 1.0 (Electron) bằng ứng dụng độc lập cho Windows, macOS và Ubuntu: lõi nghiệp vụ C#, CSDL SQLite mã hóa, giao diện web chạy trong webview của hệ điều hành.

## Chạy từ mã nguồn

Cần .NET SDK 10.0.405 trở lên, Node 24; trên Windows cần WebView2 Runtime (có sẵn trên Windows 11), trên Ubuntu cần `libwebkit2gtk-4.1-0`.

```bash
cd web/app && npm ci && cd ../..
dotnet run --project src/Head.App
```

Lần chạy đầu tạo tài khoản; mỗi bản cài có một người dùng. Dữ liệu nằm ở `%LOCALAPPDATA%\HEAD` (Windows), `~/Library/Application Support/HEAD` (macOS) hoặc `~/.local/share/head` (Ubuntu). Tham số `--data-dir <thư mục>` dùng thư mục dữ liệu khác, `--devtools` mở công cụ phát triển của webview. Mỗi thư mục dữ liệu chỉ chạy một HEAD: mở thêm lần nữa thì cửa sổ đang chạy hiện lên.

## Dựng bản phát hành

```powershell
./build/publish.ps1                    # cả bốn bản
./build/publish.ps1 -Target win-x64    # một hoặc vài bản: win-x64, osx-arm64, osx-x64, linux-x64
```

Chạy được bằng Windows PowerShell 5.1 hoặc PowerShell 7 trên cả ba hệ điều hành; trên Windows dựng được cả bản macOS và
Ubuntu. Script tự chạy `npm ci` khi `web/app` chưa có gói, dựng giao diện web rồi nhúng vào tệp chạy. Phiên bản lấy từ
`<Version>` trong `Directory.Build.props`. Kết quả nằm trong `dist/` (không đưa vào git), kèm `SHA256SUMS.txt`:

| Bản | Tệp | Trên máy người dùng |
|---|---|---|
| Windows | `HEAD_<phiên bản>_windows_x64.exe` | Chạy trực tiếp; Windows 10 cần WebView2 Runtime |
| macOS chip Apple, chip Intel | `HEAD_<phiên bản>_macos_arm64.zip`, `HEAD_<phiên bản>_macos_x64.zip` | Giải nén, kéo `HEAD.app` vào Applications; lần mở đầu vào Cài đặt hệ thống › Quyền riêng tư và bảo mật › Vẫn mở |
| Ubuntu | `HEAD_<phiên bản>_linux_x64` | `chmod +x` rồi chạy; cần gói `libwebkit2gtk-4.1-0` |

Mỗi bản là một tệp duy nhất, tự mang theo .NET, người dùng không cần cài gì thêm (trừ các mục trong bảng). Bản macOS được
[`tools/Head.MacApp`](tools/Head.MacApp/) đóng gói thành `HEAD.app` và ký tạm, nên không cần máy Mac; chưa có chữ ký
Developer ID nên macOS hỏi ở lần mở đầu. Workflow chạy tay "Bản chạy một tệp" (`.github/workflows/publish.yml`) dựng từng
bản trên máy của đúng hệ điều hành và kiểm tra gói macOS bằng `codesign` của Apple.

Ký bản phát hành để ứng dụng tự cập nhật, đưa lên nguồn phát hành và gửi tệp `.headupdate` cho máy không có mạng:
[docs/PHAT_HANH.md](docs/PHAT_HANH.md).

## Chức năng

| Màn hình | Nội dung |
|---|---|
| Tình hình dịch | KPI (trả "Không có dữ liệu" khi thiếu cột), Phễu dữ liệu, Thẻ dân số (hỗ trợ dân số nhập tay), bộ lọc chung và 7 bộ lọc nâng cao, 20 biểu đồ (có nhãn số liệu chống chồng, nút xuất Excel từng biểu đồ), bản đồ theo xã và chế độ cảnh báo dịch PHCR |
| Chất lượng dữ liệu | Nhận cả mẫu HIV INFO chuẩn và mẫu query 71 cột, gộp trùng 3 bước, 15 cờ lỗi logic, bảng so sánh khu vực và cả nước, bản đồ chất lượng, danh sách hồ sơ cần rà soát |
| Vấn đề | Cảnh báo Đỏ/Vàng và bảng cảnh báo dịch PHCR theo xã/tỉnh với ngưỡng cấu hình |
| Báo cáo | Báo cáo 19 bảng, Phụ lục 4 Thông tư 07/2023/TT-BYT (Word và Excel, 6 tùy chọn công thức Đ1–Đ6 theo quý/năm), báo cáo theo NĐ30, biểu đồ ra Excel, trình chiếu, trang HTML nhúng web |
| Phân tích HMED | Tình trạng điều trị, bản đồ, tổng hợp và trình chiếu |
| Ghép nối | Ghép 5 tầng HIV INFO với HMED, bộ dữ liệu chung, chuỗi 95-95-95, bốn sổ đối soát |
| Tử vong A6 | Đối soát tử vong với Sổ A6 (tuyến xã) |
| Cài đặt | Tuyến công tác, tài khoản, tự khóa, nhật ký xuất dữ liệu định danh (5 trường), cập nhật khi bấm nút từ nguồn phát hành hoặc từ tệp `.headupdate` (chỉ nhận gói có chữ ký Ed25519 của HEAD), thông tin phiên bản và bản quyền |

Bản thử TT05 trên nhánh `dev/head-2.1.0` có thể chạy bằng `dotnet run --project src/Head.App -c Release -p:Tt05Preview=true` sau khi cài gói web. Bản này lưu riêng trong HEAD-TT05-Test trên Windows. Chọn tuyến Tỉnh, Viện hoặc Trung ương, chọn đủ địa bàn rồi bấm **Kiểm tra TT05**. Không cần nạp danh sách ca. Dùng tệp giả **Xuất theo biểu** (.xlsx). Xem [60 quy tắc và hướng dẫn góp ý](docs/ke-hoach/2.1.0/QUY_TAC_TT05_02.md).

Chưa có: biên bản V29, trình cài, chữ ký số của hệ điều hành (Authenticode, Developer ID). Tệp `.xls` không được hỗ trợ (lưu lại dạng `.xlsx`). Tệp xuất có định danh được tạo ở tuyến xã, tỉnh và Trung ương (ghi nhật ký xuất định danh 5 trường trong CSDL mã hóa, xem ở Cài đặt); tuyến Viện chỉ xem và xuất số liệu tổng hợp.

## Phát triển

| Thư mục | Nội dung | Kiểm tra |
|---|---|---|
| [`src/`](src/) | Solution C# `Head.slnx` | `dotnet build Head.slnx -c Release` |
| [`tests/`](tests/) | Kiểm thử C#, so khớp với HEAD 1.0 (`Head.Parity.Tests`) | `dotnet test --solution Head.slnx -c Release` |
| [`oracle/`](oracle/) | Chạy HEAD 1.0, sinh dữ liệu giả ([oracle/README.md](oracle/README.md)) | `node oracle/<tên>-probes.cjs`, theo thứ tự trong CI |
| [`web/app/`](web/app/) | Giao diện | `npm run typecheck`, `npm test`; `npm run dev` chạy với cầu nối giả lập |
| [`tools/`](tools/) | Đo hiệu năng (`Head.Bench`), đóng gói macOS (`Head.MacApp`), ký bản phát hành (`Head.Release`), thử vỏ ứng dụng, địa giới, biểu tượng | `dotnet run -c Release --project tools/Head.Bench -- link 3 1` |
| [`legacy/`](legacy/) | HEAD 1.0, giữ nguyên làm chuẩn đối chiếu | [legacy/README.md](legacy/README.md) |

Chạy oracle trước kiểm thử .NET; `oracle/out/` không đưa vào git và repo không chứa dữ liệu thật. Thiết kế, quyết định, lộ trình và mục tiêu hiệu năng: [docs/HEAD2_THIET_KE.md](docs/HEAD2_THIET_KE.md). Mockup giao diện đã duyệt: [docs/concept/](docs/concept/).

Repo chỉ có nhánh `master` (HEAD 2.0); mỗi bản phát hành có tag `v<phiên bản>`. HEAD 1.0 nằm ở tag `v1.0.0-electron`; sửa lỗi khẩn cho HEAD 1.0 làm trên một nhánh tạo từ tag này.

## Bản quyền

© 2026 · Bản quyền thuộc Cục Phòng bệnh, với sự tham gia đóng góp của Viện Pasteur Thành phố Hồ Chí Minh, Viện Vệ sinh dịch tễ Trung ương, U.S. CDC tại Việt Nam.

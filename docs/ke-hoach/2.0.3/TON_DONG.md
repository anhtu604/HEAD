# HEAD 2.0.3: việc tồn đọng sau khi phát hành 2.0.2

Đây là danh sách việc được ghi lại khi chạy thử 2.0.2 (18/12/2026). Chưa phải kế hoạch đã duyệt: thứ tự và phạm vi sẽ chốt khi lập kế hoạch 2.0.3.

## Lỗi và rủi ro phát hiện khi chạy thử

| Mã | Việc | Bằng chứng | Mức |
|---|---|---|---|
| T1 | Treo giao diện khi nạp phân tích bộ dữ liệu lớn | `AnalysisBridge.cs:294` gọi `db.Datasets.Load(info)` trong bước `begin`, mà bước này chạy trên luồng giao diện (`Program.cs:745`). Với khoảng 233 nghìn hồ sơ × 71 cột, Windows báo "Not Responding". Các lệnh khác, kể cả `session.unlock`, bị hết thời gian chờ 30 giây. Mỗi lần khóa phiên, bộ nhớ đệm bị xóa nên lần mở khóa sau lại treo. | Cao |
| T2 | ~~Bộ dữ liệu nạp bằng bản cũ vẫn giữ ngày sai~~ **Không làm** (người dùng quyết 18/12: gỡ rồi nạp lại bằng 2.0.2 thì hết lỗi) | `source_rows` lưu chữ của ô đã đọc, không lưu tệp gốc. Bộ dữ liệu nạp bằng 2.0.1 (trước LECH-21) giữ ngày dạng `m/d/yy`. Nâng lên 2.0.2 không đọc lại, và màn "Thiếu/sai ngày XNKĐ" báo hàng loạt hồ sơ. | Cao |
| T3 | Tệp CSV có ngày ISO bị đọc sai | `CsvReader.ClassifyCell` đổi `2013-01-15` thành chữ `1/15/13` (định dạng `m/d/yy`). LECH-21 chỉ áp dụng cho xlsx. Ngày dạng `dd/mm/yyyy` có ngày ≤ 12 chỉ đúng nhờ trùng hợp. | Trung bình |
| T4 | Tuyến Trung ương không có Ghép nối HMED | `AppShell.tsx:66` chỉ cho `["XA", "TINH"]`, theo HEAD 1.0. Từ 2.0.2, TW đã được dùng dữ liệu định danh (LECH-22), nên cổng tuyến này không còn hợp lý. | Trung bình |
| T5 | Các action của CI chạy trên Node 20 đã ngừng hỗ trợ | Annotation trên GitHub: `actions/checkout@v4`, `setup-dotnet@v4`, `setup-node@v4`, `upload-artifact` đang bị ép chạy trên Node 24. | Thấp |
| T6 | Dòng bản quyền ở màn chọn tuyến quá dài | Từ C13, `TierPicker.tsx:132-133` hiện đầy đủ `COPYRIGHT_NOTICE`, tức 4 cơ quan, kèm dòng "Người phát triển". Bản 2.0.1 chỉ ghi `HEAD 2.0 · © 2026 Cục Phòng bệnh`. Người dùng yêu cầu làm ngắn lại như 2.0.1. | Thấp |
| T7 | Chưa dùng cột nơi sàng lọc của mẫu query | Mẫu query đã có `Noi lay mau`, `Tỉnh NLM`, `Huyện NLM` (cột AO–AQ), là cơ sở, tỉnh, huyện làm XN sàng lọc. `ColumnMap` của 2.0.2 chưa nhận các cột này. Người dùng xác nhận không cần thêm cột "Cơ sở XN sàng lọc" (đã bỏ khỏi mẫu). | Thấp |
| T8 | Thêm biểu đồ 95-95-95 ở màn Tình hình dịch (yêu cầu mới, trừ tuyến Xã) | Hiện chuỗi 95-95-95 chỉ có ở màn Ghép nối tuyến Tỉnh (`LinkBridge.ShowsCascade`). `Cascade.Compute` tính được khi chỉ có HIV INFO: đang điều trị theo HIV INFO, TLVR trong 12 tháng. Mẫu số của 95 thứ nhất là số ước tính người nhiễm, truyền vào qua tham số `estimate`. | Trung bình |
| T9 | Biểu đồ xu hướng xấu khi kỳ báo cáo nằm trong 1 năm (yêu cầu mới) | 9 biểu đồ theo trục năm (`EpiCharts.cs:499`: `periodCompare`, `trend`, `riskTrend`, `communeTrend`, `sexNew`, `ageChart`, `routeChart`, `riskTrend2`, `deadAge`) chỉ còn 1 cột khi năm đầu = năm cuối (ảnh người dùng gửi 18/12). | Trung bình |

## Hướng sửa đề xuất

- **T1:**
  - Chuyển `Datasets.Load` sang chạy nền, kiểm tra `SessionToken` trước và sau khi đọc.
  - Thêm phép thử: lần đọc chậm không được chặn `session.unlock`.
  - Đo trên dữ liệu giả 250 nghìn ca × 71 cột.
  - Có giữ bộ nhớ đệm phân tích qua lần tự khóa hay không là quyết định bảo mật, chờ người dùng chốt.
- **T2:**
  - Ghi phiên bản trình đọc vào mỗi bộ dữ liệu.
  - Bộ nạp bằng bản trước 2.0.2 thì hiện thông báo "Bộ dữ liệu nạp bằng bản cũ, cần nạp lại để đọc đúng ngày", kèm nút nạp lại.
- **T3:**
  - Trong CSV, giữ chữ gốc của ô ngày, hoặc áp dụng cùng quy tắc dd/mm/yyyy như LECH-21.
  - Ghi mã LECH mới nếu khác HEAD 1.0. Không sửa kỳ vọng oracle.
- **T4:** xem kế hoạch riêng `T4_GHEP_NOI_TW.md`. Mở Ghép nối cho TW. Các điểm cần chốt:
  - Ghép theo tỉnh tham chiếu hay cả nước: chờ người dùng chọn.
  - Ghi nhật ký `export.identified` cho 3 tệp xuất.
  - Đo hiệu năng ở cỡ 250 nghìn ca.
  - Tử vong A6 vẫn chỉ ở tuyến Xã. Tuyến Viện giữ như cũ.
- **T5:** nâng các action lên bản chạy Node 24.
- **T6** (người dùng đã đồng ý): ở màn chọn tuyến, ghi `HEAD <phiên bản> · © 2026 Cục Phòng bệnh` như 2.0.1. Câu bản quyền đầy đủ và tên người phát triển chỉ để ở Cài đặt (`Settings.tsx:172-173`).
- **T7:** thêm bí danh cột cho nơi sàng lọc (cơ sở, tỉnh, huyện); thêm bộ lọc nâng cao "Nơi sàng lọc" và so sánh nơi sàng lọc với nơi XNKĐ, theo cách tách nơi sàng lọc và nơi khẳng định mà người dùng đã chọn.

- **T8:** thêm thẻ "Chuỗi 95-95-95" ở Tình hình dịch, cho tuyến Tỉnh, Viện, TW.
  - Nguồn là HIV INFO, theo Bộ lọc chung. Ghi chú: "Số theo HIV INFO; chính xác hơn ở màn Ghép nối khi có HMED".
  - Thanh: Ước tính → Biết tình trạng và còn sống → Đang ARV → Ức chế tải lượng, kèm vạch 95%.
  - Số ước tính người nhiễm (người dùng chốt 18/12): nhập tay theo phạm vi địa bàn, cùng cách khóa với dân số (LECH-27), lưu ở khóa cài đặt riêng `plhiv.estimates`. Chưa nhập thì 95 thứ nhất là "—", hai 95 sau vẫn tính.
  - Có nút Excel. Ghi mã LECH vì HEAD 1.0 không có thẻ này.
- **T9:** khi kỳ báo cáo nằm trong 1 năm, các biểu đồ theo năm đổi sang trục tháng của kỳ đó:
  - `riskTrend`, `riskTrend2`, `sexNew`, `ageChart`, `routeChart`, `deadAge`: biểu đồ miền chồng theo tháng (tổng các miền = số ca của tháng).
  - `trend`: ẩn, vì trùng với `monthlyPeriod`.
  - `communeTrend`: đổi thành cột xếp hạng xã trong năm.
  - `periodCompare`: giữ nguyên, vẫn so với các năm trước.
  - Excel và PowerPoint theo cùng dạng.
  - Giữ hàm dựng cũ cho oracle (chart-probes không đổi). Ghi mã LECH mới.

## Việc đã có trong kế hoạch 2.0.2 (dời sang 2.0.3)

- Bản đồ theo tầng Trung ương → tỉnh → xã; tự chỉnh màu và thang đo; chụp bản đồ vào clipboard.
- Màn Ghép cột.
- Hướng dẫn sử dụng, mở từ nút Góp ý. Lấy khung trợ giúp của HEAD 1.0 (`legacy/src/modules/help/help.js`) rồi viết lại theo 2.0: quyền định danh của TW, mẫu query 71 cột, Phụ lục 4, PHCR, dân số theo địa bàn. Mục ẩn hiện theo tuyến.
- Biên bản V29.
- A7 của rà soát astra: làm tròn chú giải PHCR.

## Sau 2.0.3

- 2.1.0: TT05.

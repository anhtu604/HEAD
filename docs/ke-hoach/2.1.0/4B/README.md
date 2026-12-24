# Bản nộp 4b · Excel và PowerPoint ba tuyến

**Đã nghiệm thu và gộp vào `dev/head-2.1.0`** (`60b6e86`). Chỉ dùng số liệu giả.

Ở màn Báo cáo, nút "Xuất báo cáo" mở hộp thoại có ô "Dạng tệp": Word, Excel, PowerPoint. Tuyến xã chỉ có Word. Ảnh hộp thoại, dữ liệu giả lập, chưa chụp trên cửa sổ HEAD ở Windows: [sáng](anh/hop_thoai_sang.png), [tối](anh/hop_thoai_toi.png).

## Tệp mẫu

Chín tháng đầu năm 2026. Do đúng mã xuất của ứng dụng dựng. Ảnh chụp từ LibreOffice, có đủ mọi trang chiếu. LibreOffice viết số trên biểu đồ theo kiểu tiếng Anh (1,704).

| Trường hợp | PowerPoint | Mọi trang chiếu | Excel |
|---|---|---|---|
| Tỉnh đủ nguồn | [tệp](Tinh-du-nguon.pptx) | [ảnh](anh/Tinh-du-nguon.png) | [tệp](Tinh-du-nguon.xlsx), [ảnh](anh/excel_Tinh-du-nguon.png) |
| Viện đủ nguồn | [tệp](Vien-du-nguon.pptx) | [ảnh](anh/Vien-du-nguon.png) | [tệp](Vien-du-nguon.xlsx), [ảnh](anh/excel_Vien-du-nguon.png) |
| Trung ương đủ nguồn | [tệp](Trung-uong-du-nguon.pptx) | [ảnh](anh/Trung-uong-du-nguon.png) | [tệp](Trung-uong-du-nguon.xlsx) |
| Viện, vài tỉnh thiếu | [tệp](Vien-thieu-tinh.pptx) | [ảnh](anh/Vien-thieu-tinh.png) | [tệp](Vien-thieu-tinh.xlsx) |
| Trung ương, vài tỉnh thiếu | [tệp](Trung-uong-thieu-tinh.pptx) | [ảnh](anh/Trung-uong-thieu-tinh.png) | [tệp](Trung-uong-thieu-tinh.xlsx) |
| Tỉnh thiếu quý cuối | [tệp](Tinh-thieu-quy-cuoi.pptx) | [ảnh](anh/Tinh-thieu-quy-cuoi.png) | [tệp](Tinh-thieu-quy-cuoi.xlsx) |
| Trung ương thiếu quý cuối | [tệp](Trung-uong-thieu-quy-cuoi.pptx) | [ảnh](anh/Trung-uong-thieu-quy-cuoi.png) | [tệp](Trung-uong-thieu-quy-cuoi.xlsx) |
| Viện thiếu quý giữa | [tệp](Vien-thieu-quy-giua.pptx) | [ảnh](anh/Vien-thieu-quy-giua.png) | |
| Viện chưa có HIV INFO | [tệp](Vien-chua-co-HIV-INFO.pptx) | [ảnh](anh/Vien-chua-co-HIV-INFO.png) | |
| Trung ương chỉ có HIV INFO | [tệp](Trung-uong-chi-co-HIV-INFO.pptx) | [ảnh](anh/Trung-uong-chi-co-HIV-INFO.png) | |
| Viện: một tỉnh thiếu số ước tính, một tỉnh có hai số | [tệp](Vien-thieu-so-uoc-tinh.pptx) | [ảnh](anh/Vien-thieu-so-uoc-tinh.png) | |
| Tỉnh có hai số ước tính chưa chọn | [tệp](Tinh-hai-so-uoc-tinh.pptx) | [ảnh](anh/Tinh-hai-so-uoc-tinh.png) | |
| Tỉnh có mẫu số dưới 20 ở vài tỷ lệ | [tệp](Tinh-mau-so-nho.pptx) | [ảnh](anh/Tinh-mau-so-nho.png) | |

## Cách làm

- Số lấy từ `Tt05RegionFigures` và `Tt05ProvinceFigures`, là phần tính của Word. Excel (`ReportWorkbook`) và PowerPoint (`ReportDeck`) chỉ trình bày.
- Excel: Tỉnh 7 trang, Viện 9, Trung ương 10. Tỷ lệ lưu đúng thương của tử số và mẫu số, ví dụ 23/80 lưu 0,2875 và hiện 28,8%. Dấu `*`, `†` nằm ở định dạng ô nên giá trị vẫn là số. Thiếu số thì ô trống và có lý do.
- PowerPoint: Viện 7 trang, Trung ương 8, Tỉnh 9 khi có tệp liệt kê cơ sở và 8 khi chưa có. Biểu đồ là biểu đồ của PowerPoint, kèm sổ Excel nhúng để "Sửa dữ liệu".
- Tiêu đề nêu tăng, giảm, không đổi khi so quý cuối với cùng quý năm trước, trên đúng số đã vẽ. Thiếu số thì tiêu đề chỉ nêu tên phần, ví dụ "PrEP và Methadone theo quý".
- Thiếu quý cuối của kỳ thì số cộng dồn và số cuối kỳ để trống, ghi quý thiếu (QĐ-T87). Dòng nguồn ghi "chưa có quý III/2026" thay cho "đến 14/09/2026".
- Ngưỡng đã chỉnh, ngưỡng lưu bị hỏng và quy tắc đang tắt được ghi ở trang Số phát hiện, Cần rà soát của Excel và trang cuối của PowerPoint.
- Tên bắt đầu bằng `=`, `+`, `-`, `@` luôn là chữ. Quyền địa bàn kiểm ở C#, gọi thẳng lệnh cũng bị từ chối.
- Không đổi lược đồ dữ liệu. Word bốn tuyến giống từng byte (32 tệp).

## Khác mockup

| Khác | Lý do |
|---|---|
| PowerPoint Tỉnh có 9 trang khi đủ nguồn. Mockup 8 trang | 11 chỉ tiêu chia hai trang và vẫn giữ trang theo cơ sở. Chưa có tệp liệt kê cơ sở thì bỏ trang đó, còn 8 |
| Trang Xếp thứ tự của Excel có 4 tỷ lệ. Mockup có 7 | QĐ-T78 |
| PowerPoint Trung ương nêu 10 tỉnh cao nhất và 10 tỉnh thấp nhất, theo mockup. Word nêu 5 và 5 | QĐ-T79 chỉ nói về Word và Excel |
| Trẻ được dự phòng ARV ghi nguồn Bảng 6. Mockup ghi Bảng 7 | Mockup ghi nhầm |
| 95 thứ nhất để trống khi một tỉnh thiếu số ước tính hoặc có hai số chưa chọn | giao-dot-4.md |
| Trang chỉ tiêu, Theo Viện và Số phát hiện có thêm cột Ghi chú. Tỉnh chưa có tệp thì để trống, không ghi 0 | Ô trống phải có lý do |
| Trang "Quý chưa có số" đổi tên thành "Số chưa có" | Trang này còn nêu số thiếu vì chưa có HIV INFO hoặc số ước tính |
| Trang rà soát của PowerPoint Tỉnh có thêm dòng "Số cả tỉnh" | Phát hiện trên dòng tỉnh không thuộc cơ sở nào |
| Tiến độ chỉ tiêu vẫn tính khi chỉ tiêu dưới 20 | Quy tắc mẫu số 20 áp cho tỷ lệ, không áp cho chỉ tiêu. Word đang làm vậy |

## Cách trình bày

1. Trang theo cơ sở nêu tối đa 12 cơ sở có nhiều người đang điều trị ARV nhất. Trang rà soát nêu tối đa 6 cơ sở hoặc 5 tỉnh. Phần còn lại xem ở Excel.
2. Ghi chú dài không vừa trang thì thay bằng câu chỉ sang trang Excel, không thu nhỏ chữ.
3. "x/3 mục tiêu đạt 95%" so số chưa làm tròn: 94,99% hiện 95,0% nhưng chưa tính là đạt. Khi làm tròn thành 95,0% mà chưa đạt, ghi chú nêu rõ tên mục tiêu. Thiếu tỷ lệ hoặc có tỷ lệ trên 100% thì dùng tiêu đề “Mục tiêu 95 – 95 – 95”.

## Kiểm thử

- `oracle/tt05-region.cjs` tính lại độc lập từ tệp giả. `ReportWorkbookTests` so mọi ô số của Excel, `ReportDeckTests` so tiêu đề, số, biểu đồ và sổ nhúng của mọi trang chiếu, mỗi loại 30 trường hợp của ba tuyến.
- Bốn nơi cùng kỳ ra cùng số: `TheScreenAndEveryFileShowTheSameNumbers`. Khi thiếu quý cuối, màn hình ghi số quý mới nhất kèm tên quý (QĐ-T18), tệp để trống.
- Tệp Excel, PowerPoint và sổ nhúng qua bộ kiểm lược đồ Open XML SDK của Microsoft, không lỗi. Gói này chỉ dùng khi kiểm thử.
- Không nằm trong phép so số: câu giải thích, tên phát hiện chính. Bộ kiểm chỉ xét chúng có mặt đúng chỗ.

### Các phép làm sai cố ý

Sửa sai mã trên bản sao rồi chạy lại. Cả 30 đều báo đỏ: 14 phép ở Excel và màn hình, 16 phép ở PowerPoint.

| Nhóm | Phép làm sai |
|---|---|
| Excel | Trung bình thay tổng; làm tròn trước; bỏ `*`; bỏ `†`; ô trống thành 0; lấy quý trước khi thiếu quý cuối; mẫu số dưới 20 vẫn ra tỷ lệ; thiếu ước tính vẫn cộng; chữ giống công thức không đánh dấu là chữ |
| PowerPoint | Đảo tiêu đề tăng, giảm; bằng nhau ghi là tăng; thiếu quý vẫn đặt tiêu đề; đạt mục tiêu theo số đã làm tròn; bỏ `*` ở biểu đồ; ô trống thành 0; sổ nhúng khác hình; giấu số tỉnh thiếu quý; đảo bảng cao, thấp; bỏ lý do không xếp; lấy quý trước khi thiếu quý cuối; dòng nguồn ghi "đến 14/09" dù chưa có quý III |
| Cả hai | Bỏ kiểm địa bàn; xã xuất được; dạng tệp lạ vẫn nhận; bỏ ghi chú ngưỡng |
| Màn hình | Tiêu đề nhóm xét nghiệm và nhóm PrEP ghi "9 tháng" hoặc "cả năm" khi thiếu quý cuối |

Lần đầu, phép "bỏ ghi chú ngưỡng" không bị bắt vì chữ này còn ở trang khác của Excel. Đã siết kiểm thử rồi chạy lại.

### Thời gian và bộ nhớ

Trung ương đủ 34 tỉnh, 7 quý giả, bản Debug trên máy Linux. Đã nạp số liệu xong, gồm cả phần tính chung, trung vị của 5 lần.

| Tệp | Thời gian | Bộ nhớ cấp phát cộng dồn | Cỡ tệp |
|---|---|---|---|
| Word | 0,21 đến 0,26 giây | 108 MB | 442 KB |
| Excel | 0,22 đến 0,24 giây | 115 MB | 46 KB |
| PowerPoint | 0,22 đến 0,25 giây | 101 MB | 89 KB |

Phần tính chung chiếm khoảng 0,2 giây và 92 MB. Bộ nhớ lúc cao nhất của cả tiến trình đo là 275 MB. Lần xuất đầu tiên của phiên còn phải đọc HIV INFO: đo ở [4a](../4A/README.md) là 15,6 giây và thêm 1.123 MB với 250.000 ca. Chưa đo lại cho Excel và PowerPoint, chưa đo trên Windows và bản Release.

## Chưa xác minh

- Chưa mở bằng Excel và PowerPoint thật. Cảnh báo sửa tệp, "Sửa dữ liệu" của biểu đồ, bộ lọc, cách ngắt dòng và vị trí vạch mục tiêu: **chưa xác minh**.
- Vạch mục tiêu và vạch khu vực là hình đặt trên biểu đồ. Sửa dữ liệu thì vạch không tự dời.
- Chưa chạy trên cửa sổ HEAD ở Windows. Chưa dùng dữ liệu thật.

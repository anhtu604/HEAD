# Bản nộp 3B · Xuất Word tuyến Tỉnh trong ứng dụng

**Chờ nghiệm thu.** Nhánh `feature/tt05-word-tinh-3b`, chưa gộp vào `dev/head-2.1.0`. Tất cả số liệu đều giả.

## Tệp Word

Tỉnh giả An Hòa, chín tháng đầu năm 2026. Do đúng mã xuất của ứng dụng dựng.

| Trường hợp | Tệp |
|---|---|
| Đủ nguồn | [Tinh-du-nguon.docx](Tinh-du-nguon.docx) |
| Chỉ có TT05 quý | [Tinh-chi-TT05-quy.docx](Tinh-chi-TT05-quy.docx) |
| Chỉ có HIV INFO | [Tinh-chi-HIV-INFO.docx](Tinh-chi-HIV-INFO.docx) |
| Thiếu báo cáo năm | [Tinh-thieu-bao-cao-nam.docx](Tinh-thieu-bao-cao-nam.docx) |
| Thiếu chỉ tiêu | [Tinh-thieu-chi-tieu.docx](Tinh-thieu-chi-tieu.docx) |
| Thiếu số ước tính | [Tinh-thieu-so-uoc-tinh.docx](Tinh-thieu-so-uoc-tinh.docx) |
| Thiếu quý II ở giữa | [Tinh-thieu-quy-II.docx](Tinh-thieu-quy-II.docx) |
| Tỉnh không sáp nhập | [Tinh-khong-sap-nhap.docx](Tinh-khong-sap-nhap.docx) |

Tệp Excel ba trang cho chỉ tiêu và số ước tính: [tệp trống](Chi_tieu_uoc_tinh_tep_trong.xlsx), [tệp đã điền số giả](Chi_tieu_uoc_tinh_mau_so_gia.xlsx).

## Ảnh màn hình

Giao diện thật nối với phần C# thật, chạy trên dữ liệu giả.

| Ảnh | Nội dung |
|---|---|
| [01](anh/01-man-bao-cao.png), [11](anh/11-may-chi-co-tt05.png) | Màn Báo cáo khi đủ nguồn và khi máy chỉ có TT05 |
| [02](anh/02-xuat-word-du-nguon.png), [03](anh/03-xuat-word-thieu-nguon.png), [04](anh/04-xuat-word-can-sua.png) | Hộp thoại Xuất Word: đủ nguồn, thiếu nguồn, tệp có lỗi "Cần sửa" |
| [05](anh/05-chi-tieu-nam.png), [06](anh/06-so-nguoi-nhiem.png), [07](anh/07-bon-nhom.png), [10](anh/10-sua-tay.png) | Chỉ tiêu năm, số người nhiễm ước tính, bốn nhóm nguy cơ, sửa tay |
| [08](anh/08-excel-sai-o.png), [09](anh/09-excel-trung-so.png) | Tệp Excel sai ô, hỏi khi trùng số đã lưu |
| [12](anh/12-tinh-hinh-dich.png) | Màn Tình hình dịch ghi rõ năm và nguồn của số ước tính |
| [13](anh/13-hai-so-khac-nhau.png), [14](anh/14-so-mot-phan-tinh.png) | Hai số khác nhau cho cùng một năm, số chỉ của một phần tỉnh ([quy tắc](SO_UOC_TINH.md)) |

## Khác hai thiết kế đã duyệt

| Khác | Lý do |
|---|---|
| Dùng nút, thẻ, màu có sẵn của HEAD | Khớp các màn khác |
| Sửa tay trong hộp thoại | Đổi màn không làm mất số đang nhập |
| Số trùng không chọn sẵn, chọn từng dòng hoặc "Chọn tất cả" | Không ghi đè ngoài ý muốn |
| Kết quả đọc tệp Excel nằm trên ba thẻ | Một tệp có thể chứa cả ba loại số |
| Khi đã có HIV INFO, "Nạp danh sách ca" mở màn Nguồn dữ liệu | Không thay tệp đang dùng chỉ bằng một lần bấm |
| Ô ngày hiện theo ngôn ngữ của Windows | Giống các ô ngày sẵn có |

## Điểm tự chọn cần duyệt

1. Kỳ thiếu một quý vẫn hiện số cộng các quý có, kèm dấu `*`, và để trống tiến độ.
2. 95 thứ nhất dùng số ước tính của năm báo cáo. Chưa có thì lấy năm gần nhất trước đó và ghi năm.
3. Số ước tính nhập từ bản cũ, chưa có năm, vẫn được dùng và ghi "chưa ghi năm".
4. Ô trống trong tệp Excel không xóa số đã lưu. Muốn xóa thì sửa tay.
5. Hộp thoại chỉ đếm phát hiện "Cần sửa" ở những số được dùng trong báo cáo, nên có thể ít hơn màn Kiểm tra.
6. 95 thứ hai trong Word đếm người còn sống tại ngày chốt HIV INFO, màn TT05 đếm tại ngày 14 tháng cuối quý. Hai số có thể khác nhau.
7. NĐ30 lấy kết quả ghép nối HMED trước, chưa có mới dùng TT05. Tuyến Viện không có ghép nối nên dùng TT05. Khi bật bộ lọc, mục 95-95-95 để trống như trước.
8. NĐ30 dùng TT05 thì 95 thứ ba chia cho số xét nghiệm tải lượng có kết quả, ghi mẫu số ngay trong bảng. Chủ dự án đã chọn cách này.

## Nhãn tỷ lệ trên biểu đồ

Word và Excel tự làm tròn nhãn từ giá trị gốc. Đã thử bằng LibreOffice:

- Định dạng ô: 5.202 tỷ lệ có mẫu số đến 4.000, gồm hai ví dụ của QĐ-T68 và các tỷ lệ đúng nửa ở chữ số cần làm tròn. Không tỷ lệ nào lệch với bảng.
- Nhãn biểu đồ Word: 23/80, 28.749/100.000, 1/80, 57/80 và 129/2.000 ra 28,8%, 28,7%, 1,3%, 71,3% và 6,5%, khớp bảng.
- Nhãn biểu đồ Excel (biểu đồ thử đường và cột, cùng định dạng `0.0%`, không phải tệp HEAD xuất): 11 tỷ lệ, không lệch.

Chưa thử bằng Microsoft Office.

## Các phép làm sai cố ý

Sửa sai mã trên bản sao, chạy lại phép thử. Cả 15 lỗi đều bị bắt.

| Làm sai | Phép thử bắt được |
|---|---|
| Bộ lọc giới tính trên màn hình làm đổi số trong Word | `ScreenFiltersNeverChangeTheReport` |
| Tệp của tỉnh sau còn kết quả của tỉnh trước | `TwoProvincesInARowShareNothing` |
| Tuyến không có quyền vẫn gọi được lệnh xuất | `OnlyTheProvinceTierMayReportAndSetTargets` |
| Độ bao phủ cộng ba dịch vụ | `ReportMatchesTheIndependentCalculation` |
| Dòng Tổng lấy trung bình các cơ sở | `ReportMatchesTheIndependentCalculation` |
| Đảo 95 thứ hai và thứ ba | `ReportMatchesTheIndependentCalculation` |
| Mượn chỉ tiêu năm trước để tính tiến độ | `ProgressNeedsTheTargetOfTheSameYear` |
| Tính tiến độ khi kết quả khác năm chỉ tiêu | `ProgressNeedsTheTargetOfTheSameYear` |
| NĐ30: TT05 thay kết quả ghép nối HMED | `Nd30_prefers_the_linked_result_over_tt05` |
| NĐ30: điền TT05 khi đang lọc | `Nd30IsByteIdenticalUntilQuarterlyFilesAreLoaded` |
| NĐ30: 95 thứ ba chia cho số đang điều trị | `Nd30ShowsTheSameGoalsAsTheScreenAndDividesByPeopleTested` |
| Lưu chỉ tiêu tỉnh này làm mất chỉ tiêu tỉnh khác | `SavingOneProvinceKeepsTheNumbersOfOtherProvinces` (targets) |
| Lưu số ước tính bốn nhóm của tỉnh này làm mất số của tỉnh khác | `SavingOneProvinceKeepsTheNumbersOfOtherProvinces` (groups) |
| Bảng ước tính lấy số của năm sau năm báo cáo | `EstimateTableNeverUsesAYearAfterTheReport` |
| NĐ30: vẫn tính 95 thứ nhất khi còn tỉnh thiếu số | `Nd30LeavesTheFirstGoalBlankWhenAProvinceIsMissing` |

Bốn lỗi cuối do điều phối tìm ra khi nghiệm thu `ceab904`: mã đúng nhưng chưa có phép thử bắt được. Đã bổ sung phép thử, không đổi mã tính. Thử mỗi lỗi theo một đến ba cách sai khác nhau, tổng cộng 8 cách, cách nào cũng đỏ.

Phép "mượn chỉ tiêu năm trước" lần đầu không bị bắt. Đã thêm phép thử `ProgressNeedsTheTargetOfTheSameYear` rồi chạy lại.

## Chỗ khác trong NĐ30 mà TT05 điền được

Mới liệt kê, **chưa điền**. Chờ chủ dự án duyệt từng dòng.

| Mã | Chỗ trong báo cáo | Hiện nay | TT05 điền được | Lưu ý |
|---|---|---|---|---|
| N1 | "Chỉ số chính", dòng "Còn sống đang điều trị ARV" (Tỉnh, Viện, TW) | Tính từ HIV INFO. Tệp HIV INFO không có thông tin điều trị thì ra 0 | Số đang điều trị, Bảng 4 cột 65 | TT05 đếm theo nơi điều trị, HIV INFO đếm theo người của địa bàn. Nên thêm dòng riêng có ghi nguồn |
| N2 | Cột "% ARV" ở bảng từng tỉnh (Viện, TW) và bảng bốn Viện (TW) | Như N1 | Bảng 4 cột 65 của từng tỉnh | Như N1. Tỉnh chưa nạp TT05 thì để trống |
| N3 | Chuỗi 95-95-95 khi lọc theo giới tính | Để trống | 95 thứ hai, độ phủ và 95 thứ ba, vì Bảng 4 tách nam và nữ | Lọc theo tuổi chỉ được dưới 15 và từ 15 trở lên. Lọc khác không làm được |

TT05 không điền được: dân số, số người nhiễm ước tính (95 thứ nhất), xét nghiệm nhiễm mới, cảnh báo PHCR, so sánh với cả nước, tỉnh chưa có trong tệp HIV INFO.

## Chưa làm, chưa thử

- Chưa mở tám tệp Word và hai tệp Excel bằng Microsoft Office. Đã mở cả tám tệp Word bằng LibreOffice và kiểm tra cấu trúc bằng Open XML SDK. Việc thử tay ghi ở [mục 4a](../KE_HOACH.md#4a-trước-phát-hành).
- Chưa chạy bản cài trên Windows. Ảnh chụp bằng trình duyệt Chromium nối với phần C#.
- Chưa có bản Viện và TW (G16).

## Thiếu quý cuối của kỳ (QĐ-T85)

Mục này chỉ nói về Word. Màn hình giữ số của quý mới nhất theo QĐ-T18 và ghi rõ là số của quý nào.

Báo cáo 9 tháng, tỉnh chưa nạp Quý III. Trước đây Word lấy số Quý II cho các số cộng dồn. Nay để trống và ghi "vì thiếu số Q3/2026".

| Chỗ trong Word tỉnh | Trước | Nay |
|---|---|---|
| Số người nhận dịch vụ giảm hại: bảng, biểu đồ, câu nhận xét | Số Quý II | Ba cột bơm kim tiêm, bao cao su, chất bôi trơn để trống |
| Khách hàng dùng PrEP theo nhóm (biểu đồ tròn) | Số Quý II | Không vẽ, có một câu ghi lý do |
| Chỉ tiêu và số dùng PrEP; sử dụng PrEP theo kỳ (biểu đồ, câu nhận xét) | Số Quý II | Để trống điểm 9 tháng, có câu ghi lý do |
| Kết quả điều trị ARV: cột "Đang điều trị" | Số Quý II | Để trống, có câu ghi lý do |
| 11 chỉ tiêu, dòng 5 (PrEP) | Số Quý II kèm dấu (*) | Để trống |
| 11 chỉ tiêu, dòng 1, 2, 3, 4, 8 | Đã để trống, không nói lý do | Để trống, có câu ghi lý do |
| Methadone, xét nghiệm trong quý, đang điều trị ARV, đang dùng PrEP | Đã để trống, không nói lý do | Có câu ghi lý do |

Số cộng theo từng quý (xét nghiệm, mới điều trị, PrEP mới, tải lượng) không đổi: vẫn cộng các quý đã có, kèm dấu (*). Đủ quý, hoặc chỉ thiếu quý giữa, thì tệp Word giống từng byte với bản trước.

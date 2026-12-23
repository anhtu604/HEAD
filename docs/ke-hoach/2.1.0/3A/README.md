# Bản duyệt 3A · Báo cáo Word tuyến Tỉnh

**Đã nghiệm thu ngày 23/12/2026** tại `1fffb75`, kèm tài liệu `e508849`.

Bản thử chín tháng đầu năm 2026 của tỉnh giả An Hòa. TT05 chốt ngày 14/09, HIV INFO chốt ngày 30/09. Tất cả số liệu đều giả.

| Bản | Word | Ảnh từng trang | Bảng | Biểu đồ |
|---|---|---|---:|---:|
| Đủ nguồn | [Tải Word](Tinh-du-nguon.docx) | [24 trang](Tinh-du-nguon/) | 24 | 23 |
| Chỉ TT05 quý | [Tải Word](Tinh-chi-TT05-quy.docx) | [18 trang](Tinh-chi-TT05-quy/) | 20 | 11 |

**Hai thiết kế tĩnh** gồm [hộp thoại Xuất Word](Xuat-Word.png) và [màn nạp chỉ tiêu năm](Chi-tieu-nam.png). Tên tệp, số phát hiện và tình huống trùng số trong thiết kế là ví dụ giả.

## Các trang cần xem

- [Phát hiện mới và tử vong](Tinh-du-nguon/Trang-05.png). Mỗi năm có hai cột riêng.
- Nhóm tuổi theo QĐ-T67 của [người còn sống](Tinh-du-nguon/Trang-04.png) và [người mới phát hiện](Tinh-du-nguon/Trang-08.png).
- [Giảm hại theo dịch vụ](Tinh-du-nguon/Trang-13.png), [số từng nhóm và bao phủ cả năm trước](Tinh-du-nguon/Trang-14.png). Dữ liệu thử có tỷ lệ trên 100%, giữ nguyên kết quả. Không tính bao phủ chín tháng.
- [Xét nghiệm theo 12 nhóm](Tinh-du-nguon/Trang-17.png), một bảng cho bốn quý Q4/2025 đến Q3/2026.
- [Điều trị theo cơ sở và PCR](Tinh-du-nguon/Trang-18.png). Có dòng "Tổng". Biểu đồ PCR chỉ có điểm tỷ lệ năm 2025 vì hai kỳ còn lại có mẫu số dưới 20.
- [Lao tiềm ẩn](Tinh-du-nguon/Trang-19.png): hai cột số người, đường tỷ lệ và mục tiêu 90% trên trục phải. Biểu đồ điều trị lao chỉ có cột vì cả ba kỳ có mẫu số dưới 20.
- [Chỉ tiêu năm](Tinh-du-nguon/Trang-22.png). BHYT có số năm 2025 nên không tính tiến độ năm 2026.
- [Ba mục tiêu và kinh phí khi đủ nguồn](Tinh-du-nguon/Trang-23.png), [khi chỉ có TT05 quý](Tinh-chi-TT05-quy/Trang-17.png). Hai cột đầu cần HIV INFO. Cột thứ ba vẫn tính được.

## Phạm vi bản thử

Dùng bộ số giả `tinh` từ `oracle/tt05-indicators.cjs` cho các quý, tệp liệt kê cơ sở và báo cáo năm. Đổi tên địa bàn để minh họa hai khu vực giả. Hồ sơ HIV INFO (hạt giống 20261223), số nhập tay và chỉ tiêu do `oracle/tt05-word.cjs` sinh. Vài hồ sơ thiếu năm sinh để có nhóm "Không rõ". Có ba năm số liệu TT05, trong đó năm cuối chỉ dùng chín tháng. Báo cáo giữ năm phần theo mẫu, không nhúng tệp mẫu.

Biểu đồ nhiều chuỗi dùng màu của HEAD với độ đậm nhạt khác nhau, thêm họa tiết để in đen trắng vẫn phân biệt. Biểu đồ một chuỗi tô một màu đặc. Đường tỷ lệ nét liền, đường mục tiêu nét đứt, cả hai nối thẳng giữa các điểm. LibreOffice thay một số họa tiết bằng nét gạch gần nhất và hiện số trong biểu đồ kiểu Anh (1,325; 1.4%). Word hiện số theo thiết lập vùng của Windows.

Mọi bảng có số, mọi biểu đồ và các câu nêu số chính được so với `oracle/tt05-word.cjs`, bộ tính viết riêng bằng JS đọc thẳng tệp giả. Mỗi biểu đồ là DrawingML với một sổ Excel nhúng. Đã đối chiếu điểm vẽ với dữ liệu trong sổ, kiểm tra cấu trúc bằng Open XML SDK và mở cả hai tệp bằng LibreOffice để chụp trang. Chủ dự án đã thử một phần trong Microsoft Word: trục hiện đủ, số kiểu Việt, "Sửa dữ liệu" mở được ở biểu đồ cột, tròn và kết hợp. Chưa thử sửa số ở biểu đồ đường và kết hợp. Phân trang có thể thay đổi theo phông chữ và máy in. Đã ghi mục thử tay ở 4a.

Để dựng lại, chạy các lệnh dưới đây từ thư mục HEAD với .NET 10 và Node 24. Thư mục nhận kết quả phải tồn tại.

```bash
node oracle/tt05-indicators.cjs
mkdir -p /tmp/word-3a
HEAD_PREVIEW_DIR=/tmp/word-3a dotnet test --project tests/Head.Parity.Tests -c Release --filter-class Head.Parity.Tests.ProvinceWordTests
```

## Để lại cho 3B

- Phần dựng nội dung (`Epidemic`, `Activities`, `Goals`) đang nằm trong dự án kiểm thử. Chuyển sang `src`, và kiểm thử gọi đúng mã đó.
- Biến `full` đang gộp mọi nguồn thành một. Tách riêng HIV INFO, TT05 quý, báo cáo năm, chỉ tiêu và số ước tính. Thử từng tổ hợp thiếu một nguồn, gồm chỉ có HIV INFO.
- Bảng ước tính quần thể: năm báo cáo chưa có số thì lấy năm gần nhất có số, ghi đúng năm và nguồn của từng dòng.
- Tỉnh giả, tên khu vực và ngày đang gõ cứng.
- Làm tròn tỷ lệ theo QĐ-T68. Phép nhân với 100 đang làm 23/80 thành 28,7%. Sửa cùng lúc `web/app/src/work/tt05View.ts`, `ProvinceWord.Percent`, `src/Head.Export/Tt05/Tt05ChartSheets.cs` và `oracle/tt05-word.cjs`. Cột chênh lệch của `Tt05ChartSheets` đang dùng `Math.Round` mặc định (nửa về số chẵn), sửa cùng quy tắc. Kiểm thử mọi trường hợp đúng nửa, so ba nơi với phép chia số nguyên. Số âm đúng nửa làm tròn ra xa số 0, gồm cả cột chênh lệch.
- Thêm phép thử `LastQuarters` khi một quý có tử số nhưng thiếu mẫu số: kết quả phải để trống.
- Biểu đồ chỉ có một điểm tỷ lệ thì bỏ đường, ghi tỷ lệ đó ở chú thích.
- Bảng 12 nhóm bị trống thì ghi rõ thiếu quý nào.

Chưa thực hiện 3B. Chưa làm giao diện, nạp hay lưu tệp chỉ tiêu, nối NĐ30 hoặc cung cấp lệnh xuất trong ứng dụng.

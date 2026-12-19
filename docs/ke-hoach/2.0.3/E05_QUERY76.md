# E05 – Kiểm tra mẫu 76 cột

Phép thử E05 trong `Query76ScreeningTests` tạo sổ Excel giả từ đúng 76 tiêu đề, hạt giống 20305. Phép thử đọc tệp bằng SpreadsheetImport, chạy CaseIntake và kiểm tra cả tiêu đề nhận được lẫn giá trị sau chuẩn hóa.

| Cột trong query | ColumnMap | CaseRecord |
|---|---|---|
| Ngày ARV đầu tiên | Arv | ArvDate |
| Trạng thái điều trị | ArtStatus | ArtStatus |
| Ngày kết thúc điều trị | ArvEnd | ArvEndDate |
| KQXN TLVR | Vl | Vl |
| Ngay lam XN TLVR | VlDate | VlDate |

Cả năm trường đã được nhận trong luồng Tình hình dịch. Tiêu đề `Nong do virus` đứng trước `KQXN TLVR` trong sổ. Sau LECH-43, ColumnMap chỉ chọn nó khi không có tiêu đề ưu tiên cao hơn. Nếu có cột KQXN TLVR nhưng ô trống, ColumnMap không tự ghép hai cột theo từng dòng.

Ghép nối dùng bộ đọc dòng gốc riêng `HivLinkRecord.Map`. LECH-43 bổ sung các bí danh kết quả và ngày TLVR trong bộ đọc này. Bộ đọc dòng gốc còn thiếu bí danh “Ngày ARV đầu tiên”. E05 chỉ cho phép bổ sung bí danh TLVR nên chưa đổi cách nhận ngày ARV ở Ghép nối.

## Diễn giải khi kiểm tra tại TW

- LinkCheck.Arv cần ngày bắt đầu điều trị hợp lệ từ ngày XNKĐ đến ngày chốt và xét thêm ngày kết thúc, trạng thái dừng điều trị. Chỉ có trạng thái đang điều trị chưa đủ.
- Cascade chỉ xét TLVR của người đang điều trị, chọn kết quả hợp lệ mới nhất trong cửa sổ 12 tháng. Tỷ lệ thứ ba dùng mẫu số đang điều trị.
- Chưa thể quy tỷ lệ 5,5% và 0% cho một nguyên nhân từ tiêu đề. Cần đối chiếu số lượng ô có ngày ARV hợp lệ, ngày kết thúc, ngày TLVR trong cửa sổ và kết quả đọc được tại ngày chốt. Chỉ cần số tổng hợp, không cần chuyển hồ sơ thật.

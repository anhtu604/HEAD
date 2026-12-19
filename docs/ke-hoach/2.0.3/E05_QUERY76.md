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

## Ghép nối (E06, LECH-43)

`HivLinkRecord.Map` đọc dòng gốc sau gộp trùng và dùng chung bí danh với `ColumnMap`. Tên chuẩn được ưu tiên.

| Tiêu đề query | Trường Ghép nối | Sử dụng |
|---|---|---|
| Số giấy tờ | `cccd` (12 số), `cmnd` (9 số) | Tầng 1 |
| IDQL | `patientCode` | Mã BN HIV INFO trên sổ đối soát |
| Ngay XNKD | `dxDate` | Tầng 2 |
| Số thẻ BHYT | `bhyt` | Tầng 3 |
| Tinh TT, Xa TT | `permProvince`, `permCommune` | Tầng 4 |
| Tinh HT, Xa HT | `curProvince`, `curCommune` | Tầng 5 |
| Ngày ARV đầu tiên, Trạng thái điều trị, Ngày kết thúc điều trị | `arvDate`, `treatStatus`, `arvEndDate` | Điều trị ARV |
| Trang Thai NN | `status` | Trạng thái người nhiễm |
| Cơ sở điều trị | `facility` | Đối soát cơ sở điều trị |
| KQXN TLVR, Nong do virus, Ngay lam XN TLVR | `vl`, `vlDate` | Kết quả và ngày xét nghiệm TLVR |

Chỉ tách Số giấy tờ khi không có cột CCCD hoặc CMND riêng. Nếu có một trong hai cột riêng, kể cả khi ô trống, Ghép nối bỏ qua cột hỗn hợp. Cột hỗn hợp không bật kiểm tra “Sai định dạng CCCD”.

Phép thử `E06_LinkTiersCascadeAndWorkbook` dùng 15 hồ sơ giả (seed 20306) với cùng bộ HMED. Cả tên chuẩn và mẫu query cho 2, 1, 3, 4, 5 cặp tương ứng các tầng 1 đến 5.

## Diễn giải khi kiểm tra tại TW

- LinkCheck.Arv cần ngày bắt đầu điều trị hợp lệ từ ngày XNKĐ đến ngày chốt và xét thêm ngày kết thúc, trạng thái dừng điều trị. Chỉ có trạng thái đang điều trị chưa đủ.
- Cascade chỉ xét TLVR của người đang điều trị, chọn kết quả hợp lệ mới nhất trong cửa sổ 12 tháng. Tỷ lệ thứ ba dùng mẫu số đang điều trị.
- Chưa thể quy tỷ lệ 5,5% và 0% cho một nguyên nhân từ tiêu đề. Cần đối chiếu số lượng ô có ngày ARV hợp lệ, ngày kết thúc, ngày TLVR trong cửa sổ và kết quả đọc được tại ngày chốt. Chỉ cần số tổng hợp, không cần chuyển hồ sơ thật.

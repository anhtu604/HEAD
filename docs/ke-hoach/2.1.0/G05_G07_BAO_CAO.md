# G05, G05a, G07, G10 · Phần tính số liệu, chỉ số và mockup

Ngày 23/12/2026. Chờ chủ dự án nghiệm thu. Mọi số trong tài liệu và ảnh là số giả.

## Đã có

- `Tt05Catalog`: mỗi cột của 9 bảng có cách lấy số cho kỳ nhiều quý (`tt05-periods.json`, theo KE_HOACH.md mục 1a).
- `Tt05Series`: tra số theo tỉnh hiện nay. Tỉnh luôn lấy dòng tỉnh, không cộng cơ sở. Quý chỉ có số của các tỉnh cũ thì cộng đủ các tỉnh đó; đã có dòng tỉnh mới thì chỉ dùng dòng này.
- `Tt05Analytics`: số theo quý, 6 tháng, 9 tháng, cả năm; 20 chỉ số ([danh mục](CHI_SO_TT05.md)); chênh lệch giữa hai kỳ; so với chỉ tiêu.
- `Tt05AnnualParser`: đọc 6 biểu của báo cáo năm, tách số quản lý và số ước tính.
- `oracle/tt05-indicators.cjs`: tính lại toàn bộ bằng JS, công thức viết riêng.

## Cách xử lý cần duyệt

| Tình huống | HEAD làm |
|---|---|
| Kỳ thiếu quý | Cộng các quý đã có, ghi đúng tên quý đã cộng, kèm "Thiếu kỳ báo cáo Quý x năm yyyy" |
| Số ở cuối kỳ của nhiều đơn vị | Lấy cùng một quý cho mọi đơn vị. Đơn vị không có số ở quý đó thì không cộng, và ghi "33/34 đơn vị có số" |
| Tỷ lệ, một quý chỉ có tử số hoặc mẫu số | Bỏ quý đó ở cả hai vế |
| CS-07 thiếu một trong 4 quý | Không tính, vì tỷ lệ sẽ thấp hơn thực tế |
| CS-03 chưa có Quý IV | Không tính |
| Số ước tính ghi 0 | Coi là chưa ước tính. Thông tư 05, Phụ lục 5, Bảng 3: "nếu huyện không thực hiện ước tính, cột ước tính = 0" |
| Quý chỉ có một phần các tỉnh cũ của tỉnh sáp nhập | Không cộng, ghi thiếu bao nhiêu tỉnh cũ |
| Tệp trước Quý 3/2025 của một tỉnh trùng tên cũ và mới (ví dụ Cần Thơ) | Dùng số trong tệp, ghi "Chưa rõ số theo địa giới trước hay sau sáp nhập" |
| So với quý trước, cùng kỳ | Chỉ so khi hai kỳ đủ quý và cùng danh sách đơn vị |

## Đối chiếu C# và JS

So 115.164 kết quả (65.047 có giá trị, còn lại là trường hợp phải để trống). **Lệch 0.** Mỗi kết quả so giá trị, tử số, mẫu số, số đơn vị được tính, số đơn vị bị bỏ ra, quý thiếu và trạng thái đủ kỳ.

Năm bộ tệp giả: một tỉnh 11 quý có cả tệp liệt kê; tỉnh thiếu quý; ô trống, mẫu số 0 và tỷ lệ trên 100%; toàn quốc 8 quý qua mốc sáp nhập; tỉnh sáp nhập có số cũ và mới lẫn nhau.

## Lỗi cố ý cài

Mã đã hoàn lại sau khi thử. Cột cuối là số kết quả lệch so với bộ JS.

| Lỗi cài vào | Kiểm thử đỏ (`Tt05IndicatorTests`) | Lệch |
|---|---|---:|
| Tổng các quý thành quý mới nhất (Bảng 2) | EveryValue…, ManyUnits…, MissingQuarter… | 21.128 |
| Ô trống thành 0 | EveryValue…, ManyUnits…, RatioOver100… | 1.749 |
| Lấy trung bình các tỷ lệ | EveryValue… | 11.502 |
| Cộng trùng cơ sở vào tỉnh | EveryValue…, Progress… | 2.413 |
| Tỷ lệ ức chế bỏ mốc 6 tháng | EveryValue…, RatioOver100… | 569 |
| Bỏ quý cuối khi cộng | EveryValue… | 18.502 |
| Dùng số quản lý thay số ước tính | EveryValue…, AnnualReportSeparates… | 891 |
| Số ước tính 0 coi là có số | EveryValue…, AnnualReportSeparates… | 6 |
| Bỏ giới hạn theo tỉnh và quý (QĐ-T57) | EveryValue…, RatioOver100… | 8 |
| Tỷ lệ bỏ trị/tử vong lấy mẫu số quý cuối | EveryValue… | 974 |
| Cộng tỉnh cũ khi đã có dòng tỉnh mới | EveryValue…, ManyUnits…, MergedProvince… | 10.361 |
| Cắt tỷ lệ về 100% | EveryValue…, RatioOver100… | 1.185 |
| Gọi kỳ thiếu quý là "cả năm" | ManyUnits…, MissingQuarter… | 0 (lỗi ở nhãn) |

## Chưa làm và giới hạn

- **Chưa thử bộ đọc báo cáo năm trên tệp xuất thật.** Repo không có mẫu tiêu đề. Tiêu đề lấy từ nội dung Phụ lục 5 của Thông tư đăng lại trên hoatieu.vn, nhận cột theo từ khóa. Giả định tệp có dạng dòng đơn vị như tệp quý. Cột không nhận chắc chắn thì HEAD bỏ cả biểu và nêu tên cột.
- Chưa nối nạp tệp báo cáo năm vào màn Nguồn dữ liệu. Làm cùng bước 2.
- 95 thứ nhất cần số ước tính do người dùng nhập (bước 3).
- Chưa đối chiếu với tệp "Báo cáo 6 tháng" vì chưa nhận được tệp này.

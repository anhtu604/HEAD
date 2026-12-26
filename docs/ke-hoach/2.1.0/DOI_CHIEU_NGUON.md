# Đối chiếu số TT05 với HMED và HIV INFO (đợt đầu đã triển khai, chờ nghiệm thu)

G07b–G07d dùng lại khóa cấp, tỉnh và tên của G06c (A5). Không tự chọn dòng khi trùng tên. Xét địa giới từng kỳ và chỉ cộng khi đủ tỉnh thành phần theo A6. Với từng phép đối chiếu, ghi số đã chạy, số bỏ qua và lý do theo A2 trên cả màn hình và Excel.


Cập nhật 22/12/2026. Chủ dự án giao làm đợt đầu theo phương án đề xuất. Mức, ngưỡng (DC-02) và cách chọn tỉnh (DC-03) là tạm dùng, chờ chuyên trách.

## 1. Mục tiêu

Một số chỉ tiêu trong báo cáo TT05 có thể đếm lại từ dữ liệu ca bệnh mà HEAD đã nạp: HMED (bệnh nhân điều trị ARV theo cơ sở) và HIV INFO (ca bệnh). HEAD đặt hai số cạnh nhau theo cùng đơn vị và cùng kỳ, rồi báo chỗ lệch để người dùng rà soát. HEAD **không** sửa số TT05 (QĐ-T14) và **không** coi số đếm từ nguồn là số đúng.

## 2. Nguyên tắc

1. **Không có mức L.** Ba hệ thống đếm theo cách khác nhau: TT05 đếm theo nơi điều trị và do cơ sở tự tổng hợp, HIV INFO chủ yếu theo nơi cư trú, còn HMED chỉ có các cơ sở đã nạp tệp. Vì vậy lệch vượt ngưỡng chỉ ở mức R, còn so để tham khảo ở mức T.
2. **Cùng kỳ chốt.** Đếm từ nguồn theo đúng kỳ của Thông tư 05, Điều 3: từ ngày 15 tháng cuối quý trước đến ngày 14 tháng cuối quý báo cáo. Đây cũng là khoảng thời gian ở QĐ-T42.
3. **Chỉ so khi nguồn phủ đủ kỳ.** Từng cơ sở HMED phải có ngày khám mới nhất từ ngày 14 tháng cuối quý trở đi. HIV INFO phải có ngày của tệp từ ngày đó trở đi. Không đủ thì ghi "Nguồn chưa phủ kỳ" và không so. Ngày của tệp HIV INFO trong HEAD là ngày sửa tệp, không phải ngày xuất ghi trong dữ liệu, nên kết quả luôn hiện kèm ngày chẩn đoán mới nhất để người dùng tự xét.
4. **Chỉ so đơn vị đã ghép được.**
   - Cấp tỉnh: ghép theo mã tỉnh mới. Tên tỉnh cũ được quy đổi (`Tt05Units.CurrentProvince`, `HmedReporter.ToNewProvinceKey`).
   - Cấp cơ sở: ghép qua bảng riêng "cơ sở TT05 ↔ cơ sở HMED, HIV INFO". HEAD tự ghép khi hai tên chuẩn hóa bằng nhau và duy nhất ở hai phía. Các tên khác do người dùng xác nhận. Dùng khóa riêng `tt05.sourceFacilities` sau khi áp dụng `tt05.merges`. HIV INFO thiếu tỉnh điều trị nên tên phải duy nhất trên toàn tệp nếu tự ghép. Cơ sở chưa ghép thì ghi "Chưa ghép cơ sở", không so.
   - HMED ở cấp tỉnh chỉ cộng các cơ sở có tệp. Vì vậy số tỉnh của TT05 chỉ được so với phần tương ứng: tổng các cơ sở đã ghép có tệp HMED, lấy từ tệp liệt kê theo cơ sở. Chỉ cộng các cơ sở đã ghép và đủ kỳ, báo cả hai số lượng. Nếu không có cơ sở đủ kỳ thì không so. Khi chọn tệp chỉ có dòng tỉnh, yêu cầu nạp hoặc chọn tệp liệt kê, kể cả khi đã nạp tệp khác cùng quý.
5. **Có ngưỡng, có mẫu số tối thiểu**, lấy từ `tt05-sources.json`. Chưa có phần chỉnh theo máy. Tệp kết quả ghi bộ ngưỡng đã dùng.
6. **Mỗi lần lệch đều truy được đến ca.** Danh sách mã ca đã đếm xuất thành **tệp riêng**, không nằm trong tệp kết quả kiểm tra, vì tệp kiểm tra được gửi qua lại giữa các tuyến. Mã bệnh án vẫn là thông tin định danh: không ghi họ tên, và nhắc người dùng trước khi xuất.

## 3. Danh mục đối chiếu đề xuất

Mức và ngưỡng dưới đây là đề xuất, chưa được chuyên trách duyệt. "Đợt đầu" là các mục đề nghị làm trước.

| Mã | Chỉ tiêu TT05 (biểu, cột Tổng) | Nguồn và cách đếm trong kỳ | So ở cấp | Mức, ngưỡng đề xuất | Khác biệt đã biết | Đợt đầu |
|---|---|---|---|---|---|---|
| X-01 | B4 đang điều trị ARV cuối kỳ (65) | HMED: bệnh nhân "Đang điều trị" hoặc "Chuyển đến" (`LinkCheck.IsManaged`) tại ngày 14 tháng cuối quý, theo cơ sở của đợt điều trị tại ngày đó | Cơ sở, tỉnh | R, lệch > 5%, mẫu số ≥ 20 | Tệp HMED xuất sau kỳ có thể đã thiếu bệnh nhân rời cơ sở từ lâu | Có |
| X-02 | B4 bắt đầu điều trị lần đầu (23) | HMED: đợt điều trị đầu tiên bắt đầu trong kỳ, không phải chuyển đến hay điều trị lại | Cơ sở, tỉnh | R, lệch > 10%, mẫu số ≥ 20 | TT05 tính cả người từng điều trị ARV chuyển đến mà không có hồ sơ vào nhóm “lần đầu”. Cơ sở nhập HMED trễ có thể làm lệch kỳ | Có |
| X-03 | B4 tử vong (58) | HMED: đợt kết thúc vì tử vong trong kỳ. HIV INFO: ngày tử vong trong kỳ ở người đang điều trị ARV, theo cơ sở điều trị | Cơ sở, tỉnh | T | HIV INFO cập nhật tử vong chậm. HIV INFO chỉ có tên cơ sở điều trị, không có tỉnh điều trị, nên cần ghép cơ sở | Có |
| X-04 | B4 xét nghiệm tải lượng (72 + 86) và số dưới 1000 cp/ml (79 + 93) | HMED: bệnh nhân có kết quả tải lượng với ngày xét nghiệm trong kỳ, đếm số dưới 1000 cp/ml | Cơ sở, tỉnh | R, lệch > 10%, mẫu số ≥ 20 | TT05 tách mốc 6 tháng và hằng năm. HMED chỉ so được tổng hai mốc | Có |
| C-03 | B4 bắt đầu điều trị lần đầu (23) | HIV INFO: ca phát hiện mới trong kỳ (QĐ-T42) | Tỉnh | T | Phát hiện mới chưa chắc đã điều trị trong kỳ. Tệp HIV INFO của tỉnh có thể thiếu người cư trú tỉnh khác | Có |
| X-05 | B2 số người có kết quả dương tính (180) | HIV INFO: ca có ngày chẩn đoán trong kỳ, theo tỉnh chẩn đoán | Tỉnh | T | B2 có thể gồm ca dương tính đã biết từ trước. Tệp HIV INFO của tỉnh có thể thiếu người cư trú tỉnh khác | Có |
| X-06 | B4 chuyển đến (37), chuyển đi (44) | HMED: ngày chuyển đến, đợt kết thúc vì chuyển đi trong kỳ | Cơ sở | T | Chuyển giữa hai cơ sở cùng tỉnh vẫn được tính | Sau |
| X-07 | B4 điều trị lại (30), bỏ trị (51) | HMED: đợt điều trị lại bắt đầu trong kỳ; trạng thái "Bỏ trị / Mất dấu" xuất hiện trong kỳ | Cơ sở | T | Người bỏ trị rồi quay lại trong cùng quý được tính ở cả hai mục. Định nghĩa bỏ trị của HMED (`HmedStatus`) chưa chắc trùng định nghĩa KK-KK-KK-B của TT05 | Sau |
| C-02 | B4 đang điều trị ARV (65) | Số đang quản lý sau khi ghép HIV INFO với HMED (QĐ-T45) | Tỉnh | T | Khó đối chiếu (QĐ-T45) | Sau |
| X-08 | B5 lao tiềm ẩn, lao | HMED có cờ điều trị lao và lao tiềm ẩn. Phần nền G07e đã giữ ngày bắt đầu điều trị lao; lao tiềm ẩn **chưa có ngày** | — | Chưa làm | Chờ tệp mẫu và chốt cách khớp. Chỉ coi không có ngày là 0 khi `TbStartsComplete` đúng, nếu không thì báo thiếu ngày | Sau |

Ngoài phạm vi: Sổ A6 chỉ có ở tuyến xã, không có tệp TT05. Chuỗi 95-95-95 (CS-12) đã nằm trong G07.

### Quy ước dùng trong bản thử

- Tách X-03a (HMED) và X-03b (HIV INFO). X-03b tính nếu bắt đầu ARV không sau ngày tử vong và ngày kết thúc trống hoặc từ ngày tử vong trở đi. Chỉ so qua cơ sở đã ghép.
- X-04a cộng B4 cột 72 và 86. X-04b cộng 79 và 93. Dùng kết quả mới nhất trong kỳ, tính cho cơ sở tại ngày xét nghiệm.
- Chênh lệch có dấu bằng TT05 trừ nguồn. Tỷ lệ lấy trị tuyệt đối chia số lớn hơn. Khi hai bên cùng bằng 0, ghi khớp. Với mức R, chỉ báo khi số lớn hơn đạt tối thiểu và tỷ lệ vượt ngưỡng. Mức T chỉ ghi tham khảo khi lệch.
- C-03 và X-05 dùng ca HIV INFO sau gộp trùng. Báo riêng số ca thiếu tỉnh chẩn đoán. HMED báo số chưa xác định ARV tại ngày chốt. Không lấy số không rõ để cộng vào số đã đếm.

## 4. Cơ chế

### 4.1 Mã nguồn

- `src/Head.Engine/Tt05/Tt05Sources.cs`: hàm đối chiếu.
  - Đầu vào: các dòng TT05 đã đọc, bản ghi HIV INFO (`CaseRecord`) và bệnh nhân HMED (`HmedPatient`) đã nạp, bảng ghép cơ sở.
  - Đầu ra: danh sách `Tt05SourceComparison` (mã, đơn vị, kỳ, số TT05, số nguồn, chênh lệch, trạng thái, ghi chú, danh sách mã ca).
- **Định nghĩa đặt trong dữ liệu** (`Data/tt05-sources.json`): mã, biểu, cột, nguồn, tên bộ đếm, cấp so, mức, ngưỡng, mẫu số tối thiểu. Bộ đếm là hàm C# có tên (ví dụ `hmed.activeAt`, `hmed.firstArvIn`), vì cách đếm ca không viết được thành công thức cột.
- **Trạng thái của từng cặp số:**
  - Khớp
  - Lệch trong ngưỡng
  - Lệch cần rà soát (mức R)
  - Tham khảo (mức T)
  - Không so được, kèm lý do: nguồn chưa phủ kỳ, chưa ghép cơ sở, hoặc ô TT05 trống.
- Dùng lại `HmedStatus` để xác định trạng thái điều trị tại một ngày, và `LinkCheck` khi cần ghép HIV INFO với HMED. Không viết lại hai phần này.

### 4.2 Giao diện và tệp xuất

- Tab Kiểm tra của màn TT05 (G12) thêm mục "Đối chiếu nguồn": bảng đơn vị × kỳ, hai số cạnh nhau, lọc theo trạng thái. Bấm số đếm để xem mã ca khi tuyến có quyền. Riêng TT05, Viện được xem và xuất mã nguồn đã đếm như tuyến Tỉnh. Không thay đổi quyền của các màn khác. Danh sách mã ca chỉ phản ánh số đếm lại, không xác định được danh tính những ca chênh giữa hai số.
- Tệp Excel kết quả kiểm tra thêm trang "Đối chiếu nguồn" kèm bảng ngưỡng, chỉ có số tổng hợp. Danh sách ca đã đếm là tệp riêng.
- Khi máy chưa nạp HMED hoặc HIV INFO, mục này hiện "chưa có nguồn" kèm nút sang màn Nguồn dữ liệu.

### 4.3 Kết quả chuẩn

Dùng `oracle/make-synth-tt05-sources.cjs` gọi bộ sinh ghép nối và bộ ghi TT05, không thay đổi hai bộ gốc. Xem [bảng thử theo mã](G07_BAO_CAO.md). Bộ riêng có các tệp sau.

- Tệp TT05 giả khớp với HMED theo từng cơ sở và từng quý.
- Các tệp lệch có chủ đích, mỗi tệp cho một mã đối chiếu, gồm ca đúng ngày 14 và ngày 15 (ranh giới kỳ), và tệp nguồn chưa phủ kỳ.

Bộ đếm tham chiếu viết tay bằng JS, độc lập với C#, như cách làm của `tt05-check.cjs`.

## 5. Chia việc

Nằm trong đợt 1. Không phụ thuộc G05: đối chiếu theo từng quý, không cần cộng dồn. Không phụ thuộc G05b: bảng ghép ở đây nối TT05 với HMED, HIV INFO, khác bảng tên cũ và tên mới. Giao diện nối vào màn Kiểm tra TT05 của bản thử G12.

| Việc | Nội dung | Điều kiện hoàn thành |
|---|---|---|
| G07b | **Đã triển khai, chờ nghiệm thu**. Kết quả chuẩn: dữ liệu giả TT05 khớp HMED và HIV INFO, bộ đếm JS cho các mục đợt đầu | Script tự kiểm và cho cùng byte khi cùng seed |
| G07c | **Đã triển khai, chờ nghiệm thu**. `Tt05Sources` và `tt05-sources.json` cho các mục đợt đầu. Khớp kết quả chuẩn | Thử ranh giới ngày 14, 15; nguồn chưa phủ kỳ; cơ sở chưa ghép; ô trống; đúng bằng ngưỡng |
| G07d | **Đã triển khai, chờ nghiệm thu**. Bridge `tt05.sources`, tệp xuất Excel, mục "Đối chiếu nguồn" trong tab Kiểm tra | Kiểm thử bridge và giao diện |
| G07e | Giữ ngày điều trị lao và lao tiềm ẩn trong bộ đọc HMED, rồi làm X-08 | Không đổi kết quả hiện có của HMED (kiểm bằng các test HMED hiện có) |

## 6. Phương án đang dùng

| Mã | Câu hỏi | Đang dùng | Ai chốt |
|---|---|---|---|
| DC-01 | Đợt đầu gồm những mục nào? | X-01, X-02, X-03, X-04, C-03, X-05 | Chủ dự án |
| DC-02 | Mức và ngưỡng ở mục 3 có dùng được không? | Theo bảng mục 3 | Chuyên trách |
| DC-03 | HIV INFO so theo tỉnh nào: nơi cư trú, nơi chẩn đoán hay nơi điều trị? | X-03 theo nơi điều trị; X-05 và C-03 theo nơi chẩn đoán | Chuyên trách |
| DC-04 | Tuyến nào được dùng? | Tỉnh, Viện và TW. So với HMED chỉ khi có tệp liệt kê theo cơ sở (QĐ-T01, QĐ-T02). TW không có tệp này nên chỉ so C-03 và X-05 | Chủ dự án |
| DC-05 | Tệp xuất có danh sách mã ca không? | Có, thành tệp riêng sau xác nhận, chỉ ghi mã nguồn. Viện được xem và xuất riêng mã đã đếm, có nhật ký | Chủ dự án |

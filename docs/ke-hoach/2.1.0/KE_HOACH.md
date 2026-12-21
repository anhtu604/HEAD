# HEAD 2.1.0: kế hoạch module Thông tư 05 (dự thảo 2)

Cập nhật ngày 21/12/2026, thay cho dự thảo 1 cùng ngày. Kế hoạch này chưa được duyệt.

Khác với dự thảo 1: logic TT05 của HEAD 2.0 được **xây dựng mới**, không còn chép nguyên trạng từ HEAD 1.0. HEAD 1.0 và bộ rà soát EPIC chỉ là tài liệu tham khảo. Toàn bộ logic nằm trong tài liệu "Bộ quy tắc kiểm tra và tính toán số liệu TT05 – dự thảo 0.1", đang chờ người phụ trách chuyên môn góp ý. Trong lúc chờ, chỉ làm những việc không phụ thuộc vào ý kiến đó (đợt 0).

## 1. Quyết định đã chốt (chủ dự án, 21/12/2026)

| Mã | Nội dung | Nguồn |
|---|---|---|
| QĐ-T01 | Tuyến Tỉnh bắt buộc nạp tệp "Xuất theo biểu". Tệp "Liệt kê" theo cơ sở là tùy chọn, dùng cho bảng theo cơ sở. Không nhận tệp "Xuất tổng hợp" (không ghi kỳ, cột STT bị đổi thành ngày) | Câu 1 |
| QĐ-T02 | Tuyến Viện nạp tệp "theo biểu" gồm các tỉnh trong vùng. Viện cần xem đến cơ sở để báo tỉnh nơi sai, nên Viện được nạp thêm tệp liệt kê | Câu 2, ghi chú câu 3 |
| QĐ-T03 | Tuyến TW chỉ xem đến tỉnh, không cần tệp liệt kê theo cơ sở | Câu 3 |
| QĐ-T04 | Chỉ nạp tệp quý. HEAD tự cộng ra 6, 9 và 12 tháng theo loại chỉ tiêu | Câu 5 |
| QĐ-T05 | Đọc cả số liệu cũ: BaoCaoBieuQuy theo tỉnh cũ, TongHopQuy (Biểu số 04) | Câu 6 |
| QĐ-T06 | Logic (loại chỉ tiêu, quy tắc kiểm, chỉ số, ngưỡng, ô trống, hiệu chỉnh) do người phụ trách chuyên môn chốt theo tài liệu Bộ quy tắc | Câu 7–12 |
| QĐ-T07 | Báo cáo Word tuyến Tỉnh theo "Mẫu báo cáo tình hình dịch và hoạt động PC HIV/AIDS" (Phần II–III). Báo cáo Viện và TW do HEAD đề xuất mẫu, chủ dự án duyệt | Câu 13 |
| QĐ-T08 | Chỉ tiêu năm và số ước tính quần thể nạp từ tệp Excel mẫu do HEAD cung cấp. Các số khác TT05 không có thì để ô trống trong Word | Câu 14 |
| QĐ-T09 | HEAD tự viết câu nhận xét, chỉ nêu số (so quý trước, so cùng kỳ, nhóm chiếm tỷ lệ lớn) | Câu 15 |
| QĐ-T10 | Biểu đồ trong Word là biểu đồ Word gốc, sửa được | Câu 16 |
| QĐ-T11 | Báo cáo TT05 là báo cáo riêng. Số TT05 được điền thêm vào các chỗ đang trống của báo cáo NĐ30 | Câu 17 |
| QĐ-T12 | HEAD gợi ý ghép cơ sở tên cũ và tên mới theo số liệu trùng khớp. Người dùng tuyến Tỉnh xác nhận. Kết quả lưu trong CSDL của máy | Câu 18 |
| QĐ-T13 | Bỏ qua hai tệp hỏng trong gói gửi ngày 21/12 | Câu 4 |

Hệ quả với thiết kế chung: nguyên tắc NT1 ("kết quả số không đổi so với HEAD 1.0") **không áp dụng** cho logic TT05, đã ghi thành QĐ-11 trong `HEAD2_THIET_KE.md`.

Nhánh: `dev/head-2.1.0`, tạo từ `master` ngày 21/12/2026 (CH-T2).

## 2. Đang chờ

| Việc | Ai | Chặn đợt |
|---|---|---|
| Ý kiến về Bộ quy tắc (Phần III–VIII, 18 câu NV) | Người phụ trách chuyên môn | 1 |
| 1 tệp "theo biểu" của tuyến Viện | Chủ dự án | 0 (G01 chỉ thử trên tệp này) |
| 1 tệp "Báo cáo 6 tháng" để đối chiếu cách cộng dồn | Chủ dự án | 1 (G05) |
| 1 tệp BaoCaoBieuQuy theo tỉnh cũ, 1 tệp TongHopQuy | Chủ dự án | 2 |
| Quyết định về tệp `.xls` (CH-T6) | Chủ dự án | 2 |
| Duyệt bộ quy tắc phiên bản 0.1 và trả lời CH-T9 | Người phụ trách chuyên môn | 1 |

## 3. Cách tổ chức mã

- Danh mục chỉ tiêu (`Tt05Catalog`) là **dữ liệu**, không viết cứng trong mã. Mỗi cột của 9 biểu có: khóa, đường dẫn tiêu đề, biểu, nhóm tuổi, giới, loại chỉ tiêu (Trong kỳ / Thời điểm / Đầu kỳ / Lũy tích từ đầu năm). Danh mục HEAD 1.0 chỉ có 115 khóa. Tệp thật có khoảng 400 cột (riêng Bảng 2 có 180), nên danh mục phải phủ đủ.
- Quy tắc kiểm tra cũng là **dữ liệu**: mã, biểu, công thức trên khóa chỉ tiêu, mức (L/R/T), ngưỡng, bật/tắt. Khi người phụ trách đổi mức hoặc ngưỡng, chỉ cần sửa dữ liệu và kiểm thử, không phải viết lại lõi.
- Mô hình số liệu: (đơn vị, cấp đơn vị, kỳ, khóa chỉ tiêu) → giá trị hoặc **trống**. Ô trống không bao giờ được đổi thành 0 (NT-01 của Bộ quy tắc).
- Mỗi kết quả kiểm tra ghi: mã quy tắc, đơn vị, kỳ, các ô liên quan (sheet, địa chỉ ô trong tệp gốc), giá trị, điều kiện.

## 4. Chia đợt

Mỗi đợt xong thì dừng lại chờ nghiệm thu. Mỗi commit gồm đủ mã, kiểm thử và tài liệu. Không đưa số liệu thật vào repo: mọi kiểm thử dùng dữ liệu giả có hạt giống cố định.

### Đợt 0: làm ngay, không phụ thuộc ý kiến chuyên môn

**Tiến độ.** G00 (`5d25796`) và G01–G04 (`6de1211`) đã xong ngày 21/12/2026. Đợt 0 đang chờ chủ dự án nghiệm thu.

Điều G00 phát hiện được trên tệp thật, cần đưa vào G01:
- Ô trống là chuỗi rỗng `""`, không phải ô không có giá trị.
- Bảng 8 có tiêu đề "NCMT" kèm ký tự tab, nên phải gom khoảng trắng trước khi so tiêu đề.
- Dòng nhãn kỳ là công thức `SUM` kèm giá trị tính sẵn: không được dùng làm số tổng.
- Phần sheet trong gói ZIP có tên `sheet20.xml`…`sheet28.xml`: phải tìm sheet qua `workbook.xml` theo tên biểu, không đoán tên phần.

#### Kết quả G01–G04

- **G01.** `Tt05Catalog` và `Tt05Parser` nằm trong `src/Head.Engine/Tt05/`. `SpreadsheetImport` của `Head.Import` đọc tệp thô. Bộ đọc điền nội dung ô gộp, gom khoảng trắng rồi nhận cột theo đường dẫn tiêu đề từ dòng 3 đến dòng 8. Biểu thiếu có trạng thái `Missing`. Biểu sai mẫu có trạng thái `Mismatch` kèm danh sách đường dẫn cột không nhận được. Nếu không đọc được biểu nào, bộ đọc từ chối tệp và nhắc dùng tệp "Xuất theo biểu". Tệp "Xuất tổng hợp" cũng bị từ chối.
- **G02.** `Tt05Units` tách dòng tỉnh và dòng cơ sở. Trong cùng tỉnh và kỳ, hai cơ sở có số liệu giống hệt nhau ở mọi biểu được gợi ý ghép. Tên xuất hiện đến kỳ muộn hơn được coi là tên mới. Nếu không phân biệt được theo kỳ, tên đứng trước là tên mới. Cặp đã xác nhận lưu theo tỉnh ở `tt05.merges`. Cầu nối áp dụng các cặp này trước khi kiểm tra và xuất kết quả.
- **G03.** Mỗi tệp là một bộ dữ liệu trong CSDL mã hóa. Mỗi biểu lưu thành một tài liệu JSON. Có thể nạp thay hoặc nạp thêm như HMED. Tệp trùng được bỏ qua. Khi nhiều tệp có cùng biểu, kỳ và đơn vị, `Tt05Combined` lấy số của tệp nạp sau và báo xung đột (tạm theo đề xuất CH-T7). Chỉ các tuyến `TINH`, `VIEN`, `TW` được dùng các lệnh `tt05.overview`, `tt05.findings`, `tt05.merges`, `tt05.setMerges` và `tt05.exportCheck`.
- **G04.** `src/Head.Engine/Data/tt05-rules.json` phiên bản 0.1 quy định mức L/R/T và trạng thái bật/tắt. Có 9 quy tắc dựng sẵn (S-01…S-08, C-01) và 22 quy tắc theo ô (B1-01, B2-01…06, B3-01…05, B4-01, B4-02, B4-04, B4-06, B5-01, B6-01, B7-01, B7-02, B8-01, B8-02). Tệp `<tên gốc>_kiem_tra.xlsx` gồm sheet "Kết quả kiểm tra" và 9 biểu dựng lại theo mẫu. Các ô có phát hiện được tô màu.
- **Kiểm thử.** 49 phép thử Parity TT05 kiểm tra cả kết quả đọc và phát hiện. Từng tệp giả phải khớp đúng mã quy tắc và ô trong `manifest.json`. Từng ô của các tệp không cài lỗi được so với `parsed.json` của bộ đọc tham chiếu JS. 5 phép thử App bao quát nạp, gộp tệp, ghép cơ sở, xuất, chặn tuyến xã và khóa phiên giữa lúc nạp. Đã sửa một phép thử cũ của 2.0 vốn coi TT05 là nguồn chưa hỗ trợ.

#### Điểm làm khác kế hoạch và giới hạn đã biết

- Bộ đọc đặt ở `Head.Engine` theo mẫu `HmedParser`. Bảng kế hoạch ban đầu dưới đây ghi `Head.Import/Tt05`.
- **R2.** Biểu 4 có hai nhóm cột cùng đường dẫn tiêu đề "Trong đó, số bệnh nhân có kết quả tải lượng HIV dưới 1000 cp/ml" (cột 73–79 và 87–93). Bộ đọc phân biệt theo thứ tự xuất hiện. Nếu phần mềm xuất đổi chỗ hai nhóm, bộ đọc sẽ nhận nhầm mà không báo.
- C# đã có lệnh xuất kết quả kiểm tra. Giao diện TT05 sẽ làm ở đợt 3 (G10–G12). Nút nạp ở màn Nguồn dữ liệu vẫn tắt vì `IMPORTABLE` trong `web/app/src/work/work.ts` chưa có `tt05`.
- Điều kiện giao diện không treo với tệp TW 34 tỉnh × 8 quý mới được đo ở lõi. Với tệp thử nặng nhất (khoảng 1.400 dòng mỗi biểu, nhân lên 8 quý), các bước đọc, kiểm tra, lưu và gộp trên luồng nền mất khoảng 2 giây. Chưa thử trên giao diện thật và chưa có tệp thật đủ 8 quý.

#### Thử trên tệp thật (tại máy, không đưa vào repo)

Đọc đủ 9 biểu ở tệp TW, tệp tỉnh và tệp liệt kê. Cả ba tệp "Xuất tổng hợp" đều bị từ chối đúng dự kiến.

| Loại tệp | Kết quả |
|---|---|
| TW | Có phát hiện ở B2-05, B3-02, B4-02, B4-04, B8-02 |
| Liệt kê | Có phát hiện ở B8-02, S-03, S-04, S-05, S-08 và có gợi ý ghép cơ sở |
| Tỉnh | Không có phát hiện |

Bộ kiểm tra C# soát cả cột con Nam/Nữ và nhóm tuổi nên báo nhiều hơn bản thử trước chỉ xét cột tổng. Phần lớn phát hiện B3-02 nằm ở cột nữ. Phát hiện B4-04 nằm ở cột dưới 15 tuổi. Cần ý kiến chuyên môn ở CH-T9.

#### Kế hoạch ban đầu của đợt 0

| Commit | Việc | Điều kiện hoàn thành |
|---|---|---|
| G00 | Bộ sinh dữ liệu giả `oracle/make-synth-tt05.cjs`: tệp "theo biểu" cấp tỉnh, Viện, TW; tệp liệt kê; đúng cấu trúc tiêu đề của tệp thật (gộp ô, 3–5 dòng tiêu đề). Quý xếp lộn xộn, ô trống lẫn 0, cơ sở trùng tên, cặp cơ sở tên cũ/mới cùng số liệu, dòng tổng bị cộng trùng. Mỗi quy tắc có một tệp mẫu cố ý vi phạm | Sinh lại 2 lần cho ra cùng tệp. Mỗi quy tắc nhóm L có ít nhất 1 tệp vi phạm và 1 tệp không vi phạm |
| G01 | `Tt05Catalog` (đủ cột của 9 biểu) và bộ đọc tệp "theo biểu" (`Head.Import/Tt05`): nhận biểu theo tên, nhận cột theo đường dẫn tiêu đề (không theo vị trí), nhận kỳ theo nhãn, phân biệt trống và 0, bỏ dòng tổng của tệp. Biểu không khớp mẫu thì ghi "Chưa kiểm tra" | Đọc đúng mọi tệp giả. Đổi thứ tự 2 cột ở tiêu đề thì vẫn đọc đúng. Đổi chữ một tiêu đề thì báo đúng cột không nhận được |
| G02 | Đọc tệp liệt kê: dòng tỉnh và dòng cơ sở; phát hiện S-03 (trùng tên), S-04 (dòng tổng cộng trùng), S-05 (cặp cơ sở cùng số liệu). Gợi ý ghép cơ sở, lưu xác nhận theo tỉnh (QĐ-T12) | Kiểm thử cho từng trường hợp. Tỉnh = tổng cơ sở sau khi ghép |
| G03 | Lưu nhiều tệp trong CSDL mã hóa: dấu vân tệp, thay tệp, gỡ tệp, bỏ qua tệp trùng. Hai tệp cùng đơn vị và cùng kỳ thì dùng tệp nạp sau và báo cho người dùng (CH-T7). Đọc và tính chạy nền, kiểm tra bộ đếm thế hệ phiên | Khóa phiên giữa lúc nạp thì không còn dữ liệu trong bộ nhớ. Giao diện không treo với tệp TW 34 tỉnh × 8 quý |
| G04 | Khung quy tắc và kết quả kiểm tra. Làm trước các quy tắc thuần toán học, chạy thử không có vi phạm hoặc chắc chắn là lỗi: S-01, S-02, S-06, S-08, B1-01, B2-01…06, B3-01…05, B4-01, B4-02, B4-04, B4-06, B5-01, B6-01, B7-01, B7-02, B8-01, B8-02, C-01. Xuất Excel bản sao tệp gốc, tô màu các ô lỗi | Mỗi quy tắc có kiểm thử báo đỏ khi cài lỗi. Mức và ngưỡng đọc từ dữ liệu, không viết cứng |

### Đợt 1: sau khi có ý kiến chuyên môn

| Commit | Việc | Điều kiện hoàn thành |
|---|---|---|
| G05 | Chốt loại chỉ tiêu (Phần III) vào `Tt05Catalog`. Cộng dồn 6/9/12 tháng | Khớp tệp "Báo cáo 6 tháng" mẫu, hoặc giải thích được từng chỗ khác |
| G06 | Các quy tắc R/T còn lại, ngưỡng (Phần VI), ô trống và hiệu chỉnh (Phần VII; nếu chọn có hiệu chỉnh thì thêm bảng hiệu chỉnh có lý do, người, ngày) | Mỗi quy tắc có kiểm thử. Số vi phạm trên dữ liệu thật (chạy tại máy chủ dự án, chỉ in số lượng) bằng số trong tài liệu đã duyệt |
| G07 | Chỉ số tính toán (Phần V). Nối nguồn TT05 vào 95-95-95 (`Cascade.ComputeTt05` đã có) và vào các chỗ trống của báo cáo NĐ30 (QĐ-T11) | Kiểm thử từng công thức, kể cả mẫu số trống hoặc 0 |

### Đợt 2: số liệu cũ (cần tệp mẫu)

| Commit | Việc | Điều kiện hoàn thành |
|---|---|---|
| G08 | Đọc BaoCaoBieuQuy theo tỉnh cũ; quy đổi 63 tỉnh cũ sang 34 tỉnh mới (dùng bảng địa giới `Head.Engine/Geo`) | Đọc đúng tệp mẫu. Tổng 34 tỉnh mới = tổng 63 tỉnh cũ |
| G09 | Đọc TongHopQuy (Biểu số 04): ánh xạ chỉ tiêu cũ sang khóa mới, chỉ tiêu nào không có thì ghi "không có ở mẫu cũ" | Phụ thuộc CH-T6 (`.xls`) |

### Đợt 3: giao diện

| Commit | Việc | Điều kiện hoàn thành |
|---|---|---|
| G10 | Mockup màn TT05 theo tuyến, 4 tab: Tổng quan, Theo chủ đề, So sánh địa bàn (Tỉnh: theo cơ sở; Viện: theo tỉnh và cơ sở; TW: 34 tỉnh, 4 Viện), Kiểm tra số liệu | Chủ dự án duyệt |
| G11 | Dựng tab Tổng quan, Theo chủ đề, So sánh địa bàn | Kiểm thử giao diện. Đổi bộ lọc dưới 300 ms |
| G12 | Dựng tab Kiểm tra: lọc theo mức, biểu, đơn vị, kỳ; xem ô gốc; xuất Excel tô màu; màn ghép cơ sở | Kiểm thử giao diện |

### Đợt 4: báo cáo và phát hành

| Commit | Việc | Điều kiện hoàn thành |
|---|---|---|
| G13 | Tệp Excel mẫu nhập chỉ tiêu năm và số ước tính quần thể; nạp, lưu theo năm và tỉnh | Kiểm thử nạp tệp đúng, tệp sai mẫu |
| G14 | Mở rộng biểu đồ Word gốc: `Nd30Word` hiện chỉ có cột và thanh; thêm đường, cột kết hợp đường (trục phụ cho tỷ lệ), tròn | Mở được trong Word, sửa được số trong biểu đồ |
| G15 | Báo cáo Word tuyến Tỉnh theo mẫu, Phần II (mục 3–8) và Phần III, có câu nhận xét tự động (QĐ-T09) | Chủ dự án duyệt bản xuất trên dữ liệu giả |
| G16 | Mockup rồi dựng báo cáo Word tuyến Viện và TW: bảng tỉnh × chỉ số, xếp hạng, danh sách tỉnh hoặc cơ sở cần rà soát | Chủ dự án duyệt mockup trước khi dựng |
| G17 | Excel số liệu và PowerPoint cho cả 3 tuyến | Mở được trong Office |
| G18 | Hướng dẫn sử dụng, README, phiên bản 2.1.0, ghi chú phát hành | CI xanh trên Windows, macOS, Ubuntu |

## 5. Rủi ro

| Mã | Rủi ro | Mức | Cách giảm |
|---|---|---|---|
| R1 | Ý kiến chuyên môn về loại chỉ tiêu (nhất là Bảng 1, PrEP "ít nhất 1 lần") có thể đổi cách cộng dồn và nhiều quy tắc | Cao | Loại chỉ tiêu và quy tắc là dữ liệu (mục 3); đợt 0 chỉ làm các quy tắc thuần toán học |
| R2 | Phần mềm TT05 đổi mẫu tiêu đề hoặc thêm cột | Trung bình | Nhận cột theo đường dẫn tiêu đề; cột lạ thì báo, không đoán |
| R3 | Danh sách cơ sở thay đổi theo quý, tên cũ và tên mới lẫn lộn sau sáp nhập | Trung bình | G02 gợi ý ghép, người dùng xác nhận; tổng tỉnh luôn lấy từ dòng tỉnh khi có |
| R4 | Đọc `.xls` (TongHopQuy) trái với QĐ-09 | Trung bình | Đề xuất ở CH-T6 |
| R5 | Biểu đồ Word mới (đường, kết hợp, tròn) chưa có trong `Nd30Word` | Trung bình | G14 tách riêng, thử mở trong Word trước khi dùng cho báo cáo |
| R6 | Thiếu số liệu thật để nghiệm thu vì số liệu thật không được đưa vào repo | Trung bình | Chạy so tại máy chủ dự án, chỉ in số lượng và mã quy tắc, không in số liệu |

## 6. Câu hỏi còn mở cho chủ dự án

| Mã | Câu hỏi | Đề xuất | Cần trước |
|---|---|---|---|
| CH-T6 | TongHopQuy là tệp `.xls`, mà QĐ-09 chưa đọc `.xls` | Giữ QĐ-09: người dùng mở tệp trong Excel và lưu lại dạng `.xlsx` (đã có thông báo hướng dẫn). Nếu số tệp cũ quá nhiều thì mới viết bộ đọc `.xls` riêng | G09 |
| CH-T7 | Hai tệp có cùng đơn vị và cùng kỳ (ví dụ nạp lại sau khi tỉnh sửa) | Dùng tệp nạp sau, hiện thông báo kèm danh sách đơn vị-kỳ bị thay | G03 |
| CH-T8 | Tuyến Tỉnh có cần nạp tệp TW để so với tỉnh khác không? | Không. Tuyến Tỉnh chỉ xem tỉnh mình; so sánh vùng và toàn quốc ở tuyến Viện, TW | G10 |
| CH-T9 | Quy tắc so sánh (B3-02, B4-04, …) có áp dụng cho từng cột con Nam/Nữ và nhóm tuổi không, hay chỉ cho cột tổng? | Áp dụng cho cả cột con. Nếu chuyên môn thấy quá chặt, đề xuất cho phép tắt riêng cột con trong `tt05-rules.json` | đợt 1 |

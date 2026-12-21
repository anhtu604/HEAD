# HEAD 2.1.0: kế hoạch chuyển module Thông tư 05 (dự thảo)

Lập ngày 21/12/2026, chờ chủ dự án duyệt. Chưa có mã nào được viết. Các mục **[Cần trả lời]** ở mục 6 phải được chốt trước khi bắt đầu đợt ghi bên cạnh.

## 1. Mục tiêu và ngoài phạm vi

Mục tiêu: chuyển màn TT05 của HEAD 1.0 (`legacy/src/modules/tt05/`) sang HEAD 2.0. Phần tính toán vào `Head.Engine`, phần đọc tệp vào `Head.Import`, phần lưu trong CSDL mã hóa, giao diện vào `web/app`, các tệp xuất vào `Head.Export`. Kết quả số phải khớp HEAD 1.0 (NT1).

Ngoài phạm vi 2.1.0:
- Sửa logic nghiệp vụ của TT05 HEAD 1.0. Sai lệch phát hiện được ghi mã `LECH-44` trở đi và để sang đợt sau (khớp trước, sửa sau).
- Biên bản V29 (còn chờ CH-04).
- Các việc dời từ 2.0.3 (T4 phần B, quy tắc nghi trùng 100–50): để ở 2.0.4.

## 2. Hiện trạng

| Phần | Ở HEAD 1.0 | Ở HEAD 2.0 hiện nay |
|---|---|---|
| Danh mục chỉ tiêu | `tt05-meta.js`: 115 chỉ tiêu ở Bảng 1–9, quy tắc gộp năm `Q4`, `SUM`, `Q1`, `b6h` (nhận cột Bảng 6 theo tiêu đề), `institutes` | Chưa có |
| Dữ liệu nhúng | `EMPTY_DATA` (rỗng). Người dùng nạp tệp quý xuất từ phần mềm TT05 | Chưa có. Không có dữ liệu thật trong repo |
| Lõi tính toán | `createEngine` trong `tt05.js` dòng 217–1439, khoảng 1.200 dòng: phạm vi theo tuyến, quy đổi 63 tỉnh cũ sang 34 tỉnh mới, gộp quý/năm, ước tính, KPI, so sánh vùng/toàn quốc, cân đối ARV, 9 nhóm kiểm tra, `parseWorkbook`, `getTreatmentTotals` | Chưa có |
| Giao diện | `tt05.js` dòng 1440–3932 cùng `tt05.html`, `tt05.css`: bộ lọc tỉnh mới/cũ, kỳ, khoảng kỳ, dịch vụ; KPI; so sánh; bản đồ tỉnh; tab "Kiểm tra, đối chiếu" (bảng kiểm tra, bảng quy đổi, điểm cần xác minh, danh mục tự kiểm) | Đã có mục điều hướng `tt05` (Tỉnh, Viện, TW), thẻ Nguồn dữ liệu chỉ đọc, mục Hướng dẫn |
| Xuất tệp | Excel, PowerPoint (`exportExcel`, `exportPpt`) | Chưa có |
| Nối với module khác | Ghép nối dùng `getTreatmentTotals` làm nguồn 95-95-95 | `Cascade.ComputeTt05` đã chuyển và khớp oracle. `LinkBridge.cs:594` ghi "chờ module TT05". `Nd30Payload.cs:448` luôn gán `tt05Loaded = false` |
| Kiểm thử cũ | `legacy/scripts/test-tt05.cjs` gồm phần hồi quy KVPN và phần dữ liệu giả | Phần KVPN cần `testdata/tt05-kvpn/_original_TT05.html` và `tt05-data.js`, hai tệp này không có trong repo |

## 3. Rủi ro

| Mã | Rủi ro | Mức | Cách giảm |
|---|---|---|---|
| R1 | Không chạy được hồi quy KVPN vì thiếu tệp gốc. Oracle chỉ dựa trên dữ liệu giả, nên các dạng tệp thật chưa thấy sẽ không được kiểm | Cao | F00 dựng oracle từ `make-synth-tt05.cjs` và cố ý cài thêm ca biên. So khớp trên tệp thật chạy tại máy chủ dự án, chỉ in số lượng và vị trí khác biệt (CH-T1) |
| R2 | `parseWorkbook` dò tiêu đề bằng heuristic (tên sheet "Bảng 1", biểu thức "n tháng đầu năm", "năm yyyy", tiêu đề Bảng 6). Mẫu xuất của phần mềm TT05 có thể đã đổi | Cao | Tách `Tt05Workbook` thành một bước riêng, có oracle cho từng dạng tiêu đề. Tệp không nhận được thì báo lý do, không trả 0 |
| R3 | Bảng quy đổi tỉnh `OLD2NEW_ALL` và các bí danh trong `tt05.js` có thể khác bảng địa giới đang dùng ở `Head.Engine/Geo` | Trung bình | F01 so sánh tự động hai bảng. Nếu khác nhau thì giữ bảng của TT05 (NT1) và ghi một mã LECH |
| R4 | Phần "so Bảng 4 với số sau ghép" ở §12 của thiết kế không có trong `tt05.js` (HEAD 1.0 chỉ đối chiếu ở tab Ghép nối). Đây là chức năng mới, không có oracle | Trung bình | Tách thành F08b, cần đặc tả và mã KB riêng, làm sau khi phần chuyển nguyên trạng đã khớp |
| R5 | Bản đồ, biểu đồ và PPTX của HEAD 1.0 dùng Chart.js và PptxGenJS. HEAD 2.0 có hạ tầng riêng | Thấp | Dùng lại `Head.Export` (PPTX, `XlsxWriter`) và lớp biểu đồ, bản đồ của 2.0. Oracle so trên dữ liệu đầu ra (đặc tả biểu đồ, ô Excel), không so ảnh |

## 4. Chia đợt

Mỗi đợt xong thì dừng lại chờ nghiệm thu. Mỗi commit gồm đủ mã, kiểm thử và tài liệu (cập nhật `HEAD2_THIET_KE.md`).

| Đợt | Commit | Việc | Điều kiện hoàn thành |
|---|---|---|---|
| 0 | F00 | Oracle TT05: `oracle/make-synth-tt05.cjs` (hạt giống cố định; có kỳ trước và sau Q3/2025, tỉnh cũ, tỉnh mới, bí danh, ô trống, quý thiếu, ước tính) và `oracle/tt05-probes.cjs` chạy `createEngine` của HEAD 1.0 trong `vm` trên ma trận tuyến × phạm vi × kỳ × chế độ xem. Thêm vào `run.cjs` và `oracle/README.md` | Probe cho cùng kết quả qua 2 lần chạy. Bao phủ mọi hàm được xuất ra của `createEngine` |
| 1 | F01 | `Tt05Meta` (115 chỉ tiêu, cột, `b6h`, quy tắc gộp, Viện) và `Tt05Workbook` (`parseWorkbook`) | `Tt05ImportParityTests` khớp 100%. Thử cài lỗi: đổi quy tắc `Q4` thành `SUM` thì kiểm thử phải báo đỏ |
| 1 | F02 | `Tt05Engine`: `resolveScope`, `scopeUnits`, `aggUnits`, `aggYear`, `estFor`, `selQuarters`, `provAgg`, `provPrev`, `arvBalance`, `computeKpis`, `subUnits`, `computeComparison` | `Tt05ParityTests` khớp 100% ở mọi lượt |
| 1 | F03 | `runChecks` (9 nhóm), bảng quy đổi và điểm cần xác minh, `getTreatmentTotals` | Khớp oracle. Ở cùng một kỳ, `getTreatmentTotals` cho cùng ba số với nguồn mà `Cascade.ComputeTt05` đang dùng |
| 2 | F04 | Lưu và nạp: nhiều tệp quý trong CSDL mã hóa (thêm, thay, gỡ có hỏi lại, bỏ qua tệp trùng theo dấu vân). Thẻ Nguồn dữ liệu không còn ở chế độ chỉ đọc. `Tt05Bridge` kiểm tra bộ đếm thế hệ phiên trước khi đưa vào bộ nhớ đệm hoặc trả kết quả, và chạy nền | `Tt05BridgeTests`: khóa phiên giữa lúc đang nạp thì không còn dữ liệu trong bộ nhớ. Nạp tệp không làm treo giao diện |
| 2 | F05 | Nối TT05 vào 95-95-95 (tab Ghép nối và thẻ ở Tình hình dịch), vào `Nd30Payload` (`tt05Loaded`, nguồn Bảng 4) | Khớp phần TT05 trong `linkage-probes.cjs` và `nd30-probes.cjs`. Kiểm tra tay: hai tệp xuất NĐ30 không còn câu "chưa có số liệu TT05" khi đã nạp |
| 3 | F06 | Mockup màn TT05 (tab Dashboard, tab Kiểm tra, đối chiếu) theo bộ khung giao diện 2.0, lưu ở `docs/ke-hoach/2.1.0/anh/` (thư mục `docs/concept/` mà §12 nhắc tới không có trong repo) | Chủ dự án duyệt (ghi ngày duyệt vào §12) |
| 3 | F07 | Tab Dashboard: bộ lọc (tỉnh mới/cũ, kỳ, khoảng kỳ, dịch vụ), KPI, so sánh theo tuyến, bản đồ tỉnh | Kiểm thử giao diện (Vitest). Đổi bộ lọc trên dữ liệu giả 34 tỉnh × 8 quý dưới 300 ms |
| 3 | F08 | Tab Kiểm tra, đối chiếu: bảng kiểm tra, bảng quy đổi, điểm xác minh, danh mục tự kiểm (theo CH-T3) | Khớp các dòng `runChecks` của oracle |
| 3 | F08b | (Chức năng mới, chỉ làm khi CH-T4 được duyệt) So số đang điều trị ARV ở Bảng 4 với số đang quản lý sau ghép, báo quý thiếu số (tỷ lệ để trống, không tính bằng 0) | Có đặc tả và mã KB-09. Có kiểm thử cho quý thiếu số và cho trường hợp tỷ lệ vượt 100% |
| 4 | F09 | Xuất Excel và PowerPoint của TT05 (không ghi đè tệp, trùng tên thì thêm " (2)"; ghi tệp tạm rồi đổi tên) | `export-probes` khớp từng ô Excel. PPTX mở được trong Office |
| 4 | F10 | Hướng dẫn (mục Thông tư 05), bỏ TT05 khỏi mục "Chưa có" của README, đổi phiên bản thành 2.1.0, viết ghi chú phát hành | CI xanh trên Windows, macOS và Ubuntu |

## 5. Ước tính

[Ước đoán] Có 11 commit. Phần lõi (F00–F03) nặng nhất vì cần chuyển khoảng 1.200 dòng JS. Phần giao diện phụ thuộc vào thời gian duyệt mockup. Phần so khớp trên tệp thật phụ thuộc vào máy chủ dự án, không rút ngắn được bằng tốc độ viết mã.

## 6. Câu hỏi cho chủ dự án

| Mã | Câu hỏi | Khuyến nghị | Cần trước |
|---|---|---|---|
| CH-T1 | Có tệp TT05 thật (ví dụ `BaoCaoBieuQuyI.2026.xlsx`) để so khớp tại máy chủ dự án không? Có tìm lại được `_original_TT05.html` và `tt05-data.js` của bộ KVPN không? | Có. Chỉ in số lượng và vị trí khác biệt | F03 nghiệm thu |
| CH-T2 | Đặt tên nhánh là gì? | `dev/head-2.1.0`, tạo từ `master` (2.0.3), dùng chung một PR như 2.0.3 | F00 |
| CH-T3 | Danh mục tự kiểm ở HEAD 1.0 chỉ giữ trong bộ nhớ. HEAD 2.0 giữ nguyên như vậy hay lưu theo kỳ trong CSDL? | Giữ nguyên như HEAD 1.0 (NT1). Lưu theo kỳ là cải tiến cho sau này | F08 |
| CH-T4 | Có làm F08b (so Bảng 4 với số sau ghép) ở 2.1.0 không? Đây là chức năng mới, không có trong HEAD 1.0 | Làm sau F08, có đặc tả riêng | F08b |
| CH-T5 | Dữ liệu TT05 là số tổng hợp, không có định danh. Vẫn lưu trong CSDL mã hóa như các nguồn khác chứ? | Có, để không phải mở thêm một đường lưu riêng | F04 |

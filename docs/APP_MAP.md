# Bản đồ mã nguồn HIV Surveillance Dashboard v9.17.1 (`src/app.js`)

Tài liệu kỹ thuật ánh xạ toàn bộ mã nguồn đã giải nén/format của `src/app.js` (4.675 dòng), đối chiếu với giao diện `src/shell/tinh.html`, `src/shell/vien.html`, cấu hình Electron `electron/main.tinh.js`, `electron/main.vien.js` và tài liệu nghiệp vụ chính thức `docs_HUONG_DAN_SU_DUNG_v9.17.1.html`.

> **Quy ước**: Mọi thông tin đều trích trực tiếp từ mã nguồn kèm bằng chứng dòng (`L...`). Các điểm suy đoán về build hoặc dữ liệu ngoài mã được đánh dấu rõ **(suy đoán)**. Các điểm khác biệt giữa mã nguồn và tài liệu hướng dẫn HTML được đánh dấu **LỆCH**.

---

## 0. Tổng quan kiến trúc & khác biệt giữa bản TỈNH và bản VIỆN

Toàn bộ `src/app.js` được bọc trong một IIFE duy nhất `(() => { "use strict"; ... })();` (`L1–L4675`), không sử dụng module bundler ngoài. Khi đóng gói, shell HTML (`src/shell/tinh.html` hoặc `src/shell/vien.html`) chứa các placeholder `<!--@css-->`, `<!--@payload:pl_xlsx-->`, `<!--@payload:pl_chart-->`, `<!--@payload:pl_maprows-->`, `<!--@payload:pl_geo-->`, `<!--@payload:pl_pptx-->`, `<!--@app-->` (`tinh.html:L1,L161`) và `app.js` chứa hai token build:
- `fi = "__VARIANT__"` (`L1491`), từ đó `ht = fi === "VIEN"` (`L1492`) phân nhánh giữa bản **TỈNH** và bản **VIỆN**.
- `pe = "__VERSION__"` (`L1493`), dùng hiển thị phiên bản trên slide PPTX (`L4247`) và chân trang HTML xuất (`L4494`). *(suy đoán: script build thay thế các placeholder trên để tạo `dashboard.html` hoàn chỉnh kèm các gói payload nén gzip+base64).*

### Khác biệt giữa bản TỈNH (`ht === false`) và bản VIỆN (`ht === true`)

| Khía cạnh | Bản TỈNH (`ht = false`) | Bản VIỆN (`ht = true`) | Bằng chứng mã |
|---|---|---|---|
| Biểu đồ so sánh chuẩn (`kvpnChart`) | So với **KVPN** (`#kvpnAlive` = 151.394, `#kvpnDead` = 47.977) | So với **Cả nước** (`#kvpnTotal` = 207.189, `#kvpnAlive` = 157.560; tử vong = `max(0, Total - Alive)`) | `L2748–L2755`, `tinh.html:L76–L78`, `vien.html:L76–L78` |
| Biểu đồ phân bố (`regionChart`) | Theo **Khu vực tỉnh cũ** (`t.R`); nếu `commune === X` gom vào `X` | Theo **Tỉnh/TP** (`t.P`), bỏ `X`, cắt tiền tố Tỉnh/TP (`Rt()`) | `L657–L666`, `L2564`, `L2576` |
| Biểu đồ `topHigh` & `topLow` | Top 5 **Xã/Phường** lũy tích cao nhất / thấp nhất (trong bộ lọc) | Cố định **Đông Nam Bộ** (TP.HCM, Đồng Nai, Tây Ninh) & **Tây Nam Bộ** (Cần Thơ, An Giang, Cà Mau, Đồng Tháp, Vĩnh Long) từ `bench = Kn(Le())` (bỏ qua bộ lọc địa bàn, giữ bộ lọc quần thể) | `L731–L758`, `L2768–L2771`, `L4462–L4471` |
| Biểu đồ `communeTrend` | Xu hướng ca mới tại **Top 5 Xã/Phường** lũy tích cao nhất (`t.nyC`) | Xu hướng ca mới tại **tất cả Tỉnh/TP** (tối đa 99, `t.nyP`) | `L760–L784` |
| Tab Báo cáo – Bảng 7 & 8 | Top 5 / 5 thấp nhất **Xã/Phường** | Top 5 / 5 thấp nhất **Tỉnh/TP** (lấy theo `t.P` sau lọc, không cố định Đông/Tây Nam Bộ) | `L961–L980` |
| Lưu file HTML xuất (`ba`) | `main.tinh.js` bật `sandbox: true`, không có IPC/preload → fallback tải qua `<a download>` (Blob URL) | `main.vien.js` tắt `sandbox`, có `preload.js` & IPC `dashboard-choose-save-path`, `dashboard-write-html` → lưu qua `window.dashboardAPI` | `L4581–L4600`, `main.tinh.js:L7`, `main.vien.js:L5–L28` |
| Tiêu đề xuất Excel / chân HTML | `"Bản TỈNH"` | `"Bản VIỆN"` | `L3081`, `L4096`, `L4494` |

---

## 1. Bản đồ theo vùng dòng (`src/app.js`, L1–L4675)

Các khối dưới đây chia liên tục toàn bộ `src/app.js` không bỏ sót dòng nào.

| Dải dòng | Tên khối chức năng | Mô tả |
|---|---|---|
| `L1–L37` | Tiện ích định dạng & chuẩn hóa chuỗi | Hằng `X = "Không xác định"`, escape HTML (`M`), định dạng số/phần trăm tiếng Việt (`w`, `R`, `ut`), so sánh chuỗi tiếng Việt (`rt`), làm sạch khoảng trắng ẩn/BOM (`H`), chuẩn hóa tên tỉnh bỏ dấu/tiền tố (`G`), chuẩn hóa khóa so khớp chỉ giữ `[a-z0-9]` (`at`). |
| `L38–L131` | Danh mục chuẩn & phân loại đối tượng, ngắt dòng nhãn | Các hằng nhóm tuổi (`Kt`, `Nt`), đường lây (`fn`), 16 nhóm đối tượng chuẩn (`vn`), bảng ánh xạ từ khóa đối tượng (`Ye`), hàm chuẩn hóa đối tượng (`Jn`/`xt`), thứ tự sắp xếp (`Zn`), bỏ tiền tố Tỉnh/TP (`Rt`) và hàm ngắt dòng nhãn biểu đồ (`te`). |
| `L132–L171` | Chuẩn hóa tên xã/phường & bộ tra cứu 3 mức (`Dt`) | Tách/chuẩn hóa dấu thanh tiếng Việt (`ne`), tạo 3 mức khóa tra cứu cho tên xã có/không tiền tố hành chính và không dấu (`ee`), lớp `Dt` lưu 3 `Map` có cơ chế đánh dấu trùng nhập nhằng (`Dt.AMB`) để tra khu vực và ghép ranh giới bản đồ. |
| `L172–L207` | Trạng thái điều trị, nguyên nhân tử vong & tiện ích khóa | Hàm kiểm tra kết nối ARV (`ie`), bảng 15 mã nguyên nhân tử vong HIV INFO (`yn`, `We`), hàm quy đổi mã/mô tả và rút gọn qua `zzDC` (`Je`), sắp xếp bảng đếm (`vt`) và tách khóa `Tỉnh\|Xã` (`pt`, `$a`). |
| `L208–L280` | Bảng màu, nội suy màu & thang chia bản đồ | Bảng màu chuẩn (`O`, `ct`, `Ze`, `kt`, `Cn`, `ae`), chuyển đổi RGB và nội suy tuyến tính (`xn`, `Qe`, `Et`), chọn chữ sáng/tối theo độ chói (`Wt`), chia thang 5 bậc đẹp cho bản đồ (`ti`) và định dạng tháng (`ka`, `ni`). |
| `L281–L342` | Treemap & tính bước chia trục | Thuật toán chia đệ quy tạo bố cục Treemap (`qt`), render Treemap HTML (`ei`), tính bước chia trục đẹp (`ii`, `$n`, `oe`, `re`) và tìm max mảng (`Ot`). |
| `L343–L544` | Trình vẽ biểu đồ SVG độc lập (`ai`) | Render toàn bộ các dạng biểu đồ (`treemap`, `hbar`, `pyramid`, `bar`, `combo`, `stack100`, `area100`, trục phụ `y2` chấm tròn, chú giải tự xuống dòng) thành chuỗi `<svg>` thuần; dùng cho xuất PPTX (`ua`) và được nhân bản vào runtime HTML xuất (`pa`). |
| `L545–L618` | Gom tổng cấu trúc dữ liệu & tạo spec biểu đồ nền | Hàm cộng đệ quy object/mảng (`si`), truy xuất an toàn (`_`, `ce`), gộp phân bố theo tập năm (`le`), tính KPI tổng quan (`kn`), định dạng nhãn `"n (%)"` (`wn`, `oi`) và 2 factory tạo spec biểu đồ 3 cột (`Jt`) và cột chồng 100% (`Zt`). |
| `L619–L897` | Sinh đặc tả cho 19 biểu đồ dịch tễ (`ri`) | Từ object tổng hợp `t` và ngữ cảnh `e`, sinh đầy đủ spec cho tất cả biểu đồ của tab Tình hình dịch: `kvpnChart`, `overviewChart`, `regionChart`, `periodCompare`, `trend`, `riskTrend`, `topHigh`, `topLow`, `communeTrend`, `sexNew`, `ageChart`, `routeChart`, `riskChart`, `riskTrend2`, `aliveAgeSex`, `aliveEthnicity`, `aliveRisk`, `deadAge`, `deadRisk`, `deadCause`. |
| `L898–L1008` | Sinh 12 bảng báo cáo dịch tễ (`ci`) & render bảng | Tạo 12 bảng dữ liệu phần I (Tình hình dịch) cho tab Báo cáo và xuất Excel (bao gồm dòng Dân số & tỷ lệ/100.000 ở bảng 1), kèm hàm định dạng ô (`li`) và render `<section>` HTML (`he`). |
| `L1009–L1338` | Định nghĩa mục chất lượng & render tab Chất lượng + bảng 13–19 | Danh sách 7 mục thiếu thông tin (`Qt`), 14 tên lỗi logic (`Tn`), hàm tô màu nhiệt (`hi`, `tn`, `W`, `Lt`), Top 10 nơi XNNM (`de`), Top 10 xã có cờ (`ge`), cascade XNNM & bộ lọc năm riêng (`Sn`, `di`, `gi`), render HTML toàn bộ tab Chất lượng (`ui`) và tạo 7 bảng báo cáo phần II (`pi`, mục 13–19). |
| `L1339–L1490` | Thành phần UI lọc: Multi-select (`Bt`) & thanh trượt kép (`ue`) | Tóm tắt bộ lọc (`mi`, `wa`), lớp dropdown chọn nhiều có ô tìm kiếm không dấu và checkbox "Tất cả" bán phần (`Bt`), và hàm dựng thanh trượt 2 đầu (`ue`) cho khoảng năm/khoảng tháng. |
| `L1491–L1552` | Trạng thái toàn cục & nhận diện tiêu đề cột | Hằng biến thể (`fi`, `ht`, `pe`), alias DOM (`C`), các biến state toàn cục (`j` đã lọc trùng, `dt` dữ liệu thô, `Xt` bản đồ cột, `vi`/`nn`/`Mn` audit trùng, `z`/`Nn` ngày chốt, `Dn` ngày xuất file, `qn`/`an` bảng mapping xã), và hàm so khớp tiêu đề cột (`xe`, `P`). |
| `L1553–L1608` | Parse ngày & phân loại tuổi, đối tượng, đường lây, trạng thái | Parse chuỗi `dd/mm/yyyy`, `dd-mm-yyyy` hoặc `Date` (`bt`), chia nhóm tuổi ca mới 5 nhóm (`Ci`) và tuổi còn sống/tử vong 6 nhóm (`be`), chuẩn hóa đối tượng thô (`Ce`, `$i`), phân loại 4 nhóm đường lây (`$e`), kiểm tra Còn sống (`wt`) / Tử vong (`ke`). |
| `L1609–L1665` | Nạp payload nén gzip (`on`, `rn`), mapping xã (`Te`), cấu hình Chart.js (`Me`) | Đọc thẻ `#pl_<name>` giải mã base64 + `DecompressionStream("gzip")` (`on`), tiêm thư viện vendor vào `<script>` (`rn`), nạp `maprows` vào `qn`/`an` (`Te`), nạp Chart.js + ChartDataLabels và thiết lập mặc định (`Me`). |
| `L1666–L1730` | Đọc file Excel/CSV bằng Web Worker (`ki`) | Xử lý BOM/encoding (UTF-8, UTF-16LE/BE) cho `.csv`, tạo Blob Web Worker ghép mã SheetJS từ `pl_xlsx` để đọc sheet `DATA` (hoặc sheet đầu) không treo UI; tự động fallback về main thread nếu Worker lỗi. |
| `L1731–L1785` | Thuật toán gộp trùng 3 bước (`wi`) | Khử trùng tuần tự qua 3 khóa (`Họ tên + Giới + Năm sinh + CCCD → CMND → Ngày XNKĐ`), chọn master có Ngày XNKĐ cũ nhất, điền ô trống từ hồ sơ mới nhất, ghi nhận danh sách dòng bị loại và nhật ký audit. |
| `L1786–L1918` | Ánh xạ cột HIV INFO (`Ti`) & chuẩn hóa từng bản ghi (`Ne`) | Tìm tên cột thực tế của 35 trường HIV INFO (`Ti`) và chuyển mỗi dòng raw thành đối tượng bản ghi chuẩn hóa gồm địa bàn, khu vực mapping, ngày/năm/tháng, tuổi, đối tượng, đường lây, trạng thái ARV, nguyên nhân tử vong, AIDS (`Ne`). |
| `L1919–L2054` | Bộ quy tắc kiểm tra thiếu thông tin, CCCD & 14 cờ lỗi logic | Các hàm predicate kiểm tra giá trị trống/không rõ (`lt`), truy cập cột gốc (`N`, `E`), định dạng CCCD 12 số + 63 mã tỉnh (`Ii`, `Hi`), mâu thuẫn đối tượng–đường lây (`Li`), PNMT/MSM sai giới (`Si`/`Mi`, `Fi`/`Ki`), năm sinh (`Pi`), ngày XNKĐ (`Ai`), HTCT–ARV (`Ei`, `De`), tổng hợp mảng 14 cờ (`Ri`) và phát hiện trùng CCCD khác người (`Oi`). |
| `L2055–L2109` | Luồng xử lý chính khi bấm "Phân tích dữ liệu" (`Bi`) | Điều phối toàn bộ pipeline: nạp `maprows` → đọc file qua Worker `ki` → nhận diện cột `Ti` → gộp trùng `wi` → dựng `dt` và `j` bằng `Ne` → tính `Oi` và 14 cờ `Ri` trên `dt` → đặt ngày chốt mặc định `z` → nạp Chart.js → khởi tạo bộ lọc `_i` → kích hoạt hiển thị tab hiện tại. |
| `L2110–L2323` | Bộ lọc chung, kỳ báo cáo, cache lọc & chuyển tab | Khai báo bộ lọc chung (`ln`), gồm 7 bộ lọc ban đầu và các bộ lọc nâng cao ở mục 3.7, cấu trúc state lọc `K` và kỳ báo cáo `A`, thu hẹp liên hoàn Tỉnh → Khu vực → Xã (`In`), khởi tạo/đặt lại bộ lọc (`_i`, `ji`), debounce 90ms + xóa cache (`Pt`), các hàm lọc cache trong `Q` (`At`, `dn`, `Le`, `Ae`, `Sa`), hiển thị chip tóm tắt (`Vi`), quản lý 4 tab (`Fe`, `It`). |
| `L2324–L2524` | Trình vẽ biểu đồ Chart.js (`Fn`, `zi`, `Yi`) | Lưu spec vào `Ke`, cập nhật tại chỗ hoặc khởi tạo instance `Chart` trong `zt` (`Fn`), chuyển spec nội bộ thành cấu hình Chart.js cho cột, cột ngang, tháp tuổi đối xứng âm/dương, cột/miền chồng 100%, combo 2 trục `y`/`y1` (`zi`) và cấu hình nhãn số liệu `ChartDataLabels` (`Yi`). |
| `L2525–L2773` | Động cơ tổng hợp số liệu dịch tễ (`Kn`), chất lượng (`Re`) & cache `mn` | Một vòng quét duy nhất trên tập đã lọc trùng tạo toàn bộ bảng đếm dịch tễ + XNNM (`Kn`), một vòng quét trên dữ liệu thô tạo toàn bộ chỉ số chất lượng (`Re`), tạo ngữ cảnh ngày/kỳ (`Ee`, `En`) và hàm trung tâm `mn()` tính & cache `{ A, Q, actx, bench }`. |
| `L2774–L2953` | Tooltip ⓘ, bảng dân số 2025 (`zzPOP`), `localStorage` & hằng mở rộng v9.17 | Các chuỗi giải thích `zzTip*`, `zzAll = Set([12, 13])`, tên hiển thị 15 cảnh báo (`zzNm`), bảng dân số 34 tỉnh/TP sau sáp nhập 2025 (`zzPOP`), đọc/lưu dân số nhập tay qua `localStorage["hiv_dashboard_pop_v1"]` (`zzPopSave`, `zzPopVal`, `zzPopShow`), bảng rút gọn nguyên nhân tử vong (`zzDC`), danh sách 27 cột xuất (`zzCols`) và các predicate bổ sung (`zzRt`, `zzArtDead`, `zzResDT`, `zzTbRisk`). |
| `L2954–L3128` | Xem & xuất danh sách hồ sơ từng mục chất lượng (`zzQ*`) | Xây danh sách mục có thể truy xuất hồ sơ (`zzQItems`), chuyển thành mảng 2 chiều giữ số dòng gốc (`zzAoa`), mở modal xem tối đa 500 dòng đầu (`zzQOpen`), gắn nút "☰ Xem danh sách" lên thẻ chất lượng (`zzQDecorate`) và xuất Excel nhiều sheet kèm sheet "Muc luc" (`zzQExport`). |
| `L3129–L3159` | Render tab Tình hình dịch (`Ui`) | Ghi các KPI tổng quan vào DOM (`total`, `alive`, `dead`, `ratio`, `artPct`, `ncomm`, `unmapped`, `duplicate`, `dupAudit`, `exportDate`), cập nhật thẻ dân số `zzPopShow()`, gọi `ri()` + `Fn()` vẽ toàn bộ biểu đồ, cập nhật tiêu đề động và gọi `St()` vẽ bản đồ. |
| `L3160–L3474` | Động cơ bản đồ địa giới (giải mã nhị phân, chiếu tọa độ, ghép xã, chỉ số) | Danh sách 11 chỉ số bản đồ (`On`), giải mã gói `pl_geo` định dạng JSON + varint/zigzag/delta (`Be`), kiểm tra TLVR < 1.000 (`Ji`), chẩn đoán muộn (`Zi`), tính giá trị chỉ số (`Qi`), phát hiện cảnh báo dịch tháng gần nhất ≥ TB36 + 2SD (`ta`), chiếu Mercator xấp xỉ + khung inset Côn Đảo mã `26732` (`Xe`), ghép hồ sơ vào đơn vị xã (`_e`, `je`, `Ve`) và tối ưu path tọa độ tương đối cho HTML xuất (`ea`). |
| `L3475–L3687` | Render SVG bản đồ dịch tễ & bản đồ chất lượng (`St`) | Vẽ trực tiếp SVG 1040×720 (`#mapSvg` hoặc `#qmapSvg`) gồm pattern gạch chéo ngoài bộ lọc, tô màu theo 3 chế độ (đếm 5 bậc, tỷ lệ %, cảnh báo dịch / tỷ lệ chất lượng), tooltip `<title>`, bảng Top 10 bên phải và chú giải. |
| `L3688–L3702` | Render tab Chất lượng dữ liệu (`aa`) | Gọi `ui()` đổ nội dung HTML, dựng lại biểu đồ cascade XNNM kèm bộ lọc năm riêng `gi()`, gắn nút xem danh sách `zzQDecorate()` và vẽ bản đồ chất lượng `St("quality")`. |
| `L3703–L4066` | Động cơ phát hiện & hiển thị tab Vấn đề (`_n`, `sa`, `ra`) | Danh mục 15 loại cảnh báo kèm trọng số, câu hỏi và nguồn đối chiếu (`_n`), khoanh vùng tự động (`Vn`) & kiểm tra nhiễu dữ liệu (`Gt`), tính ngưỡng Đỏ/Vàng cho 7 loại khả dụng từ HIV INFO (`sa`), bảng mô tả ngưỡng (`oa`) và render giao diện thẻ mở/thu gọn (`ra`). |
| `L4067–L4125` | Render tab Báo cáo (`ca`) & xuất Excel báo cáo (`la`) | Lưu 19 bảng báo cáo vào `Ht` (`ca`) và xuất thành workbook `Bao_cao_HIV_YYYYMMDD.xlsx` có sheet đầu `"Bo loc"` và mỗi bảng là một sheet đã chuẩn hóa tên tối đa 31 ký tự (`la`). |
| `L4126–L4182` | Tích hợp Biên bản hỗ trợ kỹ thuật V29 (`ha`) | Mở modal chứa `<iframe src="bien_ban_v29.html">`, gửi toàn bộ dữ liệu thô (`HIV_V28_IMPORT`) kèm phạm vi Tỉnh/Khu vực/Xã đang lọc qua `postMessage`; lần mở lại cùng phiên dữ liệu (`zzDataVer`) chỉ hiện lại modal và gửi `HIV_V28_SCOPE` để giữ bản nháp. |
| `L4183–L4362` | Xuất trình chiếu PowerPoint `.pptx` (`ga`, `ua`) | Raster hóa SVG (bản đồ và từng biểu đồ `ai()`) sang PNG nền trắng độ rộng 1800px (`ga`), sau đó dùng `PptxGenJS` tạo file `Trinh_chieu_HIV_YYYYMMDD.pptx` tỉ lệ 16:9 gồm slide bìa, slide 8 KPI, slide bản đồ và mỗi biểu đồ một slide (`ua`). |
| `L4363–L4611` | Xuất HTML độc lập / mã nhúng web (`pa`, `ma`, `fa`, `ya`, `xa`, `Un`, `ba`, `Ca`) | Chứa runtime JS minify (`pa`, L4364) và CSS (`ma`, L4365) cho widget HTML nhúng; gom dữ liệu thành các ô tổng hợp 5 chiều (`fa`, bỏ giá trị 0 qua `zn`), quét chặn rò rỉ họ tên/CCCD/CMND/BHYT (`ya`), nén gzip+base64 bằng `CompressionStream` (`xa`), ghép snippet (`Un`), tải file `.html` qua IPC hoặc Blob (`ba`) và sao chép clipboard (`Ca`). |
| `L4612–L4675` | Gắn sự kiện DOM, nạp `localStorage` thủ công & pre-warm nền | Đăng ký toàn bộ handler nút bấm, input ngày chốt, 3 ô nhập tay KVPN/Cả nước, 3 ô rà soát lưu `localStorage["hiv_dashboard_manual_*"]`, modal xuất HTML và dùng `requestIdleCallback` tải trước `Te()` và `Me()` lúc rảnh. |

---

## 2. Bảng định danh quan trọng (94 mục)

| Tên minify | Tên đề xuất (`camelCase`) | Dòng | Vai trò |
|---|---|---:|---|
| `X` | `UNKNOWN_LABEL` | `L3` | Hằng chuỗi `"Không xác định"` dùng cho địa bàn thiếu. |
| `M` | `escapeHtml` | `L4` | Escape 5 ký tự HTML (`& < > " '`) chống XSS khi nối chuỗi HTML/SVG. |
| `w` | `formatInt` | `L9` | Định dạng số nguyên theo chuẩn `vi-VN` (dấu chấm ngăn cách nghìn). |
| `R` | `formatOneDecimal` | `L10` | Định dạng số thập phân 1 chữ số dùng dấu phẩy `,`. |
| `ut` | `formatPercent` | `L11` | Tính và định dạng tỷ lệ phần trăm `(t/e)*100`, trả `"—"` nếu mẫu số = 0. |
| `rt` | `compareVi` | `L12` | Hàm so sánh chuỗi tiếng Việt có hỗ trợ sắp xếp số (`numeric: true`). |
| `H` | `cleanText` | `L13` | Xóa BOM/ZWSP (`\uFEFF`, `\u200B-\u200D`), đổi NBSP thành space và `trim()`. |
| `G` | `normalizeAdminName` | `L19` | Bỏ dấu, chuyển thường, cắt tiền tố `thanh pho / tp. / tinh` để đối chiếu tên tỉnh. |
| `at` | `normalizeKey` | `L30` | Bỏ dấu, chuyển thường, loại mọi ký tự ngoài `[a-z0-9]` dùng cho khóa gộp trùng & rule. |
| `Kt` | `NEW_CASE_AGE_GROUPS` | `L38` | 5 nhóm tuổi ca mới: `["<15", "15–19", "20–24", "25–49", "50+"]`. |
| `Nt` | `ALIVE_DEAD_AGE_GROUPS` | `L39` | 6 nhóm tuổi còn sống/tử vong: `["<18", "18–29", "30–44", "45–59", "60–74", "75+"]`. |
| `fn` | `TRANSMISSION_ROUTES` | `L40` | 4 nhóm đường lây chuẩn: Tình dục, Đường máu, Mẹ truyền sang con, Không rõ. |
| `vn` | `RISK_GROUPS` | `L41` | Danh sách 16 nhóm đối tượng chuẩn và thứ tự hiển thị. |
| `Ye` | `RISK_KEYWORD_RULES` | `L59` | Bảng 31 cặp `[từ khóa, nhóm đối tượng chuẩn]` xét theo thứ tự ưu tiên. |
| `Jn` | `normalizeRiskGroup` | `L92` | Quy đổi giá trị cột Đối tượng về 1 trong 16 nhóm chuẩn (`xt` là alias tại `L99`). |
| `Rt` | `stripProvincePrefix` | `L104` | Bỏ tiền tố `"Tỉnh / Thành phố / TP."` để rút gọn nhãn biểu đồ/bản đồ. |
| `te` | `wrapChartLabel` | `L106` | Ngắt nhãn trục X thành 1–3 dòng theo dấu `/` hoặc khoảng trắng. |
| `ne` | `normalizeToneOrder` | `L134` | Đưa dấu thanh tiếng Việt về cuối âm tiết rồi NFC để so khớp kiểu gõ cũ/mới (òa/oà). |
| `ee` | `buildCommuneKeys` | `L146` | Sinh 3 khóa tra cứu cho tên xã: có tiền tố+dấu, bỏ tiền tố+dấu, bỏ tiền tố+không dấu. |
| `Dt` | `CommuneLookupIndex` | `L151` | Lớp tra cứu tên xã 3 tầng theo tỉnh, đánh dấu trùng (`Dt.AMB`) để tránh ghép nhầm. |
| `ie` | `isLinkedToArt` | `L172` | Kiểm tra `Trạng thái điều trị hiện tại` bắt đầu bằng `"Đang điều trị"` hoặc `"Chuyển đi"`. |
| `yn` | `DEATH_CAUSE_CODES` | `L173` | Bảng ánh xạ mã số `0..14` sang tên đầy đủ Nguyên nhân tử vong HIV INFO. |
| `Je` | `normalizeDeathCause` | `L191` | Phân tách nhiều mã/mô tả nguyên nhân tử vong, ưu tiên `Mã 1–7`, rút gọn qua `zzDC`. |
| `pt` | `extractCommuneName` | `L200` | Lấy phần tên xã sau dấu `\|` trong `communeKey` (`Tỉnh\|Xã`). |
| `O` | `PALETTE` | `L208` | Bảng 12 màu chủ đạo dùng xuyên suốt biểu đồ SVG, Chart.js và HTML xuất. |
| `ti` | `buildCountLegendScale` | `L264` | Chia thang 5 bậc tròn số (1, 2, 5, 10, 20...) cho bản đồ dạng số ca. |
| `qt` | `layoutTreemap` | `L281` | Chia đệ quy hình chữ nhật Treemap theo hướng cạnh dài hơn. |
| `ei` | `renderTreemapHtml` | `L303` | Render Treemap bằng các `div.tmBox` định vị `%` trên tab Dashboard. |
| `ai` | `renderChartSvg` | `L343` | Dựng chuỗi SVG đầy đủ cho mọi loại biểu đồ (dùng cho xuất PPTX & bản nhúng). |
| `kn` | `computeOverviewKpis` | `L563` | Tính object KPI tổng quan (`total`, `alive`, `dead`, `ratio`, `ncomm`, `unmapped`, `dup`, `artPct`). |
| `Jt` | `makeStatusBarSpec` | `L588` | Factory tạo spec biểu đồ 3 cột (Lũy tích / Còn sống / Tử vong). |
| `Zt` | `makeStack100Spec` | `L601` | Factory tạo spec biểu đồ cột chồng 100% theo năm. |
| `ri` | `buildAllChartSpecs` | `L619` | Tạo toàn bộ 19 spec biểu đồ dịch tễ từ dữ liệu tổng hợp `A` và ngữ cảnh `En()`. |
| `ci` | `buildEpiReportTables` | `L898` | Tạo 12 bảng dữ liệu phần I (Tình hình dịch) cho tab Báo cáo và Excel. |
| `Qt` | `MISSING_FIELD_LABELS` | `L1009` | Danh sách 7 tiêu chí thiếu thông tin (mục A trong tab Chất lượng). |
| `Tn` | `LOGIC_FLAG_LABELS` | `L1018` | Danh sách 14 tên cờ lỗi logic (mục C trong tab Chất lượng). |
| `de` | `getTopRecentSites` | `L1057` | Lấy Top 10 nơi lấy máu XNNM (sắp theo năm giảm dần rồi số ca giảm dần). |
| `ge` | `getTopQualityCommunes` | `L1070` | Lấy Top 10 xã/phường có nhiều hồ sơ gắn cờ nhất (mục C1). |
| `Sn` | `buildRecentCascadeSpec` | `L1085` | Tạo spec biểu đồ 5 bước cascade XNNM (lọc được theo năm `casY`). |
| `ui` | `renderQualityHtml` | `L1135` | Tạo toàn bộ HTML cho tab Chất lượng dữ liệu (Gộp trùng, A, B, C, C1, D). |
| `pi` | `buildQualityReportTables` | `L1219` | Tạo 7 bảng phần II (mục 13–19) cho tab Báo cáo và xuất Excel. |
| `Bt` | `MultiSelectControl` | `L1350` | Lớp UI dropdown chọn nhiều (tìm kiếm không dấu, chọn tất cả, trạng thái indeterminate). |
| `ue` | `bindDualRangeSlider` | `L1457` | Khởi tạo và đồng bộ thanh trượt khoảng 2 đầu (khoảng năm, khoảng tháng). |
| `ht` | `isVienVariant` | `L1492` | Cờ boolean phân biệt bản VIỆN (`true`) với bản TỈNH (`false`). |
| `C` | `byId` | `L1494` | Alias ngắn của `document.getElementById(id)`. |
| `j` | `dedupedRecords` | `L1495` | Mảng bản ghi chuẩn hóa **sau gộp trùng 3 bước** (dùng cho dịch tễ, KPI, bản đồ). |
| `dt` | `rawRecords` | `L1496` | Mảng bản ghi chuẩn hóa **trước gộp trùng** (dùng cho chất lượng, cờ logic, biên bản). |
| `Xt` | `detectedColumns` | `L1497` | Object ánh xạ khóa trường nội bộ → tên cột thực tế trong file HIV INFO. |
| `nn` | `removedDupStepByRow` | `L1499` | `Map<rowNum, "CCCD"\|"CMND"\|"XNKĐ">` lưu các dòng thô đã bị loại khi gộp trùng. |
| `Mn` | `cccdConflictRows` | `L1500` | `Set<rowNum>` lưu các dòng thô trùng CCCD nhưng khác Họ tên/Giới/Năm sinh. |
| `Dn` | `fileExportDate` | `L1508` | Ngày sửa đổi cuối của file đầu vào (`file.lastModified`), dùng cho KPI & cờ logic 9. |
| `z` | `reportCutoffDate` | `L1509` | Ngày chốt báo cáo (mặc định = max `dxDate` của `j`, người dùng sửa được ở `#cutoffInput`). |
| `qn` | `regionByNameIndex` | `L1512` | Thực thể `Dt` tra khu vực tỉnh cũ theo tên Tỉnh + tên Xã từ `pl_maprows`. |
| `an` | `regionByCodeMap` | `L1513` | `Map<"provCode\|commCode", region>` tra khu vực dự phòng bằng mã hành chính. |
| `P` | `findMatchingColumn` | `L1545` | Tìm tên cột đầu tiên khớp danh sách tên ưu tiên sau khi chuẩn hóa (`xe`). |
| `bt` | `parseViDate` | `L1553` | Parse `Date`, `dd/mm/yyyy`, `dd-mm-yyyy` hoặc chuỗi ngày JS hợp lệ. |
| `Ci` | `getDxAgeGroup` | `L1562` | Tính nhóm tuổi tại năm XNKĐ theo 5 nhóm (`Kt`). |
| `be` | `getSixBandAgeGroup` | `L1567` | Tính nhóm tuổi theo 6 nhóm (`Nt`) cho người còn sống hoặc tử vong. |
| `Ce` | `simplifyRiskRaw` | `L1572` | Chuẩn hóa nhẹ chuỗi Đối tượng (PNMT, MSM) dùng riêng cho kiểm tra logic `Li`/`Fi`. |
| `$e` | `classifyRoute` | `L1586` | Quy đổi cột Đường lây về 1 trong 4 nhóm chuẩn (`Đường máu`, `Tình dục`, `MTCT`, `Không rõ`). |
| `wt` / `ke` | `isAliveStatus` / `isDeadStatus` | `L1605–L1606` | Regex kiểm tra trạng thái `Còn sống/Alive` và `Tử vong/Đã chết/Dead`. |
| `on` | `loadPayload` | `L1609` | Giải nén gzip + base64 thẻ `#pl_<name>` qua `DecompressionStream`, có cache Promise. |
| `rn` | `loadVendorScript` | `L1626` | Nạp và thực thi mã thư viện vendor (`xlsx`, `chart`, `pptx`) từ payload nén. |
| `Te` | `loadAdminMapping` | `L1635` | Giải nén `pl_maprows` nạp vào `qn` và `an` (chỉ chạy 1 lần). |
| `Me` | `loadChartJs` | `L1644` | Nạp `pl_chart`, đăng ký `ChartDataLabels` và cấu hình mặc định Chart.js. |
| `ki` | `readSpreadsheetInWorker` | `L1666` | Đọc file `.xlsx`/`.csv` trong Blob Web Worker bằng SheetJS (fallback main thread). |
| `wi` | `deduplicateRows` | `L1731` | Thực hiện gộp trùng 3 bước CCCD → CMND → XNKĐ, điền ô trống và trả `{ rows, srcs, audit }`. |
| `Ti` | `detectHivInfoColumns` | `L1786` | Nhận diện 35 trường cột HIV INFO theo thứ tự ưu tiên từ danh sách header. |
| `Ne` | `normalizeRecord` | `L1854` | Chuyển 1 dòng thô thành object bản ghi phân tích đầy đủ biến dẫn xuất. |
| `lt` | `isMissingValue` | `L1920` | Kiểm tra giá trị rỗng hoặc thuộc nhóm `"không rõ / chưa rõ / không xác định / na / n/a"`. |
| `N` / `E` | `getRawField` / `hasColumn` | `L1929, L1934` | Lấy giá trị gốc từ `record._raw` theo khóa trường (`N`) và kiểm tra file có cột đó (`E`). |
| `Li` | `isRiskRouteMismatch` | `L1943` | Kiểm tra cờ logic 2 (mâu thuẫn Đối tượng MSM / Con NN HIV / NCMT với Đường lây). |
| `Hi` | `isInvalidCccd` | `L1966` | Kiểm tra sai định dạng CCCD: 12 số, 63 mã tỉnh (`Ii`), giới tính số thứ 4, 2 số cuối năm sinh. |
| `Ri` | `evaluateLogicFlags` | `L1989` | Tính mảng boolean 14 cờ lỗi logic cho từng hồ sơ thô. |
| `De` | `isResidenceNeedReview` | `L2021` | Kiểm tra HTCT tỉnh hiện tại thuộc nhóm cần rà soát (bảng C1 & bản đồ chất lượng). |
| `Oi` | `findCccdConflicts` | `L2032` | Tìm tập dòng thô có cùng CCCD nhưng khác `Họ tên\|Giới\|Năm sinh`. |
| `Bi` | `analyzeSelectedFile` | `L2055` | Hàm điều phối chính khi người dùng bấm "2. Phân tích dữ liệu". |
| `K` / `A` / `Q` | `filterControls` / `periodState` / `filterCache` | `L2120–L2122` | State các bộ lọc chọn nhiều, khoảng năm/tháng báo cáo và cache kết quả lọc/tổng hợp. |
| `In` / `_i` | `cascadeGeoFilters` / `initFilters` | `L2132, L2153` | Thu hẹp liên hoàn Tỉnh→Khu vực→Xã và khởi tạo toàn bộ bộ lọc sau khi phân tích. |
| `Pt` | `invalidateAndRender` | `L2237` | Xóa cache `Q`, đánh dấu bẩn 4 tab (`Ct`), cập nhật chip và debounce 90ms vẽ lại tab hiện hành. |
| `At` / `dn` / `Le` | `getFilteredDeduped` / `getFilteredRaw` / `getNonGeoFiltered` | `L2255–L2257` | 3 hàm truy xuất mảng dữ liệu đã lọc (có cache trong `Q`). |
| `Fn` / `zi` / `Yi` | `renderChart` / `toChartJsConfig` / `buildDataLabelsConfig` | `L2326, L2348, L2481` | Bộ chuyển đổi spec và render/update biểu đồ bằng Chart.js + DataLabels. |
| `Kn` | `aggregateEpiData` | `L2532` | Tổng hợp toàn bộ số liệu dịch tễ & XNNM từ mảng bản ghi đã lọc trùng trong 1 lượt quét. |
| `Re` | `aggregateQualityData` | `L2630` | Tổng hợp toàn bộ số liệu chất lượng dữ liệu từ mảng bản ghi thô trong 1 lượt quét. |
| `mn` | `getAggregatedBundle` | `L2761` | Điểm gom trung tâm trả `{ A, Q, actx, bench }` có cache trong `Q.agg`. |
| `zzPOP` / `zzPopVal` | `DEFAULT_POPULATION_2025` / `getActivePopulation` | `L2801, L2864` | Bảng dân số TB 2025 của 34 tỉnh/TP và hàm tính dân số (ưu tiên giá trị nhập tay `zzPopOv`). |
| `zzQItems` / `zzQExport` | `buildQualityDrilldownItems` / `exportQualityListsXlsx` | `L2954, L3075` | Định nghĩa truy xuất danh sách từng thẻ chất lượng và xuất Excel nhiều sheet. |
| `Ui` | `renderDashboardTab` | `L3130` | Cập nhật KPI, vẽ 19 biểu đồ và bản đồ của tab Tình hình dịch. |
| `Be` / `Xe` / `Ve` | `loadGeoBinary` / `projectGeoUnits` / `createGeoMatcher` | `L3177, L3333, L3403` | Giải mã ranh giới nhị phân `pl_geo`, chiếu tọa độ SVG (gồm inset Côn Đảo) và ghép hồ sơ vào xã. |
| `Qi` / `ta` / `St` | `computeMapMetric` / `checkOutbreakAlert` / `renderMapSvg` | `L3253, L3283, L3475` | Tính 11 chỉ số bản đồ, kiểm tra cảnh báo dịch (TB36 + 2SD) và dựng SVG bản đồ dịch tễ/chất lượng. |
| `_n` / `sa` / `ra` | `ALERT_CATALOG` / `detectProblems` / `renderProblemTab` | `L3703, L3839, L4029` | Danh mục 15 cảnh báo, động cơ quét 7 loại vấn đề Đỏ/Vàng và render tab Vấn đề. |
| `la` / `ha` / `ua` | `exportReportXlsx` / `openMinutesModal` / `exportPptx` | `L4075, L4126, L4206` | Xuất Excel 19 bảng báo cáo, mở Biên bản V29 qua `iframe+postMessage`, xuất PowerPoint `.pptx`. |
| `fa` / `ya` / `Un` / `ba` | `buildEmbedPayload` / `scanForPii` / `generateEmbedHtml` / `saveEmbedHtmlFile` | `L4406, L4499, L4546, L4572` | Tạo gói tổng hợp 5 chiều, kiểm tra chặn rò rỉ PII, nén gzip tạo mã nhúng và lưu file `.html`. |
| `pa` / `ma` | `EMBED_RUNTIME_JS` / `EMBED_RUNTIME_CSS` | `L4363, L4365` | Mã JS rút gọn (nhân bản logic render/filter/SVG) và CSS nhúng trực tiếp vào file HTML xuất. |

---

## 3. Quy tắc nghiệp vụ trích từ mã (đối chiếu với hướng dẫn HTML)

### 3.1. Loại "Ca phụ", gộp trùng 3 bước (`wi`) và cờ trùng CCCD khác người (`Oi`)
0. **Loại dòng "Ca phụ" trước khi gộp trùng** (`Bi`, `Ti.caseType`, `HEADDateUtils.isSecondaryCaseValue`):
   - Nhận diện cột `Phân loại ca (Ca chính/phụ)` (cùng biến thể `Phân loại ca`, `Loại ca`). Nếu file không có cột này thì bỏ qua, không báo lỗi.
   - Ngay khi nạp, **trước khi chạy gộp trùng 3 bước**, mọi dòng có giá trị chuẩn hóa `at(val) === "caphu"` (không phân biệt hoa/thường, dấu thanh, khoảng trắng thừa) bị loại khỏi cả dữ liệu thô (`dt`) và dữ liệu đã lọc trùng (`j`).
   - Mọi KPI, biểu đồ, bảng báo cáo, cảnh báo PHCR, tab Chất lượng và dữ liệu đưa sang ghép nối HMED đều tính trên tập đã loại ca phụ.
   - Số ca phụ đã loại được hiển thị ở 2 chỗ: khung kiểm tra gộp trùng `#dupAudit` (cạnh `Dữ liệu thô / Đã lọc trùng`) và tab **CHẤT LƯỢNG DỮ LIỆU** (kèm Bảng 13).
   - Phục vụ kiểm thử hồi quy, harness e2e hỗ trợ cờ ẩn `--keep-secondary` (gán `window.__HEAD_KEEP_SECONDARY__ = true`, không hiển thị trên giao diện).

1. **Thứ tự 3 bước tuần tự** (`L1735–L1739`):
   - Bước 1 (`CCCD`): `at(Họ tên) | at(Giới) | at(Năm sinh) | at(CCCD)`
   - Bước 2 (`CMND`): `at(Họ tên) | at(Giới) | at(Năm sinh) | at(CMND)`
   - Bước 3 (`XNKĐ`): `at(Họ tên) | at(Giới) | at(Năm sinh) | bt(Ngày XNKĐ).toISOString().slice(0, 10)`
   - Nếu cột khóa của bước không tồn tại trong file → bỏ qua bước đó (`L1740`). Nếu bất kỳ 1 trong 4 thành phần khóa rỗng → bỏ qua dòng đó (`L1751`). Không dùng BHYT.
   - Sau mỗi bước, các dòng bị loại được lọc ra ngay (`L1782`) trước khi sang bước kế tiếp.
2. **Chọn bản ghi chính (master)** (`L1760–L1767`):
   - Sắp xếp nhóm trùng theo `dxDate` tăng dần: hồ sơ có `dxDate` hợp lệ đứng trước hồ sơ thiếu `dxDate`; nếu cả hai có `dxDate` chọn ngày **cũ nhất** (`b - T`); nếu cùng ngày hoặc cùng thiếu `dxDate`, chọn dòng xuất hiện sớm hơn trong file (`src` nhỏ hơn, `src = index + 2`).
3. **Cách điền ô trống** (`L1768–L1777`):
   - Tạo danh sách phụ `g` sắp xếp theo `dxDate` **giảm dần** (mới nhất đứng đầu, thiếu `dxDate` coi là `0`).
   - Duyệt toàn bộ danh sách cột `e`: nếu ô tương ứng của master rỗng sau `H()` (`!H(u.r[v])`), tìm bản ghi đầu tiên trong `g` có `H(b.z.r[v])` không rỗng để chép sang master.
4. **Trùng CCCD khác người** (`Oi`, `L2032–L2048`):
   - Chạy trên dữ liệu thô `dt`. Nhóm theo `J(cccd).replace(/\s+/g, "")` (không trống). Nếu nhóm ≥ 2 dòng và có > 1 giá trị khác nhau của `at(name)|at(sex)|at(birth)` thì gắn cờ toàn bộ `_src` trong nhóm vào `Mn` (không gộp).
5. **Lưu ý kỹ thuật**: Bước 3 dùng `.toISOString().slice(0, 10)` (`L1749`) trong khi `bt()` parse chuỗi `dd/mm/yyyy` theo giờ địa phương (`new Date(y, m-1, d)` tại `L1558`). Ở múi giờ UTC+7, ngày bị lùi 1 ngày khi sang UTC; nếu file trộn lẫn ô `Date` từ Excel (UTC) và ô chuỗi văn bản, cùng một ngày có thể tạo ra 2 khóa cách nhau 1 ngày.

### 3.2. Phân loại đối tượng, đường lây, tuổi, trạng thái, nguyên nhân tử vong
- **Đối tượng chuẩn (`Jn`, `L92–L98`)**: Trống → `"Không rõ"`; khớp chính xác (không phân biệt hoa/thường) 16 tên chuẩn trong `vn` (`L41–L58`) thì giữ nguyên; ngược lại duyệt tuần tự 31 từ khóa trong `Ye` (`L59–L91`, dùng `.includes()`); không khớp mục nào → `"Khác"`.
- **Đường lây (`$e`, `L1586–L1604`)**: Chuẩn hóa qua `at(e)` rồi xét thứ tự:
  1. Bắt đầu `ma1` hoặc chứa `layquaduongmau`, `tiemchichmatuy`, `truyenmau`, `tainannghenghiep` → `"Đường máu"`.
  2. Bắt đầu `ma2` hoặc chứa `layquaduongtinhduc`, `tinhducdonggioi`, `tinhduckhacgioi` → `"Tình dục"`.
  3. Bắt đầu `ma3` hoặc chứa `metruyensangcon` → `"Mẹ truyền sang con"`.
  4. Còn lại / trống → `"Không rõ"`.
- **Tuổi**:
  - Ca mới (`Ci`, `L1562–L1566`): `dxDate.getFullYear() - birthYear` → `<15`, `15–19`, `20–24`, `25–49`, `50+`; thiếu → `"Không rõ"`.
  - Còn sống (`Kn`, `L2562, L2609`): `be(birthYear, new Date(refYear, 11, 31))` với `refYear` = năm cuối của kỳ báo cáo (`L2734`), chia 6 nhóm `<18`, `18–29`, `30–44`, `45–59`, `60–74`, `75+`.
  - Tử vong (`Ne`, `L1893`): `be(birthYear, deathDate)`, cùng 6 nhóm.
- **Trạng thái & Điều trị**:
  - Còn sống (`wt`, `L1605`): `/^(còn sống|alive)$/i`.
  - Tử vong (`ke`, `L1606`): `/^(tử vong|đã chết|dead)$/i`.
  - Kết nối điều trị (`ie`, `L172`): `/^(đang điều trị|chuyển đi)/i` trên `Trạng thái điều trị hiện tại`.
- **Nguyên nhân tử vong (`Je`, `L191–L198`, `zzDC`, `L2912–L2920`)**: Tách nhiều giá trị bằng `; , |`, tra mã số `0..14` qua `yn` hoặc so khớp mô tả qua `We`, ưu tiên phần tử đầu tiên khớp `/^Mã [1-7]\b/` (không có thì lấy phần tử đầu; trống lấy `yn[0]`), cuối cùng rút gọn nhãn qua `zzDC` (vd `Mã 1 - Giai đoạn cuối của AIDS` → `AIDS`).

### 3.3. Danh sách đầy đủ cờ lỗi logic & chỉ số chất lượng dữ liệu

#### A. Thiếu thông tin & định dạng CCCD (`Re`, `L2676–L2679`, `Gi`, `L2705–L2716`)
Mẫu số chung: **hồ sơ thô còn sống** (`n.al`), riêng mục A.2 mẫu số là `cpres` (còn sống có CCCD).
1. **A.1 Thiếu cả CMND/CCCD** (`L2708`): `lt(cmnd) && lt(cccd)`.
2. **A.2 Sai định dạng CCCD** (`Hi`, `L1966–L1979`): loại khoảng trắng; sai nếu không khớp `/^\d{12}$/`, hoặc 3 số đầu không thuộc 63 mã tỉnh (`Ii`, `L1961–L1965`), hoặc số thứ 4 không khớp giới (Nam: `0`/`2`; Nữ: `1`/`3`), hoặc năm sinh 4 chữ số nhưng 2 số cuối khác vị trí `4..5`.
   - **LỆCH**: Mẫu số `cpres` (`L2679`) loại các giá trị thuộc `lt()` (như `"Không rõ"`, `"N/A"`), nhưng tử số `Hi()` (`L1968`) chỉ bỏ qua chuỗi rỗng `!e`. Nếu ô CCCD ghi `"Không rõ"`, bản ghi không vào mẫu số `cpres` nhưng vẫn cộng vào tử số `cin`, có thể làm tỷ lệ > 100%.
3. **A.3–A.7** (`L2709–L2713`): `lt()` trên lần lượt `communeCurrent`, `resCurrent`, `resPermanent`, `ethnicity`, `risk`.
4. **A.8 Thiếu/không có/không rõ hoặc không hợp lý đường lây** (`zzRt`, `L2846–L2848`): `$e(route) === "Không rõ" || Li(t)`.

#### B. Xét nghiệm nhiễm mới (XNNM) (`Kn`, `L2568–L2572, L2615–L2626`; `Re`, `L2684–L2692`)
1. **B.1 Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM** (`L2568–L2570`, `L1162–L1163`): Tính trên **dữ liệu đã lọc trùng**. Mẫu số `xn[0]`: `rapidRecent` khớp `/nhiễm mới|nhiễm lâu|recent|long/i`; tử số `xn[1]`: thuộc mẫu số và `zzTbRisk(o)` (`risk` khớp `/lao|nghi ngờ.*aids|triệu chứng.*aids/i`).
2. **B.2 Cascade XNNM** (`L2615–L2626`, `Sn`, `L1085–L1109`): Trên dữ liệu đã lọc trùng có `dxDate` (lọc theo năm XNKĐ): `[Mới phát hiện, Đồng ý XNNM (ze), Được làm XNNM (rapidRecent nhiễm mới/lâu), RTRI (+) (rapidRecent nhiễm mới/recent), RITA (+) (recent nhiễm mới/recent)]`.
3. **B.3 Top 10 nơi thực hiện XNNM ở BN Lao/nghi ngờ AIDS** (`Re`, `L2684–L2692`, `de`, `L1057–L1068`): Trên dữ liệu **thô còn sống**, `dxDate.getFullYear() >= 2017`, `risk` là Lao/nghi AIDS, `consentRecent` = Có (`ze`), có `bloodSite` khác rỗng/`"Không rõ"`.
   - **LỆCH**: Hướng dẫn mục 6.3 không nêu điều kiện `dxDate >= 2017` đang áp dụng tại `L2685`. Đồng thời hàm `de()` tại `L1060` dùng `e.split(" ")` để tách `site` và `year` từ khóa `bloodSite + " " + year` — nếu tên cơ sở lấy máu có dấu cách sẽ bị tách sai hoàn toàn.
4. **B.4 Số RTRI (+) thiếu kết luận nhiễm mới** (`L2571`, `L1175`): Trên **dữ liệu đã lọc trùng**. Mẫu số `xn[2]`: `rapidRecent` khớp `/nhiễm mới|recent/i`; tử số `xn[3]`: trong mẫu số và `J(recent) === ""`.

#### C. Danh sách 14 cờ lỗi logic (`Ri`, `L1989–L2020`, `Tn`, `L1018–L1033`)
Mẫu số thẻ mục 1–12 là **hồ sơ thô còn sống** (`n.al`), mục 13–14 là **toàn bộ hồ sơ thô** (`n.n`, tập chỉ số `zzAll = Set([12, 13])` tại `L2783`).

| # | Chỉ số mảng | Điều kiện chính xác trong `Ri(t)` | Bằng chứng | Ghi chú / LỆCH so với Hướng dẫn HTML |
|---:|:---:|---|---|---|
| 1 | `flags[0]` | `Di(t) && qi(t)`: `resCurrent` hoặc `resPermanent` khớp `/không (có )?thực tế/i` VÀ ít nhất 1 trong `cccd/cmnd/bhyt` không thuộc `lt()`. | `L1939–L1942`, `L1994` | **LỆCH nhỏ**: Điều kiện hiện thẻ `b[0]` (`L1178`) chỉ kiểm tra có cột `resCurrent \|\| resPermanent`, không kiểm tra có cột CCCD/CMND/BHYT hay không. |
| 2 | `flags[1]` | `Li(t)`: `Ce(risk) === "MSM"` mà `$e(route) !== "Tình dục"`; HOẶC `at(Ce(risk))` chứa `concuanguoinhiem` mà `$e(route) !== "Mẹ truyền sang con"`; HOẶC là `ncmt` / chứa `(nguoi)tiemchichmatuy` mà `$e(route) !== "Đường máu"`. | `L1943–L1954`, `L1995` | **LỆCH nhỏ**: Dùng `Ce()` (chỉ khớp đúng chuỗi `"Người có quan hệ tình dục đồng giới"`) và kiểm tra chuỗi hẹp hơn bảng từ khóa `Jn()` (`L59–L91`), nên một số biến thể MSM/NCMT được xếp nhóm ở biểu đồ có thể không kích hoạt cờ 2. |
| 3 | `flags[2]` | `!!(arvDate && dxDate && arvDate < dxDate)` | `L1996` | Khớp hướng dẫn. |
| 4 | `flags[3]` | `Ni(t) && lt(aidsDate)`: `aidsStatus` khớp `/aids/i` VÀ chuỗi gốc `aidsDate` thuộc `lt()`. | `L1938`, `L1997` | **LỆCH**: Không kiểm tra `E("aidsDate")` trong `Ri()`, nên nếu file có `aidsStatus` mà thiếu cột `aidsDate` thì `lt(undefined)` = `true` làm dính `anyLogic`. Ngoài ra chuỗi ngày rác không parse được vẫn qua vì kiểm tra `lt()` thay vì `!yt(aidsDate)`. |
| 5 | `flags[4]` | `!!(deathDate && dxDate && deathDate < dxDate)` | `L1998` | Khớp hướng dẫn. |
| 6 | `flags[5]` | `!!(deathDate && wt(status))` | `L1999` | Khớp hướng dẫn. |
| 7 | `flags[6]` | `Si(t) && !Mi(t)`: `risk` khớp `/pnmt\|phụ nữ mang thai\|giai đoạn chuyển dạ\|thời kỳ mang thai/i` VÀ `sex` không khớp `/nữ\|female/i`. | `L1936–L1937`, `L2000` | Khớp hướng dẫn. |
| 8 | `flags[7]` | `Fi(t) && !Ki(t)`: (`Ce(risk) === "MSM"` hoặc `at(risk) === "msm"` hoặc chứa `namquanhetinhducdonggioi`) VÀ `at(sex)` không thuộc `{"nam","male"}`. | `L1980–L1988`, `L2001` | **LỆCH nhỏ**: Tương tự cờ 2, `Fi()` hẹp hơn `Jn()` (không bắt mọi chuỗi chứa `"đồng giới"` hoặc `"msm"`). |
| 9 | `flags[8]` | `E("dx") && Ai(t)`: `!yt(dxDate) \|\| dxDate > Dn` (thiếu/sai định dạng **Ngày XN khẳng định** hoặc sau ngày xuất dữ liệu `Dn`). | `Ai`, `Ri`, `HEADDateUtils` | Chỉ xét cột **Ngày XN khẳng định**, KHÔNG xét *Ngày cập nhật* hay *Ngày xã yêu cầu cập nhật*. `Dn` lấy từ `file.lastModified` (thời điểm sửa đổi tệp HIV INFO trên máy; nếu không có thì dùng ngày hiện tại). Hàm đọc ngày `HEADDateUtils.parseViDate` chuẩn hóa theo `dd/mm/yyyy` (kể cả `d/m/yyyy`, `dd-mm-yyyy`, `yyyy-mm-dd`, có giờ, năm 2 chữ số, `Date`, serial Excel), trả `null` cho ngày không tồn tại (`31/02/2026`), không tự đoán `mm/dd` mà hiện cảnh báo định dạng ở tab Chất lượng (`inspectDateColumns`). |
| 10 | `flags[9]` | `Pi(t)`: `!Number.isFinite(birth) \|\| birth < 1900 \|\| birth > currentYear`. | `L1955–L1959`, `L2003` | **LỆCH**: Tương tự cờ 9, không kiểm tra `E("birth")` trong `Ri()`; thiếu cột Năm sinh sẽ làm mọi hồ sơ bị gắn `flags[9] = true`. |
| 11 | `flags[10]` | `E("artStatus") && Ei(t)`: `resCurrent` hoặc `resPermanent` (sau `at()`) chứa `dangdieutri` VÀ `!ie(artStatus)`. | `L2004`, `L2015–L2020` | Khớp hướng dẫn. |
| 12 | `flags[11]` | `E("artStatus") && E("status") && wt(status) && zzArtDead(t)` (`at(artStatus)` khớp `/^(tuvong\|dachet\|dead)/`). | `L2005`, `L2849–L2851` | Khớp hướng dẫn. |
| 13 | `flags[12]` | `E("status") && (E("resCurrent") \|\| E("resPermanent")) && ke(status) && zzResDT(t)` (`at(res*)` chứa `dangdieutri`). | `L2006`, `L2852–L2854` | Khớp hướng dẫn (mẫu số toàn bộ hồ sơ thô). |
| 14 | `flags[13]` | `E("status") && E("death") && (E("resCurrent") \|\| E("resPermanent")) && ke(status) && yt(deathDate) && Di(t)`. | `L2007–L2012` | Khớp hướng dẫn (mẫu số toàn bộ hồ sơ thô). |

#### D. Thời gian chuyển GSCB (`Ee`, `L2725–L2738`; `Re`, `L2664–L2671`)
- Mốc cuối `dlEnd`: ngày `dxDate` lớn nhất trong **toàn bộ `dt` (không qua bộ lọc chung)**; `dlStart` = lùi đúng 1 năm (`setFullYear(-1)`).
- Mẫu số `dln`: hồ sơ thô trong bộ lọc có `dxDate >= dlStart && dxDate <= dlEnd` (đóng cả 2 đầu mút).
- Phân nhóm `Math.round((transferSurveillanceDate - dxDate) / 86400000)`: `≤7`, `8–30`, `31–90`, `>90` ngày (lưu ý: giá trị âm vẫn rơi vào nhóm `≤7 ngày`).

### 3.4. Công thức Tử số / Mẫu số các KPI & Bản đồ

| Chỉ số | Tử số | Mẫu số | Bằng chứng & Ghi chú |
|---|---|---|---|
| **Lũy tích (`total`)** | Số hồ sơ trong `At()` (đã lọc trùng, theo Bộ lọc chung; không lọc theo kỳ báo cáo) | — | `L566`, `L2567` |
| **Còn sống (`alive`)** | Hồ sơ trong `At()` có `wt(status)` = `true` | — | `L567`, `L2566` |
| **Tử vong (`dead`)** | `total - alive` (gồm cả trạng thái khác/trống) | — | `L568`. Lưu ý: khác với biểu đồ `deadRisk`/`deadCause` và bản đồ `dead` chỉ đếm `ke(status)` (`L2614`, `L3261`), và khác với `trend`/`deadAge`/`periodCompare` đếm theo `deathDate` bất kể `status` (`L2593–L2604`). |
| **Tỷ số còn sống / tử vong (`ratio`)** | `alive / (total - alive)` (2 chữ số thập phân, `"–"` nếu tử vong = 0) | — | `L569` |
| **Tỷ lệ kết nối điều trị (`artPct`)** | Hồ sơ trong `At()` có `wt(status) && ie(artStatus)` | `alive` | `L579–L580`, `L2606` |
| **Tỷ lệ nhiễm HIV/100.000 dân** | `alive × 100.000` | Dân số tổ hợp tỉnh đang chọn (`zzPopVal()` từ `zzPopOv` hoặc tổng `zzPOP[G(prov)]`) | `L2864–L2875`, `L2902`, `L924` |
| **Số xã/phường (`ncomm`)** | Số khóa `communeKey` có `pt(k) !== X` và `count > 0` | — | `L570` |
| **Chưa xác định địa bàn (`unmapped`)** | Hồ sơ trong `At()` có `commune === X \|\| region === "Chưa mapping"` | — | `L571`, `L2567`. **LỆCH ở Bảng 1 Tab Báo cáo/Excel (`L913–L917`)**: chỉ đếm `pt(k) === X`, bỏ sót các ca có tên xã nhưng `region === "Chưa mapping"`. |
| **Số bản ghi trùng đã gộp (`dup.t`)** | Số hồ sơ trong `dn()` (dữ liệu thô sau lọc) nằm trong `nn` | — | `L572–L577`, `L2656–L2657`, `L2766` |
| **Bản đồ `vlSuppressed`** | `Ji(vl)`: chứa `không phát hiện / âm tính / undetect` hoặc số đầu tiên `< 1000` (sau khi bỏ dấu `.`, đổi `,` → `.`) | — | `L3233–L3244`, `L3270–L3271` |
| **Bản đồ `late12`** | Ca mới 12 tháng `(latest - 1 năm, latest]` có `0 ≤ (aidsDate - dxDate) ≤ 90 ngày` HOẶC (nếu không có `aidsDate`) `aidsStatus` khớp `/aids\|muộn\|muon/i` | — | `L3245–L3252`, `L3278–L3279` |
| **Bản đồ Cảnh báo dịch (`ta`, `HEADAlerts`)** | Áp dụng tiêu chí **`PHCR_XA`** (dự thảo HD PHCR 01/12/2026, chưa ban hành) thay cho TB36 + 2SD cũ: Đỏ khi `X > μ + 2σ` và `X − μ ≥ minExcess` (mặc định 3, đủ 48 tháng nền); Vàng khi chỉ đạt tiêu chí bổ sung tháng `T` (`≥ minMonthly` theo tỉnh). Bảng xuất bản đồ (Excel) gồm 12 cột: `Tỉnh, Xã, A, B, C, μ, σ, Ngưỡng, X, X−μ, Ca tháng T, Tiêu chí đạt`. | — | `HEADAlerts` (`@phcr-engine`), `ta()`, `St()`, `chartExcelRememberMap()` |
| **Bản đồ chất lượng (`St("quality")`)** | Hồ sơ thô trong `dn()` có `dxDate <= q`, `wt(status)`, và không có `deathDate <= q` bị mắc chỉ số chọn (`missId`, `missRoute`, `resReview`, `flag`). | Tổng hồ sơ thô còn sống tại ngày chốt `q` của xã | `L3523–L3559`. **LỆCH**: `missId` đòi `E("cccd") && E("cmnd")` (`L3536`), chặt hơn A.1 (`E("cmnd") \|\| E("cccd")`, `L2708`). Ngoài ra dòng phụ đề SVG (`L3587`) vẫn in tháng của `p` thay vì ngày chốt `q`. |

### 3.5. Ngưỡng cảnh báo Đỏ / Vàng — Tab Vấn đề (`HEADAlerts`, `_n`, `sa`, `ra`)
Danh mục `_n` định nghĩa **14 loại cảnh báo** với trọng số cố định (60 → 15), đồng bộ với `src/tiers/tiers.json`. Đã thay `XA_TANG` bằng **`PHCR_XA`** (trọng số 50, theo dự thảo HD PHCR 01/12/2026 – chưa ban hành) và bỏ đề xuất `THANG_BAT_THUONG` (Cục bỏ đánh giá riêng theo tháng/quý). Trong `sa()`, **7 loại** được tính từ dữ liệu HIV INFO (7 loại còn lại cần dữ liệu HTS/OPC, giữ trạng thái `NOT_IMPLEMENTED`: `XA_CUM_NM` [55], `CO_CAU` [40], `CD_MUON` [35], `MAT_DAU_DT` [30], `TLVR_QUA_HAN` [30], `TRE_NHAP` [25], `THIEU_TT` [20]). Ngưỡng 6 loại ngoài `PHCR_XA` đọc từ `getTierThreshold(code)` với trạng thái `ADOPTED` (08/12/2026) cho cả 4 tuyến; thứ tự sắp xếp: **Đỏ trước Vàng → trọng số giảm dần → tên nhóm A–Z**.

- **Động cơ thuần `window.HEADAlerts`** (`/* @phcr-engine:start */ ... /* @phcr-engine:end */`): tính 4 cửa sổ 12 tháng dương lịch trọn vẹn `A = [T−47…T−36]`, `B = [T−35…T−24]`, `C = [T−23…T−12]`, `X = [T−11…T]`; tháng `T` mặc định là tháng của ngày chốt nếu là cuối tháng, ngược lại là tháng trọn vẹn gần nhất trước đó; SD mẫu (`n − 1`, mặc định) hoặc SD tổng thể (`n`); kiểm tra đủ 48 tháng nền; tiêu chí chính (Đỏ) + tiêu chí bổ sung `minMonthly` theo tỉnh (Vàng); định dạng lời nhắn chuẩn không định danh; tổng hợp bảng theo tỉnh cho tuyến `VIEN`/`TW`. Tham số PHCR lưu qua IPC `getPreference/setPreference("phcrParams")` (chỉ lưu tham số, không dùng `localStorage`).

| Mã nội bộ | Trọng số | Cách tính trong `sa()` | Ngưỡng Vàng (mốc TINH; chi tiết 4 tuyến xem `docs/TIERS.md`) | Ngưỡng Đỏ (mốc TINH) |
|---|---:|---|---|---|
| `XU_HUONG_TONG` | 60 | Trên `Ae()` (ca mới trong kỳ báo cáo), cần ≥ 2 năm; `g = (n_năm_cuối - n_năm_trước) / n_năm_trước × 100` | `\|g\| ≥ 10%` | `\|g\| ≥ 20%` |
| `PHCR_XA` | 50 | Trên `At()` theo `communeKey` (mọi tuyến) qua `HEADAlerts.evaluatePhcrAll()`; 4 cửa sổ A/B/C/X theo tháng `T`; SD mẫu (`n−1`) hoặc tổng thể (`n`); tuyến VIEN/TW thêm bảng tóm tắt theo tỉnh | Ca tháng `T` ≥ `minMonthly` theo tỉnh (nếu nhập; vẫn áp dụng khi thiếu nền 48 tháng) | `X > μ + 2σ` và `X − μ ≥ minExcess` (mặc định 3 ca; yêu cầu đủ 48 tháng nền) |
| `CHUA_ARV` | 40 | Yêu cầu `E("arv")`. `m` = ca mới trong `[a-1y, a]` (`At()`); `x` = ca trong `m` thiếu `arvDate` hoặc `arvDate < dxDate` hoặc `arvDate - dxDate > 30 ngày`. Điều kiện `m.length ≥ 20` | `x/m ≥ 20%` | `x/m ≥ 50%` |
| `TV_SOM` | 35 | Trên `At()`, ca có `dxDate` trong `[a-2y, a]` và `0 ≤ (deathDate - dxDate) ≤ 365 ngày` | `≥ 10` người | `≥ 50` người |
| `XA_HTCT` | 20 | Trên `dn()` còn sống (`i`), mỗi `communeKey` có `n ≥ 20`: đếm `b` có `resCurrent` khớp `/không (có )?thực tế\|mất dấu\|chưa xác định\|không xác định/i` | `b/n ≥ 30%` | `b/n ≥ 60%` |
| `LOI_LOGIC` | 20 | Trên `dn()` còn sống (`i`): `o` = số hồ sơ có `anyLogic === true` | `o ≥ 1` | `o / i.length ≥ 10%` |
| `TRUNG` | 15 | Tổng `mn().Q.dup` (3 bước gộp trùng trên `dn()`) | `≥ 1` bản ghi | `≥ 100` bản ghi |

- **LỆCH / Bất nhất đáng chú ý ở Tab Vấn đề**:
  1. `XA_HTCT` (`L3945`) khớp cả `"mất dấu"` nhưng KHÔNG tính ô trống / `"chưa rõ"` / `"không rõ"`, ngược lại với `De()` dùng ở bảng C1 & bản đồ chất lượng (`L2021–L2031`).
  2. Trong `Gt()` ("Kiểm tra trước khi kết luận", `L3835`), kiểm tra XNNM dùng `/có|duong|dương|positive/i.test(J(N(r, "recentDone")))`. Do `Ti()` (`L1838`) ưu tiên cột `"Kết quả XN bằng sinh phẩm nhanh"` (thường chứa `"Nhiễm mới"` / `"Nhiễm lâu"`), regex này sẽ không khớp và báo `0/a` dù hồ sơ đã làm XNNM.
  3. Biên 12 tháng của `CHUA_ARV` (`L3923`, `>= f && <= a`, đóng 2 đầu) hơi khác `XA_TANG` (`L3871`, `> c && <= a`, mở đầu trái) và bản đồ `start12` (`L3510`, `date + 1`).

### 3.6. Chênh lệch trong runtime HTML xuất (`pa`, `L4364`)
- **LỆCH nội bộ**: Hàm `On()` (tương đương `pi()`) bên trong chuỗi `pa` vẫn giữ mẫu bảng 15 cũ (`"15. Xét nghiệm nhiễm mới – Lao/nghi ngờ AIDS (chẩn đoán từ 2017)"` dùng `t.tb`/`t.tbc`) thay vì mẫu v9.17.1 mới; hàm `Rn()` (tương đương `ci()`) thiếu 2 dòng Dân số/Tỷ lệ 100.000 ở bảng 1. Tuy nhiên trong thực tế, runtime HTML xuất chỉ hiển thị KPI + Bản đồ + Biểu đồ + tab Chất lượng (`bn()` đã cập nhật B.1/B.4) và không gọi `On()`/`Rn()`.

---

### 3.7. Bộ lọc nâng cao (giai đoạn 3A)

| Bộ lọc | Khóa trong `K` / `--filters` | Selector DOM | Điều kiện hiển thị | Giá trị và quy tắc |
|---|---|---|---|---|
| Đường lây | `route` | `#f_route` | Có cột Đường lây hoặc Đường lây 2 (`E("route")`) | Bốn nhóm của `$e`: Tình dục, Đường máu, Mẹ truyền sang con, Không rõ. |
| Dân tộc | `ethnicity` | `#f_ethnicity` | Có cột Dân tộc (`E("ethnicity")`) | Kinh, Dân tộc thiểu số (đồng bộ bật/tắt toàn bộ các dân tộc thiểu số cụ thể qua `groupOption`), từng dân tộc có trong dữ liệu và Không rõ khi thiếu. |
| Tình trạng sống | `lifeStatus` | `#f_lifeStatus` | Có cột Trạng thái người nhiễm, Trạng thái 2 hoặc Ngày tử vong (`E("status") \|\| E("death")`) | Còn sống / Tử vong. Khi bộ lọc đang bật hoặc ngày chốt `#cutoffInput` khác mặc định `Nn`, `reportLifeCutoff()` tạo mốc `z + 1 ngày`; `aliveAtReportCutoff()` / `deadAtReportCutoff()` áp dụng nhất quán ở `Hn`, `Kn`, `Qi` và `fa`. Khi không lọc tại ngày mặc định, dùng quy tắc `wt`/`ke` gốc để khớp baseline 100%. |
| Tình trạng ARV | `artStatus` | `#f_artStatus` | Có cột Trạng thái điều trị hiện tại hoặc Trạng thái điều trị (`E("artStatus")`) | Giá trị thực trong HIV INFO; ô trống gom vào Không rõ. |
| AIDS | `aids` | `#f_aids` | Có cột Tình trạng/Trạng thái AIDS, AIDS hoặc Ngày chẩn đoán AIDS (`E("aidsStatus") \|\| E("aidsDate")`) | Có AIDS / Không ghi nhận AIDS (`aidsFilterValue`: xét phủ định trước, sau đó xét ngày chẩn đoán AIDS hoặc trạng thái có chứa `aids`/`có`). |
| Cơ sở xét nghiệm khẳng định / nơi phát hiện | `diagnosisFacility` | `#f_diagnosisFacility` | Có cột cơ sở khẳng định hoặc nơi phát hiện (`E("diagnosisFacility") \|\| E("detectionSite")`) | Danh sách luôn bật ô tìm kiếm (`search: true`). Ưu tiên cơ sở khẳng định, lấy nơi phát hiện khi thiếu; thiếu cả hai gom vào Không rõ. |
| Cơ sở điều trị hiện tại | `treatmentFacility` | `#f_treatmentFacility` | Có cột Cơ sở điều trị hiện tại/Cơ sở điều trị/Nơi điều trị hiện tại (`E("treatmentFacility")`) | Danh sách luôn bật ô tìm kiếm (`search: true`). Ô trống hoặc không rõ gom vào Không rõ. |
| Nhóm ghép HMED | `hmedGroup` | `#f_hmedGroup` | Có dữ liệu HMED và kết quả ghép hiện hành (`HEADData.hmed && HEADData.link && HEADData.combined`) | Có ở cả hai / Chỉ HIV INFO – không có thông tin điều trị / Khớp nhiều. Hồ sơ Chỉ HMED nằm ngoài tập dịch tễ HIV INFO (có ghi chú ở `#advancedLinkNote`). |
| Trạng thái điều trị HMED | `hmedStatus` | `#f_hmedStatus` | Có dữ liệu HMED và kết quả ghép hiện hành | Sáu trạng thái từ `HEADLink.STATES` theo ngày chốt phiên ghép và mục Không có trạng thái HMED. |

#### Các vị trí đã sửa trong `src/app.js`
- `L1339–L1480` (`mi`, `Bt`): hỗ trợ `searchAlways`, `groupOption` (đồng bộ nhóm `Dân tộc thiểu số` với các dân tộc thiểu số thành phần và rút gọn nhãn/chip), `data-i` theo chỉ số gốc tránh $O(K^2)$.
- `L1811–L1950` (`Ti`, `Ne`): nhận diện thêm cột `diagnosisFacility`, `detectionSite`, `treatmentFacility`, chuẩn hóa `filterEthnicity`, `diagnosisFacility`, `treatmentFacility`, `aids`.
- `L2147–L2266` (`aidsFilterValue`, `reportLifeCutoff`, `aliveAtReportCutoff`, `deadAtReportCutoff`, `advancedFilterDefinitions`, `initializeAdvancedFilters`, `refreshLinkedFilters`): khai báo 9 bộ lọc nâng cao, thu gọn trong `<details id="advancedFilters" class="fAdv">` kèm bộ đếm `#advancedFilterCount`, nghe `head:data-changed` để bật/tắt và ánh xạ nhóm/trạng thái HMED theo `_src` (kế thừa về các dòng trùng đã gộp).
- `L2268–L2471` (`ln`, `_i`, `ji`, `Pt`, `Hn`, `At`, `dn`, `Le`, `un`, `Vi`): nối 9 bộ lọc vào đường lọc/cache chung (`Hn` → `At`/`dn`/`Le`), chip tóm tắt `#fSummary`, nút Bỏ lọc `#reset` (`ji`) và `HEADBridge.getFilterState()` / `filterHivRecords()` (`L5230–L5244`).
- `L2703–L2798` (`Kn`), `L3425–L3450` (`Qi`), `L4591–L4682` (`fa`), `L4302–L4365` (`ha`), `L5136–L5170` (`chartExcelExport`): đồng bộ `aliveAtReportCutoff`/`deadAtReportCutoff` cho KPI/biểu đồ/bản đồ/HTML xuất; Biên bản V29 (`ha`) nhận tập thô sau lọc `dn()` khi có bộ lọc phi-địa bàn đang bật (theo chữ ký `_filterSig`); xuất biểu đồ Excel bỏ qua các bộ lọc đang ẩn.

Các lựa chọn trong cùng một bộ lọc kết hợp bằng **hoặc**, các bộ lọc khác nhau kết hợp bằng **và**. Báo cáo, Excel, Excel biểu đồ, danh sách chất lượng, PowerPoint, HTML nhúng, Biên bản và bản đồ đều đi qua tập dữ liệu đã lọc.

## 4. Điểm nóng hiệu năng & rủi ro kỹ thuật

### 4.1. Phân chia Web Worker vs Main Thread
- **Chạy trong Web Worker**: Duy nhất hàm `ki()` (`L1666–L1730`) chạy `XLSX.read` + `XLSX.utils.sheet_to_json` trong một Blob Worker tạm (kết thúc ngay sau khi trả mảng dòng JSON thô về main thread). Nếu môi trường chặn Worker (CSP/sandbox), hàm tự động fallback về main thread.
- **Chạy hoàn toàn trên Main Thread**: Toàn bộ các bước còn lại — gộp trùng `wi()`, chuẩn hóa `Ne()`, phát hiện trùng CCCD `Oi()`, tính 14 cờ `Ri()`, lọc `At()`/`dn()`, tổng hợp `Kn()`/`Re()`, dựng SVG bản đồ `St()`, vẽ 19 biểu đồ Chart.js `Fn()`, xuất Excel `la()`/`zzQExport()`, raster hóa 20 SVG sang PNG cho PPTX `ua()`, gom ô 5 chiều + quét PII + nén gzip cho HTML `fa()`/`ya()`/`xa()`. Mã chỉ chèn vài `await Ln()` (`setTimeout(0)`) trong `Bi()` để trình duyệt kịp vẽ lại dòng trạng thái.

### 4.2. Các điểm nóng hiệu năng (vòng lặp lồng nhau & tái render)
1. **Đổi bộ lọc render lại toàn bộ tab đang mở (`Pt`, `L2237–L2241`)**: Mỗi thay đổi bộ lọc xóa sạch toàn bộ cache `Q = {}` và đánh dấu bẩn 4 tab (`Ct`). Sau debounce 90ms, nếu đang ở tab `dash`, `Ui()` chạy lại toàn bộ `Kn` + `Re` + `Le` (bản VIỆN), cập nhật tất cả **19 biểu đồ Chart.js + Treemap** và gọi `St()` **xóa trắng DOM SVG (`replaceChildren()`) rồi dựng lại toàn bộ hàng trăm/hàng nghìn `<path>` xã/phường** (dù đường biên `Xe()` có cache theo danh sách mã tỉnh, các node SVG vẫn bị tạo mới hoàn toàn).
2. **Gộp trùng `wi()` (`L1773–L1777`)**: Với mỗi nhóm trùng, duyệt toàn bộ danh sách cột `e` (35–80+ cột) và chạy `g.find(...)` trên mỗi ô trống; ngoài ra chạy `i.forEach` 3 lượt và `i.filter` 3 lượt trên toàn bộ bản ghi.
3. **`Bt.draw()` có độ phức tạp $O(K^2)$ (`L1446–L1447`)**: Trong vòng lặp `for (const r of e)` khi vẽ danh sách checkbox (đặc biệt bộ lọc Xã/Phường ở bản VIỆN có thể lên tới 3.321 xã!), mã gọi `this.opts.indexOf(r)` cho từng phần tử — mỗi lần gõ 1 ký tự vào ô tìm kiếm Xã/Phường lại duyệt mảng $O(K^2)$ và gán lại toàn bộ `innerHTML`.
4. **Xuất HTML nhúng `fa()` + `ya()` (`L4441–L4535`)**:
   - `fa()` chia dữ liệu thành hàng nghìn ô 5 chiều (`Xã × Cư trú × Giới × Tuổi × Đối tượng`) rồi gọi cả `Kn()` và `Re()` cho **từng ô** (`L4442–L4443`), tạo rất nhiều object tạm trước khi cắt tỉa bằng `zn()`.
   - `ya()` đệ quy tách từ toàn bộ payload JSON vào `Set` rồi quét toàn bộ `dt` hai lượt (`L4517`, `L4527`), với file lớn (>50.000 dòng) có thể gây khựng rõ rệt trên main thread.
5. **Bản đồ `_e()` và `St()` (`L3388`, `L3502`)**: `_e()` gọi `j.find(...)` trong vòng lặp tỉnh; `St()` duyệt toàn bộ `j` thêm một lượt khi có lọc khu vực/xã (`L3502`), và với `Qi()` chạy `nt(e, ...)` trên từng xã (tổng $O(N)$ nhưng ở `arvPct` duyệt mảng `e` 2 lần).
6. **Xuất PPTX `ua()` (`L4333–L4350`)**: Tuần tự `await ga(m)` (tạo `Image`, decode SVG, vẽ Canvas 1800px, xuất base64 PNG) cho bản đồ và từng biểu đồ (~20 ảnh), ngốn nhiều RAM và thời gian trên main thread.
7. **Xem danh sách chất lượng (`zzQItems`, `L2954–L3014`)**: Mỗi lần bấm "☰ Xem danh sách" hoặc xuất Excel chất lượng, các closure lại chạy `.filter()` trên toàn bộ `dn()` / `At()` thay vì tái sử dụng cờ đã gắn hoặc chỉ mục.

### 4.3. Rủi ro kỹ thuật & bảo trì
- **Trùng lặp mã nghiêm trọng ở `pa` (`L4364`)**: Chuỗi `pa` (~45 KB JS minify trên 1 dòng) là bản sao thủ công của các hàm `L3–L1490`. Mọi sửa đổi quy tắc nghiệp vụ ở `app.js` đều rất dễ bị quên đồng bộ vào `pa` (thực tế đã xảy ra với `On()`/`Rn()` trong `pa`).
- **Tách chuỗi lỗi trong `de()` (`L1060`)**: `bloodSite + " " + year` bị tách bằng `split(" ")` thay vì dùng dấu phân cách an toàn như `|` hoặc `lastIndexOf(" ")`.
- **Cờ 9 & 10 làm ô nhiễm `anyLogic` khi thiếu cột** (`L1993–L2013`): Thiếu guard `E("dx")` / `E("birth")` bên trong `Ri()`.
- **Biến dẫn xuất chết**: `recentStage` (`L1905`) và `artTime` (`L1868`) được tính cho mọi bản ghi (cả `dt` lẫn `j`) nhưng không được sử dụng ở đâu.
- **Rò rỉ bộ nhớ nhẹ khi mở biên bản (`ha`, `L4155–L4179`)**: Mỗi khi đổi file dữ liệu mới, tạo `rows` 2 chiều toàn bộ `dt` và gửi qua `postMessage` (`"*"`) sang iframe `bien_ban_v29.html`; dữ liệu thô bị nhân bản thêm 1 lần trong bộ nhớ.

---

## 5. Gợi ý tách module (ES Modules)

Vì `app.js` hiện gói tất cả trong 1 IIFE và bản build cuối cần chạy ngoại tuyến (`file://` trong Electron không mở ES module trực tiếp trừ khi bundle lại thành 1 script bằng esbuild/Rollup *(suy đoán)*), nên tổ chức mã nguồn theo các ES module rõ ràng và build thành 1 bundle duy nhất (đồng thời tạo `pa` tự động bằng cách bundle lại entry `embed-runtime.js` dùng chung các module chia sẻ!).

### 5.1. Sơ đồ đề xuất các file ES module

| File module đề xuất | Dải dòng nguồn trong `app.js` | Trách nhiệm chính |
|---|---|---|
| `src/config/constants.js` | `L3, L38–L91, L105, L173–L190, L208–L224, L262–L263, L1009–L1033, L1491–L1493, L2110–L2119, L2774–L2836, L2912–L2950, L3160–L3173, L3703–L3794, L3995–L4028, L4379–L4405` | Hằng danh mục, bảng màu, nhãn cờ lỗi, dân số 2025, danh mục 15 cảnh báo, cấu hình cột & thứ tự biểu đồ. |
| `src/core/format.js` | `L4–L37, L104, L106–L150, L199–L207, L225–L280, L545–L562, L1502–L1505, L1515–L1552` | Chuẩn hóa chuỗi tiếng Việt, định dạng số/phần trăm/ngày, màu sắc, tiện ích gom object. |
| `src/core/adminLookup.js` | `L151–L171, L1635–L1642` | Lớp `CommuneLookupIndex` (`Dt`) và nạp `pl_maprows`. |
| `src/core/classifiers.js` | `L92–L103, L172, L191–L198, L1553–L1606, L1786–L1918` | Nhận diện cột HIV INFO (`Ti`), phân loại đối tượng/đường lây/tuổi/trạng thái/nguyên nhân tử vong, chuẩn hóa bản ghi (`Ne`). |
| `src/core/dedup.js` | `L1731–L1785, L2032–L2048` | Gộp trùng 3 bước (`wi`) và phát hiện trùng CCCD khác người (`Oi`). |
| `src/core/qualityRules.js` | `L1919–L2031, L2049–L2054, L2705–L2716, L2846–L2854, L2951–L2953` | Toàn bộ predicate thiếu thông tin, kiểm tra CCCD (`Hi`), 14 cờ lỗi logic (`Ri`) và HTCT cần rà soát. |
| `src/core/aggregator.js` | `L563–L587, L2525–L2704, L2717–L2773` | Tổng hợp dịch tễ (`Kn`), tổng hợp chất lượng (`Re`), tính KPI (`kn`) và ngữ cảnh kỳ báo cáo (`Ee`, `En`, `mn`). |
| `src/core/problems.js` | `L3795–L3994` | Động cơ phát hiện 7 loại cảnh báo Đỏ/Vàng (`sa`), khoanh vùng (`Vn`) và kiểm tra nhiễu (`Gt`). |
| `src/core/geoEngine.js` | `L3174–L3474` | Giải mã `pl_geo` (`Be`), chiếu tọa độ + inset Côn Đảo (`Xe`), ghép xã (`Ve`), 11 chỉ số bản đồ (`Qi`), cảnh báo dịch (`ta`), xuất bản đồ rút gọn (`ea`). |
| `src/io/payloads.js` | `L1607–L1665` | Nạp payload gzip (`on`, `rn`) và khởi tạo Chart.js (`Me`). |
| `src/io/spreadsheetWorker.js` | `L1666–L1730` | Đọc Excel/CSV qua Blob Web Worker (`ki`) + fallback main thread. |
| `src/state/store.js` | `L1494–L1514, L2120–L2323, L2837–L2911, L3129, L4067` | State ứng dụng (`j`, `dt`, `K`, `A`, `Q`, `Ct`, `Vt`), quản lý bộ lọc chung, cache lọc và `localStorage` dân số. |
| `src/ui/controls.js` | `L1339–L1490` | Thành phần `MultiSelectControl` (`Bt`), thanh trượt kép (`ue`) và tóm tắt bộ lọc (`mi`, `wa`). |
| `src/charts/specs.js` | `L588–L897, L1085–L1109` | Tạo spec cho 19 biểu đồ dịch tễ (`ri`) và cascade XNNM (`Sn`). |
| `src/charts/svgRenderer.js` | `L281–L544` | Treemap (`qt`, `ei`) và trình vẽ SVG độc lập (`ai`). |
| `src/charts/chartjsRenderer.js` | `L2324–L2524` | Chuyển spec sang Chart.js (`zi`, `Yi`) và quản lý vòng đời canvas (`Fn`). |
| `src/views/mapView.js` | `L3475–L3687` | Dựng SVG bản đồ dịch tễ & bản đồ chất lượng (`St`). |
| `src/views/dashboardView.js` | `L3130–L3159` | Render tab Tình hình dịch (`Ui`). |
| `src/views/qualityView.js` | `L1034–L1084, L1110–L1218, L2954–L3074, L3688–L3702` | Render tab Chất lượng (`ui`, `aa`) và modal xem danh sách hồ sơ (`zzQOpen`). |
| `src/views/problemView.js` | `L4029–L4066` | Render tab Vấn đề (`ra`). |
| `src/views/reportView.js` | `L898–L1008, L1219–L1338, L4068–L4074` | Sinh 19 bảng báo cáo (`ci`, `pi`) và render tab Báo cáo (`ca`). |
| `src/export/excelExport.js` | `L3075–L3128, L4075–L4125` | Xuất Excel báo cáo (`la`) và xuất Excel danh sách chất lượng (`zzQExport`). |
| `src/export/pptxExport.js` | `L4183–L4362` | Raster hóa SVG (`ga`) và xuất PowerPoint (`ua`). |
| `src/export/htmlEmbed.js` | `L4363–L4611` | Gom ô 5 chiều (`fa`), quét PII (`ya`), nén gzip (`xa`), xuất/lưu HTML (`Un`, `ba`, `Ca`); thay chuỗi `pa` bằng bản build từ `embedEntry.js` dùng chung `format`, `specs`, `svgRenderer`, `qualityView`, `controls`. |
| `src/export/minutesBridge.js` | `L4126–L4182` | Cầu nối `iframe` + `postMessage` tới `bien_ban_v29.html` (`ha`). |
| `src/main.js` | `L2055–L2109, L4612–L4675` | Entry point: luồng phân tích `Bi()`, gắn sự kiện DOM, nạp `localStorage` thủ công và pre-warm lúc rảnh. |

### 5.2. Thứ tự tách an toàn (giảm rủi ro phá vỡ logic)
1. **Giai đoạn 1 — Hàm thuần & hằng số (không đụng DOM, không state toàn cục)**: Tách `constants.js` → `format.js` → `adminLookup.js` → `classifiers.js` → `dedup.js`. Dễ viết unit test đối chiếu 1:1 đầu ra với bản gốc trên 1 file HIV INFO mẫu.
2. **Giai đoạn 2 — Quy tắc nghiệp vụ & tổng hợp dữ liệu**: Tách `qualityRules.js` (truyền `detectedColumns` làm tham số thay vì đọc biến toàn cục `Xt`), rồi `aggregator.js`, `problems.js`, `geoEngine.js` (giải mã & tính toán thuần, chưa vẽ SVG).
3. **Giai đoạn 3 — Biểu đồ & thành phần UI tái sử dụng**: Tách `charts/specs.js`, `charts/svgRenderer.js`, `charts/chartjsRenderer.js`, `ui/controls.js`. Đây chính là tập module dùng chung để sinh tự động runtime HTML xuất (`pa`), xóa bỏ hoàn toàn việc sao chép mã 45 KB thủ công.
4. **Giai đoạn 4 — I/O & quản lý state**: Tách `io/payloads.js`, `io/spreadsheetWorker.js`, `state/store.js`. (Gợi ý sau khi tách xong: có thể chuyển luôn `dedup.js` + `classifiers.js` + `qualityRules.js` vào Web Worker để tránh treo UI với file >30.000 dòng).
5. **Giai đoạn 5 — Các view & bộ xuất file**: Tách lần lượt `views/*` (`mapView`, `dashboardView`, `qualityView`, `problemView`, `reportView`) và `export/*` (`excelExport`, `pptxExport`, `minutesBridge`, `htmlEmbed`), cuối cùng thu gọn `main.js`.

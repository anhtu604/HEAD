# Cấu hình 4 tuyến sử dụng trong HEAD (`src/tiers/tiers.json`)

> **Trạng thái duyệt**:
> - **Phân công 4 Viện → 34 tỉnh/TP**: **ĐÃ XÁC NHẬN CHÍNH THỨC** theo **Quyết định số 1108/QĐ-BYT ngày 21/4/2026** của Bộ trưởng Bộ Y tế (Điều 1 — phân công chỉ đạo tuyến lĩnh vực bệnh truyền nhiễm; HIV/AIDS; bản lưu tại `docs/references/QD_1108_QD-BYT_2026-04-21_phan_cong_chi_dao_tuyen.pdf`).
> - **Ngưỡng cảnh báo Đỏ/Vàng (`XU_HUONG_TONG`, `CHUA_ARV`, `TV_SOM`, `XA_HTCT`, `LOI_LOGIC`, `TRUNG`) cho cả 4 tuyến**: **ĐÃ CHỐT (`ADOPTED`)** — *Người dùng giao Claude quyết định 08/12/2026*.
> - **Tiêu chí cảnh báo dịch xã/phường (`PHCR_XA`)**: áp dụng cho mọi tuyến theo **dự thảo Hướng dẫn PHCR (Cục Phòng bệnh, 01/12/2026 — chưa ban hành)**, dựa trên phương pháp CDC 2019 (mean + 2SD). Thay thế hoàn toàn `XA_TANG`; đã bỏ đề xuất `THANG_BAT_THUONG`.
> - **7 loại cảnh báo cần dữ liệu HTS/OPC**: giữ trạng thái **chưa triển khai (`NOT_IMPLEMENTED`)**.

---

## 1. Mục tiêu thiết kế

HEAD chuyển từ hai bản dựng tách biệt (`TINH` / `VIEN`) sang **một ứng dụng duy nhất**. Khi mở ứng dụng, người dùng chọn **tuyến công tác** và **địa bàn phụ trách** ngay trên màn mở đầu. Cấu hình tuyến quyết định bốn khía cạnh:

1. **Phạm vi địa bàn & đơn vị so sánh** (đơn vị phân tích chính, đối tượng đối chiếu, biến thể kế thừa `legacyVariant`).
2. **Các tab & quyền xuất dữ liệu** (ẩn/hiện tab phù hợp, tắt xuất danh sách định danh ở tuyến Viện/Trung ương).
3. **Mẫu báo cáo / biên bản** áp dụng cho từng tuyến và danh sách mẫu còn thiếu cần xây thêm.
4. **Ngưỡng cảnh báo Đỏ / Vàng** ở tab **VẤN ĐỀ**, thích ứng theo cỡ mẫu của từng cấp hành chính.

---

## 2. Giải thích từng tuyến

### 2.1. Tuyến Xã / Phường (`XA`)
- **Đối tượng sử dụng**: Trạm y tế xã/phường/đặc khu, cán bộ phụ trách HIV cơ sở.
- **Chọn địa bàn**: Chọn **Tỉnh/TP** → chọn **Xã/Phường/Đặc khu** thuộc tỉnh đó (lấy trực tiếp từ dữ liệu địa giới `pl_geo` 34 tỉnh / 3.321 xã).
- **Đơn vị phân tích & so sánh**: Tập trung vào 1 xã/phường; đối chiếu với số liệu chung của **tỉnh** và **các xã/phường khác trong cùng tỉnh**. Kế thừa khung xử lý `legacyVariant = "TINH"`.
- **Tab bật (7/8 tab)**: Tình hình dịch (`dash`), Chất lượng dữ liệu (`quality`), Vấn đề (`problem`), Báo cáo (`report`), Ghép nối (`linkage`), Tử vong A6 (`a6`), Phân tích HMED (`hmed`). **Ẩn** tab `TT05` (báo cáo tổng hợp tuyến tỉnh/Viện/TW).
- **Xuất định danh**: Được phép (`allowIdentifiedExports: true`) để phục vụ rà soát ca bệnh, đối soát sổ A6 và OPC tại thực địa.
- **Chuỗi 95-95-95 trong tab Ghép nối**: Ẩn theo cờ cấu hình `hideCascade959595: true` (chỉ áp dụng ở tuyến xã).
- **Cỡ mẫu & cảnh báo**: Do cỡ mẫu cấp xã thường nhỏ, ngưỡng Đỏ/Vàng **tránh tính tỷ lệ % khi mẫu số < 10**, ưu tiên ngưỡng số ca tuyệt đối tối thiểu.

### 2.2. Tuyến Tỉnh / Thành phố (`TINH`)
- **Đối tượng sử dụng**: CDC tỉnh/thành phố, khoa Phòng chống HIV/AIDS cấp tỉnh.
- **Chọn địa bàn**: Chọn **1 Tỉnh/Thành phố** (trong 34 tỉnh/TP).
- **Đơn vị phân tích & so sánh**: Phân tích đến từng **xã/phường trong tỉnh**; thẻ đối chiếu còn sống/tử vong hiển thị **3 cột theo thứ tự Cả nước → Khu vực → Tỉnh** (khu vực theo phân công Viện tại QĐ 1108/QĐ-BYT: *Khu vực miền Bắc (VSDT TW · 18 tỉnh)*, *KVPN (Pasteur TP.HCM · 8 tỉnh)*, *Khu vực Nam Trung Bộ (Pasteur Nha Trang · 5 tỉnh)*, *Khu vực Tây Nguyên (VSDT Tây Nguyên · 3 tỉnh)*). Riêng các tỉnh thuộc Pasteur TP.HCM điền sẵn số KVPN mặc định (`151394` còn sống / `47977` tử vong); các tỉnh khác và ô Cả nước mặc định để trống. Cấp nào thiếu số thì ẩn cột đó; chỉ hiện dòng nhắc khi thiếu cả hai cấp. Quy tắc ngày tham chiếu (lệch N ngày, cảnh báo khi lệch hơn 90 ngày, ô trống mặc định bằng T) áp dụng riêng cho từng cấp. Kế thừa `legacyVariant = "TINH"`.
- **Tab bật (7/8 tab)**: Tình hình dịch, Chất lượng dữ liệu, Vấn đề, Báo cáo, TT05, Ghép nối (HIV INFO – OPC/HMED), Phân tích HMED. **Ẩn** `Tử vong A6` (Sổ A6 chỉ có ở Trạm Y tế xã).
- **Xuất định danh**: Được phép (`allowIdentifiedExports: true`), bao gồm biên bản V29 và danh sách chất lượng dữ liệu.
- **Ngưỡng cảnh báo**: Giữ nguyên **đúng ngưỡng hiện hành trong `sa()` ở `src/app.js`** làm chuẩn đối chiếu cho 7 cảnh báo đang chạy.

### 2.3. Tuyến Viện khu vực (`VIEN`)
- **Đối tượng sử dụng**: 4 Viện vệ sinh dịch tễ / Pasteur phụ trách 4 khu vực trên cả nước.
- **Chọn địa bàn**: Chọn **1 trong 4 Viện** (`NIHE`, `IPNT`, `TIHE`, `IPHCM`).
- **Đơn vị phân tích & so sánh**: Phân tích theo **tỉnh/thành phố** trong khu vực Viện phụ trách; thẻ đối chiếu còn sống/tử vong hiển thị **2 cột: Cả nước (nhập tay) → Khu vực của Viện (tính từ dữ liệu theo bộ lọc)** kèm tỷ lệ `% cả nước` trên cột khu vực và quy tắc ngày tham chiếu theo mốc T (`legacyVariant = "VIEN"`).
- **Tab bật (6/8 tab)**: Tình hình dịch, Chất lượng dữ liệu, Vấn đề, Báo cáo, TT05, Phân tích HMED (chế độ tổng hợp `hmedMode: "aggregate"`). **Ẩn** `Ghép nối` và `Tử vong A6`.
- **Xuất định danh**: **Cấm** (`allowIdentifiedExports: false`) — chỉ xuất bảng/biểu đồ tổng hợp, không xuất danh sách ca định danh.
- **Ngưỡng cảnh báo**: Dựa trên **tỷ lệ (%)** với mẫu số cấp tỉnh/vùng đủ lớn (từ 50–100 ca trở lên) để tránh nhiễu từ vài ca đơn lẻ.

### 2.4. Tuyến Trung ương (`TW`)
- **Đối tượng sử dụng**: Cục Phòng bệnh / Bộ Y tế và các đơn vị điều phối quốc gia.
- **Chọn địa bàn**: Mặc định **Toàn quốc** (34 tỉnh/TP, 4 Viện khu vực — không cần chọn thêm).
- **Đơn vị phân tích & so sánh**: Phân tích trên phạm vi **toàn quốc** (tỉnh/TP và vùng); so sánh trực tiếp giữa **4 vùng/Viện khu vực** (thẻ `instituteCompareCard`). Thẻ đối chiếu còn sống/tử vong hiện giữ nguyên hành vi so sánh cả nước từ khung `legacyVariant = "VIEN"`.
- **Tab bật (6/8 tab)**: Tình hình dịch, Chất lượng dữ liệu, Vấn đề, Báo cáo, TT05, Phân tích HMED (chế độ tổng hợp). **Ẩn** `Ghép nối` và `Tử vong A6`.
- **Xuất định danh**: **Cấm** (`allowIdentifiedExports: false`).
- **Ngưỡng cảnh báo**: Dựa trên **tỷ lệ (%)** ở cỡ mẫu quốc gia (mẫu số 100–500 ca trở lên), ngưỡng % nhạy hơn để phát hiện sớm biến động vĩ mô.

---

## 3. Bảng so sánh 4 tuyến

| Tiêu chí | Xã / Phường (`XA`) | Tỉnh / Thành phố (`TINH`) | Viện khu vực (`VIEN`) | Trung ương (`TW`) |
|---|---|---|---|---|
| **Chọn địa bàn** | Tỉnh → Xã/Phường | Tỉnh/TP | Chọn 1 trong 4 Viện | Toàn quốc (tự động) |
| **Đơn vị phân tích chính** | Xã/Phường/Đặc khu | Xã/Phường trong tỉnh | Tỉnh/TP trong khu vực | Tỉnh/TP & Vùng/Viện |
| **Đơn vị so sánh** | Tỉnh & các xã cùng tỉnh (2 cột: Toàn tỉnh → Xã, tự tính) | 3 cột: Cả nước → Khu vực (Viện QĐ 1108) → Tỉnh | 2 cột: Cả nước → Khu vực của Viện | Giữa 4 vùng/Viện |
| **`legacyVariant`** | `TINH` | `TINH` | `VIEN` | `VIEN` |
| **Tình hình dịch (`dash`)** | Bật | Bật | Bật | Bật |
| **Chất lượng (`quality`)** | Bật | Bật | Bật | Bật |
| **Vấn đề (`problem`)** | Bật | Bật | Bật | Bật |
| **Báo cáo (`report`)** | Bật | Bật | Bật | Bật |
| **TT05 (`tt05`)** | **Ẩn** | Bật | Bật | Bật |
| **Ghép nối (`linkage`)** | Bật | Bật | **Ẩn** | **Ẩn** |
| **Tử vong A6 (`a6`)** | Bật | **Ẩn** | **Ẩn** | **Ẩn** |
| **Phân tích HMED (`hmed`)** | Bật (đầy đủ) | Bật (đầy đủ) | Bật (tổng hợp) | Bật (tổng hợp) |
| **Xuất danh sách định danh** | Có (`true`) | Có (`true`) | **Không** (`false`) | **Không** (`false`) |
| **Biên bản / Báo cáo chính** | **Báo cáo rút gọn tuyến xã** (Word `.docx` & Excel 1–2 trang theo thể thức NĐ30/2020); `bien_ban_v29` | `bien_ban_v29`, Excel, PPTX | Báo cáo tổng hợp khu vực | Báo cáo tổng hợp quốc gia |
| **Nguyên tắc ngưỡng cảnh báo** | Cỡ mẫu nhỏ (số tuyệt đối khi n < 10) | Ngưỡng `sa()` hiện hành | Tỷ lệ (%) cấp tỉnh/vùng | Tỷ lệ (%) cấp quốc gia |

---

## 4. Bảng phân công 4 Viện → 34 tỉnh/thành phố (theo QĐ 1108/QĐ-BYT ngày 21/4/2026)

> **Căn cứ pháp lý**: **Quyết định số 1108/QĐ-BYT ngày 21/4/2026** của Bộ trưởng Bộ Y tế về việc phân công chỉ đạo tuyến trong lĩnh vực phòng bệnh (**Điều 1**: lĩnh vực bệnh truyền nhiễm; **HIV/AIDS**; bản lưu `docs/references/QD_1108_QD-BYT_2026-04-21_phan_cong_chi_dao_tuyen.pdf`). Toàn bộ 34/34 tỉnh/TP đã xác nhận chính thức (`reviewStatus: "CONFIRMED"`, 0 tỉnh `uncertain`).

| Viện khu vực | Mã Viện | Vùng | Số tỉnh | Danh sách tỉnh/TP (`mã` — tên tỉnh — các KV tỉnh cũ) |
|---|---|---|---:|---|
| **Viện Vệ sinh dịch tễ Trung ương** | `NIHE` | Miền Bắc | 18 | `01` Hà Nội; `04` Cao Bằng; `08` Tuyên Quang *(Tuyên Quang, Hà Giang)*; `11` Điện Biên; `12` Lai Châu; `14` Sơn La; `15` Lào Cai *(Lào Cai, Yên Bái)*; `19` Thái Nguyên *(Thái Nguyên, Bắc Kạn)*; `20` Lạng Sơn; `22` Quảng Ninh; `24` Bắc Ninh *(Bắc Ninh, Bắc Giang)*; `25` Phú Thọ *(Phú Thọ, Vĩnh Phúc, Hoà Bình)*; `31` Hải Phòng *(Hải Phòng, Hải Dương)*; `33` Hưng Yên *(Hưng Yên, Thái Bình)*; `37` Ninh Bình *(Ninh Bình, Hà Nam, Nam Định)*; `38` Thanh Hóa; `40` Nghệ An; `42` Hà Tĩnh |
| **Viện Pasteur Nha Trang** | `IPNT` | Miền Trung / Nam Trung Bộ | 5 | `44` Quảng Trị *(Quảng Bình, Quảng Trị)*; `46` Huế; `48` Đà Nẵng *(Đà Nẵng, Quảng Nam)*; `51` Quảng Ngãi *(Quảng Ngãi, Kon Tum)*; `56` Khánh Hòa *(Khánh Hòa, Ninh Thuận)* |
| **Viện Vệ sinh dịch tễ Tây Nguyên** | `TIHE` | Tây Nguyên | 3 | `52` Gia Lai *(Gia Lai, Bình Định)*; `66` Đắk Lắk *(Đắk Lắk, Phú Yên)*; `68` Lâm Đồng *(Lâm Đồng, Bình Thuận, Đắk Nông)* |
| **Viện Pasteur TP. Hồ Chí Minh** | `IPHCM` | Miền Nam | 8 | `75` Đồng Nai *(Đồng Nai, Bình Phước)*; `79` TP. Hồ Chí Minh *(TP.HCM, Bình Dương, Bà Rịa - Vũng Tàu)*; `80` Tây Ninh *(Tây Ninh, Long An)*; `82` Đồng Tháp *(Đồng Tháp, Tiền Giang)*; `86` Vĩnh Long *(Vĩnh Long, Bến Tre, Trà Vinh)*; `91` An Giang *(An Giang, Kiên Giang)*; `92` Cần Thơ *(Cần Thơ, Sóc Trăng, Hậu Giang)*; `96` Cà Mau *(Cà Mau, Bạc Liêu)* |

---

## 5. Ngưỡng cảnh báo Đỏ / Vàng — Tab VẤN ĐỀ

### 5.1. Tiêu chí cảnh báo dịch `PHCR_XA` (áp dụng cho cả 4 tuyến)

- **Nguồn & trạng thái**: *Theo dự thảo HD PHCR 01/12/2026 (chưa ban hành)* (Cục Phòng bệnh), phương pháp gốc CDC 2019 (*"novel method on mean plus 2 SD"*). **Thay hẳn `XA_TANG`** ở tab VẤN ĐỀ và thay phương pháp TB 36 tháng + 2SD cũ ở bản đồ **"Cảnh báo dịch"**.
- **Đơn vị & ca tính**: Theo **xã/phường** (`communeKey`) trên tập ca phát hiện mới theo `dxDate` (Ngày XNKĐ) sau gộp trùng (`At()`). Tuyến `VIEN` và `TW` vẫn tính theo xã/phường, bổ sung bảng tóm tắt theo tỉnh (số xã cảnh báo trên tổng số xã có ca), không xuất danh sách ca.
- **Tháng đánh giá `T`**: Mặc định là tháng của ngày chốt số liệu nếu ngày chốt là ngày cuối tháng; nếu không, `T` là tháng dương lịch trọn vẹn gần nhất trước đó. Người dùng chọn được tháng `T` khác để theo dõi trượt hằng tháng.
- **Bốn cửa sổ 12 tháng dương lịch trọn vẹn**: `X = [T−11…T]`, `C = [T−23…T−12]`, `B = [T−35…T−24]`, `A = [T−47…T−36]`.
- **Trung bình & độ lệch chuẩn**: `μ = TB(A, B, C)`; `σ = SD(A, B, C)` mặc định **SD mẫu (`n − 1`, STDEV.S)**, có tùy chọn chuyển sang **SD tổng thể (`n`, STDEV.P)** (ghi rõ vào bảng kết quả).
- **Tiêu chí chính (mức Đỏ)**: `X > μ + 2σ` **và** `X > μ + k` (so sánh **lớn hơn chặt** `>`; tham số `k` mặc định **`2`** — nhãn *"Vượt trung bình nền hơn k ca (X > μ + k)"*, sửa được; người dùng chốt ngày 08/12/2026 theo đúng dự thảo HD PHCR 01/12/2026 *"cao hơn trung bình 2 trường hợp"* và bài CDC 2019 *">2 diagnoses"*). Nếu ca có `dxDate` sớm nhất trong phạm vi muộn hơn đầu cửa sổ `A` thì không áp tiêu chí chính và báo *"Không đủ 48 tháng dữ liệu nền (cần từ MM/YYYY)"*.
- **Tiêu chí bổ sung (OR; chỉ đạt riêng tiêu chí này thì mức Vàng)**: số ca tháng `T` ≥ `minMonthly` (nhập theo tỉnh; để trống thì tắt; vẫn áp dụng kể cả khi thiếu nền 48 tháng). Gợi ý điền sẵn (*"Gợi ý theo dự thảo HD PHCR 01/12/2026 – chưa ban hành"*):
  - **TP. Hồ Chí Minh**: `3`.
  - **Bắc Trung Bộ** (Thanh Hóa, Nghệ An, Hà Tĩnh, Quảng Trị, Huế): `2`.
  - **Miền núi phía Bắc** (Lào Cai, Lai Châu, Điện Biên, Sơn La, Tuyên Quang, Cao Bằng, Lạng Sơn, Thái Nguyên, Phú Thọ): `2`.
  - **Các tỉnh còn lại**: để trống.
- **Lưu tham số**: Lưu qua IPC `getPreference/setPreference` (`phcrParams` — chỉ lưu tham số, không dùng `localStorage`, không lưu dữ liệu ca bệnh).

### 5.2. 7 loại cảnh báo đang hoạt động trong `sa()` (`src/app.js`)

> 6 ngưỡng `XU_HUONG_TONG`, `CHUA_ARV`, `TV_SOM`, `XA_HTCT`, `LOI_LOGIC`, `TRUNG` có trạng thái **`ADOPTED`** (*Người dùng giao Claude quyết định 08/12/2026*). Riêng **`PHCR_XA`** có trạng thái **`DRAFT_GUIDELINE`** (*Theo dự thảo HD PHCR 01/12/2026 — chưa ban hành*). Đã gỡ `XA_TANG` (thay bằng `PHCR_XA`) và bỏ đề xuất `THANG_BAT_THUONG` (Cục đã bỏ đánh giá riêng theo tháng/quý).

| Mã cảnh báo (Trọng số) | Tuyến Xã (`XA`) | Tuyến Tỉnh (`TINH`) | Tuyến Viện (`VIEN`) | Tuyến Trung ương (`TW`) |
|---|---|---|---|---|
| **`XU_HUONG_TONG`** (60) · `ADOPTED` | **Vàng**: n<10 chênh ≥3 ca (tổng ≥5); n≥10 đổi ≥25% & ≥3 ca<br>**Đỏ**: n<10 chênh ≥5 ca (tổng ≥8); n≥10 đổi ≥50% & ≥5 ca | **Vàng**: \|g\| ≥10%<br>**Đỏ**: \|g\| ≥20% | **Vàng**: \|g\| ≥8% (n≥50)<br>**Đỏ**: \|g\| ≥15% (n≥50) | **Vàng**: \|g\| ≥5% (n≥200)<br>**Đỏ**: \|g\| ≥12% (n≥200) |
| **`PHCR_XA`** (50) · *Dự thảo 01/12/2026* | **Vàng**: tháng T ≥ `minMonthly` (nếu nhập)<br>**Đỏ**: X > μ+2σ và X > μ+k (so sánh `>`, mặc định k = 2; đủ 48 tháng nền) | Giống tuyến xã (tính theo từng xã/phường trong tỉnh) | Giống tuyến xã + bảng tóm tắt theo tỉnh (không xuất danh sách ca) | Giống tuyến xã + bảng tóm tắt theo tỉnh (không xuất danh sách ca) |
| **`CHUA_ARV`** (40) · `ADOPTED` | **Vàng**: n<10 ≥2 ca; n≥10 ≥20% & ≥2 ca<br>**Đỏ**: n<10 ≥4 ca; n≥10 ≥50% & ≥4 ca | **Vàng**: ≥20% (n≥20)<br>**Đỏ**: ≥50% (n≥20) | **Vàng**: ≥15% (n≥50)<br>**Đỏ**: ≥35% (n≥50) | **Vàng**: ≥15% (n≥100)<br>**Đỏ**: ≥30% (n≥100) |
| **`TV_SOM`** (35) · `ADOPTED` | **Vàng**: ≥1 người (24 tháng)<br>**Đỏ**: ≥3 người (24 tháng) | **Vàng**: ≥10 người<br>**Đỏ**: ≥50 người | **Vàng**: ≥5% (n≥50)<br>**Đỏ**: ≥10% (n≥50) | **Vàng**: ≥4% (n≥200)<br>**Đỏ**: ≥8% (n≥200) |
| **`XA_HTCT`** (20) · `ADOPTED` | **Vàng**: n<10 ≥3 người; n≥10 ≥25%<br>**Đỏ**: n<10 ≥5 người; n≥10 ≥50% | **Vàng**: ≥30% (xã ≥20)<br>**Đỏ**: ≥60% (xã ≥20) | **Vàng**: ≥20% (tỉnh ≥100)<br>**Đỏ**: ≥40% (tỉnh ≥100) | **Vàng**: ≥15% (tỉnh/vùng ≥200)<br>**Đỏ**: ≥30% (tỉnh/vùng ≥200) |
| **`LOI_LOGIC`** (20) · `ADOPTED` | **Vàng**: ≥1 hồ sơ<br>**Đỏ**: n<10 ≥3 hồ sơ; n≥10 ≥10% & ≥3 | **Vàng**: ≥1 hồ sơ<br>**Đỏ**: ≥10% | **Vàng**: ≥2% (n≥100)<br>**Đỏ**: ≥8% (n≥100) | **Vàng**: ≥1% (n≥500)<br>**Đỏ**: ≥5% (n≥500) |
| **`TRUNG`** (15) · `ADOPTED` | **Vàng**: ≥1 bản ghi<br>**Đỏ**: ≥5 bản ghi | **Vàng**: ≥1 bản ghi<br>**Đỏ**: ≥100 bản ghi | **Vàng**: ≥1% (n≥100)<br>**Đỏ**: ≥5% (n≥100) | **Vàng**: ≥0,5% (n≥500)<br>**Đỏ**: ≥3% (n≥500) |

### 5.3. 7 loại cảnh báo danh mục `_n` cần dữ liệu HTS/OPC (chưa triển khai)

Các mã `XA_CUM_NM` (55), `CO_CAU` (40), `CD_MUON` (35), `MAT_DAU_DT` (30), `TLVR_QUA_HAN` (30), `TRE_NHAP` (25), `THIEU_TT` (20) giữ trạng thái `"status": "NOT_IMPLEMENTED"` và `"implementedInApp": false` cho đến khi có dữ liệu HTS/OPC phù hợp. Các mã cũ `XA_TANG` (thay bằng `PHCR_XA`) và `THANG_BAT_THUONG` (bỏ theo định hướng Cục Phòng bệnh) được ghi chú tại mục `deprecatedAlerts` trong `src/tiers/tiers.json`.

---

## 6. Mẫu báo cáo & biên bản theo tuyến (hiện có vs còn thiếu)

> **Mẫu báo cáo tuyến xã (theo thể thức NĐ30/2020):**
> - Khi chọn tuyến **`XA`**, nút **Xuất Word (`.docx`)** và **Xuất Excel (mẫu xã rút gọn)** ở tab **BÁO CÁO** xuất **mẫu báo cáo rút gọn tuyến xã** (khoảng 1–2 trang A4, thể thức hành chính theo NĐ30/2020 Phụ lục I: Times New Roman màu đen, cơ quan chủ quản *"UBND …"* không đậm, cơ quan ban hành *"TRẠM Y TẾ …"* đậm, quốc hiệu cỡ 12 trên 1 dòng, tiêu ngữ cỡ 13, đường kẻ thật, số ký hiệu và ngày ban hành để trống cho văn thư, tên loại *"BÁO CÁO"* và trích yếu riêng dòng, đề mục La Mã I–VI, khối *"Nơi nhận:"* và *"TRƯỞNG TRẠM"*, số trang giữa lề trên từ trang 2, lưu qua IPC `HEADBridge.saveFile`, **không có định danh từng ca**).
> - Nội dung gồm 6 mục: (I) Thông tin chung; (II) Năm chỉ số chính (bảng một dòng: lũy tích, còn sống, tử vong, mới phát hiện 12 tháng gần nhất, còn sống đang điều trị ARV kèm tỷ lệ %); (III) Ca mới phát hiện 5 năm gần nhất chia theo giới (Nam/Nữ/Tổng); (IV) Cảnh báo dịch PHCR của xã (Có/Không, mức Đỏ/Vàng, A, B, C, X, μ, ngưỡng, tháng đánh giá T, kèm câu *"Đây là tín hiệu cảnh báo, cần xác minh."*); (V) Việc cần rà soát (chỉ ghi số lượng: HTCT, thiếu CCCD/CMND, lỗi logic, nghi trùng, và số ca *"Chỉ HIV INFO – chưa có thông tin điều trị"* nếu đã ghép HMED); (VI) Ô trống nhận xét, kiến nghị; phần cuối gồm khối Nơi nhận và chữ ký *"TRƯỞNG TRẠM"*.
> - **Không đưa vào báo cáo tuyến xã**: biểu đồ/chuỗi 95-95-95, bảng so sánh KVPN/vùng, các bảng chi tiết theo đối tượng hoặc đường lây quá 5 dòng.
> - **Các tuyến khác (`TINH`, `VIEN`, `TW`)**: giữ nguyên mẫu báo cáo chung hiện có (chỉ đổi tiêu đề và địa bàn theo tuyến).

| Tuyến | Mẫu đã có trong app | Ghi chú mẫu mở rộng về sau (chưa triển khai) |
|---|---|---|
| **Xã (`XA`)** | **Báo cáo rút gọn tuyến xã** (Word `.docx` & Excel theo thể thức NĐ30/2020), `bien_ban_v29`, Danh sách chất lượng, PPTX, HTML tổng hợp | Phiếu đối soát tử vong A6 cấp xã |
| **Tỉnh (`TINH`)** | `bien_ban_v29`, Excel 19 bảng, Biểu đồ ra Excel, PPTX, Danh sách chất lượng, TT05, Ghép nối HIV INFO – OPC, HMED, HTML nhúng | Mẫu báo cáo tình hình dịch định kỳ CDC tỉnh (`.docx`) |
| **Viện (`VIEN`)** | Excel tổng hợp (không định danh), PPTX, TT05 tổng hợp, HMED tổng hợp, HTML tổng hợp | Mẫu báo cáo tổng hợp khu vực (Viện); Biên bản giám sát hỗ trợ tuyến tỉnh (tổng hợp, không định danh) |
| **Trung ương (`TW`)** | Excel tổng hợp toàn quốc (không định danh), PPTX, TT05 toàn quốc, HMED toàn quốc, HTML tổng hợp | Mẫu báo cáo tổng hợp quốc gia (Cục Phòng bệnh / Bộ Y tế); Bảng đối chiếu liên vùng 4 Viện |

---

## 7. Danh sách điểm cần người dùng duyệt

- [x] **Phân công 4 Viện → 34 tỉnh/TP**: đã xác nhận chính thức theo **QĐ 1108/QĐ-BYT ngày 21/4/2026** (Điều 1: NIHE 18, IPNT 5, TIHE 3, IPHCM 8; 0 tỉnh `uncertain`).
- [x] **Ngưỡng Đỏ/Vàng 6 loại cảnh báo (`XU_HUONG_TONG`, `CHUA_ARV`, `TV_SOM`, `XA_HTCT`, `LOI_LOGIC`, `TRUNG`) cho cả 4 tuyến**: đã chốt (`ADOPTED` — Người dùng giao Claude quyết định 08/12/2026); đã bỏ nhãn "Ngưỡng đề xuất – chờ duyệt" trên giao diện.
- [ ] **Tiêu chí cảnh báo dịch `PHCR_XA`**: hiện cài đặt theo dự thảo Hướng dẫn PHCR 01/12/2026 (chưa ban hành); cần đối chiếu cập nhật khi Cục Phòng bệnh ban hành chính thức.
- [ ] **Danh sách tab bật theo tuyến**: xác nhận tuyến Xã ẩn `TT05` và bật `Tử vong A6` (Sổ A6 chỉ có ở Trạm Y tế xã); tuyến Tỉnh ẩn `Tử vong A6`; tuyến Viện/TW ẩn `Ghép nối`, `Tử vong A6` và khóa mọi chức năng xuất định danh (`allowIdentifiedExports: false`).
- [x] **Mẫu báo cáo rút gọn tuyến xã (Word `.docx` & Excel)**: đã cập nhật theo thể thức NĐ30/2020 Phụ lục I (chỉ áp dụng khi chọn tuyến `XA`, các tuyến khác giữ mẫu chung).

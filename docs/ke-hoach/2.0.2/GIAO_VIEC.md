# Giao việc HEAD 2.0.2 cho agy (trọn gói, nghiệm thu một lần)

Kế hoạch đã duyệt: [KE_HOACH.md](KE_HOACH.md). Tài liệu này là đặc tả cho cả 13 commit. Commit 1 có đặc tả chi tiết
riêng: [C01_doc_ngay.md](C01_doc_ngay.md).

## 0. Luật chung (áp dụng mọi commit)

1. **Nhánh.** Tạo `agy/head-2.0.2` từ `claude/lucid-ptolemy-4zzfqh`. Không đụng `master`. Mỗi mục một commit tiếng
   Việt, đúng thứ tự 1 → 13. Cuối cùng mở **một** pull request vào `claude/lucid-ptolemy-4zzfqh`, không merge.
2. **Cổng sau mỗi commit** (không qua thì sửa trước khi làm mục sau):
   - chạy oracle theo thứ tự trong `oracle/README.md`;
   - `dotnet build Head.slnx -c Release` không cảnh báo mới;
   - `dotnet test --solution Head.slnx -c Release` xanh;
   - `cd web/app && npm run typecheck && npm test` xanh;
   - **không sửa tệp kỳ vọng của oracle** và không bỏ qua, tắt hay xóa kiểm thử nào để cho xanh.
3. **Khớp HEAD 1.0.** Mẫu chuẩn HIV INFO (oracle) phải khớp 100%. Khác HEAD 1.0 có chủ đích thì đặt mã `LECH-xx`
   (Phụ lục B) hoặc `KB-xx` (B.1) trong `docs/HEAD2_THIET_KE.md`, đánh dấu `// LECH-xx` tại chỗ, kiểm thử mang tên mã.
4. **Chứng minh kiểm thử bắt lỗi.** Với mỗi commit có logic số liệu: tạm bỏ phần sửa, chạy lại, ghi số kiểm thử đỏ
   vào mô tả commit, khôi phục.
5. **Giao diện.** Chủ dự án duyệt ảnh lúc nghiệm thu. Mỗi commit có giao diện: chụp ảnh bằng `npm run dev` (cầu nối
   giả lập) ở 1440×900, lưu `docs/ke-hoach/2.0.2/anh/Cxx_*.png`, giữ đúng phong cách các màn đã có.
6. **astra.** Mục có ⚑: hỏi astra 6.3 (medium) trước khi viết mã; tóm tắt câu hỏi và trả lời trong mô tả commit.
7. **Dữ liệu.** Không đưa dữ liệu thật vào repo. Tệp kiểm thử sinh bằng mã, hạt giống cố định. Nhật ký và lỗi không
   chứa họ tên, CCCD, mã bệnh nhân.
8. **Dừng khi vướng.** Yêu cầu nào không làm được hoặc mâu thuẫn với mã hiện tại: ghi vào mục "Vướng" của PR, làm
   tiếp mục khác không phụ thuộc; không tự đổi phạm vi.

## 1. Đặc tả từng commit

### C01 ⚑. Đọc ô ngày Excel theo giá trị ngày (LECH-21)
Theo [C01_doc_ngay.md](C01_doc_ngay.md).

### C02. Nhận mẫu query HIV INFO 71 cột
Mẫu query: cột không dấu, tên khác mẫu chuẩn. Giữ nguyên query, HEAD tự nhận.

- `src/Head.Engine/Columns/ColumnMap.cs`: **thêm tên vào cuối** danh sách tên chấp nhận (để mẫu chuẩn vẫn chọn đúng
  cột cũ):

| Trường | Thêm tên |
|---|---|
| `patientCode` | `IDQL` |
| `provinceCode` / `communeCode` | `ID Tinh HT` / `ID Xa HT` |
| `resCurrent` | `Hiện trạng cư trú hiện tại` |
| `resPermanent` | `Hiện trạng cư trú thường trú` |
| `provincePermanent` / `communePermanent` | `Tinh TT` / `Xa TT` |
| `status` | `Trang Thai NN` |
| `arv` | `Ngày ARV đầu tiên` |
| `vlDate` / `vl` | `Ngay lam XN TLVR` / `KQXN TLVR` |
| `rapidRecent`, `recentDone` | `Ket qua nhiem moi bang sinh pham nhanh` |
| `recent`, `recentConclusion` | `RITA` |
| `transferSurveillanceDate` | `Ngay chuyen quan ly` (không dùng `Ngay chuyen ra soat`) |
| `caseType` | `Ca phụ` |

- Lưu ý `TextNormalizer.HeaderKey` bỏ tiền tố "Tỉnh/Tinh": `Tinh TT` thành khóa `tt`. Kiểm tra không trường nào khác
  vô tình khớp khóa ngắn này, có kiểm thử.
- Trường mới: `provinceDx` (`Tỉnh XN khẳng định`, `Tinh XNKĐ`), `dataEntryDate` riêng (`Ngày nhập liệu`,
  `Ngay nhap lieu`). Hiện `Entries()` trả `dataEntryDate` là bí danh của ngày chuyển GSCB: giữ nguyên đầu ra cũ khi
  không có cột mới (oracle không đổi); có cột mới thì dùng cột mới. Đánh mã `KB-06`.
- Cột `Ca phụ` của query chứa **mã HIV INFO của ca chính**, trống là ca chính: ô có giá trị khác rỗng thì là ca phụ.
  Chỉ áp dụng khi tên cột đúng là `Ca phụ`; cột `Phân loại ca…` giữ quy tắc chữ "Ca phụ" như cũ
  (`ViDateParser.IsSecondaryCase`). Mã `KB-07`.
- `Số giấy tờ`: dùng làm giấy tờ chung cho gộp trùng (như CCCD), **không** tách CCCD/CMND theo độ dài (CMND mẫu mới
  cũng 12 số). Cờ "sai định dạng CCCD" không áp cho cột này. Mã `KB-08`.
- Kiểm thử: tệp giả 71 cột đúng thứ tự và tên của mẫu query (danh sách tên ở cuối tài liệu), 2.000 dòng, có ca phụ,
  ngày định dạng 14. Mong đợi: mọi trường ở bảng trên nhận đúng cột; ca phụ bị loại đúng số; 0 hồ sơ thiếu ngày XNKĐ;
  KPI "Đang điều trị ARV" khác 0.

### C03. "Không có dữ liệu", phễu dữ liệu, Số xã/phường, Chưa xác định địa bàn
- Phần tính (`Head.Engine`, `AnalysisBridge`): trả thêm, cho mỗi chỉ số KPI, cờ "có đủ cột" (dựa trên `ColumnMap`).
  Thiếu cột thì giao diện hiện "Không có dữ liệu" kèm tên cột cần, không hiện 0 hay 0%.
- Phễu dữ liệu: số dòng đọc → bỏ ca phụ → gộp trùng (số bị gộp) → thiếu/sai ngày XNKĐ → ngoài kỳ, ngày chốt → số
  tính. Lấy từ `IntakeResult` và `EpiAggregate`. Hiện ở màn Tình hình dịch, cạnh dòng "HIV INFO xuất … · N dòng";
  mỗi bước bấm được để mở danh sách hồ sơ (dùng `RecordsPanel` có sẵn, theo quyền định danh của tuyến).
- Thẻ dân số: thêm "Số xã/phường" và "Chưa xác định địa bàn" như HEAD 1.0 (tìm trong `legacy/src/app.js`, đối chiếu
  oracle `epi-probes` nếu có).
- Ảnh: `anh/C03_*.png`.

### C04 ⚑. `SessionCache<T>` dùng chung
- Lớp mới trong `src/Head.App` giữ dữ liệu theo phiên với bộ đếm thế hệ. `Get/Set` kiểm thế hệ; khóa phiên thì xóa
  và tăng thế hệ; tác vụ nền đem thế hệ lúc bắt đầu, khi xong thì so lại trước khi lưu bộ đệm, trả kết quả hay ghi tệp
  — lệch thì bỏ kết quả, không ghi tệp.
- Thay cách giữ dữ liệu riêng ở `AnalysisBridge`, `HmedBridge`, `LinkBridge` (hiện mỗi nơi tự `Forget()` khi
  `session.Locked`).
- Kiểm thử (`tests/Head.App.Tests`): khóa phiên giữa lúc phân tích, ghép nối, xuất tệp đang chạy → không còn dữ liệu
  trong bộ nhớ, không có tệp xuất được ghi, lần mở khóa sau phải nạp lại.

### C05 ⚑. Tuyến Trung ương xem và xuất định danh (phương án A)
- `src/Head.Engine/Data/tiers.json`: `TW.allowIdentifiedExports` = `true`. **Không đổi `VIEN`.** Cập nhật mọi chỗ
  ghi "chỉ tuyến xã và tỉnh" (README, thiết kế, giao diện).
- Nhật ký xuất có định danh: mỗi lần xuất tệp có định danh, ghi vào CSDL mã hóa (bảng mới hoặc bảng sự kiện có sẵn ở
  `src/Head.Data`): thời điểm, tuyến, tài khoản, loại tệp, số dòng. Không ghi nội dung, không ghi đường dẫn đầy đủ.
  Xem được ở Cài đặt. Không chặn thao tác nào.
- Kiểm thử: TW xuất được danh sách định danh; VIEN vẫn bị từ chối ở phía C# (không tin tham số từ giao diện); mỗi lần
  xuất có một dòng nhật ký.

### C06. Bộ lọc
- Mỗi bộ lọc nhiều mục (`FilterBar.tsx`, `ui/Picker.tsx`): thêm ô "Chọn tất cả" ở đầu danh sách; bỏ chọn từng mục sau
  đó. Có trạng thái nửa chọn.
- Bộ lọc "Cư trú" đã dựa trên cột HTCT (`RecordNormalizer`: `Residence` từ `resCurrent`). Đổi nhãn thành "HTCT"
  (chú thích: hiện trạng cư trú theo tỉnh hiện tại). Kiểm tra với tệp mẫu query sau C02 có đủ giá trị.
- Bộ lọc nâng cao: mục thu gọn "Bộ lọc nâng cao" trên thanh lọc với 7 bộ lọc phần tính đã có (`CaseFilter`: Đường
  lây, Dân tộc, Tình trạng sống, Tình trạng ARV, AIDS, Cơ sở XNKĐ, Cơ sở điều trị); hai bộ lọc cơ sở có ô tìm. Áp
  dụng cho mọi tệp xuất (như bộ lọc cơ bản). Hai bộ lọc HMED để bản sau.
- Kiểm thử: `FilterParityTests` giữ nguyên; thêm kiểm thử giao diện cho "Chọn tất cả". Ảnh: `anh/C06_*.png`.

### C07. Dân số nhập tay; bảng so với khu vực và cả nước
- `Population.Estimate(…, overrides)` đã nhận số nhập tay: thêm lệnh lưu/đọc trong bảng settings, truyền vào mọi nơi
  tính tỷ lệ /100.000 (KPI, báo cáo, biểu đồ, NĐ30, HTML nhúng).
- Giao diện: ô "Dân số" trên thẻ tỷ lệ, nút "↺ Mặc định", ghi chú "dân số nhập tay" (như HEAD 1.0).
- Màn Chất lượng ở tuyến tỉnh trở lên: bảng so với khu vực và cả nước (thiết kế dòng 604).
- Kiểm thử: số nhập tay đổi đúng các tỷ lệ; xóa về mặc định khớp oracle. Ảnh: `anh/C07_*.png`.

### C08. Bản đồ cảnh báo dịch PHCR
- Phần tính `Issues/Phcr.cs` đã khớp HEAD 1.0. Cầu nối trả mức PHCR theo xã.
- Bản đồ Tình hình dịch: nút "⚠ Cảnh báo dịch" bật chế độ tô Đỏ, Vàng, Xanh, Xám theo TB + 2SD như HEAD 1.0; chú
  giải; chú thích từng xã khi rê chuột; danh sách 10 xã nặng nhất. Ghi rõ "Theo dự thảo HD PHCR 01/12/2026".
- Ảnh bản đồ ở chế độ cảnh báo khi xuất tệp.
- Kiểm thử: mức của từng xã khớp `Phcr.cs` và oracle `issue`. Ảnh: `anh/C08_*.png`.

### C09. Xuất Excel từng biểu đồ và bản đồ
- `analysis.exportCharts` (`AnalysisBridge.Reports.cs`) nhận tham số `only` (mã một biểu đồ), lọc `ChartWorkbook`.
- Nút "⤓ Excel" ở góc mỗi thẻ biểu đồ và hai bản đồ.
- Kiểm thử so khớp trường hợp `only` với oracle `chart-probes` (`chartExcelExport(button, only)` của HEAD 1.0). Ảnh.

### C10. Nhãn số liệu trên biểu đồ
- `web/app/src/ui/charts.tsx`, `trendCharts.tsx`: hiện số trên cột, điểm của đường, phần của biểu đồ tròn. Tránh chồng
  chữ: cột hẹp thì đặt nhãn trên đỉnh, quá dày thì chỉ hiện điểm đầu, cuối và cao nhất; có nút bật/tắt nhãn, mặc định
  bật.
- Đối chiếu cách trình bày của biểu đồ tương ứng ở HEAD 1.0 (trục, đơn vị, chú giải); ghi khác biệt còn lại vào PR.
- Ảnh: `anh/C10_*.png` (mỗi loại biểu đồ một ảnh).

### C11 ⚑. Phần tính Phụ lục 4 (TT07)
Mẫu: Phụ lục 4 Thông tư 07/2023/TT-BYT (văn bản hợp nhất). Báo cáo quý và năm; năm bỏ mục I. Mỗi chỉ tiêu Nam, Nữ,
Tổng.

| Mục | Chỉ tiêu |
|---|---|
| I. Trong quý | 1. Phát hiện mới; trong đó ngoại tỉnh · 2. Nhiễm mới theo phương cách · 3. Tử vong |
| II. 01/01 đến cuối kỳ | như mục I |
| III. Đến cuối kỳ | 1. Lũy tích · 2. Còn sống · 3. Tử vong |

- Lớp mới `src/Head.Engine/Reports/Tt07Appendix4.cs`, tham số kỳ (quý/năm), tuyến, phạm vi, và **6 tùy chọn công
  thức** (mặc định in đậm), lưu theo tuyến trong settings:
  - Đ1 ngày phát hiện mới: **Ngày XNKĐ** / Ngày nhập liệu / Ngày chuyển GSCB;
  - Đ2 ngoại tỉnh: **Tỉnh XNKĐ khác tỉnh thường trú** / Tỉnh hiện tại khác tỉnh thường trú / Theo HTCT;
  - Đ3 nhiễm mới theo phương cách (`RITA` = "Nhiễm mới"): **theo ngày XNKĐ** / theo ngày XNNM;
  - Đ4 tử vong không rõ ngày: **không tính mục I–II, tính mục III** (như LECH-07) / không tính;
  - Đ5 phạm vi: **địa bàn hiện tại** / thường trú / nơi XNKĐ;
  - Đ6 giới tính không rõ: **tính vào Tổng, ghi chú số ca** / bỏ khỏi Tổng.
- Thiếu cột cho tùy chọn đang chọn (ví dụ mẫu chuẩn không có `Tinh XNKĐ`): ô trả "không đủ dữ liệu", không trả 0.
- Mục III với mặc định Đ4 (chủ dự án chốt 17/12/2026: tử vong không rõ ngày **có tính** ở mục III), kiểm thử ở cùng ngày
  chốt: III.1 = KPI Lũy tích; III.2 = KPI Còn sống; III.3 = KPI Tử vong + số tử vong không rõ ngày; III.1 = III.2 + III.3.
- Kiểm thử: tệp giả 300 dòng đếm tay sẵn cho **từng ô** của bảng, mỗi tùy chọn ít nhất một kiểm thử đổi đúng ô bị ảnh
  hưởng. Không có HEAD 1.0 để so: ghi rõ trong mô tả commit.

### C12. Xuất Phụ lục 4
- Word theo đúng mẫu (đầu văn bản: tên đơn vị chủ quản, tên đơn vị, số, địa danh, ngày; "Kính gửi" theo tuyến: xã gửi
  cơ quan giám sát cấp tỉnh, tỉnh gửi Cục Phòng bệnh và Viện, Viện gửi Cục Phòng bệnh; "Thời gian chốt số liệu";
  bảng; chữ ký). Dùng lại phần dựng Word ở `src/Head.Export/Nd30`. Chú thích cuối bảng: các tùy chọn công thức đã dùng
  và số ca giới tính không rõ.
- Excel cùng nội dung.
- Màn Báo cáo: thẻ "Phụ lục 4 – TT07": chọn quý hoặc năm, khung "Công thức", nút xuất Word, Excel.
- Kiểm thử: tệp Word mở được (kiểm tra cấu trúc như các kiểm thử NĐ30), số trong tệp bằng phần tính. Ảnh và một tệp
  Word mẫu sinh từ dữ liệu giả: `anh/C12_*`.

### C13. Bản quyền, tài liệu, phiên bản
- Dòng bản quyền ở giao diện (`TierPicker.tsx` và chỗ hiện thông tin ứng dụng) theo README: "© 2026 · Bản quyền thuộc
  Cục Phòng bệnh, với sự tham gia đóng góp của Viện Pasteur Thành phố Hồ Chí Minh, Viện Vệ sinh dịch tễ Trung ương,
  U.S. CDC tại Việt Nam." và "Người phát triển: Vương Đình Anh Tú".
- `docs/HEAD2_THIET_KE.md`: mục mới cho từng tính năng, LECH-21, KB-06..08, sửa dòng "Chưa có" đã làm; README mục
  "Chưa có" và "Tệp xuất có định danh".
- `Directory.Build.props`: `<Version>2.0.2</Version>`. Không tạo tag, không phát hành.

## 2. Mô tả pull request (bắt buộc)

1. Bảng 13 commit: mã commit, trạng thái (xong / một phần / vướng), kiểm thử thêm, số kiểm thử đỏ khi bỏ phần sửa.
2. Kết quả cổng cuối trên nhánh: số kiểm thử .NET và web đạt/tổng, oracle khớp.
3. Danh sách ảnh cần chủ dự án duyệt.
4. Mục "Vướng": việc chưa làm và lý do.
5. Tóm tắt trao đổi với astra ở các mục ⚑.

## 3. Tên 71 cột của mẫu query (cho kiểm thử C02)

IDQL, Mã MPI, Họ tên, Gioi tinh, Nam sinh, Dan toc, Số giấy tờ, Số thẻ BHYT, ID Tinh XNSL, Tinh XNSL, ID Tinh XNKĐ,
Tinh XNKĐ, Tinh TT, ID Tinh TT, Xa TT, ID Xa TT, Hiện trạng cư trú thường trú, Tinh TT 3c, ID Tinh TT 3c, Huyen TT 3c,
ID Huyen TT 3c, Xa TT 3c, ID Xa TT 3c, Tinh HT, ID Tinh HT, Xa HT, ID Xa HT, Hiện trạng cư trú hiện tại, Tinh HT 3c,
ID Tinh HT 3c, Huyen HT 3c, ID Huyen HT 3c, Xa HT 3c, ID Xa HT 3c, Doi tuong, Duong lay, Ngay nhap lieu,
Ngay chuyen ra soat, Ngay chuyen quan ly, Ngay XNKD, Noi lay mau, Tỉnh NLM, Huyện NLM, Noi XNKĐ, Ngay bao tu vong,
Ngay tu vong, Đề nghị làm XNNM, Đồng ý làm XNNM, Ngay XNNM, Ket qua nhiem moi bang sinh pham nhanh, Ngay lam XN TLVR,
Nong do virus, KQXN TLVR, RITA, Trạng thái điều trị, Cơ sở điều trị, Ngày ARV đầu tiên, Ngày đăng ký, Loại đăng ký,
Phác đồ điều trị, Ngày kết thúc điều trị, Trang Thai Ket noi DLDT, Trang Thai NN, Trạng thái xác minh, Ca phụ,
Năm XNKĐ, Tuổi theo ngày XNKĐ, Nhóm tuổi theo ngày XNKĐ, Tuổi theo ngày hiện tại, Nhóm tuổi theo ngày hiện tại,
Trạng thái quản lý.

Giá trị mẫu: Gioi tinh "Nam"/"Nữ"; Trang Thai NN "Còn sống"/"Tử vong"; Trạng thái điều trị "Đang được điều trị",
"Bỏ trị", "Tử vong", "Chưa điều trị", "Bệnh nhân chuyển đi", "Mất dấu"; RITA "Nhiễm mới"/"Nhiễm lâu"/"Không rõ"; mọi
cột ngày là ô ngày Excel định dạng số 14.

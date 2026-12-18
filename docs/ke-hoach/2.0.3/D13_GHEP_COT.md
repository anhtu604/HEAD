# D13. Màn Ghép cột: đặc tả (chờ duyệt)

Phiên bản 2.0.3, đợt 4. Đây là đặc tả. Chưa viết mã. Mã chỉ bắt đầu sau khi đặc tả và các câu hỏi ở mục 8 được duyệt.

## 1. Mục tiêu

Tệp HIV INFO có thể thiếu cột bắt buộc, hoặc có cột mang tên lạ mà HEAD không nhận ra. Khi đó người dùng tự ghép "cột trong tệp → trường HEAD" rồi nạp tiếp. Cách ghép được lưu theo bộ tiêu đề của tệp. Lần sau nạp một tệp có cùng bộ tiêu đề thì HEAD tự áp dụng, không hỏi lại.

Phạm vi: chỉ tệp HIV INFO (`data.import` với `kind: "hivinfo"`). HMED và Sổ A6 có bộ kiểm tra riêng (`HmedParser`), không thuộc việc này.

Phép thử nghiệm thu: một tệp có cột "Ngày lấy mẫu KĐ" thay cho "Ngày XNKĐ". Người dùng ghép tay cột này thành trường Ngày XNKĐ thì tệp nạp được, và số liệu theo ngày XNKĐ giống hệt khi tệp có cột đúng tên.

## 2. Hiện trạng (2.0.2 và D01–D04)

| Bước | Chỗ trong mã | Hành vi |
|---|---|---|
| Chọn tệp, đọc, kiểm tra, lưu | `Program.Import` → `SessionCoordinator.PrepareImport` → `WorkBridge.PrepareImport`, `CommitImport` | Một lần gọi `data.import` làm trọn cả bước, không dừng giữa chừng |
| Nhận cột | `ColumnMap.Detect` (hàm `Ti` của HEAD 1.0) | Mỗi trường lấy tên cột đầu tiên, theo thứ tự tên chấp nhận, có khóa tiêu đề trùng (`TextNormalizer.FindColumn`) |
| Cột bắt buộc | `CaseIntake.Prepare` | Chỉ hai điều kiện: có Tỉnh/TP hiện tại, và có tên hoặc mã Xã/Phường hiện tại. Thiếu thì báo `file.invalid` "Không nhận diện được … Cần tệp danh sách ca xuất từ HIV INFO có cột này." Thiếu Ngày XNKĐ thì **vẫn nạp được**, nhưng mọi chỉ số theo năm phát hiện đều trống |
| Đọc lại khi phân tích | `AnalysisBridge.Intake` gọi lại `CaseIntake.Prepare` trên bảng đã lưu | Nhận cột lại từ tiêu đề gốc. Cột `column_map` của bảng `datasets` lưu kết quả nhận cột, nhưng phân tích không dùng cột này |

## 3. Khi nào mở màn Ghép cột

Sau khi đọc tệp, C# nhận cột như hiện nay, rồi xét theo thứ tự:

1. **Đã có cách ghép lưu cho bộ tiêu đề này** (mục 5). HEAD áp dụng cách ghép đó và nạp như thường, không mở màn. Thông báo kết quả nạp thêm một dòng: "Đã áp dụng cách ghép cột đã lưu (N cột). Sửa cách ghép".
2. **Đủ cột bắt buộc.** HEAD nạp như thường, không mở màn. Đây là trường hợp của mọi tệp mẫu chuẩn và mẫu query, nên 15 oracle không đổi. Cột không nhận ra không làm mở màn, vì mẫu query có nhiều cột HEAD không dùng. Thẻ HIV INFO ở màn Nguồn dữ liệu có thêm liên kết "Cách nhận cột" để mở màn ở chế độ xem và sửa.
3. **Thiếu cột bắt buộc.** HEAD mở màn Ghép cột. Dữ liệu chưa được lưu và bộ đang dùng giữ nguyên.

Cột bắt buộc, đề xuất (xem câu hỏi Q1):

| Trường HEAD | Hiện nay | Đề xuất |
|---|---|---|
| Tỉnh/TP hiện tại | Bắt buộc | Bắt buộc |
| Xã/Phường hiện tại (tên hoặc mã) | Bắt buộc | Bắt buộc |
| Ngày XNKĐ | Không bắt buộc (nạp được, chỉ số trống) | **Bắt buộc**, nhưng màn có nút "Nạp tiếp, không có cột này" để giữ cách nạp cũ |

## 4. Luồng màn hình

Màn Ghép cột mở dạng khung lớn trong màn Nguồn dữ liệu, cùng kiểu khung trượt danh sách hồ sơ, không phải cửa sổ riêng.

```
Nguồn dữ liệu › Nạp tệp HIV INFO › [hộp thoại chọn tệp]
        │
        ├─ đủ cột, hoặc đã có cách ghép lưu ──► nạp như hiện nay ──► thông báo kết quả
        │
        └─ thiếu cột bắt buộc ──► khung "Ghép cột"
                │   Đầu khung: tên tệp, "Tệp thiếu 1 cột bắt buộc: Ngày XNKĐ."
                │   Bảng: Trường HEAD │ Cột trong tệp (danh sách chọn) │ Gợi ý kiểm tra
                │     Nhóm "Bắt buộc"  (đỏ khi còn trống)
                │     Nhóm "Nên có"    (Mã bệnh nhân, Giới, Năm sinh, Ngày ARV, Ngày tử vong, …)
                │     Nhóm "Khác"      (gấp lại, mở bằng "Hiện các trường khác")
                │   Dưới bảng: "Cột trong tệp chưa dùng: …" (chỉ tên cột)
                │   [x] Lưu cách ghép cho các tệp cùng bộ tiêu đề (mặc định bật)
                │   [Nạp với cách ghép này]  [Hủy]
                │
                ├─ Nạp ──► C# kiểm tra cách ghép, áp dụng, chạy lại các bước nạp ──► lưu ──► thông báo kết quả
                └─ Hủy ──► bỏ tệp đang chờ, bộ đang dùng giữ nguyên
```

Chi tiết:

- **Danh sách chọn** của mỗi trường liệt kê mọi cột trong tệp. Cột mà HEAD đang dùng cho một trường khác ghi kèm tên trường đó, ví dụ "Năm sinh (đang dùng cho Năm sinh)". Lựa chọn đầu tiên là "— Không có —".
- **Gợi ý kiểm tra** chỉ dùng số đếm, không hiện giá trị ô, để không lộ định danh:
  - "9.120/9.126 ô có giá trị".
  - Với trường ngày: "98% ô đọc được ngày". Dùng `DateColumnCheck`.
  - Với trường Tỉnh/TP, Xã/Phường: "95% ô khớp danh mục". Dùng danh mục đơn vị hành chính.
  - Tỷ lệ dưới 50% thì tô vàng, kèm câu "Cột này có vẻ không phải …".
- **Ràng buộc** (kiểm ở giao diện và C#, sai thì nút Nạp bị tắt và hiện lý do):
  - Mỗi cột chỉ ghép cho một trường. Riêng nhóm "Ngày kết thúc điều trị" (`arvEnd`) nhận nhiều cột như hiện nay.
  - Mỗi trường nhận tối đa một cột.
  - Đủ cột bắt buộc, trừ khi bấm "Nạp tiếp, không có cột này" ở trường Ngày XNKĐ (nếu Q1 được duyệt).
  - Tên cột phải có trong tệp đang chờ.
- **Chế độ xem và sửa** (mở từ liên kết "Cách nhận cột" của thẻ HIV INFO, hoặc "Sửa cách ghép" trong thông báo): cùng bảng, áp dụng cho bộ đang dùng. Bấm "Áp dụng" thì HEAD tính lại phân tích; không phải nạp lại tệp.

## 5. Chỗ lưu

**Cách ghép đi theo bộ dữ liệu.** Khi nạp, cách ghép tay được ghi vào cột `column_map` của dòng `datasets`, thêm khóa `"manual": [{ "column": "Ngày lấy mẫu KĐ", "field": "dx" }]`. Chỗ đọc lại bảng đã lưu (`AnalysisBridge.Intake`, đọc nền D01, ghép nối, TT07) áp dụng khóa này trước `ColumnMap.Detect`. Nhờ vậy bộ đang dùng vẫn đúng khi người dùng xóa cách ghép đã lưu, hoặc khi đổi máy bằng bản sao CSDL.

**Cách áp dụng:** đổi tên cột trong bảng tạm trong bộ nhớ thành tên chuẩn của trường, tức tên chấp nhận đầu tiên, ví dụ "Ngày XNKĐ". Theo thứ tự tên chấp nhận, cột ghép tay luôn được chọn. Nếu tệp đã có một cột mang đúng tên chuẩn đó, cột cũ được đổi thành "‹tên› (gốc)" để không trùng. Bảng gốc lưu trong CSDL **không đổi**.

**Cách ghép dùng lại cho lần sau:** lưu trong CSDL mã hóa của tài khoản, cùng chỗ với `prefs` (D11). Không lưu trong tệp cấu hình của máy.

- **Khóa:** `import.columnMap.<dấu bộ tiêu đề>`.
- **Dấu bộ tiêu đề:** 16 ký tự hex đầu của SHA-256, tính trên các khóa tiêu đề đã chuẩn hóa bằng `TextNormalizer` (bỏ dấu, chữ thường, gộp khoảng trắng). Các khóa được sắp xếp và nối bằng `\n`. Không tính thứ tự cột, nên tệp đổi thứ tự cột vẫn khớp. Thêm hoặc bớt một cột thì thành bộ tiêu đề khác.
- **Giá trị:** `{ "columns": 76, "manual": [...], "savedAt": "2026-12-18" }`. Chỉ có tên cột và mã trường, không có giá trị ô.
- **Giới hạn:** tối đa 50 cách ghép. Khi đầy, cách ghép lâu nhất chưa dùng bị bỏ.
- **Màn Cài đặt** có mục "Cách ghép cột đã lưu": mỗi dòng ghi số cột, ngày lưu, các cặp "Ngày lấy mẫu KĐ → Ngày XNKĐ", kèm nút Xóa.

**Tệp đang chờ ghép** chỉ nằm trong bộ nhớ, mỗi lúc một tệp. Tệp bị bỏ khi khóa phiên, đổi tài khoản, bấm Hủy, nạp tệp khác, hoặc sau 15 phút.

**Nhật ký:** ghi "Đã ghép tay N cột khi nạp tệp" vào nhật ký kiểm toán. Không ghi tên cột, vì tên cột có thể do người dùng đặt.

## 6. Cầu nối

| Lệnh | Tham số | Kết quả |
|---|---|---|
| `data.import` (`kind: "hivinfo"`) | như hiện nay | Như hiện nay. Khi thiếu cột bắt buộc, trả về `{ needsMapping: true, pending, fileName, columns: [{ name, filled, dateShare?, areaShare? }], fields: [{ key, label, group, required, column }], missing: [key] }` thay cho lỗi `file.invalid` |
| `data.importMapped` | `{ pending, manual: [{ column, field }], save, allowMissingDx? }` | Như kết quả nạp của `data.import`, thêm `appliedManual: N`. Sai thì `invalid_params` kèm lý do tiếng Việt. Hết hạn thì `data.pendingGone` "Tệp đang chờ đã hết hạn, chọn lại tệp." |
| `data.importCancel` | `{ pending }` | `{ cancelled: true }` |
| `data.columns` | `{ id }` (bộ đang dùng) | Bảng như `needsMapping` cho chế độ xem và sửa |
| `data.setColumns` | `{ id, manual, save }` | Lưu `manual` vào bộ dữ liệu, bỏ phân tích đang giữ (`analysis.Forget`) |
| `prefs.get` / `prefs.set` hoặc `columns.saved.list` / `columns.saved.remove` | | Mục Cài đặt |

## 7. Kiểm thử dự kiến

- **.NET:**
  - Tệp giả (hạt giống cố định) có cột "Ngày lấy mẫu KĐ" thay cho "Ngày XNKĐ".
  - `data.import` trả về `needsMapping` với `missing: ["dx"]`.
  - `data.importMapped` ghép cột đó thành `dx` thì nạp được. `analysis.run` cho số phát hiện theo năm bằng đúng tệp đối chứng có cột tên chuẩn.
  - Lần nạp thứ hai, cùng bộ tiêu đề nhưng khác dữ liệu, tự áp dụng mà không hỏi.
  - Đổi thứ tự cột vẫn khớp; thêm một cột thì không khớp.
  - Ghép trùng cột, trùng trường, tên cột không có, thiếu trường bắt buộc đều bị từ chối.
  - Hết hạn hoặc khóa phiên thì tệp đang chờ bị bỏ.
  - Nhật ký không có tên cột hay giá trị ô.
- **Web:**
  - Màn Ghép cột hiện nhóm, gợi ý, ràng buộc, nút Nạp bị tắt khi chưa đủ.
  - Máy chủ giả có tệp mẫu thiếu cột.
- **Oracle:** 15 oracle chạy như cũ, vì tệp đủ cột không đi qua bước ghép.
- **Ảnh:** `docs/ke-hoach/2.0.3/anh/D13_ghep_cot.png` (dữ liệu giả).

## 8. Câu hỏi cần duyệt

- **Q1. Ngày XNKĐ có thành cột bắt buộc không?** Hiện nay, thiếu cột này vẫn nạp được nhưng chỉ số trống. Phép thử nghiệm thu ngầm hiểu là không ghép thì không nạp được.
  - Đề xuất: thiếu cột thì mở màn Ghép cột, nhưng vẫn cho "Nạp tiếp, không có cột này".
  - Nếu duyệt, đây là một mã LECH mới, vì HEAD 1.0 nạp thẳng.
- **Q2. Chỉ mở màn khi thiếu cột bắt buộc?** Đề xuất: đúng vậy. Cột lạ khác chỉ xem được qua liên kết "Cách nhận cột". Nếu muốn mở màn cả khi có cột lạ: mẫu query có nhiều cột HEAD không dùng, nên màn sẽ mở ở gần như mọi lần nạp.
- **Q3. Cho ghép đè một cột HEAD đã nhận đúng không?** Ví dụ tệp có cả "Ngày XNKĐ" lẫn "Ngày XN khẳng định đầu tiên". Đề xuất: cho, ở chế độ xem và sửa.
- **Q4. Lưu cách ghép theo tài khoản hay theo máy?** Đề xuất: theo tài khoản, giống D11.
- **Q5. Mẫu query 76 cột hay 71 cột?** Việc D14 ghi 76 cột. Mã và tài liệu của nhánh này (KB-06) là 71 cột. Nếu đợt 3 (D05–D09, chưa có trên nhánh) đã thêm cột, danh sách trường của màn Ghép cột cần lấy theo bản đó.

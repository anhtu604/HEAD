# C01. Đọc ô ngày Excel theo giá trị ngày (LECH-21)

Người làm: agy (xhigh). Hỏi astra 6.3 (medium) về cách làm ở mục 4 trước khi viết mã.

## 1. Lỗi

Tệp HIV INFO xuất bằng query lưu cột ngày là ô ngày thật của Excel, định dạng số 14 (hiển thị `mm-dd-yy`). Bộ đọc
xlsx chép SheetJS 0.18.5 với `raw: false`, nên lấy **chữ hiển thị** của ô: định dạng 14 ra `m/d/yy`, ví dụ ngày
15/01/2013 thành `1/15/13`. `ViDateParser.Parse` đọc chữ này theo ngày/tháng:

- ngày > 12: `DateFormatWarning` loại "tháng/ngày", `DxDate` = null, hồ sơ không được tính;
- ngày ≤ 12: ngày và tháng bị đảo, không có cảnh báo.

Số đo trên tệp thử 8.403 dòng của chủ dự án (không đưa vào repo): 5.090 hồ sơ (60,6%) có `DxDate` null. Tệp
442.021 dòng: 260.872 hồ sơ "thiếu/sai ngày XNKĐ" (59%). Đổi cột ngày của cùng tệp sang chữ `yyyy-mm-dd` thì còn 0.

HEAD 1.0 cũng đọc như vậy (cùng SheetJS, cùng `raw: false`), nên đây là sai lệch của HEAD 1.0. Đặt mã `LECH-21`.

## 2. Yêu cầu

1. Ô xlsx là ngày (kiểu `d`, hoặc kiểu `n` mang định dạng ngày theo `Ssf.IsDate`) mà định dạng đặt **tháng trước
   ngày** (14, `m/d/yy`, `mm-dd-yy`, `m/d/yyyy`, `mmm d yyyy`…): chữ đưa vào `ImportedTable` là ngày theo dạng
   `dd/mm/yyyy` của chính giá trị ô. Bỏ phần giờ.
2. Ô ngày có định dạng ngày trước tháng (`dd/mm/yyyy`, `d/m/yy`…), ô chữ, ô số định dạng General, tệp CSV: **giữ
   nguyên** như hiện tại.
3. Mọi oracle hiện có phải khớp 100%, không sửa tệp kỳ vọng nào.
4. Thêm dòng `LECH-21` vào Phụ lục B của `docs/HEAD2_THIET_KE.md`: sai lệch, vị trí HEAD 1.0 (SheetJS `safe_format`
   với định dạng 14), cách HEAD 2.0 xử lý, ngày duyệt 17/12/2026. Đánh dấu `// LECH-21` tại chỗ sửa.

## 3. Chỗ sửa

- `src/Head.Import/Xlsx/XlsxReader.cs`: `Compact` (chữ của ô ghi vào `CellEntry`), `SafeFormat`, `IsDateCell`,
  `FormatFallback`.
- `src/Head.Import/Ssf/Ssf.cs`: `IsDate`. Nếu cần, thêm hàm xét thứ tự tháng và ngày trong chuỗi định dạng.
- Không sửa `ViDateParser`: lỗi nằm ở chữ đưa vào, không ở bộ đọc ngày.

## 4. Câu hỏi cho astra trước khi làm

1. Đổi chữ tại `Compact` theo định dạng (yêu cầu 1), hay cho mọi ô ngày đi đường `dd/mm/yyyy`? Cách thứ hai đơn giản
   hơn nhưng có thể đổi chữ hiển thị ở danh sách xuất và làm lệch oracle.
2. Nhận biết "tháng trước ngày" trong chuỗi định dạng thế nào cho đúng với phần `m` vừa là tháng vừa là phút
   (`h:mm`), chữ trong ngoặc kép, mã màu `[Red]`, mã vùng `[$-409]`?
3. Ô ngày có cả giờ (`m/d/yy h:mm`): lấy ngày theo giờ địa phương như HEAD 1.0 (`new Date(y, m-1, d)`), không lệch
   ngày ở UTC+7?

## 5. Kiểm thử (`tests/Head.Parity.Tests`, tệp mới `ImportDateFormatTests.cs`)

Sinh tệp xlsx bằng mã trong kiểm thử (không thêm tệp nhị phân). Mỗi trường hợp một dòng, cột "Ngày XN khẳng định
đầu tiên":

| Ô | Định dạng | Giá trị | Chữ mong đợi | `DxDate` mong đợi |
|---|---|---|---|---|
| số | 14 | 15/01/2013 | `15/01/2013` | 2013-01-15 |
| số | 14 | 05/01/2013 | `05/01/2013` | 2013-01-05 (trước khi sửa: 2013-05-01) |
| số | `mm-dd-yy` | 31/12/2020 | `31/12/2020` | 2020-12-31 |
| số | `m/d/yyyy h:mm` | 02/03/2024 23:30 | `02/03/2024` | 2024-03-02 |
| số | `dd/mm/yyyy` | 05/01/2013 | như hiện tại | 2013-01-05 |
| chữ | | `05/01/2013` | `05/01/2013` | 2013-01-05 |
| số | General | 41279 | như hiện tại | như hiện tại |

Thêm một kiểm thử qua `CaseIntake.Prepare`: 100 dòng định dạng 14, ngày rải đều cả năm, mong đợi 0 hồ sơ `DxDate`
null, 0 `DateFormatWarning` cho cột ngày XNKĐ.

**Chứng minh kiểm thử bắt lỗi:** tạm bỏ phần sửa, chạy lại, ghi vào mô tả commit số kiểm thử đỏ.

## 6. Điều kiện xong

- `dotnet build Head.slnx -c Release` không cảnh báo mới.
- `dotnet test --solution Head.slnx -c Release` xanh, sau khi chạy oracle theo thứ tự trong CI (`oracle/README.md`).
- Mô tả commit nêu: lỗi, cách sửa, số kiểm thử đỏ khi bỏ phần sửa, oracle không đổi.

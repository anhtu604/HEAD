# Nâng cấp từ 2.0.3 và quay về

Mọi số trong tài liệu này là số giả. Bản 2.0.3 dựng từ commit `2bd15d6`, bản mới là nhánh `feature/head-2.1.0-nang-cap`.

## Kết luận

- **Nâng cấp lên bản mới:** không mất tệp, cài đặt, quyết định hay số nào đã lưu. Nếu mỗi tỉnh chỉ có một số ước tính thì mọi kết quả đã tính cũng giữ nguyên, không ngoại lệ. Lược đồ dữ liệu không đổi (vẫn là phiên bản 1).
- **Một chỗ hiện khác sau khi nâng cấp:** nếu 2.0.3 đã lưu hai số ước tính khác nhau dưới hai tên của cùng một tỉnh, bản mới để trống 95 thứ nhất và ghi lý do. Trước khi chọn, cả hai số vẫn còn trong máy. Sau khi chọn, số kia bị thay và chỉ còn trong bản sao lưu. 2.0.3 lấy một trong hai số mà không báo. Cách xử lý ở mục "Việc cần làm sau khi cài".
- **Quay về 2.0.3 tuyệt đối phải dùng bản sao lưu.** Không mở dữ liệu đã dùng với bản mới bằng 2.0.3. 2.0.3 vẫn mở được dữ liệu đã dùng với bản mới và không báo lỗi, nhưng không hiện tệp TT05 năm, chỉ tiêu, số ước tính có năm, và gỡ được tệp TT05 quý.
- **Chọn đúng bản sao lưu:** mỗi lần cài tạo một bản sao lưu riêng. Chỉ chạy `quay-ve.ps1` nằm trong bản sao lưu của lần cài muốn quay lại. Nếu đã cài thử nhiều lần, muốn về 2.0.3 thì dùng bản sao lưu của **lần cài đầu tiên**, không phải bản mới nhất. Các bản sau giữ dữ liệu và tệp HEAD của bản thử trước đó.
- **HEAD tự giữ lại bản cũ (QĐ-T93):** từ 2.1.0, lần đầu một phiên bản mới mở dữ liệu, HEAD chép dữ liệu của bản cũ vào `backup/ban-cu/` trong thư mục dữ liệu trước khi ghi gì ([kết quả](LUU_BAN_CU_KET_QUA.md)). Bản này nằm cùng ổ đĩa với dữ liệu nên không thay cho bản sao lưu để ở nơi khác.
- **Nếu có người mở nhầm bằng 2.0.3:** sửa hoặc xóa một số ước tính không còn làm mất các số có năm. Bản mới lưu số có năm ở khóa riêng `plhiv.estimatesByYear`, 2.0.3 không ghi vào đó ([quy tắc](3B/SO_UOC_TINH.md)). Đây là lớp bảo vệ, không thay cho bản sao lưu.

## Việc cần làm sau khi cài

Báo trước cho người dùng: sau khi nâng cấp, 95 thứ nhất có thể để trống ở tỉnh đã nhập hai số ước tính khác nhau.

1. Mở Tình hình dịch ở tuyến Tỉnh, xem thẻ chuỗi 95-95-95. Không thấy câu "có hai số khác nhau" thì không phải làm gì.
2. Nếu thấy, mở **Báo cáo**, vào **Chỉ tiêu và số ước tính**, chọn thẻ **Số người nhiễm ước tính**.
3. Bấm **"Giữ số này"** ở số đúng. 95 thứ nhất có số trở lại ngay ở mọi màn và báo cáo.

Số được giữ ghi đè lên số kia. Sau khi bấm, số không chọn chỉ còn trong bản sao lưu, nên hãy chép lại trước nếu cần tra về sau.

`cai-dat-thu.ps1` in lại câu nhắc này khi cài xong trên máy đã có dữ liệu.

## Hồ sơ thử

Mã 2.0.3 tạo hai hồ sơ qua đúng các lệnh mà giao diện gọi. **Hồ sơ hai số** có 60.500 và 61.000 dưới hai tên của TP. Hồ Chí Minh, đều chưa ghi năm. **Hồ sơ thông thường** có mỗi tỉnh một số. Phần còn lại giống nhau:

- Tài khoản có mã khôi phục, tự khóa sau 30 phút.
- 1 tệp HIV INFO (1.116 dòng), 2 tệp HMED (213 bệnh nhân), 1 tệp Sổ A6 (47 dòng).
- Quyết định gỡ 2 nhóm gộp trùng.
- Dân số nhập tay và số người nhiễm ước tính chưa có năm, ở tuyến Tỉnh và Trung ương.
- Số so sánh khu vực và toàn quốc, tham số cảnh báo dịch, tùy chọn Phụ lục 4 Thông tư 07.

Hai mục trong yêu cầu không có gì để thử, vì **2.0.3 không lưu** chúng:

- **Kết quả ghép nối đã xác nhận:** 2.0.3 không có bước xác nhận, mỗi lần mở lại ghép từ tệp HIV INFO và HMED. Phép thử so kết quả ghép lại, giống hệt.
- **Thể thức văn bản Nghị định 30:** 2.0.3 chỉ giữ đến khi khóa phiên. Bản mới cũng vậy.

## Kết quả từng bước

| Bước | Kết quả |
|---|---|
| 1. 2.0.3 tạo hồ sơ | Tuyến Tỉnh: 171 ca, 145 còn sống, 94 đang ARV. Trung ương: 1.094 ca, 971 còn sống, 615 đang ARV. HMED: 211 bệnh nhân sau gộp |
| 2. Bản mới mở bản sao hồ sơ hai số | Không giá trị đã lưu nào mất hoặc đổi. Tuyến Tỉnh: 95 thứ nhất để trống vì hồ sơ có hai số 60.500 và 61.000 cho TP. Hồ Chí Minh. Các số khác giữ nguyên. Kết quả có thêm 3 trường ở mỗi tuyến: năm, nguồn của số ước tính và lý do để trống. Từ UX06 (27/12/2026) có thêm 4 trường chỉ tính từ số sẵn có, không lưu vào kho: ca mới theo nhóm (`movement`), số cần thêm để đạt 95% (`lacking`), số đã xét nghiệm tải lượng (`tested`), số có kết quả đọc được (`interpretable`) |
| 2a. Bấm "Giữ số này" ở 61.000 | Chuỗi 95-95-95 và mọi màn trở lại đúng bản chụp 2.0.3. Trong kho, 60.500 được thay bằng 61.000 |
| 2b. Bản mới mở hồ sơ thông thường | Mọi số giữ nguyên, không ngoại lệ. Chỉ thêm các trường mới nói trên |
| 3. Nạp 2 tệp TT05 quý, 1 tệp năm, 2 chỉ tiêu, 2 số người nhiễm có năm, 1 số ước tính nhóm | Đủ |
| 4. Đóng rồi mở lại bằng bản mới | Không khác bước 3 |
| 5. Mở lại bằng 2.0.3 | Mở được, xem bảng dưới |
| 6. Lên lại bản mới, 2.0.3 chỉ mở xem | Không khác bước 4 |
| 7. 2.0.3 sửa một số ước tính, rồi lên lại bản mới | **Còn cả 2 số người nhiễm có năm.** Chỉ số vừa sửa đổi, từ 61.000 thành 62.000. Chỉ tiêu, số ước tính nhóm, tệp TT05 còn |
| 8. Bản mới nạp lại 2 tệp HMED (có thêm ngày điều trị lao, G07e), rồi mở bằng 2.0.3 | Mọi số như bước 1 |

Bước 2 so toàn bộ kết quả các màn Tình hình dịch, Gộp trùng, Cảnh báo, Phụ lục 4 Thông tư 07, Phân tích HMED, Ghép nối và chuỗi 95-95-95, ở tuyến Tỉnh và Trung ương.

### Từng trường khác nhau, giá trị cũ và mới

Mỗi bản chụp 2.0.3 có 158.925 giá trị. Các bảng dưới liệt kê **mọi** chỗ khác với bản mới. Tên trường ở tuyến Tỉnh và Trung ương nằm trong thẻ chuỗi 95-95-95 (`analysis.run/epi/cascade`).

**Hồ sơ hai số khác nhau (60.500 và 61.000)**

| Tuyến, trường | 2.0.3 | Bản mới, vừa nâng cấp | Sau khi giữ 61.000 |
|---|---|---|---|
| Tỉnh, `estimate` (số ước tính) | 61000 | trống | 61000, bằng 2.0.3 |
| Tỉnh, `rates[0]` (95 thứ nhất) | 0.002377049180327869 | trống | 0.002377049180327869, bằng 2.0.3 |
| Tỉnh, `estimateYear` (năm) | chưa có trường | trống | trống |
| Tỉnh, `estimateSource` (nguồn) | chưa có trường | trống | chuỗi rỗng |
| Tỉnh, `estimateConflict` (lý do) | chưa có trường | "Số người nhiễm ước tính chưa ghi năm có hai số khác nhau (60.500 và 61.000), cần giữ lại một số." | trống |
| Trung ương, `estimateYear` | chưa có trường | trống | trống |
| Trung ương, `estimateSource` | chưa có trường | chuỗi rỗng | chuỗi rỗng |
| Trung ương, `estimateConflict` | chưa có trường | trống | trống |
| Cài đặt, `plhiv.estimates`, khóa "Thành phố Hồ Chí Minh" | 60500 | 60500 | 61000, do số được giữ ghi đè |

Các trường còn lại của thẻ 95-95-95 không đổi ở cả ba lần chụp:

| Trường | Tỉnh | Trung ương |
|---|---|---|
| `estimate` | xem bảng trên | 250000 |
| `alive` | 145 | 971 |
| `treated` | 94 | 615 |
| `suppressed` | 17 | 94 |
| `rates[0]` | xem bảng trên | 0.003884 |
| `rates[1]` | 0.6482758620689655 | 0.6333676622039135 |
| `rates[2]` | 0.18085106382978725 | 0.15284552845528454 |

**Hồ sơ thông thường (mỗi tỉnh một số):** không giá trị nào đổi hoặc mất. Tuyến Tỉnh vẫn là `estimate` 61000 và `rates[0]` 0.002377049180327869. Chỉ thêm ba trường mới ở mỗi tuyến: `estimateYear` trống, `estimateSource` chuỗi rỗng, `estimateConflict` trống.

**Các cặp bước còn lại**

| Cặp bước | Mọi chỗ khác |
|---|---|
| 3 và 4: bản mới đóng rồi mở lại | Không có |
| 1 và 5: 2.0.3 mở hồ sơ đã qua bản mới | Thêm ba khóa cài đặt `plhiv.estimatesByYear`, `tt05.targets`, `tt05.estimates`. Danh sách tệp có thêm 3 tệp TT05; 4 tệp cũ giống hệt |
| 4 và 6: 2.0.3 chỉ mở xem | Không có |
| 6 và 7: 2.0.3 sửa một số ước tính | `plhiv.estimates`, khóa "Hồ Chí Minh\|Thành phố Hồ Chí Minh": 61000 thành 62000. Số có năm 2025 (64000) và 2026 (65000) còn nguyên |
| 1 và 8: 2.0.3 mở tệp HMED do bản mới lưu | Danh sách tệp có thêm 2 lần nạp HMED mới (mã 5, 6); 2 lần nạp cũ (mã 2, 3) chuyển sang không dùng. Vì vậy thứ tự tệp khi đếm dòng nguồn cũng đổi. Cài đặt và mọi kết quả hai tuyến giống hệt |

Ở hai cặp 1–5 và 1–8, lệnh chạy tay chỉ đối chiếu tự động đường dẫn của danh sách tệp, không đối chiếu giá trị. Phần mô tả danh sách tệp ở hai dòng đó được so riêng trên bản chụp.

### Dùng 2.0.3 trên dữ liệu đã qua bản mới

| Phần | Khi mở bằng 2.0.3 |
|---|---|
| Tài khoản, tệp HIV INFO, HMED, Sổ A6 | Dùng được như trước |
| Các màn cũ, quyết định gộp trùng, dân số, cài đặt | Ra đúng số như trước khi nâng cấp |
| Số ước tính chưa có năm | Dùng được |
| Số ước tính có năm | Không hiện, vẫn còn trong dữ liệu kể cả khi sửa một số ước tính khác |
| Chỉ tiêu, số ước tính nhóm | Không hiện, vẫn còn trong dữ liệu |
| Tệp TT05 quý | Thẻ Thông tư 05 chỉ hiện 1 tệp dù đang có 2. Nút Gỡ gỡ được tệp này. Bấm "Chọn tệp mới" thì báo "Bản này chưa nạp được nguồn dữ liệu này" |
| Tệp TT05 năm | Không hiện. Tệp đã gỡ hiện ở "Lần nạp trước" với tên nguồn là `tt05year` |

## Một tỉnh ghi theo hai cách

Tệp HIV INFO có thể ghi một tỉnh theo hai cách, ví dụ "Hồ Chí Minh" và "Thành phố Hồ Chí Minh". Số ước tính 2.0.3 lưu dưới cả hai tên nay được nhận là số của tỉnh, dùng chung ở Tình hình dịch, phần Chỉ tiêu, Word tỉnh và NĐ30. Trước đây số này không vào phần Chỉ tiêu và Word tỉnh.

## Chạy lại phép thử

Phần chạy trong CI trên cả ba hệ điều hành là `UpgradeTests`: mở hai hồ sơ mẫu do 2.0.3 tạo (`tests/Head.App.Tests/Fixtures/head-2.0.3` và `head-2.0.3-mot-so`), so mọi số với bản chụp của 2.0.3, giữ lại một số, nạp TT05, đóng rồi mở lại (các bước 2, 2a, 2b, 3, 4). Chỗ được phép khác ghi đích danh từng đường dẫn, giá trị cũ và mới. Khác thêm bất kỳ chỗ nào, kể cả trong thẻ 95-95-95, đều báo đỏ.

Các bước dùng 2.0.3 (1, 5, 6, 7, 8) chỉ chạy tay, vì CI không dựng 2.0.3:

```bash
bash tools/upgrade/thu-nang-cap.sh /tmp/thu-nang-cap
```

Thư mục đưa vào phải trống. Lệnh in chỗ khác nhau giữa từng cặp bước và thoát mã 1 nếu khác danh sách ghi đích danh trong tập lệnh. Thêm `--fixture` để ghi lại hồ sơ mẫu.

## Lệnh cài và lệnh quay về

`build/cai-dat-thu.ps1` và `build/quay-ve.ps1` phải để cùng một thư mục khi cài.

```powershell
powershell -ExecutionPolicy Bypass -File cai-dat-thu.ps1 -TepMoi "D:\Tải về\HEAD_moi.exe" -SHA256 <64 ký tự> -TepHeadCu "D:\HEAD\HEAD.exe"
```

- **Tệp HEAD cũ:** 2.0.3 là một tệp để ở đâu cũng được, nên cần chỉ bằng `-TepHeadCu`. Máy có dữ liệu mà không chỉ tệp cũ thì lệnh dừng.
- **Bản mới** nằm ở `%LOCALAPPDATA%\Programs\HEAD\HEAD.exe`. Tệp cũ ở nơi khác được sao lưu và để nguyên tại chỗ.
- **Bản sao lưu** nằm ở `%LOCALAPPDATA%\HEAD-sao-luu\<ngày giờ>`, có sẵn `quay-ve.ps1` bên trong. Dữ liệu trong đó vẫn mã hóa, mở bằng mật khẩu cũ. Tệp khóa rỗng `head.lock` không được sao lưu, HEAD tự tạo lại.
- **Thư mục tạm `webview-tmp`** ngay ở gốc thư mục dữ liệu cũng không được sao lưu hay so khớp. Nó có thể còn tệp bị giữ sau khi đóng HEAD và có đường dẫn dài hơn 260 ký tự. Hai lệnh để nguyên thư mục này tại chỗ, không xóa. Thư mục trùng tên nằm sâu hơn vẫn được sao lưu.
- **Không xóa được tệp HEAD cũ sau khi cài xong** (`HEAD.exe.cu`): lệnh báo thành công kèm cảnh báo và đường dẫn. Lần cài sau tự dọn tệp này nếu một bản sao lưu còn nguyên từng tệp có `HEAD-cu.exe` trùng SHA256. Không trùng thì dừng, không xóa.
- **Trong lúc cài**, lệnh giữ `head.lock` nên HEAD không mở lên được giữa chừng.
- **Khi quay về**, bản sao được chép ra cạnh thư mục dữ liệu và so từng tệp trước. Sau đó từng mục ở gốc thư mục dữ liệu được chuyển sang `HEAD.truoc-quay-ve-<ngày giờ>`, rồi bản cũ được đặt vào. Lệnh giữ `head.lock` suốt lúc chuyển nên HEAD không mở lên giữa chừng. Tệp HEAD mới cũng được giữ lại với tên tương tự.
- **Dữ liệu nhập sau khi cài** không có trong bản quay về, chỉ còn trong thư mục được giữ lại.

### Lệnh quay về bị ngắt giữa chừng

**Nếu lệnh bị ngắt giữa chừng, đừng mở HEAD và đừng tạo tài khoản mới. Chạy lại đúng lệnh này.** Cả hai lệnh đều in câu này.

- **Vì sao không được mở HEAD:** khi thư mục dữ liệu thiếu `keystore.json`, HEAD mời tạo tài khoản mới và xóa `head.db` đang có. Vì vậy lệnh chuyển `keystore.json` sau cùng ở cả hai chiều. Khi chuyển đi, dữ liệu hiện tại không lúc nào nằm lại mà thiếu tệp này. Khi đặt về, có tệp này nghĩa là các tệp cũ đã về đủ.
- **Chạy lại** thì lệnh làm từ đầu bằng bản sao lưu. Bản sao lưu chỉ được đọc nên vẫn nguyên.
- **Có thể còn sót** `HEAD.dang-khoi-phuc-<giờ>` cạnh thư mục dữ liệu, cùng `HEAD.exe.dang-khoi-phuc-<giờ>` và `HEAD.lnk.dang-khoi-phuc-<giờ>` cạnh tệp HEAD và lối tắt. Đây là bản chép dở của lần bị ngắt, có dữ liệu mã hóa và chiếm chỗ ổ đĩa. Lệnh nêu tên thư mục sót nhưng không tự xóa. Chỉ xóa bằng tay sau khi đã quay về xong và mở được HEAD.
- **Dữ liệu của bản mới có thể nằm ở nhiều thư mục** `HEAD.truoc-quay-ve-<giờ>`, vì mỗi lần chạy tạo một thư mục. Lệnh liệt kê các thư mục này. Hãy giữ tất cả nếu còn cần số nhập sau khi cài.

### Kết quả thử trên Windows

`tools/ci/thu-cai-dat.ps1` chạy trong mỗi lượt CI trên Windows, một lần bằng Windows PowerShell 5.1 và một lần bằng PowerShell 7. Mỗi lần 54 ca. Dữ liệu là hồ sơ giả ở trên, đường dẫn có dấu cách, dấu `[ ]` và tiếng Việt. Sau mỗi ca lỗi, mọi tệp ở nơi để dữ liệu, bản cài và lối tắt được so SHA256 với lúc trước khi chạy.

| Nhóm | Ca thử | Kết quả |
|---|---|---|
| Cài bị dừng | Sai SHA256; SHA256 thiếu ký tự; không chỉ tệp HEAD cũ; thiếu chỗ trống; nơi sao lưu nằm trong thư mục dữ liệu | Giữ nguyên mọi tệp |
| HEAD đang mở | `head.lock` bị giữ; tệp HEAD cũ đang chạy; HEAD thật mở trên thư mục dữ liệu | Dừng, không tắt HEAD |
| Lỗi giữa chừng khi cài | Tệp dữ liệu bị giữ; ổ đĩa đầy khi đang chép (ổ ảo 16 MB); không thay được tệp HEAD; không ghi được lối tắt | Trả lại như trước, không để bản sao lưu dở |
| Cài được | Thay tệp cũ tại chỗ; tệp cũ ở nơi khác; máy chưa từng cài | Bản mới đúng SHA256, dữ liệu không đổi |
| `webview-tmp` còn tệp bị giữ và đường dẫn hơn 260 ký tự | Cài; quay về, trong lúc tệp vẫn bị giữ | Đều xong. `webview-tmp` nguyên tại chỗ, các tệp khác giống ban đầu |
| Không xóa được `HEAD.exe.cu` | Cài khi tệp cũ đang được nạp vào bộ nhớ; cài lần sau; tệp sót không trùng bản sao lưu nào; bản sao lưu giữ tệp đó đã hỏng | Lần đầu mã 0 kèm cảnh báo; lần sau tự dọn rồi cài được; hai ca cuối dừng, giữ nguyên mọi tệp |
| Quay về bị dừng | HEAD đang mở; tệp dữ liệu bị giữ; lỗi sau khi đã đổi tên dữ liệu; thiếu chỗ trống; bản sao lưu hỏng; không phải bản sao lưu | Giữ nguyên mọi tệp |
| Quay về bị tắt đột ngột | Tắt tiến trình sau từng bước trong 16 bước, có một ca tắt hai lần liền, rồi chạy lại | Lần nào chạy lại cũng khôi phục đủ từng tệp. Mọi tệp của bản mới còn trong các thư mục được giữ lại |
| Quay về được | Chạy đúng câu lệnh đã in ra | Từng tệp giống ban đầu, dữ liệu của bản mới được giữ lại |

Hai lỗi lộ ra khi thử trên Windows, đã sửa: câu lệnh quay về in ra không chạy được bằng PowerShell 5.1; tệp dữ liệu bị chương trình khác giữ thì lời báo không nói đúng lý do. Bộ thử nay kiểm cả lời báo của từng ca lỗi.

Nhật ký từng ca nằm ở bước "Thử lệnh cài và lệnh quay về (Windows)" của mỗi lượt CI, PowerShell 5.1 trước, PowerShell 7 sau. Nhật ký 31 ca trước khi có các ca `webview-tmp` và `HEAD.exe.cu`, tại `efd2a4f`: [phần Windows của run 51468552957](https://github.com/anhtu604/head/actions/runs/51468552957/job/159051613431), mỗi bản bắt đầu ở dòng "Chạy bằng powershell 5.1" và "Chạy bằng pwsh 7". Lỗi do Windows báo thì phần sau tên bước là lời của Windows, theo ngôn ngữ của máy.

## Chưa thử

**Phải thử trước khi cho cài:**

- Mở tệp Word có câu lý do hai số khác nhau bằng Microsoft Word.
- Xem màn Chỉ tiêu và số ước tính, màn Tình hình dịch trên Windows.
- Đọc chữ tiếng Việt do hai lệnh in ra trong cửa sổ Windows PowerShell 5.1 thật. CI chỉ đọc lời in bằng UTF-8 qua chương trình, không nhìn cửa sổ.
- Chép câu lệnh quay về có đường dẫn tiếng Việt từ cửa sổ đó, dán vào cửa sổ mới rồi chạy lại. CI chạy đúng câu lệnh đã in nhưng không qua bước chép và dán.
- Cài bằng tệp HEAD 2.1.0 đóng gói thật và mở bằng cách bấm lối tắt. Bộ thử dùng tệp giả làm tệp HEAD.
- Các đường dẫn mặc định trong `%LOCALAPPDATA%` và màn hình nền, vì bộ thử không được đụng tới thư mục thật.

Các mục khác:

- Mở và dùng bằng cửa sổ của bản 2.0.3 đã phát hành trên Windows. Phần 2.0.3 ở trên thử bằng mã nguồn: phần xử lý dữ liệu chạy trên Linux, màn Nguồn dữ liệu dựng riêng với dữ liệu đó.
- Máy mất điện thật. Bộ thử tắt đột ngột lệnh quay về, nhưng không thử trường hợp ổ đĩa chưa kịp ghi xong.
- Lệnh **cài** bị tắt giữa chừng. Lệnh này chỉ đọc dữ liệu, không chuyển; bản sao lưu đã xong thì vẫn dùng được.
- Phần mềm diệt virus hoặc chính sách của cơ quan chặn chạy tập lệnh.

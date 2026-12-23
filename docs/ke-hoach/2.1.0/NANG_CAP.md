# Nâng cấp từ 2.0.3 và quay về

Mọi số trong tài liệu này là số giả. Bản 2.0.3 dựng từ commit `2bd15d6`, bản mới là nhánh `feature/head-2.1.0-nang-cap`.

## Kết luận

- **Nâng cấp lên bản mới:** không mất gì. Mọi giá trị 2.0.3 đã lưu và đã tính đều giữ nguyên. Lược đồ dữ liệu không đổi (vẫn là phiên bản 1).
- **Quay về 2.0.3 phải dùng bản sao lưu.** 2.0.3 vẫn mở được dữ liệu đã dùng với bản mới và không báo lỗi. Nhưng khi người dùng sửa hoặc xóa **một** số ước tính người nhiễm bằng 2.0.3, nó ghi lại cả bảng và **xóa hết các số ước tính có ghi năm**, không báo gì. Lỗi nằm trong 2.0.3 đã phát hành nên không sửa được từ bản mới.

## Hồ sơ thử

Mã 2.0.3 tạo hồ sơ này qua đúng các lệnh mà giao diện gọi:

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
| 2. Bản mới mở bản sao | Không giá trị nào mất hoặc đổi. Kết quả có thêm 2 trường mới ở mỗi tuyến: năm và nguồn của số ước tính |
| 3. Nạp 2 tệp TT05 quý, 1 tệp năm, 2 chỉ tiêu, 2 số người nhiễm có năm, 1 số ước tính nhóm | Đủ |
| 4. Đóng rồi mở lại bằng bản mới | Không khác bước 3 |
| 5. Mở lại bằng 2.0.3 | Mở được, xem bảng dưới |
| 6. Lên lại bản mới, 2.0.3 chỉ mở xem | Không khác bước 4 |
| 7. 2.0.3 sửa một số ước tính, rồi lên lại bản mới | **Mất cả 2 số người nhiễm có năm.** Chỉ tiêu, số ước tính nhóm, tệp TT05 còn |

Bước 2 so toàn bộ kết quả các màn Tình hình dịch, Gộp trùng, Cảnh báo, Phụ lục 4 Thông tư 07, Phân tích HMED, Ghép nối và chuỗi 95-95-95, ở tuyến Tỉnh và Trung ương.

### Dùng 2.0.3 trên dữ liệu đã qua bản mới

| Phần | Khi mở bằng 2.0.3 |
|---|---|
| Tài khoản, tệp HIV INFO, HMED, Sổ A6 | Dùng được như trước |
| Các màn cũ, quyết định gộp trùng, dân số, cài đặt | Ra đúng số như trước khi nâng cấp |
| Số ước tính chưa có năm | Dùng được |
| Số ước tính có năm | Không hiện, không báo. Bị xóa khi sửa hoặc xóa một số ước tính bất kỳ |
| Chỉ tiêu, số ước tính nhóm | Không hiện, vẫn còn trong dữ liệu |
| Tệp TT05 quý | Thẻ Thông tư 05 chỉ hiện 1 tệp dù đang có 2. Nút Gỡ gỡ được tệp này. Bấm "Chọn tệp mới" thì báo "Bản này chưa nạp được nguồn dữ liệu này" |
| Tệp TT05 năm | Không hiện. Tệp đã gỡ hiện ở "Lần nạp trước" với tên nguồn là `tt05year` |

## Một chỗ hụt ở bản mới, chưa sửa

Tệp HIV INFO có thể ghi một tỉnh theo hai cách, ví dụ "Hồ Chí Minh" và "Thành phố Hồ Chí Minh". Khi đó số ước tính nhập ở 2.0.3 được lưu dưới cả hai tên. Số này vẫn còn và vẫn dùng ở màn Tình hình dịch, nhưng **không hiện ở phần Chỉ tiêu và số ước tính, và không vào báo cáo Word tỉnh**. Ngược lại, số có năm nhập ở phần Chỉ tiêu cũng không vào màn Tình hình dịch.

Đề xuất: coi khóa gồm nhiều tên của cùng một tỉnh là số của tỉnh đó. Việc này đổi cách lấy số đã nghiệm thu ở 3B nên chờ quyết định.

## Chạy lại phép thử

Phần chạy trong CI trên cả ba hệ điều hành là `UpgradeTests`: mở hồ sơ mẫu do 2.0.3 tạo (`tests/Head.App.Tests/Fixtures/head-2.0.3`), so mọi số với bản chụp của 2.0.3, nạp TT05, đóng rồi mở lại (các bước 2 đến 4).

Các bước dùng 2.0.3 (1, 5, 6, 7) chỉ chạy tay, vì CI không dựng 2.0.3:

```bash
bash tools/upgrade/thu-nang-cap.sh /tmp/thu-nang-cap
```

Thư mục đưa vào phải trống. Lệnh in chỗ khác nhau giữa từng cặp bước. Thêm `--fixture` để ghi lại hồ sơ mẫu.

## Lệnh cài và lệnh quay về

`build/cai-dat-thu.ps1` và `build/quay-ve.ps1` phải để cùng một thư mục khi cài.

```powershell
powershell -ExecutionPolicy Bypass -File cai-dat-thu.ps1 -TepMoi "D:\Tải về\HEAD_moi.exe" -SHA256 <64 ký tự> -TepHeadCu "D:\HEAD\HEAD.exe"
```

- **Tệp HEAD cũ:** 2.0.3 là một tệp để ở đâu cũng được, nên cần chỉ bằng `-TepHeadCu`. Máy có dữ liệu mà không chỉ tệp cũ thì lệnh dừng.
- **Bản mới** nằm ở `%LOCALAPPDATA%\Programs\HEAD\HEAD.exe`. Tệp cũ ở nơi khác được sao lưu và để nguyên tại chỗ.
- **Bản sao lưu** nằm ở `%LOCALAPPDATA%\HEAD-sao-luu\<ngày giờ>`, có sẵn `quay-ve.ps1` bên trong. Dữ liệu trong đó vẫn mã hóa, mở bằng mật khẩu cũ. Tệp khóa rỗng `head.lock` không được sao lưu, HEAD tự tạo lại.
- **Trong lúc cài**, lệnh giữ `head.lock` nên HEAD không mở lên được giữa chừng.
- **Khi quay về**, bản sao được chép ra cạnh thư mục dữ liệu và so từng tệp trước, rồi mới đổi tên dữ liệu hiện tại thành `HEAD.truoc-quay-ve-<ngày giờ>`. Tệp HEAD mới cũng được giữ lại với tên tương tự.
- **Dữ liệu nhập sau khi cài** không có trong bản quay về, chỉ còn trong thư mục được giữ lại.

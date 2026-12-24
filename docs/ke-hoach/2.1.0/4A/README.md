# Bản nộp 4a · Word Viện và Trung ương

**Chờ nghiệm thu.** Nhánh `feature/tt05-word-vien-tw`, chưa gộp vào `dev/head-2.1.0`. Mọi số đều giả, sinh từ hạt giống cố định.

## Tệp Word

Chín tháng đầu năm 2026, 34 tỉnh giả. Do đúng mã xuất của ứng dụng dựng. Ảnh chụp từ LibreOffice.

| Trường hợp | Tệp | Mọi trang |
|---|---|---|
| Viện đủ nguồn | [Vien-du-nguon.docx](Vien-du-nguon.docx) | [ảnh](anh/word_Vien-du-nguon.png) |
| Viện đủ nguồn, vài tỉnh thiếu như mockup | [Vien-du-nguon-vai-tinh-thieu.docx](Vien-du-nguon-vai-tinh-thieu.docx) | [ảnh](anh/word_Vien-du-nguon-vai-tinh-thieu.png) |
| Viện chưa có HIV INFO | [Vien-chua-co-HIV-INFO.docx](Vien-chua-co-HIV-INFO.docx) | [ảnh](anh/word_Vien-chua-co-HIV-INFO.png) |
| Trung ương đủ nguồn | [Trung-uong-du-nguon.docx](Trung-uong-du-nguon.docx) | [ảnh](anh/word_Trung-uong-du-nguon.png) |
| Trung ương chưa có HIV INFO | [Trung-uong-chua-co-HIV-INFO.docx](Trung-uong-chua-co-HIV-INFO.docx) | [ảnh](anh/word_Trung-uong-chua-co-HIV-INFO.png) |
| Chỉ có HIV INFO | [Chi-co-HIV-INFO.docx](Chi-co-HIV-INFO.docx) | [ảnh](anh/word_Chi-co-HIV-INFO.png) |
| Thiếu quý | [Thieu-quy.docx](Thieu-quy.docx) | [ảnh](anh/word_Thieu-quy.png) |
| Thiếu tỉnh | [Thieu-tinh.docx](Thieu-tinh.docx) | [ảnh](anh/word_Thieu-tinh.png) |
| Thiếu số ước tính: một tỉnh chưa có, một tỉnh có hai số chưa chọn | [Thieu-so-uoc-tinh.docx](Thieu-so-uoc-tinh.docx) | [ảnh](anh/word_Thieu-so-uoc-tinh.png) |

## Ảnh màn hình

Giao diện thật. Số và câu chữ chép từ kết quả của phần C# trên dữ liệu giả. Chưa chụp trên cửa sổ HEAD ở Windows.

| Màn | Sáng | Tối |
|---|---|---|
| Màn Báo cáo tuyến Trung ương | [ảnh](anh/01_the_bao_cao_TW_sang.png) | [ảnh](anh/01_the_bao_cao_TW_toi.png) |
| Hộp thoại Xuất Word, tuyến Viện | [ảnh](anh/02_hop_thoai_Vien_sang.png) | [ảnh](anh/02_hop_thoai_Vien_toi.png) |
| Hộp thoại Xuất Word, Trung ương | [ảnh](anh/03_hop_thoai_TW_sang.png) | [ảnh](anh/03_hop_thoai_TW_toi.png) |
| Số ước tính theo tỉnh, Viện | [ảnh](anh/04_so_uoc_tinh_Vien_sang.png) | [ảnh](anh/04_so_uoc_tinh_Vien_toi.png) |
| Số ước tính theo tỉnh, 34 tỉnh | [ảnh](anh/05_so_uoc_tinh_TW_sang.png) | [ảnh](anh/05_so_uoc_tinh_TW_toi.png) |
| Nạp Excel, hỏi khi trùng số đã có | [ảnh](anh/06_nap_excel_so_trung_sang.png) | [ảnh](anh/06_nap_excel_so_trung_toi.png) |
| Nạp Excel, báo từng ô sai | [ảnh](anh/07_nap_excel_o_sai_sang.png) | [ảnh](anh/07_nap_excel_o_sai_toi.png) |
| Sửa tay | [ảnh](anh/08_sua_tay_sang.png) | [ảnh](anh/08_sua_tay_toi.png) |

## Cách làm

- `Tt05Region.cs` (Head.Engine) tính một lần: tổng, tỷ lệ từng tỉnh, số tỉnh có đủ số, thứ tự và lý do không xếp, số phát hiện. Word chỉ trình bày. Excel và PowerPoint ở 4b dùng lại phần này.
- `Tt05Bridge.Region.cs` kiểm tuyến và địa bàn ở phía C#. Gọi thẳng lệnh với tỉnh hoặc Viện ngoài địa bàn thì bị từ chối.
- Số ước tính theo tỉnh lưu ở `plhiv.estimatesByYear`. Nạp và sửa tay ở hai tuyến này không ghi vào `plhiv.estimates`.
- Không đổi lược đồ dữ liệu.

## Hai cách xử lý đề bài yêu cầu nêu

**Hai tỉnh bằng nhau.** HEAD so tử số và mẫu số bằng phép nhân số nguyên, không so số đã làm tròn. Bằng nhau thật thì xếp theo thứ tự tỉnh trong danh mục, cũng là thứ tự ở mục III của báo cáo. Khi chỗ bằng nhau nằm ở vị trí thứ 5, dưới bảng có ghi chú. Kết quả không phụ thuộc thứ tự nạp tệp.

**Dưới 10 tỉnh được xếp.** Chia đôi danh sách: nửa trên vào bảng cao nhất, nửa dưới vào bảng thấp nhất. Số tỉnh lẻ thì bảng cao nhất nhiều hơn một. Ví dụ 7 tỉnh thì 4 và 3. Không tỉnh nào ở cả hai bảng.

## Khác mockup

| Khác | Lý do |
|---|---|
| So cùng kỳ tính tập tỉnh riêng cho từng chỉ số. Mockup dùng chung một tập 16 tỉnh | Một tỉnh thiếu ô Methadone vẫn đủ số xét nghiệm. Dưới bảng ghi số tỉnh của từng loại |
| Tách "thiếu quý" và "có ô trống" trong ghi chú | Hai việc cần cách bổ sung khác nhau |
| Danh sách tỉnh thiếu dài thì gom theo cùng khoảng thiếu, thiếu ở mọi tỉnh thì ghi "cả N tỉnh" | Ghi chú không dài quá nửa trang |
| Phụ lục ghi Bảng 6 cho trẻ được dự phòng ARV. Mockup ghi Bảng 7 | Mockup ghi nhầm, số nằm ở Bảng 6 |
| Ký hiệu văn bản của ba Viện ngoài miền Bắc để "/BC-…" | Chưa có ký hiệu chính thức |

## Điểm tự chọn cần duyệt

1. **Tỉnh thiếu quý cuối: Word tỉnh và Word Viện khác nhau ở PrEP.** Viện và Trung ương để trống "Còn dùng PrEP cuối kỳ" theo mockup. Word tỉnh vẫn in số của quý trước kèm ghi chú thiếu quý. Chưa sửa Word tỉnh. Đủ quý thì số của 34 tỉnh khớp nhau.
2. 95 thứ nhất của vùng để trống khi thiếu số ước tính của một tỉnh. Thiếu HIV INFO của một tỉnh thì vẫn cộng các tỉnh có số và ghi dấu (*).
3. Biểu đồ Methadone và PrEP chỉ cộng tỉnh đủ cả hai số ở cả 5 quý.
4. Phát hiện ở mục V đếm trên dòng tỉnh, trong các quý của kỳ, bỏ quy tắc đang ẩn và nhóm chỉ để biết. Mỗi tỉnh nêu tối đa hai phát hiện chính. Bảng cơ sở tối đa 10 dòng, chỉ có ở Viện.
5. Hộp thoại của Viện và Trung ương đếm "Cần sửa" giống mục V. Tuyến Tỉnh chỉ đếm ở số được dùng trong báo cáo.
6. Số ước tính cũ chưa ghi năm mà có hai giá trị: người dùng nhập số có năm để thay, HEAD không chọn hộ.
7. Tệp Excel số ước tính chỉ nhận số nguyên, không nhận tên tỉnh trước sáp nhập.

## Kiểm thử

- `oracle/tt05-region.cjs` tính lại độc lập từ tệp giả. `RegionWordTests` (17 ca) so mọi bảng số, biểu đồ và thứ tự trong 16 trường hợp Word. Bảng phát hiện và phụ lục không nằm trong phép so này.
- Số của từng tỉnh trong 34 tỉnh ở báo cáo vùng bằng số trong Word tỉnh cùng kỳ.
- `Tt05RegionTests` (6 ca) kiểm quyền, địa bàn, nạp Excel, hai số chưa chọn, ca trùng và ba tuyến ra cùng số.
- Tám tệp Word tỉnh của 3B giống từng byte với `dev/head-2.1.0` `5674aa0`.
- Kiểm thử cũ `OnlyTheProvinceTierMayReportAndSetTargets` đổi thành `CommuneTierMayNotReportOrSetTargets`, vì Viện và Trung ương nay được phép. Tuyến xã vẫn bị chặn.

### Các phép làm sai cố ý

Sửa sai mã trên bản sao rồi chạy lại. Cả 19 đều báo đỏ.

| Nhóm | Phép làm sai |
|---|---|
| Đề bài yêu cầu | Lấy trung bình các tỉnh thay cho tổng; xếp tỉnh thiếu quý; xếp tỉnh có mẫu số 19; xếp tỉnh trên 100%; bỏ dấu (*) ở tỷ lệ; bỏ dấu (*) ở số đếm; nhầm địa bàn Viện; tự chọn một trong hai số ước tính |
| Tính và xếp | Tính 95 thứ nhất dù thiếu ước tính; so cùng kỳ cả tỉnh thiếu kỳ; biểu đồ quý cộng tỉnh thiếu quý; một tỉnh ở cả hai bảng; PrEP dùng quý khác khi thiếu quý cuối; tỉnh bằng nhau xếp ngược danh mục |
| Quyền và lưu | Bỏ kiểm địa bàn; lưu ước tính ngoài địa bàn; ghi lại `plhiv.estimates`; nhận tên tỉnh cũ; Trung ương dùng ca chưa gộp trùng |

Phép cuối lần đầu không bị bắt vì dữ liệu giả chưa có ca trùng. Đã thêm ca trùng rồi chạy lại.

### Thời gian và bộ nhớ

Trung ương đủ 34 tỉnh, bản Debug trên máy Linux. Tệp giả có 7 quý, báo cáo dùng 5 quý.

| Ca HIV INFO | Lần xuất | Thời gian | Bộ nhớ tăng thêm lúc cao nhất |
|---|---|---|---|
| 250.000 | Lần đầu, gồm giải mã và gộp trùng | 15,6 giây | 1.123 MB |
| 250.000 | Lần sau | 0,65 giây | 129 MB |
| 3.400 | Lần đầu | 1,0 giây | 131 MB |

Chưa đo trên Windows và bản Release.

## Chưa làm, chưa xác minh

- Chưa mở bằng Microsoft Word. Phần "Sửa dữ liệu" của biểu đồ và vị trí nhãn vạch mục tiêu: **chưa xác minh**.
- Vạch mục tiêu và vạch khu vực là hình vẽ đặt trên biểu đồ. Sửa dữ liệu trong Word thì vạch không tự dời.
- Word Trung ương nhắc "xem trong tệp Excel". Tệp này có ở 4b.
- Dòng "đã chỉnh, khác mặc định" cạnh ngưỡng làm ở bước Cài đặt ngưỡng.

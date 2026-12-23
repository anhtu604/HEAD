# Số người nhiễm ước tính: nhận theo tỉnh và chỗ lưu

**Chờ nghiệm thu.** Nhánh `feature/tt05-so-uoc-tinh`, tách từ `dev/head-2.1.0` tại `150e3a2`. Tất cả số liệu đều giả.

## Số nào dùng cho tỉnh nào

Một hàm duy nhất, `PlhivArea.Whole` trong `src/Head.Engine/Tt05/PlhivEstimate.cs`. Màn Tình hình dịch, phần Chỉ tiêu, Word tỉnh, NĐ30 và tệp Excel chỉ tiêu đều dùng hàm này.

| Tên đã lưu cùng số | Dùng cho |
|---|---|
| Chỉ gồm các cách viết của tên tỉnh hiện nay: "Hồ Chí Minh", "Thành phố Hồ Chí Minh", "TP. Hồ Chí Minh" | Cả tỉnh hiện nay |
| Gồm đủ các tỉnh trước sáp nhập | Cả tỉnh hiện nay |
| Chỉ có tỉnh cũ, thiếu một phần, lẫn tỉnh khác, hoặc địa bàn dưới tỉnh | Chỉ đúng địa bàn đó ở Tình hình dịch |

| Kho đang có | Hỏi số của | Trước | Nay |
|---|---|---|---|
| Hồ Chí Minh và Thành phố Hồ Chí Minh = 60.500 | TP. Hồ Chí Minh | Không có | 60.500 |
| Bình Dương = 5.000 | TP. Hồ Chí Minh | 5.000 | Không có |
| TP. Hồ Chí Minh năm 2026 = 60.500 | Riêng Bình Dương | 60.500 | Không có |
| Bình Dương = 5.000, Thành phố Hồ Chí Minh = 60.500, đều chưa có năm | TP. Hồ Chí Minh | 5.000 | 60.500 |

Số của một phần tỉnh vẫn nằm trong kho. Phần Chỉ tiêu ghi "Đã có số nhập cho Bình Dương: 5.000. Chưa dùng vì chưa gồm cả tỉnh hiện nay." ([ảnh](anh/14-so-mot-phan-tinh.png)). HEAD không cộng các số này.

## Nhiều số cho cùng tỉnh, cùng năm

- **Bằng nhau:** coi là một số, lấy nguồn của số có ghi nguồn.
- **Khác nhau:** phần Chỉ tiêu hiện từng số kèm tên đã lưu, nguồn, ngày nhập (nếu có) và nút "Giữ số này" ([ảnh](anh/13-hai-so-khac-nhau.png)). Đến khi chọn, 95 thứ nhất để trống ở Tình hình dịch, Word tỉnh và NĐ30, kèm lý do. Không lấy số năm trước. Tệp Excel có số của năm đó thì HEAD hỏi trước khi lưu.
- **Sửa hoặc xóa:** áp dụng cho mọi tên của tỉnh ở năm đó.

## Chỗ lưu

| Khóa cài đặt | Nội dung |
|---|---|
| `plhiv.estimates` | Số chưa ghi năm, đúng dạng 2.0.3 đọc được |
| `plhiv.estimatesByYear` | Số có năm. 2.0.3 không biết khóa này nên không ghi đè |

Bản thử 2.1.0 từng ghi số có năm vào `plhiv.estimates`. HEAD vẫn đọc được, rồi chuyển sang khóa mới ở lần ghi kế tiếp, trong một giao dịch. Cùng tỉnh, cùng năm có ở cả hai nơi thì lấy khóa mới.

Đây chỉ là lớp bảo vệ khi có người mở nhầm bằng 2.0.3. Cách quay về vẫn là dùng bản sao lưu bằng `quay-ve.ps1`.

## Phép thử

`tests/Head.Parity.Tests/PlhivAreaTests.cs`, `tests/Head.App.Tests/Tt05PlhivTests.cs` và một phép ở `ProvinceReport.test.tsx`. Tám tệp Word mẫu giống từng byte so với 3B.

Làm sai cố ý trên bản sao, cả 20 lỗi đều bị bắt:

| Nhóm | Làm sai |
|---|---|
| Quy tắc 1 | Bỏ hẳn |
| Quy tắc 2 | Bỏ hẳn; chỉ cần có một tỉnh cũ |
| Quy tắc 3 | Mọi tên cùng tỉnh hiện nay là cả tỉnh; lẫn tỉnh khác vẫn nhận; khóa một phần khớp theo tỉnh; không báo số của một phần tỉnh |
| Hai số khác nhau | Tự lấy số đầu; lùi về năm trước; sửa một tên; xóa một tên; tệp Excel không hỏi; Word không ghi lý do; NĐ30 không ghi lý do |
| Chỗ lưu | Ghi số có năm vào khóa cũ; không đọc khóa cũ; trùng thì giữ cả hai; chuyển mà không chép; chép mà không gỡ; ghi ngoài giao dịch |

## Chưa thử

- Chưa sửa số bằng chính bản 2.0.3 rồi mở lại. Phép thử ở đây ghi lại `plhiv.estimates` theo cách 2.0.3 làm. Lượt chạy thật nằm ở phần nâng cấp.
- Chưa mở tệp Word có câu lý do bằng Microsoft Word, chưa xem hai màn trên Windows.

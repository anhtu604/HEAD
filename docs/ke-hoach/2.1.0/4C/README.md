# 4c: Cài đặt ngưỡng kiểm tra Thông tư 05

Nhánh `feature/tt05-nguong`, tách từ `dev/head-2.1.0` tại `5674aa0`. Ảnh dùng số liệu giả.

## Cách hoạt động

Sáu quy tắc "Nên xem lại" cho sửa phần trăm: B4-08, B4-09, B3-06, B2-08, B8-04, K-01. Các quy tắc khác không sửa được, kể cả khi gọi thẳng lệnh.

- **Nơi dùng:** màn Kiểm tra số liệu, số phát hiện ở Tổng quan, phần Giải thích quy tắc và tệp Excel kết quả kiểm tra dùng cùng một ngưỡng. Tuyến xã cũng vậy.
- **Giới hạn:** từ 0,1 đến 100, tối đa hai chữ số lẻ. Một ô sai thì không lưu ô nào.
- **Số tối thiểu:** cố định 20, riêng K-01 là 30 (QĐ-T83). Cạnh mỗi ngưỡng có câu "Đơn vị ít hơn không được cảnh báo, cần tự xem."
- **Lưu:** khóa cài đặt mới `tt05.thresholds`, riêng từng máy. Không đổi lược đồ dữ liệu. Chỉ lưu ngưỡng khác mặc định.
- **Ngưỡng đã lưu bị hỏng:** HEAD dùng mặc định cho quy tắc đó và báo ở Cài đặt, màn Kiểm tra và tệp Excel.
- **Chưa chỉnh hoặc đã khôi phục:** kết quả và tệp Excel kết quả kiểm tra giống từng byte với trước khi chỉnh.
- **Tệp Excel** ghi "đã chỉnh, khác mặc định" cạnh ngưỡng đã sửa.
- **Word Viện và Trung ương**, mục V, có bảng nêu từng ngưỡng khác mặc định: mức đang dùng, mức mặc định và câu "đã chỉnh, khác mặc định". Ngưỡng đã lưu bị hỏng thì mục V ghi đang dùng mặc định. Không chỉnh gì thì tệp Word giống từng byte với trước.
- **Quy tắc vừa chỉnh vừa tắt hiển thị:** bảng ghi thêm là quy tắc đó không được đếm.

Ví dụ trong Giải thích quy tắc viết cho mức mặc định. Khi ngưỡng đã chỉnh, HEAD thêm "Ví dụ theo ngưỡng mặc định 90%." để không hiểu nhầm.

Màn Chỉ tiêu và số ước tính có thêm câu "Số không giữ sẽ bị thay." khi một tỉnh có nhiều số.

## Khác mockup

| Chỗ | Mockup | Bản này | Lý do |
|---|---|---|---|
| Ô "Chỉ xét khi có từ" | Sửa được | Chỉ hiện chữ, kèm câu nhắc tự xem | QĐ-T83 |
| Tên B2-08 và K-01 | Tên rút gọn | Tên đang dùng ở màn Kiểm tra | Một quy tắc chỉ có một tên |
| Câu sau khi lưu | "HEAD đang kiểm tra lại số liệu đã mở" | "Màn Kiểm tra số liệu, tệp kết quả kiểm tra và Word tuyến Viện, Trung ương dùng ngưỡng mới" | HEAD tính lại khi mở màn, không chạy ngầm lúc bấm Lưu |
| Chân thẻ | "Báo cáo xuất từ máy này ghi rõ" | "Tệp kết quả kiểm tra và Word tuyến Viện, Trung ương xuất từ máy này ghi rõ điều đó" | Nêu đúng những tệp có ghi ngưỡng |

## Phép làm sai đã thử

11 phép đều báo đỏ: màn Kiểm tra, Tổng quan, Giải thích, Excel tỉnh hoặc Excel xã dùng ngưỡng mặc định; nhận số ngoài giới hạn; lưu một phần khi có ô sai; cho sửa mã ngoài danh sách; ngưỡng hỏng mà không báo; lưu cả mức mặc định; đổi số tối thiểu.

Bốn phép từng lọt nay có kiểm thử và đều báo đỏ: đổi ngưỡng rồi mở lại báo cáo mà vẫn dùng số đã nhớ; phần tính cho Word chạy bằng ngưỡng mặc định; Tổng quan của xã chạy bằng ngưỡng mặc định; xã không báo ngưỡng đã lưu bị hỏng.

## Chưa làm

- Chưa thử trên Windows bằng tay.

## Ảnh

| Trạng thái | Sáng | Tối |
|---|---|---|
| Mặc định | ![](anh/1_mac_dinh_sang.png) | ![](anh/1_mac_dinh_toi.png) |
| Đã chỉnh, vừa lưu | ![](anh/2_da_chinh_sang.png) | ![](anh/2_da_chinh_toi.png) |
| Nhập sai | ![](anh/3_nhap_sai_sang.png) | ![](anh/3_nhap_sai_toi.png) |
| Khôi phục | ![](anh/4_khoi_phuc_sang.png) | ![](anh/4_khoi_phuc_toi.png) |
| Ngưỡng đã lưu bị hỏng | ![](anh/5_nguong_hong_sang.png) | ![](anh/5_nguong_hong_toi.png) |

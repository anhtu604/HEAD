# G07b–G07d · Thử đối chiếu nguồn TT05

[Thiết kế](DOI_CHIEU_NGUON.md) · [Giao diện sáng](anh/G07d_sang.png) · [Giao diện tối](anh/G07d_toi.png)

**TT05 chỉ có số tổng hợp.** Cột Đếm lại lấy từ HMED hoặc HIV INFO. Mở ô này để xem các mã đã góp vào số đếm. Chênh lệch giữa hai tổng không cho biết chính xác ca nào thiếu hay thừa.

## Cách thử trên tệp giả

1. Dùng hồ sơ thử ở tuyến Tỉnh, chọn Cần Thơ. Vào Nguồn dữ liệu và nạp `hmed.xlsx` vào HMED, `hiv.xlsx` vào HIV INFO. Ngày sửa tệp HIV INFO cần từ 14/03/2026 trở đi. HEAD hiển thị cả ngày chẩn đoán mới nhất để người kiểm tra tự đánh giá độ phủ.
2. Vào Thông tư 05, nạp `match.xlsx`, chọn Đối chiếu nguồn. Kỳ thử từ 15/12/2025 đến hết 14/03/2026. Cả tám dòng tỉnh phải khớp. Chọn tỉnh để xem cơ sở. Chỉ đánh giá mục Đối chiếu nguồn vì các tệp thử cố ý không điền những cột khác.
3. Mở số đếm X-01 rồi kiểm tra tệp mã riêng. Mở Excel tổng hợp và xem trang Đối chiếu nguồn. Trang này không được chứa mã ca. Thử hủy xuất trước bước xác nhận.
4. Nạp thêm một tệp dưới đây rồi chọn đúng tệp đó. Xem trạng thái, mở Giải thích và kiểm tra số phép bị bỏ qua. Một số mã dùng chung cột TT05 nên thay một ô có thể làm hai mã cùng lệch.

| Mã | Cột TT05 | Tệp giả và kết quả cần thấy |
|---|---|---|
| X-01 | B4, 65 | match có 20 người, gồm chuyển đến và ca đổi cơ sở sau ngày chốt. X-01 lệch. edge giảm 1 trên 20, đúng 5%. beyond giảm 2, cần rà soát. |
| X-02 | B4, 23 | match có 20 người bắt đầu lần đầu. X-02 lệch. edge giảm 2 trên 20, đúng 10%. beyond giảm 3. missing có 0, vẫn so. |
| X-03a | B4, 58 | X-03a thay số so với một ca kết thúc đợt vì tử vong tại ngày 14. Lệch chỉ để tham khảo. |
| X-03b | B4, 58 | X-03b so với một ca có ngày kết thúc ARV trùng ngày tử vong. missing có thêm cơ sở đủ kỳ HIV INFO dù chưa đủ kỳ HMED. |
| X-04a | B4, 72 + 86 | X-04a lệch. match có 20 người, một người xét nghiệm nhiều lần. edge đúng 10%, beyond vượt thêm một đơn vị. |
| X-04b | B4, 79 + 93 | X-04b và edge có mẫu số 19, không nâng lên R. match tính 19 kết quả mới nhất dưới 1.000, loại kết quả đúng 1.000. |
| C-03 | B4, 23 | C-03 lệch so với 20 ca chẩn đoán. Có tên tỉnh cũ, ca thiếu tỉnh và bản ghi trùng. |
| X-05 | B2, 180 | X-05 lệch so với cùng tập ca chẩn đoán. Thử bốn ngày 14, 15 tháng 12 và 14, 15 tháng 3. |

Các tệp trong bảng có đuôi `.xlsx`. Tệp `missing.xlsx` có một cơ sở chưa ghép, một cơ sở có ngày khám cuối trước ngày chốt, X-01 trống và X-02 bằng 0. Thử thêm bằng cách không nạp nguồn hoặc chọn tệp chỉ có dòng tỉnh. HEAD phải báo thiếu nguồn hoặc yêu cầu nạp hay chọn tệp liệt kê. Không cộng ngầm giữa các tệp TT05.

## Quyết định và giới hạn

- Theo chủ dự án, chỉ cộng hai phía ở các cơ sở đã ghép và đủ kỳ. Không có cơ sở đủ kỳ thì không so. Hiển thị số đã ghép và số đủ kỳ. X-03b tính khi bắt đầu ARV không sau ngày tử vong và ngày kết thúc trống hoặc không trước ngày tử vong.
- Tỉnh và Viện được xem và xuất riêng mã từ nguồn đã nạp. Ngoại lệ cho Viện chỉ trong TT05. TW đối chiếu C-03 và X-05. Tuyến xã không mở màn này. Xuất mã phải xác nhận và ghi nhật ký định danh. Không có họ tên trong tệp xuất mã.
- Tự ghép khi tên chuẩn hóa trùng duy nhất. HIV INFO không có tỉnh điều trị nên dùng tính duy nhất trên toàn tệp. Xếp gợi ý theo độ giống tên, không dùng gợi ý để tính trước khi xác nhận. Nếu hai đơn vị cùng trỏ vào một tên nguồn thì không dùng tên đó để cộng hai lần.
- Số lệch có dấu bằng TT05 trừ nguồn, tỷ lệ dùng trị tuyệt đối chia số lớn hơn. Khi cùng bằng 0 hiển thị khớp. Mức, ngưỡng và tỉnh chẩn đoán là phương án tạm chờ chuyên trách. Chưa gồm C-02, X-06–X-08, G07e, 95-95-95 hay chỉnh ngưỡng trong Cài đặt.
- Ảnh chụp dùng giao diện web mô phỏng ở quý II. Kiểm thử xử lý thật dùng tệp giả quý I. Chưa đánh giá độ phủ trên tệp nghiệp vụ thực tế.

## Tái lập

Chạy `node oracle/make-synth-tt05.cjs`, `node oracle/tt05-boundary.cjs` rồi `node oracle/make-synth-tt05-sources.cjs`. Tệp ở `oracle/out/tt05-sources`, seed 20261214. `Tt05SourceTests` đọc các Excel thật của bộ giả và so từng tập mã với manifest JS. `Tt05BridgeTests` kiểm cả khâu nhập vào CSDL mã hóa, quyền, khóa phiên và hai dạng xuất.

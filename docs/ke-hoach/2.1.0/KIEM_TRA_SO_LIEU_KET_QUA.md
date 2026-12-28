# Kiểm tra số liệu TT05: kết quả làm lại

Theo [bản giao việc](KIEM_TRA_SO_LIEU_GIAO_VIEC.md), QĐ-T91 và QĐ-T92. Trạng thái: chờ nghiệm thu. Mọi số trong tài liệu và kiểm thử là số giả.

## Màn mới

- Màn chính chỉ có tên tệp, Đổi tệp, Xuất Excel, Thêm, ba nhóm, ô tìm và danh sách theo đơn vị.
- Mục Thêm: So với tệp khác, Đối chiếu nguồn, Báo cáo năm (khi đã nạp), Phép kiểm chưa chạy được, Giải thích và tắt quy tắc.
- Vẫn báo ngay trên đầu: bảng thiếu hoặc sai tiêu đề, ngưỡng đã lưu bị hỏng, quý của xã chưa chọn tệp, báo cáo năm có chỗ cần xem, số quy tắc đang tắt.
- Khung chi tiết đọc `tt05.finding` khi mở, mỗi lần 10 phép so. Giao diện không tính lại số nào.
- Mã quy tắc và mức chỉ còn ở Excel. Trong phần giải thích quy tắc, mã nằm cuối mỗi mục.

## 54 ca của trang kiểm tra cũ

Tệp và kết quả mong đợi ở `tests/tt05-54-ca`, giữ nguyên từng byte. Kiểm thử `Tt05LegacyCaseTests` tự thêm ô gộp ở tiêu đề và thay tên đơn vị trước khi đọc, bộ đọc không nới. 34 ca giống hoàn toàn về ô và mức. 20 ca khác có chủ đích, trong đó ca 29, 43, 45 trang cũ báo mà HEAD không báo.

| Ca | Khác thế nào | Lý do |
| --- | --- | --- |
| 5 | thêm | Trang cũ tự đổi chữ " 1e2 " thành số 100. HEAD báo số đang lưu dạng chữ để đơn vị sửa ô (S-06). |
| 7 | khác mức, thêm | B1-01 là phép cộng nên ở nhóm Cần sửa. B1-02 báo thêm nhóm thường không nhận bơm kim tiêm, trang cũ không có quy tắc này. |
| 8 | khác mức | Số Bảng 1 cộng dồn từ đầu năm, không được giảm (QĐ-T17), nên B1-03 ở nhóm Cần sửa. |
| 14 | thêm | Trang cũ cho tắt cả nhóm quy tắc xét nghiệm. HEAD tắt từng quy tắc khi hiển thị, bộ kiểm tra vẫn tính đủ. |
| 18 | thêm | HEAD có thêm B4-09: bỏ trị và tử vong quá 3% số đầu quý (QĐ-T55). Trang cũ không có quy tắc này. |
| 19 | thêm | Như ca 18, thêm B4-09. |
| 21 | khác mức | B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35). |
| 22 | khác mức | B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35). |
| 23 | khác mức | B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35). |
| 24 | khác mức | B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35). |
| 25 | khác mức | B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35). |
| 26 | khác mức | B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35). |
| 29 | thiếu | Mốc hằng năm chỉ có 10 kết quả, dưới mẫu số tối thiểu 20 (QĐ-T55). Mốc 6 tháng có 100.000 kết quả thì hai bên cùng báo. |
| 37 | thiếu, thêm | Trùng tên đơn vị: HEAD báo S-03 một dòng cho cả tệp, nêu tên đơn vị và quý thay vì nêu ô; mức Nên xem lại. |
| 42 | khác mức | Trẻ dự phòng ARV có thể sinh ở quý trước hoặc nơi khác (QĐ-T51), nên B6-02 ở nhóm Chỉ để biết. |
| 43 | thiếu | HEAD so số dương tính trong quý với số mẹ bắt đầu ARV trong quý, cột E + F (QĐ-T48), không so cột C gồm cả người điều trị từ trước. |
| 45 | thiếu | Như ca 43, so theo cột E + F (QĐ-T48). |
| 47 | khác mức | Còn mẫu PCR chưa có kết quả thì tổng lớn hơn các kết quả cộng lại, nên B7-01 ở nhóm Nên xem lại (QĐ-T54). |
| 50 | khác mức | B8-01 là phép cộng nên ở nhóm Cần sửa. |
| 52 | thiếu, thêm | Cùng phát hiện sai tiêu đề Bảng 2. HEAD nêu tên cột không tìm thấy, không nêu ô, vì HEAD tìm cột theo tiêu đề. |

## Giới hạn

- Ô lỗi nằm ở dòng nhãn quý (dòng tổng) không được báo, vì HEAD không dùng dòng này.
- Tệp nạp trước bản này phải nạp lại mới thấy ô lỗi công thức.

## Đề xuất: xuất bản sao Excel tô đỏ (chưa làm)

HEAD hiện chỉ lưu số đã đọc trong hồ sơ, không giữ tệp gốc, nên không thể tự dựng lại đúng tệp gốc.

1. Khi bấm xuất, người dùng chọn lại tệp gốc trên máy. HEAD so dấu vân tay, khác tệp đã nạp thì từ chối.
2. HEAD chép tệp sang tên mới, tệp gốc chỉ mở để đọc.
3. Trong bản sao, chỉ thêm kiểu nền đỏ vào các ô của nhóm Cần sửa, sửa thẳng phần kiểu trong gói xlsx. Không ghi lại giá trị, công thức, ô gộp hay độ rộng cột.
4. Kiểm thử: mọi phần khác trong gói giống từng byte, mọi ô có cùng giá trị và công thức, tệp gốc không đổi.

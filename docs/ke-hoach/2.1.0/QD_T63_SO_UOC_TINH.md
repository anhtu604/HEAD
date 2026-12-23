# QĐ-T63 · Nhập tay số ước tính quần thể

**Đã nghiệm thu** tại `fb9f531`. Chủ dự án duyệt mockup ngày 23/12/2026, kèm 5 bổ sung ở cuối. Ảnh màn hình thật ở mục Ảnh. Khung màn chụp từ HEAD chạy dữ liệu giả, phần mới chèn thêm. Kích thước 1100×700.

## Mockup

| Màn | Sáng | Tối |
|---|---|---|
| Nút nhập ở khối Độ bao phủ giảm hại | [ảnh](anh/G11_mockup_uoc_tinh_0_nut_nhap_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_0_nut_nhap_toi.png) |
| Chưa có số nào | [ảnh](anh/G11_mockup_uoc_tinh_1_chua_co_so_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_1_chua_co_so_toi.png) |
| Số nhập tay khác số trong tệp | [ảnh](anh/G11_mockup_uoc_tinh_2_khac_so_tep_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_2_khac_so_tep_toi.png) |
| Năm chưa xác nhận cột | [ảnh](anh/G11_mockup_uoc_tinh_3_chua_xac_nhan_cot_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_3_chua_xac_nhan_cot_toi.png) |
| Ô nhập sai | [ảnh](anh/G11_mockup_uoc_tinh_4_nhap_sai_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_4_nhap_sai_toi.png) |
| Tuyến Trung ương chọn tỉnh | [ảnh](anh/G11_mockup_uoc_tinh_5_trung_uong_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_5_trung_uong_toi.png) |
| Sau khi lưu | [ảnh](anh/G11_mockup_uoc_tinh_6_sau_khi_luu_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_6_sau_khi_luu_toi.png) |

## Cách xử lý đã duyệt

1. Bấm Xóa chỉ làm trống ô. Bấm Lưu thì HEAD mới xóa số đã lưu. Bấm Hủy thì không đổi gì.
2. Còn ô sai thì không lưu cả bảng, để không có số nào lưu dở.
3. Dấu chấm và khoảng trắng chỉ được ngăn hàng nghìn: nhận "1.200" và "1 200", báo lỗi "12.5" và "12,5".
4. Danh sách năm gồm các năm có số Thông tư 05 đã nạp.
5. Viện và Trung ương đang xem nhiều tỉnh thì phải chọn tỉnh trong bảng rồi mới nhập được.

## Bổ sung khi duyệt

1. Tỉnh sáp nhập ghi rõ "Nhập số của toàn tỉnh hiện nay, gồm … trước sáp nhập". Tệp thiếu số của tỉnh cũ thì cột "Số trong tệp" ghi "Thiếu số của x trong y tỉnh cũ".
2. Đổi năm, đổi tỉnh, Hủy, Esc hoặc bấm ra ngoài khi còn số chưa lưu thì hỏi "Lưu", "Bỏ thay đổi" hoặc "Ở lại".
3. Có nguồn mà ô số trống thì báo lỗi cạnh ô. Xóa làm trống cả số và nguồn.
4. Khối Độ bao phủ giảm hại chỉ có một nút: thiếu số thì nút lớn ở dưới, đủ số thì nút nhỏ ở hàng trên.
5. Ghi chú bản gộp năm 2025 ghi ngược chỉ hiện khi còn nhóm phụ nữ bán dâm hoặc nam quan hệ tình dục đồng giới dùng số trong tệp.

## Chỗ lưu

Cài đặt `tt05.estimates` trong CSDL của tài khoản, là danh sách `Tt05TypedEstimate`: mã tỉnh hiện nay, năm, nhóm, số, ngày nhập, nguồn. Tệp Excel mẫu (G13) sẽ ghi vào cùng chỗ này. Sửa số hoặc nguồn thì ngày nhập đổi theo, hàng không sửa giữ ngày cũ.

## Ảnh

Màn hình thật ở 1100×700, dữ liệu giả.

| Màn | Sáng | Tối |
|---|---|---|
| Khối thiếu số ước tính | [ảnh](anh/QD_T63_thieu_so_sang.png) | [ảnh](anh/QD_T63_thieu_so_toi.png) |
| Chưa có số nào | [ảnh](anh/QD_T63_chua_co_so_sang.png) | [ảnh](anh/QD_T63_chua_co_so_toi.png) |
| Số nhập tay khác số trong tệp | [ảnh](anh/QD_T63_khac_so_tep_sang.png) | [ảnh](anh/QD_T63_khac_so_tep_toi.png) |
| Sau khi lưu | [ảnh](anh/QD_T63_sau_khi_luu_sang.png) | [ảnh](anh/QD_T63_sau_khi_luu_toi.png) |
| Năm chưa xác nhận cột | [ảnh](anh/QD_T63_chua_xac_nhan_cot_sang.png) | [ảnh](anh/QD_T63_chua_xac_nhan_cot_toi.png) |
| Ô nhập sai, nguồn không có số | [ảnh](anh/QD_T63_nhap_sai_sang.png) | [ảnh](anh/QD_T63_nhap_sai_toi.png) |
| Tỉnh sáp nhập | [ảnh](anh/QD_T63_tinh_sap_nhap_sang.png) | [ảnh](anh/QD_T63_tinh_sap_nhap_toi.png) |
| Hỏi khi còn số chưa lưu | [ảnh](anh/QD_T63_hoi_chua_luu_sang.png) | [ảnh](anh/QD_T63_hoi_chua_luu_toi.png) |
| Trung ương chọn tỉnh để nhập | [ảnh](anh/QD_T63_trung_uong_nhap_sang.png) | [ảnh](anh/QD_T63_trung_uong_nhap_toi.png) |
| Trung ương có 3 tỉnh dùng số nhập tay | [ảnh](anh/QD_T63_trung_uong_sang.png) | [ảnh](anh/QD_T63_trung_uong_toi.png) |
| So sánh địa bàn | [ảnh](anh/QD_T63_trung_uong_so_sanh_sang.png) | [ảnh](anh/QD_T63_trung_uong_so_sanh_toi.png) |

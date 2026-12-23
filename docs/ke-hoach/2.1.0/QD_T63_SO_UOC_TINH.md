# QĐ-T63 · Nhập tay số ước tính quần thể

Mockup chờ chủ dự án duyệt, chưa viết giao diện. Khung màn chụp từ HEAD chạy dữ liệu giả, phần mới chèn thêm. Kích thước 1100×700.

| Màn | Sáng | Tối |
|---|---|---|
| Nút nhập ở khối Độ bao phủ giảm hại | [ảnh](anh/G11_mockup_uoc_tinh_0_nut_nhap_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_0_nut_nhap_toi.png) |
| Chưa có số nào | [ảnh](anh/G11_mockup_uoc_tinh_1_chua_co_so_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_1_chua_co_so_toi.png) |
| Số nhập tay khác số trong tệp | [ảnh](anh/G11_mockup_uoc_tinh_2_khac_so_tep_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_2_khac_so_tep_toi.png) |
| Năm chưa xác nhận cột | [ảnh](anh/G11_mockup_uoc_tinh_3_chua_xac_nhan_cot_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_3_chua_xac_nhan_cot_toi.png) |
| Ô nhập sai | [ảnh](anh/G11_mockup_uoc_tinh_4_nhap_sai_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_4_nhap_sai_toi.png) |
| Tuyến Trung ương chọn tỉnh | [ảnh](anh/G11_mockup_uoc_tinh_5_trung_uong_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_5_trung_uong_toi.png) |
| Sau khi lưu | [ảnh](anh/G11_mockup_uoc_tinh_6_sau_khi_luu_sang.png) | [ảnh](anh/G11_mockup_uoc_tinh_6_sau_khi_luu_toi.png) |

## Cách xử lý đề xuất

1. Bấm Xóa chỉ làm trống ô. Bấm Lưu thì HEAD mới xóa số đã lưu. Bấm Hủy thì không đổi gì.
2. Còn ô sai thì không lưu cả bảng, để không có số nào lưu dở.
3. Dấu chấm và khoảng trắng chỉ được ngăn hàng nghìn: nhận "1.200" và "1 200", báo lỗi "12.5" và "12,5".
4. Danh sách năm gồm các năm có số Thông tư 05 đã nạp.
5. Viện và Trung ương đang xem nhiều tỉnh thì phải chọn tỉnh trong bảng rồi mới nhập được.

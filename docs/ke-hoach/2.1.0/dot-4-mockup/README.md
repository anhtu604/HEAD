# Đợt 4 · Mockup Word Viện và Trung ương, Excel, PowerPoint, Cài đặt ngưỡng

Chờ chủ dự án duyệt. Chưa viết mã chức năng.

Mọi số trong thư mục này là **số giả**, sinh từ một hạt giống cố định. Tên tỉnh là tên thật, số và tên cơ sở là giả. Kỳ mẫu là 9 tháng/2026. Mockup cố ý để Cao Bằng thiếu quý II và Lai Châu thiếu quý III, để thấy cách ghi khi thiếu số.

## Tệp xem

| Phần | Tệp | Ảnh tổng quan |
|---|---|---|
| Word Viện, 8 trang | [Mau_Word_Vien.pdf](Mau_Word_Vien.pdf) | [ảnh](anh/word-VIEN.png) |
| Word Trung ương, 7 trang | [Mau_Word_TW.pdf](Mau_Word_TW.pdf) | [ảnh](anh/word-TW.png) |
| Excel | [Tỉnh](Mau_Excel_Tinh.xlsx), [Viện](Mau_Excel_Vien.xlsx), [Trung ương](Mau_Excel_TW.xlsx) | mở tệp |
| PowerPoint | [Tỉnh](Mau_PowerPoint_Tinh.pdf), [Viện](Mau_PowerPoint_Vien.pdf), [Trung ương](Mau_PowerPoint_TW.pdf) | [Tỉnh](anh/powerpoint-TINH.png), [Viện](anh/powerpoint-VIEN.png), [Trung ương](anh/powerpoint-TW.png) |
| Cài đặt ngưỡng | | [mặc định](anh/caidat-1_mac_dinh_sang.png), [đã chỉnh](anh/caidat-2_da_chinh_sang.png), [nhập sai](anh/caidat-3_nhap_sai_sang.png), [khôi phục](anh/caidat-4_khoi_phuc_sang.png), [mặc định, nền tối](anh/caidat-1_mac_dinh_toi.png), [đã chỉnh, nền tối](anh/caidat-2_da_chinh_toi.png) |

## Khác nhau giữa các tuyến

| | Tỉnh | Viện | Trung ương |
|---|---|---|---|
| Word | Đã có ở 3B | Bảng 18 tỉnh, 4 biểu đồ xếp thứ tự đủ các tỉnh | Bảng 4 Viện và 34 tỉnh, 4 bảng 5 tỉnh cao nhất và thấp nhất |
| Excel | 7 trang, có Theo cơ sở và Tiến độ chỉ tiêu | 8 trang, có Số theo tỉnh, Tỷ lệ theo tỉnh, Xếp thứ tự | 9 trang, thêm Theo Viện |
| PowerPoint | 8 trang | 7 trang | 8 trang |
| Cơ sở | Có | Chỉ ở phần rà soát, với tỉnh đã nạp tệp liệt kê | Không có |

## Cách ghi số dùng chung

- Ô trống là chưa có số. Mẫu số dưới 20 thì Word ghi tử số/mẫu số, Excel để trống tỷ lệ và ghi lý do.
- Số của khu vực hoặc cả nước là tổng các tỉnh đã có. Dấu (*) và cột "Số tỉnh có đủ số" cho biết còn thiếu.
- So cùng kỳ chỉ tính trên các tỉnh đủ số ở cả hai kỳ. Biểu đồ theo quý chỉ cộng các tỉnh có đủ cả 5 quý.
- Tỷ lệ gộp là tổng tử số chia tổng mẫu số, không phải trung bình các tỉnh.
- Báo cáo không gắn nhãn tốt hay xấu cho tỉnh. Câu nhận xét chỉ nêu số, phần còn lại để người dùng viết.

## Câu cần chủ dự án quyết định

1. **Tỷ lệ dương tính, tỷ trọng theo nhóm, tỷ lệ bỏ trị và tử vong (CS-01, CS-02, CS-05).** QĐ-T61 chỉ cho dùng trong Word tuyến Tỉnh, nên mockup không có. Đề xuất: giữ như vậy.
2. **Xếp thứ tự tỉnh theo tỷ lệ nào.** Mockup dùng bốn tỷ lệ: 95 thứ hai, tải lượng dưới 1.000 bản sao/ml, mới ARV được điều trị lao tiềm ẩn, còn dùng PrEP cuối kỳ. Đề xuất: dùng bốn tỷ lệ này.
3. **Trung ương nêu 5 tỉnh cao nhất và thấp nhất, hay cả 34 tỉnh.** Đề xuất: Word nêu 5 và 5, Excel có đủ 34.
4. **Số ước tính người nhiễm của từng tỉnh ở Viện và Trung ương.** 95 thứ nhất cần đủ số này, thiếu một tỉnh là để trống. Đề xuất: cho nạp một tệp Excel mỗi tỉnh một dòng, vẫn sửa tay được.
5. **Ngưỡng nào được chỉnh.** Mockup có 6 ngưỡng của QĐ-T55. B4-05, B4-10, B7-04, B8-03, K-02 và K-03 cũng có ngưỡng nhưng QĐ-T55 không nêu. Đề xuất: giữ cố định 6 ngưỡng này. B9-02 chưa làm nên chưa đưa vào.
6. **Báo cáo khi ngưỡng đã chỉnh.** Đề xuất: Word và Excel ghi "đã chỉnh, khác mặc định" cạnh ngưỡng, để hai máy ra kết quả khác nhau thì biết lý do.

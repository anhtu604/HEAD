# Bản duyệt 3A · Báo cáo Word tuyến Tỉnh

Bản thử chín tháng đầu năm 2026 của tỉnh giả An Hòa. TT05 chốt ngày 14/09, HIV INFO chốt ngày 30/09. Tất cả số liệu đều giả.

| Bản | Word | Ảnh từng trang | Bảng | Biểu đồ |
|---|---|---|---:|---:|
| Đủ nguồn | [Tải Word](Tinh-du-nguon.docx) | [29 trang](Tinh-du-nguon/) | 27 | 23 |
| Chỉ TT05 quý | [Tải Word](Tinh-chi-TT05-quy.docx) | [22 trang](Tinh-chi-TT05-quy/) | 23 | 11 |

**Hai thiết kế tĩnh** gồm [hộp thoại Xuất Word](Xuat-Word.png) và [màn nạp chỉ tiêu năm](Chi-tieu-nam.png). Tên tệp, số phát hiện và tình huống trùng số trong thiết kế là ví dụ giả.

## Các trang cần xem

- [Giảm hại theo dịch vụ](Tinh-du-nguon/Trang-13.png), [số từng nhóm](Tinh-du-nguon/Trang-14.png) và [bao phủ cả năm trước](Tinh-du-nguon/Trang-15.png). Dữ liệu thử có tỷ lệ trên 100%, giữ nguyên kết quả. Không tính bao phủ chín tháng.
- [Xét nghiệm theo nhóm](Tinh-du-nguon/Trang-21.png) và [điều trị theo cơ sở](Tinh-du-nguon/Trang-22.png). Cột điều trị trong ngày để trống.
- [PCR và lao tiềm ẩn](Tinh-du-nguon/Trang-23.png). Trục bên phải là tỷ lệ trong biểu đồ PCR. Đường nét đứt là mục tiêu 90% trong biểu đồ lao tiềm ẩn.
- [Chỉ tiêu năm](Tinh-du-nguon/Trang-27.png). BHYT có số năm 2025 nên không tính tiến độ năm 2026. Các số tài chính giả rất nhỏ, giữ đủ chữ số sau khi đổi sang triệu đồng.
- [Ba mục tiêu khi đủ nguồn](Tinh-du-nguon/Trang-28.png) và [khi chỉ có TT05 quý](Tinh-chi-TT05-quy/Trang-21.png). Hai cột đầu cần HIV INFO. Cột thứ ba vẫn tính được.

## Phạm vi bản thử

Dùng bộ số giả `tinh` từ `oracle/tt05-indicators.cjs` cho các quý, tệp liệt kê cơ sở và báo cáo năm. Đổi tên địa bàn để minh họa hai khu vực giả. Hồ sơ HIV INFO tạo với hạt giống 20261223, qua bộ chuẩn hóa và tổng hợp có sẵn. Số nhập tay và chỉ tiêu được đặt trong bộ dữ liệu thử. Có ba năm số liệu TT05, trong đó năm cuối chỉ dùng chín tháng. Báo cáo giữ năm phần theo mẫu, không nhúng tệp mẫu.

Biểu đồ cột và tròn dùng các mẫu tô của Word (lưới hoa thị, sóng, chấm, gạch ngắt, hình thoi, ca rô, sọc chéo, lưới vuông). LibreOffice thay một số họa tiết bằng nét gạch gần nhất nên ảnh xem trước có thể khác Word. Đường dùng nét liền với điểm tròn và nét đứt với điểm hình thoi. Đã xem trên màn hình ở thang xám, chưa in giấy.

Mỗi biểu đồ là DrawingML với một sổ Excel nhúng. Đã đối chiếu điểm vẽ với dữ liệu trong sổ, kiểm tra cấu trúc bằng Open XML SDK và mở cả hai tệp bằng LibreOffice để chụp trang. Chưa thử Microsoft Word. Phân trang có thể thay đổi theo phông chữ và máy in. Đã ghi mục thử tay ở 4a.

Để dựng lại, chạy các lệnh dưới đây từ thư mục HEAD với .NET 10 và Node 24. Thư mục nhận kết quả phải tồn tại.

```bash
node oracle/tt05-indicators.cjs
mkdir -p /tmp/word-3a
HEAD_PREVIEW_DIR=/tmp/word-3a dotnet test --project tests/Head.Parity.Tests -c Release --filter-class Head.Parity.Tests.ProvinceWordTests
```

Chưa thực hiện 3B. Chưa làm giao diện, nạp hay lưu tệp chỉ tiêu, nối NĐ30 hoặc cung cấp lệnh xuất trong ứng dụng.

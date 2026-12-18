# Kế hoạch HEAD 2.0.2

Chủ dự án duyệt ngày 17/12/2026. Làm trên nhánh riêng, không đưa thẳng vào `master`. Gốc: `master` tại `88ee978` (v2.0.1).

## 1. Cách làm

| Quy tắc | Nội dung |
|---|---|
| Người làm | agy, mức suy luận xhigh. Mục có ⚑: hỏi thêm astra 6.3, mức medium, trước khi viết mã |
| Một commit | Trọn một mục: mã, kiểm thử, tài liệu. Đặc tả cả 13 mục: `GIAO_VIEC.md`; commit 1 chi tiết ở `C01_doc_ngay.md` |
| Số liệu | Mẫu chuẩn HIV INFO phải khớp oracle 100%. Khác HEAD 1.0 có chủ đích thì đặt mã `LECH-xx` hoặc `KB-xx`, đánh dấu tại chỗ trong mã, kiểm thử mang tên mã đó |
| Giao diện | Gửi ảnh cho chủ dự án duyệt trước khi commit |
| Kiểm thử | CI đang dừng vì lỗi thanh toán GitHub Actions (từ `32aa6e6`). Trong lúc chờ: build, test, oracle trên Linux. Windows và macOS chờ CI |
| Dữ liệu | Không đưa dữ liệu thật vào repo. Tệp mẫu kiểm thử sinh bằng mã, có hạt giống cố định |

## 2. Danh sách commit

| # | Commit | Đặc tả |
|---|---|---|
| 1 ⚑ | Đọc ô ngày Excel theo giá trị ngày, không theo chữ hiển thị dạng tháng/ngày (`LECH-21`) | `C01_doc_ngay.md` |
| 2 | Nhận mẫu query HIV INFO 71 cột: tên cột, cột `Ca phụ` chứa mã ca chính, `Số giấy tờ`, `Tinh XNKĐ`, `Ngay nhap lieu` | |
| 3 | Trường thiếu cột hiện "Không có dữ liệu" thay vì 0; phễu dữ liệu; Số xã/phường; Chưa xác định địa bàn | |
| 4 ⚑ | `SessionCache<T>` dùng chung cho các cầu nối: xóa dữ liệu khi khóa phiên, tác vụ nền kiểm tra phiên trước khi lưu | |
| 5 ⚑ | Tuyến Trung ương xem và xuất dữ liệu định danh (phương án A), có nhật ký xuất | |
| 6 | Bộ lọc: ô "Chọn tất cả", bộ lọc Cư trú theo HTCT, bộ lọc nâng cao | |
| 7 | Dân số nhập tay; bảng so với khu vực và cả nước | |
| 8 | Bản đồ cảnh báo dịch PHCR (ghi chú "theo dự thảo") | |
| 9 | Nút xuất Excel trên từng biểu đồ và bản đồ | |
| 10 | Nhãn số liệu trên biểu đồ | |
| 11 ⚑ | Phần tính Phụ lục 4 TT07 (báo cáo tổng hợp giám sát ca bệnh), 6 tùy chọn công thức | |
| 12 | Xuất Phụ lục 4 ra Word theo mẫu (in công thức đã chọn) và Excel | |
| 13 | Dòng bản quyền, tài liệu thiết kế, README, phiên bản 2.0.2 | |

## 3. Phụ lục 4: tùy chọn công thức (chưa chốt, cho chọn)

| Mục | Tùy chọn | Mặc định |
|---|---|---|
| Đ1. Ngày xác định "phát hiện mới trong kỳ" | Ngày XNKĐ / Ngày nhập liệu / Ngày chuyển GSCB | Ngày XNKĐ |
| Đ2. Ngoại tỉnh | Tỉnh XNKĐ khác tỉnh thường trú / Tỉnh hiện tại khác tỉnh thường trú / Theo HTCT | Tỉnh XNKĐ khác tỉnh thường trú |
| Đ3. Nhiễm mới theo phương cách trong kỳ | Theo ngày XNKĐ / Theo ngày XNNM | Ngày XNKĐ |
| Đ4. Tử vong không rõ ngày | Không tính ở mục I–II, tính ở mục III / Không tính | Tính ở mục III (như LECH-07) |
| Đ5. Phạm vi địa bàn | Hiện tại / Thường trú / Nơi XNKĐ | Hiện tại |
| Đ6. Giới tính không rõ | Tính vào Tổng, ghi chú / Bỏ khỏi Tổng | Tính vào Tổng |

Thiếu cột cần cho tùy chọn đang chọn (ví dụ mẫu chuẩn không có `Tinh XNKĐ`) thì ô ghi "Không đủ dữ liệu", không ghi 0.

## 4. Bản sau

- 2.0.3: bản đồ theo tầng Trung ương → tỉnh → xã; tự chỉnh màu và thang đo; chụp bản đồ vào clipboard; màn Ghép cột; hướng dẫn sử dụng từ nút Góp ý; biên bản V29.
- 2.1.0: TT05.
- Chưa xếp bản: lọc và so sánh theo nơi sàng lọc, nơi khẳng định.

## 5. Việc của chủ dự án

- Xử lý thanh toán GitHub Actions để CI chạy lại.
- Thêm 6 cột vào query HIV INFO: Nguyên nhân tử vong, Ngày cập nhật, Tình trạng AIDS, Ngày chẩn đoán AIDS, Nghi trùng, Cơ sở XN sàng lọc.
- Chốt công thức Phụ lục 4 (mục 3).

# HEAD 2.0.3: chia đợt giao việc

Kế hoạch được chốt ngày 18/12/2026. Mọi việc làm trên nhánh `dev/head-2.0.3` (tạo từ `claude/lucid-ptolemy-4zzfqh`), qua một PR dùng chung. Mỗi đợt xong thì dừng lại chờ nghiệm thu rồi mới sang đợt sau.

| Đợt | Commit | Việc | Nguồn |
|---|---|---|---|
| 1 | D01 | Đọc dữ liệu đã lưu ở luồng nền (chống treo) | T1 |
| 1 | D02 | Ghép nối HMED cho tuyến TW: "Toàn quốc" hoặc một tỉnh, có nhật ký xuất định danh | T4, phương án A |
| 2 | D03 | Thẻ 95-95-95 ở Tình hình dịch (Tỉnh, Viện, TW); số ước tính nhập tay theo địa bàn | T8 |
| 2 | D04 | Biểu đồ theo tháng khi kỳ báo cáo nằm trong 1 năm | T9 |
| 3 | D05 | Ngày ISO trong CSV | T3 |
| 3 | D06 | Rút gọn dòng bản quyền ở màn chọn tuyến | T6 |
| 3 | D07 | Nơi sàng lọc (Noi lay mau, Tỉnh/Huyện NLM) | T7 |
| 3 | D08 | Nâng các action của CI khỏi Node 20 | T5 |
| 3 | D09 | Làm tròn chú giải PHCR | A7 |
| 4 | D10 | Bản đồ theo tầng Trung ương → tỉnh → xã | Dời từ 2.0.2 |
| 4 | D11 | Tự chỉnh màu và thang đo bản đồ | Dời từ 2.0.2 |
| 4 | D12 | Chép ảnh bản đồ vào clipboard qua C# | Dời từ 2.0.2 |
| 4 | D13 | Màn Ghép cột (viết đặc tả trước, chờ duyệt) | Dời từ 2.0.2 |
| 4 | D14 | Hướng dẫn sử dụng; đổi phiên bản thành 2.0.3 | Dời từ 2.0.2 |

Không làm trong 2.0.3:
- T2: người dùng đã xử lý bằng cách nạp lại dữ liệu.
- Biên bản V29: còn chờ CH-04.
- T4 phần B (quy tắc nghi trùng 100–50): để sang 2.0.4.

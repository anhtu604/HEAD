# E04 – Rà soát theo trách nhiệm

Dùng cùng tuyến, bộ lọc, kỳ, ngày chốt và chế độ gộp của Chất lượng. Mỗi hồ sơ được xác định bằng số dòng nguồn. Một hồ sơ có thể thuộc nhiều nhóm nhưng chỉ tính một lần trong từng nhóm và trong tổng.

| Nhóm | Nguồn quy tắc |
|---|---|
| Thiếu/sai ngày XNKĐ | Phễu, DxDate trống sau chuẩn hóa |
| Lỗi logic | 15 mục logic của QualityAggregator.ListItems, giữ tập nền của từng cờ |
| Địa bàn | Điều kiện Unmapped của EpiAggregator trên hồ sơ trong lũy tích |
| Tử vong thiếu ngày | CaseLife.AtCutoff trả Unknown |
| Định dạng ngày | DateColumnCheck và ViDateParser.DetectFormatIssue trên dòng đã lọc |
| Nghi trùng | suspect của Chất lượng, kèm các dòng cùng nhóm trong phạm vi |
| Cờ HIV INFO và trùng giấy tờ | suspectFlag và cccdConflict, mỗi mục một cột |
| Vấn đề | Các cảnh báo IssueFinder có Subset, mô tả theo từng cảnh báo |

## Quyền và cột

TW chọn tỉnh, Tỉnh chọn xã, mỗi đơn vị một sổ. Xã chỉ có danh sách cần sửa. Tổng hợp gồm đơn vị, kỳ, ngày chốt, cách tính, mẫu số, số có vấn đề và số, tỷ lệ theo nhóm. Danh sách gồm dòng nguồn, mã HIV INFO, họ tên, năm sinh, giới tính, tỉnh, xã, ngày XNKĐ, nhóm, mô tả, hướng xử lý, Kết quả rà soát và Ghi chú để trống. Ghi nhật ký xuất định danh theo cơ chế của ứng dụng.

Viện chỉ nhận tổng hợp tỉnh và năm phát hiện, cùng các cột số lượng, tỷ lệ, chênh lệch theo điểm phần trăm và diện cần hỗ trợ. Cầu nối từ chối truy vấn chi tiết và xuất định danh.

## Điểm đã tự quyết

- Mẫu số chung là hợp các dòng thô và dòng phân tích sau lọc theo số dòng nguồn để giữ được cờ trên dữ liệu thô. Lỗi logic và nghi trùng vẫn theo tập nền của Chất lượng. Cột Vấn đề đếm hợp các cảnh báo có hồ sơ.
- Một tỉnh cần hỗ trợ khi tỷ lệ chung hồ sơ có ít nhất một vấn đề của tỉnh cao hơn ngưỡng của khu vực. Ngưỡng này bằng trung bình cộng tỷ lệ chung của các tỉnh có dữ liệu trong khu vực cộng một độ lệch chuẩn tổng thể. Không xét riêng từng nhóm vấn đề.
- Nhóm năm thiếu ngày đặt riêng. Xã có nhiều lỗi trên một hồ sơ thì liệt kê theo nhóm. Mỗi sổ có định danh ghi một dòng nhật ký để đếm được số tệp và số hồ sơ mà không thêm trường định danh.

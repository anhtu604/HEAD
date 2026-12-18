# T4: Ghép nối ở tuyến Trung ương (bản nháp chờ duyệt)

Lập ngày 18/12/2026. Đây là kế hoạch, chưa giao việc.

## Hiện trạng (mã ở master a357a85)

- `LinkBridge.Allowed` chỉ cho tuyến `XA` và `TINH` (`LinkBridge.cs:103`). Ở tuyến khác, bridge trả `link.forbidden` (`:136`, `:180`). Thanh điều hướng cũng giới hạn tương tự (`AppShell.tsx:66`).
- `Linker` của HEAD 1.0 ghép HIV INFO với HMED theo 5 tầng: CCCD/CMND, ngày XNKĐ, BHYT, địa chỉ thường trú, địa chỉ hiện tại. Tầng nào cũng dựa trên họ tên + năm sinh + giới. Khóa được băm thành chỉ mục, nên không phải so từng cặp. Kết quả khớp oracle (`LinkageParityTests`).
- "Tỉnh tham chiếu" (`LocalProvince`) dùng để tách người trong tỉnh với người ngoài tỉnh trong bộ dữ liệu chung (`CombinedSet.Build`) và chuỗi 95-95-95.
- Từ 2.0.2, tuyến TW đã được xem và xuất dữ liệu định danh, có ghi nhật ký `export.identified` (LECH-22).

## Tài liệu tham khảo người dùng gửi: công cụ nghi trùng 12/11/2026

Công cụ chạy trên trình duyệt (`duplicate-checker`). Nó đối chiếu một danh sách A với File_HI (HIV INFO) và/hoặc File_HE (HMED), cả hai đều là danh sách phẳng 19 cột:
- 9 quy tắc chấm điểm: 100 (họ tên + CCCD; họ tên + năm sinh + BHYT), 90 (cùng CCCD nhưng khác họ tên), 80/70/50 (họ tên + giới + năm sinh, cho phép lệch ±2 năm, + xã và tỉnh, có hoặc không ngày XN).
- Ô trống không bao giờ tính là "giống". Mỗi cặp chỉ lấy quy tắc có điểm cao nhất.
- Lập chỉ mục băm, chạy trong Web Worker. Đối chiếu 1 triệu dòng mất khoảng 5 giây.
- Xuất danh sách nghi trùng 21 cột. Có chế độ "Ẩn thông tin cá nhân".

So với `Linker` có ba khác biệt quan trọng:
1. Có quy tắc 90 để bắt ca dùng chung một CCCD nhưng khác họ tên.
2. Cho phép năm sinh lệch ±2.
3. So địa chỉ bằng mã xã và mã tỉnh. Cách này hợp với đối chiếu liên tỉnh ở tuyến TW.

## Phương án

**A. Mở `Linker` hiện có cho TW.**
- Đầu vào giữ như cũ: HIV INFO đã nạp, cộng tệp HMED nhiều sheet.
- Tỉnh tham chiếu: chọn một hoặc nhiều tỉnh, hoặc chọn "Toàn quốc". Với "Toàn quốc", không chia trong tỉnh / ngoài tỉnh, và bỏ chuỗi 95-95-95 theo tỉnh.
- Kết quả giữ nguyên với tuyến Xã và Tỉnh. Oracle không đổi.
- Việc phải làm: mở cổng tuyến, sửa giao diện chọn tỉnh, ghi nhật ký xuất, đo hiệu năng.

**B. Thêm chế độ "Đối chiếu nghi trùng liên tỉnh" theo quy tắc của công cụ 12/11.**
- Đây là một màn riêng ở TW. Bên A là HIV INFO đã nạp; bên B/C là File_HI và/hoặc File_HE (danh sách phẳng) hoặc HMED đã nạp.
- Viết lại 9 quy tắc bằng C#. Dùng 22 ca kiểm thử của công cụ làm phép thử bắt buộc.
- Xuất theo mẫu `Danh_sach_nghi_trung` (có chế độ ẩn thông tin), và ghi nhật ký xuất định danh.
- Đây là nghiệp vụ mới, không có trong HEAD 1.0, nên cần mã LECH riêng và không đụng oracle.

**C. Làm A trước, B sau.**
- A dùng lại mã đã khớp oracle, nên ít rủi ro.
- B đưa vào 2.0.4, sau khi người dùng xác nhận bộ quy tắc 100–50 là chuẩn nghiệp vụ.

## Đề xuất

Làm phương án C.
- A đáp ứng ngay "TW có ghép nối HMED".
- B nên là một màn riêng, vì ý nghĩa khác: A là ghép nối điều trị (HIV INFO ↔ HMED để tính 95-95-95); B là rà nghi trùng liên tỉnh có chấm điểm. Gộp vào `Linker` sẽ làm lệch oracle của tuyến Xã và Tỉnh.

## Ràng buộc chung

- Không sửa `oracle/`, `legacy/`, hay kỳ vọng oracle.
- Dữ liệu kiểm thử phải là dữ liệu giả, sinh với seed cố định.
- Log không chứa họ tên, CCCD hay mã ca.
- Đo hiệu năng trên dữ liệu giả 250 nghìn ca HIV INFO × 100 nghìn bệnh nhân HMED. Bước đọc CSDL phải chạy nền (cùng hướng sửa với T1).

## Cần người dùng chốt

1. Chọn A, B hay C.
2. Với A: tỉnh tham chiếu ở TW chọn một tỉnh, chọn nhiều tỉnh, hay có thêm lựa chọn "Toàn quốc".
3. Với B: bộ quy tắc 100–50 của công cụ 12/11 có phải bản đã chốt nghiệp vụ không, và ai là người duyệt.

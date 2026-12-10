BỘ ĐẶC TẢ KỸ THUẬT &amp; PROMPT THIẾT KẾ HỆ THỐNG (PHIÊN BẢN CẬP NHẬT)QUY TẮC GHÉP NỐI &amp; ĐỐI SOÁT DỮ LIỆU ĐA NGUỒN:HIV INFO – HMED– SỔ TỬ VONG A6 Tài liệu Prompt kỹ thuật chuẩn hóa · Phiên bản v2.0 · Định dạng tích hợp Navigation Pane
MỤC ĐÍCH TÀI LIỆU: Tài liệu này tổng hợp toàn bộ prompt kỹ thuật và đặc tả logic thuật toán để lập trình module tích hợp 3 nguồn dữ liệu: 
HIV INFO (Dữ liệu Dịch tễ ca bệnh), 
HMED (Dữ liệu Quản lý Điều trị ARV phòng khám) 
Sổ A6 (Theo dõi tử vong cộng đồng Trạm Y tế theo Thông tư 23/2025/TT-BYT). 
PHẦN 1: QUY TRÌNH &amp; NGUYÊN TẮC GHÉP NỐI HIV INFO VÀ OPC
1.1 Cấu trúc Dữ liệu Đầu vào &amp; Chuẩn hóa Khóa Ghép
Hệ thống tiếp nhận 2 tệp dữ liệu chính để xác định tình trạng bệnh nhân hiện tại:
Tệp Dịch tễ ca bệnh (HIV INFO): 
Sử dụng tập dữ liệu đã qua lọc trùng 3 tầng (Data Clean). 
Các trường trọng yếu gồm: Họ tên, Năm sinh, Giới tính, Số CCCD, Số CMND, Số thẻ BHYT, Hiện trạng cư trú – Tỉnh hiện tại (tương ứng với địa chỉ tạm trú 2 cấp file OPC), Hiện trạng cư trú – Tỉnh thường trú (tương ứng với địa chỉ tạm trú 2 cấp file OPC), Trạng thái điều trị hiện tại, Trạng thái người nhiễm, Cơ sở điều trị hiện tại.
Tệp Quản lý Điều trị Ngoại trú (OPC): 
Bóc tách từ sheet THONG_TIN_BENH_NHAN_ (kết hợp với sheet DOT_DIEU_TRI và LICH_SU_KHAM_). 
Các trường trọng yếu gồm: Mã bệnh án, Họ tên, Ngày sinh/Năm sinh, Giới tính, CMND/CCCD, Số thẻ BHYT, Loại bệnh nhân, Lý do kết thúc điều trị, Ngày bắt đầu điều trị, Ngày khám gần nhất, Ngày hẹn khám gần nhất, Cơ sở chuyển đi, Ngày chuyển đến cơ sở hiện tại.
Chuẩn hóa trường dữ liệu (Data Normalization): 
(1) Họ tên: Xóa khoảng trắng thừa hai đầu, chuẩn hóa khoảng cách đơn, chuyển toàn bộ về chữ thường; 
(2) Số CCCD, CMND, BHYT  Chuyển về dạng chuỗi ký tự chuẩn (String), loại bỏ đuôi '.0' phát sinh do đọc số thực, loại bỏ dấu cách và gạch ngang.
1.2 Nguyên tắc Trích xuất Năm sinh Tự động (Quy tắc Ưu tiên Ngày sinh)
Để đảm bảo thuật toán ghép nối nhân khẩu học luôn có đầy đủ biến số năm sinh đồng nhất trên cả 3 nguồn dữ liệu:
Thứ tự ưu tiên trường Năm sinh: 
(1) Nếu tệp đã có sẵn cột 'Năm sinh' và có giá trị hợp lệ (dạng số nguyên 4 chữ số từ 1900 đến năm hiện tại), hệ thống sử dụng trực tiếp giá trị này. 
(2) Nếu tệp không có cột 'Năm sinh' hoặc ô dữ liệu bị rỗng (NaN/Null/Blank), hệ thống tự động trích xuất năm từ cột 'Ngày sinh' (đối với tệp OPC) hoặc 'Ngày tháng năm sinh' (đối với Sổ A6).
Xử lý đa định dạng ngày tháng: Thuật toán trích xuất năm hỗ trợ các định dạng ngày phổ biến: chuỗi 'DD-MM-YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD', đối tượng datetime của Excel/Python, hoặc số serial ngày của Excel. Sau khi phân tích, lấy đúng 4 ký tự năm (YYYY) dạng số nguyên.
Xử lý trường hợp chỉ có năm sinh trong cột ngày sinh: Một số hồ sơ cũ chỉ ghi nhận năm sinh (ví dụ: '1985' hoặc '01/01/1985'), thuật toán tự động nhận diện chuỗi 4 chữ số hợp lệ để gán vào biến [Năm sinh chuẩn hóa].
1.3 Thuật toán Ghép nối Đa tầng Tuần tự 
Thực hiện ghép nối hồ sơ theo thứ tự ưu tiên giảm dần từ định danh duy nhất đến tổ hợp nhân khẩu học. Bản ghi đã khớp ở tầng trên sẽ được gắn nhãn loại khóa và đưa vào tập kết quả, không tham gia vào các tầng tiếp theo:
Trường hợp 1: Trùng hoàn toàn
Các ca trùng khớp hoàn toàn khi trùng hoàn toàn mã ghép 4 key của cả 2 file (HIV INFOvà HMED), mã ghép bỏ dấu và khoảng trắng. Trùng hoàn toàn mã ghép: HỌ VÀ TÊN+NĂM SINH+GIỚI TÍNH +SỐ CCCD/CMND (với file HMED) so với HỌ VÀ TÊN+NĂM SINH+GIỚI TÍNH +SỐ CCCD (với file HIV INFO). Áp dụng cho các ca cả hai bên đều ghi nhận trùng mã CCCD/CMND hợp lệ. 
Trường hợp 2: Nghi trùng
Với các ca chưa ghép được ở Trường hợp 1, ghép HỌ VÀ TÊN+NĂM SINH+GIỚI TÍNH +NGÀY XNKĐ. 
Với các ca chưa ghép được ở các trường hợp trên, ghép theo bộ 4 trường: HỌ VÀ TÊN+NĂM SINH+GIỚI TÍNH + ĐỊA CHỈ THƯỜNG TRÚ và bộ 4 trường: HỌ VÀ TÊN+NĂM SINH+GIỚI TÍNH + ĐỊA CHỈ TẠM TRÚ  
1.4 Logic Phân loại 5 Trạng thái Quản lý Bệnh nhân Hiện tại
Từ các ca ghép nối thành công giữa HIV INFO và OPC, hệ thống tự động bóc tách và phân loại bệnh nhân vào 5 nhóm trạng thái điều trị thực tế: (bổ sung cho Trạng thái điều trị hiện tại file HIV INFO).
1. Đang điều trị: Cột [Lý do kết thúc điều trị] trên OPC là Rỗng (NaN/Blank) VÀ bệnh nhân có lịch sử khám/hạn tái khám còn hiệu lực (không vi phạm ngưỡng mất dấu).
2. Chuyển đến: Cột [Loại bệnh nhân] trên OPC ghi nhận là 'Bệnh nhân chuyển tuyến' (đang được tiếp nhận điều trị tại cơ sở từ đơn vị khác chuyển sang). 
3. Chuyển đi: Cột [Lý do kết thúc điều trị] trên OPC ghi nhận là 'Chuyển đi' (kèm theo ngày kết thúc điều trị và cơ sở chuyển đi).
4. Bỏ trị / Mất dấu: Cột [Lý do kết thúc điều trị] trên OPC ghi nhận là 'Bỏ trị' hoặc 'Mất dấu'; hoặc bệnh nhân quá hạn tái khám so với [Ngày hẹn khám gần nhất] trên 90 ngày mà không đến nhận thuốc.
5. Tử vong: Cột [Lý do kết thúc điều trị] trên OPC ghi nhận là 'Tử vong'.
PHẦN 2: QUY TRÌNH RÀ SOÁT TỬ VONG GIỮA HIV INFO VÀ SỔ A6 CỘNG ĐỒNG
2.1 Mục tiêu Nghiệp vụ &amp; Khóa Ghép Đối soát A6
Sổ theo dõi tử vong A6 tại Trạm Y tế xã/phường (theo Thông tư 23/2025/TT-BYT) là kênh giám sát tử vong sát thực địa nhất tại cộng đồng. 
Khóa ghép chính: Các trường hợp Trùng hoàn toàn ở mục 1.3
Khóa ghép phụ (Dự phòng): Các trường hợp Nghi trùng ở mục 1.3
2.2 Phân loại Kết quả &amp; Quy tắc Cập nhật Dữ liệu Tử vong
Các kịch bản đối soát giữa HIV INFO và Sổ A6:
Trường hợp 1 - Khớp tử vong hai bên: Ca bệnh đã ghi nhận tử vong trên HIV INFO và cũng có tên trong Sổ A6. Hệ thống tiến hành so sánh chéo [Ngày tử vong] trên HIV INFO với [Ngày tháng tử vong] trên Sổ A6. Nếu có sai lệch thời gian, xuất cờ cảnh báo để chuẩn hóa lại mốc ngày chính xác.
Trường hợp 2 - Phát hiện tử vong trên file HMED (Ưu tiên cập nhật số 1): 
Ca bệnh có trạng thái quản lý là Tử vong (mục 1.4) nhưng trên HIV INFO trường [Trạng thái người nhiễm] vẫn ghi là 'Còn sống'. Hệ thống tự động gắn nhãn cảnh báo 'Tử vong cộng đồng chưa báo cáo HIV INFO', trích xuất toàn bộ danh sách, rà soát với sổ A6, cập nhật nếu đã được xác nhận tử vong trong sổ A6 và báo cáo tử vong, ghi chú tử vong nếu chưa có xác nhận. 
Ca bệnh có trạng thái quản lý là Bỏ trị/mất dấu (mục 1.4) nhưng trên HIV INFO trường [Trạng thái người nhiễm] vẫn ghi là 'Còn sống'. Hệ thống tự động gắn nhãn cảnh báo 'Bỏ trị/mất dấu ở OPC, cần rà soát tử vong trong cộng đồng'
Trường hợp 3 - Phát hiện tử vong mới tại cộng đồng (Ưu tiên cập nhật số 2): Ca bệnh có tên trong Sổ A6 (đã xác nhận tử vong) nhưng trên HIV INFO trường [Trạng thái người nhiễm] vẫn ghi là 'Còn sống'. Hệ thống tự động gắn nhãn cảnh báo 'Tử vong cộng đồng chưa báo cáo HIV INFO', trích xuất toàn bộ thông tin gồm: Ngày tử vong, Nơi tử vong, Nguyên nhân chính gây tử vong, Mã VN để cán bộ dịch tễ rà soát và cập nhật trên hệ thống HIV INFO 
Trường hợp 4 - Chuẩn hóa nguyên nhân tử vong: Tận dụng cột [Nguyên nhân chính gây tử vong] và [Mã VN] trên Sổ A6 để đối chiếu và điền bổ sung vào trường [Nguyên nhân tử vong] còn trống trên HIV INFO theo danh mục 15 nhóm nguyên nhân. 
PHẦN 3: TAM GIÁC HÓA &amp; ĐỐI SOÁT CHÉO 3 NGUỒN (HIV INFO – OPC – SỔ A6)
3.1 Nguyên tắc Cốt lõi &amp; Ma trận Đối soát 3 Chiều
NGUYÊN TẮC CỐT LÕI: Số ca tử vong và trạng thái người nhiễm (HIV INFO) của từng bệnh nhân phải được rà soát đồng bộ, đảm bảo thống nhất giữa 3 nguồn dữ liệu: Dịch tễ ca bệnh (HIV INFO) - Quản lý điều trị (HMED) – Sổ tử vong cộng đồng (Sổ A6). Bất kỳ sự mâu thuẫn nào giữa 3 nguồn đều phải được gắn cờ và phân loại nguyên nhân.
Ma trận đối soát chi tiết 3 chiều và hướng xử lý theo từng ca bệnh:
Tình huống
HIV INFO 
OPC 
(HMED)
Sổ A6 
(Cộng đồng)
Đánh giá &amp; Hướng xử lý
Trường thông tin 
Trạng thái người nhiễm/ Trạng thái điều trị hiện tại 
Ngày kết thúc điều trị/Lý do kết thúc điều trị
TH 1
Tử vong
Tử vong
Tử vong
Khớp hoàn toàn 3 bên. Dữ liệu chuẩn xác, rà soát đối chiếu thống nhất mốc Ngày tử vong.
TH 2
Còn sống
Tử vong
Tử vong
HIV INFO chưa cập nhật tử vong. Lấy mốc ngày tử vong từ A6/OPC để cập nhật hồ sơ dịch tễ.
TH 3
Còn sống
Đang điều trị
Tử vong
Chưa logic. Bệnh nhân đã tử vong tại cộng đồng nhưng OPC vẫn theo dõi điều trị.
TH 4
Tử vong
Đang điều trị
Chưa có
Chưa logic. HIV INFO báo tử vong nhưng OPC vẫn cấp phát thuốc/chưa kết thúc điều trị. Xác minh người nhận thuốc.
TH 5
Tử vong
Tử vong
Chưa có
Tử vong tại cơ sở y tế / ngoại tỉnh. Trạm Y tế xã chưa nắm được ca tử vong để ghi Sổ A6 cộng đồng.
TH 6
Còn sống
Tử vong
Chưa có
OPC đã ghi nhận tử vong nhưng cả HIV INFO và Trạm Y tế chưa cập nhật. Rà soát, cập nhật và báo cáo Phụ lục 3
3.2 Quy tắc Giải quyết Mâu thuẫn (Conflict Resolution Hierarchy)
Khi phát sinh mâu thuẫn giữa các tệp dữ liệu, hệ thống áp dụng các quy tắc ưu tiên pháp lý sau:
Quy tắc xác định Trạng thái sống còn: Nếu bệnh nhân đã được xác nhận tử vong trên Sổ A6 (có người nhà khai báo, có biên bản/giấy báo tử) hoặc trên OPC (hồ sơ bệnh án đóng do tử vong), trạng thái đích thống nhất phải là TỬ VONG.
Quy tắc xác định Ngày tử vong chuẩn: Ưu tiên lấy theo thứ tự: (1) Ngày tử vong trên Giấy báo tử / Sổ A6 -&gt; (2) Ngày tử vong ghi nhận trên hồ sơ bệnh án OPC -&gt; (3) Ngày tử vong trên hệ thống HIV INFO.
Quy tắc xác định Nguyên nhân tử vong: Tự động ánh xạ từ cột [Nguyên nhân chính gây tử vong] và [Mã VN] của Sổ A6 sang danh mục 15 mã nguyên nhân tử vong của HIV INFO (AIDS, Lao, Viêm phổi, Tai nạn, Tự tử, Bệnh khác...).
3.3 Logic đối soát chéo các ca đã ghép nối (HIV INFO ↔ opc)
Trên tập các ca bệnh đã ghép nối thành công giữa HIV INFO và OPC (khớp theo CCCD/CMND, BHYT hoặc Họ tên + Năm sinh + Giới tính), hệ thống tự động chạy quy trình kiểm tra đối soát chéo 5 nội dung nghiệp vụ:
3.3.1 Đối soát Số CMND Lịch sử Giữa 2 Hệ thống 
So sánh số CMND 9 số được bóc tách từ OPC với cột 'Số CMND' trên HIV INFO:
Khớp giá trị: Cả 2 hệ thống cùng ghi nhận một số CMND giống nhau -&gt; Đạt.
Lệch giá trị: Cả 2 hệ thống đều có số CMND nhưng giá trị khác nhau -&gt; Gắn cờ: 'Mâu thuẫn số CMND giữa 2 hệ thống'.
Khuyết thiếu một bên: Một bên có số CMND nhưng bên kia để trống -&gt; Gắn cờ: 'Chưa đồng bộ số CMND' (đề xuất bổ sung sang hệ thống còn thiếu).
3.3.2 Đối soát Địa chỉ Thường trú (HIV INFO ↔ OPC)
So sánh địa chỉ thường trú giữa 2 nguồn dữ liệu:
Trường đối chiếu: Cột 'Tỉnh/TP thường trú', 'Phường/Xã thường trú', 'Địa chỉ thường trú chi tiết' (HIV INFO) đối chiếu với các cột Địa chỉ thường trú 2 Cấp / 3 Cấp (Tỉnh, Huyện, Xã, Địa chỉ) trên OPC.
Thuật toán so khớp chuỗi: Chuẩn hóa loại bỏ các tiền tố hành chính ('Tỉnh', 'Thành phố', 'TP.', 'Huyện', 'Quận', 'Thị xã', 'Xã', 'Phường', 'Thị trấn', 'Ấp', 'Khu phố'...), chuyển về chữ thường và so khớp cấp Tỉnh/TP và Xã/Phường.
Gắn cờ cảnh báo: Nếu phát hiện sai lệch về ranh giới địa bàn xã hoặc tỉnh -&gt; Gắn cờ: 'Chưa khớp Địa chỉ Thường trú'.
3.3.3 Đối soát Địa chỉ Tạm trú (OPC) ↔ Địa chỉ Hiện tại (HIV INFO)
So sánh nơi cư trú thực tế phục vụ quản lý ca bệnh tại cộng đồng:
Trường đối chiếu: Cột 'Tỉnh/TP hiện tại', 'Phường/Xã hiện tại', 'Địa chỉ hiện tại chi tiết' (HIV INFO) đối chiếu với các cột Địa chỉ tạm trú 2 Cấp / 3 Cấp (Tỉnh, Huyện, Xã, Địa chỉ) trên OPC.
Mục tiêu giám sát: Nơi bệnh nhân đang sinh sống thực tế trên hệ thống dịch tễ phải trùng khớp với địa bàn tạm trú mà cơ sở OPC đang cấp phát thuốc và quản lý.
Gắn cờ cảnh báo: Nếu sai lệch địa bàn xã/phường hoặc tỉnh -&gt; Gắn cờ: 'Chưa khớp Địa chỉ Hiện tại / Tạm trú'.
3.3.4 Đối soát Nhóm Đối tượng Nguy cơ
So sánh cột 'Đối tượng' (HIV INFO) với cột 'Nhóm đối tượng' (OPC):
Chuẩn hóa danh mục (Category Mapping): Ánh xạ các tên gọi tương đương về 16 nhóm chuẩn (ví dụ: 'Nghiện chích ma túy' ↔ 'NCMT'; 'Quan hệ tình dục đồng giới' ↔ 'MSM'; 'Phụ nữ mang thai' ↔ 'PNMT'; 'Tù nhân' ↔ 'Phạm nhân/trại viên').
Gắn cờ cảnh báo: Sau khi ánh xạ chuẩn, nếu 2 bên ghi nhận 2 nhóm nguy cơ khác nhau hoặc một bên để trống -&gt; Gắn cờ: 'Chưa khớp Nhóm đối tượng'.
3.3.5 Đối soát Ngày Xét nghiệm Khẳng định HIV (XNKĐ)
So sánh cột 'Ngày XN khẳng định đầu tiên' (HIV INFO) với cột 'Ngày khẳng định HIV' (OPC):
Chuẩn hóa định dạng mốc ngày: Chuyển đổi toàn bộ về định dạng ngày chuẩn 'YYYY-MM-DD' (loại bỏ phần giờ, phút, giây).
Gắn cờ cảnh báo: Nếu mốc ngày không trùng khớp hoặc một bên có ngày nhưng bên kia để trống -&gt; Gắn cờ: 'Lệch Ngày xét nghiệm khẳng định' (kèm số ngày chênh lệch để đối chiếu hồ sơ gốc).
PHẦN 4: ĐẶC TẢ GIAO DIỆN (UI/UX) &amp; DANH MỤC XUẤT BÁO CÁO ĐỐI SOÁT
4.1 Khối Điều khiển &amp; Thẻ KPI Tổng hợp (Header Controls &amp; KPI Cards)
Bố cục thanh điều khiển và hệ thống thẻ chỉ số trên giao diện phần mềm:
Thanh tải file (3 ô chọn tệp): Gồm 3 nút chọn file rõ ràng: (1) Tệp Dữ liệu Dịch tễ (HIV INFO); (2) Tệp Danh sách Điều trị (OPC) – cho phép tải cùng lúc nhiều file từ nhiều OPC; (3) Tệp Sổ theo dõi tử vong cộng đồng (Sổ A6 TT23).
Nút hành động cốt lõi: Nút 'Tiến hành Ghép nối &amp; Đối soát 3 bên' thiết kế nổi bật với màu Xanh Navy đậm (#1B365D), nhãn chữ trắng Aptos Bold.
Hàng thẻ KPI Khối Điều trị OPC: [Tổng ca OPC] | [Đang điều trị] | [Chuyển đến] | [Chuyển đi] | [Bỏ trị / Mất dấu] | [Tử vong OPC].
Hàng thẻ KPI Khối Tử vong 3 Bên: [Số tử vong HIV INFO] | [Số tử vong OPC] | [Số tử vong Sổ A6] | [Tử vong khớp cả 3 file] | [Số ca lệch cần xác minh].
4.2 Cấu trúc Tệp Báo cáo Excel Kết xuất (6 Sheet Nghiệp vụ Chuẩn)
Khi người dùng bấm nút 'Xuất danh sách đối soát', hệ thống tự động kết xuất tệp Excel hoàn chỉnh với 6 sheet nghiệp vụ phục vụ trực tiếp cho công tác chuyên môn:
Sheet 1 - Tong_hop_trang_thai: Bảng tổng hợp số liệu ghép nối giữa HIV INFO và OPC; phân rã số lượng và tỷ lệ % theo 5 trạng thái quản lý (Đang điều trị, Chuyển đến, Chuyển đi, Bỏ trị, Tử vong).
Sheet 2 - Danh_sach_quan_ly_hien_tai: Danh sách chi tiết các bệnh nhân đang điều trị thực tế tại cơ sở kèm mã bệnh nhân, mã OPC, họ tên, năm sinh (chuẩn hóa), ngày bắt đầu ARV, phác đồ hiện tại và tình trạng thẻ BHYT.
Sheet 3 - Doi_soat_tu_vong_3_file: Bảng dữ liệu tổng hợp toàn bộ các ca tử vong từ cả 3 nguồn (HIV INFO, OPC, Sổ A6). Cung cấp các cột so sánh song song trạng thái sống còn của từng nguồn và cờ đánh giá tình huống (TH 1 đến TH 6).
Sheet 4 - Canh_bao_A6_chua_cap_nhat_DT: Danh sách các ca bệnh đã ghi nhận tử vong trên Sổ A6 nhưng HIV INFO vẫn ghi 'Còn sống'. Tách sẵn danh sách gửi về các Trạm Y tế xã và Trung tâm Kiểm soát bệnh tật (CDC) để thẩm tra cập nhật.
Sheet 5 - Lech_trang_thai_OPC_DT: Danh sách các ca mâu thuẫn giữa thông tin lâm sàng trên HIV INFO và điều trị OPC (ví dụ: HIV INFO ghi đang điều trị nhưng OPC báo bỏ trị/tử vong, hoặc ngày ARV trước ngày khẳng định).
Sheet 6 - Chua_ghep_duoc: Bóc tách danh sách bệnh nhân OPC không tìm thấy trên HIV INFO và danh sách ca HIV INFO không tìm thấy trên OPC để phục vụ rà soát hồ sơ hành chính.
4.3 Khối Nút Bấm Cảnh báo &amp; Hiển thị Số Ca Lệch (Summary Badges)
Trên giao diện phần mềm, thiết kế khối thẻ tóm tắt trực quan hiển thị cụ thể số lượng ca vi phạm từng tiêu chuẩn, cho phép nhấp chuột để lọc danh sách tức thì:
Thẻ / Nút Cảnh báo
Nguồn dữ liệu kiểm tra
Mục tiêu quản lý
Hành động khi nhấn
Đang dùng CMND cần đổi CCCD
Cột CMND/CCCD (OPC)
Báo số ca có 9 số CMND cần cấp đổi CCCD 12 số gắn chip
Lọc bảng hiển thị riêng các ca CMND
Chưa khớp Địa chỉ Thường trú
Thường trú (HIV INFO ↔ OPC)
Báo số ca lệch ranh giới xã/phường/tỉnh thường trú
Lọc bảng hiển thị các ca lệch thường trú
Chưa khớp Địa chỉ Hiện tại / Tạm trú
Hiện tại (HIV) ↔ Tạm trú (OPC)
Báo số ca lệch nơi ở thực tế đang quản lý
Lọc bảng hiển thị các ca lệch tạm trú
Chưa khớp Nhóm đối tượng
Đối tượng (HIV INFO ↔ OPC)
Báo số ca mâu thuẫn nhóm nguy cơ lây nhiễm
Lọc bảng hiển thị các ca lệch đối tượng
Lệch Ngày xét nghiệm khẳng định
Ngày XNKĐ (HIV INFO ↔ OPC)
Báo số ca không đồng nhất mốc khẳng định HIV
Lọc bảng hiển thị các ca lệch ngày XNKĐ
4.2 Bảng Dữ liệu So sánh Song song (Interactive Side-by-Side Table)
Bảng dữ liệu chi tiết cho phép hiển thị song song các trường thông tin của 2 nguồn dữ liệu để cán bộ rà soát trực tiếp:
1. Thông tin định danh chung: Mã bệnh nhân HIV INFO, Họ tên, Năm sinh, Giới tính
2. So sánh Định danh: Số CCCD/CMND trên HIV INFO và Cột CMND/CCCD trên OPC kèm cờ phân loại
3. So sánh Thường trú: Địa chỉ thường trú (HIV INFO) đặt cạnh Địa chỉ thường trú (OPC)
4. So sánh Tạm trú / Hiện tại: Địa chỉ hiện tại (HIV INFO) đặt cạnh Địa chỉ tạm trú (OPC)
5. So sánh Lâm sàng &amp; Dịch tễ: Nhóm đối tượng (HIV ↔ OPC) và Ngày XNKĐ (HIV ↔ OPC)
6. Cột Ghi chú &amp; Đề xuất xử lý: Hướng dẫn cụ thể hành động cần thực hiện trên từng hồ sơ
4.3 Nút Chức năng &amp; Quy cách Xuất File Excel Đa Sheet
Bố trí nút 'Xuất danh sách ca chưa khớp &amp; Cảnh báo' (Nền xanh Navy đậm #1B365D, chữ trắng Aptos Bold). Khi nhấn, hệ thống kết xuất tệp Excel với 5 sheet nghiệp vụ phân tách:
Sheet 1 - Canh_bao_Doi_CCCD: Danh sách toàn bộ các bệnh nhân OPC đang sử dụng CMND 9 số cũ kèm số điện thoại liên hệ để phòng khám và xã mời làm CCCD 12 số mới.
Sheet 2 - Lech_Dia_chi_Thuong_tru: Danh sách các ca lệch địa chỉ thường trú, ghi rõ chi tiết địa chỉ ghi nhận bên dịch tễ và bên điều trị.
Sheet 3 - Lech_Dia_chi_Hien_tai: Danh sách các ca lệch nơi ở hiện tại (HIV INFO) và nơi tạm trú (OPC) phục vụ rà soát biến động cư trú thực tế.
Sheet 4 - Lech_Doi_tuong: Danh sách các ca mâu thuẫn nhóm đối tượng nguy cơ lây nhiễm giữa 2 nguồn.
Sheet 5 - Lech_Ngay_XNKD: Danh sách các ca lệch mốc ngày xét nghiệm khẳng định HIV kèm số ngày chênh lệch.
PHẦN 5: LOGIC RÀ SOÁT TÍNH HỢP LỆ VÀ PHÂN LOẠI CCCD/CMND TRÊN OPC
Phần này chuẩn hóa toàn bộ yêu cầu nghiệp vụ và cấu trúc prompt kỹ thuật để xây dựng module: 
Rà soát tính hợp lệ cột CCCD/CMND, cảnh báo đổi số CMND 9 số sang CCCD 12 số, đối soát lịch sử CMND; 
Đối soát chéo giữa các ca trùng về địa chỉ thường trú, địa chỉ tạm trú/hiện tại, nhóm đối tượng nguy cơ và ngày xét nghiệm khẳng định; 
Tích hợp nút báo số ca lệch và chức năng xuất báo cáo Excel chuyên biệt.
5.1 Tiền xử lý &amp; Chuẩn hóa Cột Định danh Chung (CMND/CCCD)
Trên tệp dữ liệu điều trị OPC (sheet THONG_TIN_BENH_NHAN_), trường định danh được lưu chung tại cột 'CMND/CCCD'. Quy trình chuẩn hóa đầu vào:
Làm sạch chuỗi ký tự: Xóa khoảng trắng thừa hai đầu (strip), xóa bỏ toàn bộ dấu cách ở giữa chuỗi, dấu gạch ngang (-), dấu chấm (.), và tự động loại bỏ hậu tố '.0' phát sinh do định dạng số thực trong Excel.
Nhận diện bản ghi rỗng/không hợp lệ: Xác định và gắn nhãn các giá trị thiếu thông tin: NaN, None, rỗng (''), '0', chuỗi toàn số 0 (như '000000000', '000000000000'), hoặc các từ khóa 'chưa có', 'không rõ'.
Bóc tách độ dài số ký tự: Đếm số lượng chữ số thực tế sau khi làm sạch để phân luồng xử lý: Đúng 9 số (CMND cũ), Đúng 12 số (CCCD mới), hoặc Sai độ dài quy chuẩn.
5.2 Quy tắc Phân luồng CMND 9 số &amp; Cảnh báo Cập nhật CCCD
Khi chuỗi định danh có độ dài chính xác bằng 9 chữ số:
Xác định định dạng CMND cũ: Hệ thống phân loại bản ghi vào nhóm sử dụng Chứng minh nhân dân 9 số lịch sử theo Nghị định 05/1999/NĐ-CP.
Bảo lưu dữ liệu đối soát lịch sử: Số CMND 9 số này được trích xuất sang biến [CMND_Chuan_Hoa] để phục vụ đối soát chéo với cột 'Số CMND' trên tệp HIV INFO.
Gắn cờ cảnh báo ưu tiên cập nhật CCCD: Hệ thống tự động kích hoạt cảnh báo hành chính: 'Ca bệnh đang dùng CMND 9 số - Cần thu thập và cập nhật đổi sang số CCCD 12 số mới' (hỗ trợ cán bộ phòng khám OPC và trạm y tế liên hệ người bệnh bổ sung căn cước gắn chip).
5.3 Quy tắc Đối soát Logic Chéo CCCD 12 số theo Luật Căn cước
Khi chuỗi định danh có độ dài chính xác bằng 12 chữ số, hệ thống đối soát cấu trúc 12 số với thông tin hành chính của bệnh nhân qua 3 tầng logic:
Tầng 1 (Mã tỉnh khai sinh - Vị trí 1–3): Ba chữ số đầu phải thuộc danh mục 63 mã tỉnh/thành phố hợp lệ từ 001 đến 096 theo Thông tư 59/2021/TT-BCA (Hà Nội: 001, TP.HCM: 079, Đồng Nai: 075, Tây Ninh: 072, Đồng Tháp: 087, Tiền Giang: 082, Long An: 080...). Nếu không khớp danh mục -&gt; Gắn cờ lỗi: 'Mã tỉnh không tồn tại trên CCCD'.
Tầng 2 (Mã thế kỷ sinh &amp; Giới tính - Vị trí 4): Số chẵn mã hóa Nam (0, 2), số lẻ mã hóa Nữ (1, 3). Thế kỷ 20 (sinh 1900–1999) là 0 (Nam) và 1 (Nữ); Thế kỷ 21 (sinh 2000–2099) là 2 (Nam) và 3 (Nữ). Nếu mâu thuẫn với Giới tính hoặc Năm sinh trên hồ sơ -&gt; Gắn cờ lỗi: 'Mâu thuẫn giới tính hoặc thế kỷ sinh trên CCCD'.
Tầng 3 (Hai số cuối năm sinh - Vị trí 5–6): Ký tự thứ 5 và 6 phải trùng khớp tuyệt đối với 2 số cuối của Năm sinh (lấy từ cột 'Năm sinh' hoặc bóc tách 4 số YYYY từ cột 'Ngày sinh'). Nếu sai lệch -&gt; Gắn cờ lỗi: 'Mâu thuẫn năm sinh trên CCCD'.
Tầng 4 (Sai độ dài &amp; Ký tự lạ): Trường hợp độ dài khác 9 và khác 12 hoặc chứa chữ cái -&gt; Gắn cờ lỗi: 'Định dạng CMND/CCCD không hợp lệ'.

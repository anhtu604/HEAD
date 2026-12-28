# HEAD 2.1.0 · tổng kết thay đổi từ 2.0.3

Từ `2bd15d6` (2.0.3) đến `43ea60e`: 175 commit, trong đó 35 commit gộp và 140 commit nội dung (133 về Thông tư 05, nâng cấp và tài liệu; 7 về giao diện). Nội dung cho người dùng cuối: [PHAT_HANH_NOTES.txt](PHAT_HANH_NOTES.txt).

## Thông tư 05

- **Nạp dữ liệu:** tệp theo quý, báo cáo năm (Phụ lục 5), tên tỉnh và cơ sở trước, sau sáp nhập. Dùng được khi không có HIV INFO.
- **Xem số liệu:** cộng 6, 9, 12 tháng, chỉ số, chuỗi 95-95-95, độ bao phủ giảm hại. Có ở cả bốn tuyến, tuyến xã có màn riêng.
- **Kiểm tra số liệu:** bộ quy tắc 0.2 có giải thích từng quy tắc, sáu ngưỡng chỉnh được. Màn làm lại theo góp ý của chuyên trách: chỉ rõ đơn vị, biểu, ô và cách sửa.
- **Đối chiếu nguồn:** số Thông tư 05 cạnh số đếm từ HMED và HIV INFO.
- **Báo cáo:** Word, Excel, PowerPoint cho Tỉnh, Viện, Trung ương. Word một quý cho xã.
- **Nhập tay:** chỉ tiêu năm, số người nhiễm ước tính theo tỉnh và năm, số ước tính quần thể.

## Giao diện (UX01 đến UX06)

- **UX01:** thao tác bàn phím, hiển thị ở cửa sổ nhỏ.
- **UX02:** rà các màn mới của 2.1.0.
- **UX03:** biểu đồ ca mới phát hiện và tử vong dễ đọc hơn.
- **UX04:** mục lục ghim, phễu dữ liệu một dòng ở Tình hình dịch.
- **UX05:** tổng quan lên đầu màn Chất lượng dữ liệu, đầu thẻ bản đồ gọn hơn.
- **UX06:** câu kết luận, ca mới tăng giảm theo nhóm, số cần thêm để đạt 95%.

## Nâng cấp và cài đặt

- Dữ liệu, cài đặt của 2.0.3 giữ nguyên ([NANG_CAP.md](NANG_CAP.md)). Có tập lệnh cài thử và quay về.
- Không mất tín hiệu đưa cửa sổ HEAD đang chạy lên trước.

## Chưa xong khi viết tổng kết này

- Giữ lại bản cũ khi cập nhật (QĐ-T93) đang làm, chưa có trong `43ea60e`.
- Các bước thử tay trên Windows ở mục 4a của [KE_HOACH.md](KE_HOACH.md).
- Ngưỡng 20% "Không rõ" của câu kết luận (UX06) chờ người phụ trách chuyên môn chốt.

## Danh sách commit

### Giao diện (7)

- `3fdb42e` 26/12 UX01: Nâng cấp thao tác bàn phím và hiển thị ở cửa sổ nhỏ
- `204a7dd` 26/12 UX01: Bỏ nút con mắt thứ hai của WebView2 ở ô mật khẩu
- `47a5b5e` 26/12 UX02: Rà giao diện các màn mới của 2.1.0
- `67a88fb` 26/12 UX03: Biểu đồ ca mới phát hiện và tử vong dễ đọc hơn
- `8b72641` 26/12 UX04: mục lục ghim và phễu một dòng ở màn Tình hình dịch
- `b37468f` 26/12 UX05: tổng quan lên đầu màn Chất lượng dữ liệu, đầu thẻ bản đồ hai hàng
- `4acbfc0` 27/12 UX06: Câu kết luận, ca mới tăng giảm theo nhóm, số cần thêm để đạt 95%

### Thông tư 05, nâng cấp và tài liệu (133)

- `8a65545` 21/12 Dự thảo kế hoạch 2.1.0: chuyển module TT05
- `442860d` 21/12 Kế hoạch 2.1.0 dự thảo 2: TT05 xây logic mới, đợt 0 không chờ ý kiến chuyên môn
- `5d25796` 21/12 G00: bộ sinh tệp TT05 giả và bộ kiểm tra tham chiếu
- `6de1211` 21/12 G01–G04: đọc, lưu, gộp và kiểm tra tệp TT05 "Xuất theo biểu"
- `e8eb755` 21/12 Tài liệu đợt 0 TT05: tiến độ G01–G04, điểm làm khác kế hoạch, CH-T9
- `3cf36a6` 21/12 Kế hoạch 2.1.0: ý kiến chuyên trách về bộ quy tắc 0.1, hỏi lại số 01
- `d5ad7c2` 21/12 G04b: đọc tệp TT05 cũ: tỉnh trước sáp nhập, tiêu đề ngắn, tệp không nhãn kỳ
- `665ca2f` 21/12 Kế hoạch 2.1.0: G04b xong
- `a747093` 21/12 Hỏi lại số 01: thêm HL-12, HL-13, sửa HL-01, HL-06, HL-09, HL-11
- `6b052b7` 21/12 Kế hoạch TT05: chốt 13 nội dung hỏi lại số 01 cho bộ quy tắc 0.2
- `870835f` 21/12 Kế hoạch TT05: cách tính cả năm theo Phụ lục 4, sửa QĐ-T58
- `289a3cc` 21/12 Hỏi lại số 02: cách tính số cả năm cho cột Thông tư 05 chưa ghi
- `a3fcfc8` 21/12 Kế hoạch TT05: tạm chốt HL2-01 đến HL2-03 theo phương án đề xuất
- `1c889c6` 21/12 G06 (dở dang): mô hình quy tắc và bộ quy tắc TT05 0.2
- `d9f2ad6` 21/12 G06: Hoàn thành kiểm tra TT05 0.2, kiểm theo tuyến và xuất ngưỡng kèm cột góp ý
- `728d77c` 21/12 G06: Hướng dẫn thử và góp ý 60 quy tắc TT05, ghi phạm vi và tệp đối chiếu
- `eec5a52` 22/12 G12 (bản thử): Kiểm tra TT05, đối chiếu hai tệp, tra 60 quy tắc và xuất Excel góp ý
- `7052e7e` 22/12 Kế hoạch TT05: thiết kế đối chiếu số TT05 với HMED và HIV INFO
- `1979678` 22/12 Kế hoạch TT05: sửa thiết kế đối chiếu nguồn (dự thảo 2)
- `a19244e` 22/12 G06c: Tái hiện A1–A10, B1–B7 bằng tệp giả và phép thử hồi quy
- `efefedf` 22/12 G06c: Khóa tỉnh và cơ sở, giữ dòng khác số, lập chỉ mục theo kỳ và địa giới
- `9d07cdc` 22/12 G06c: Kiểm liên kỳ, đủ ô và điều kiện, đếm phép bỏ qua, thêm S-10 và B7-04
- `585ad95` 22/12 G06c: Đối chứng JS độc lập trên nhiều tệp và danh sách cơ sở không đồng nhất
- `e426aff` 22/12 G06c: Xử lý tên trùng ở mọi biểu và kiểm phép L liên biểu cùng kỳ năm
- `7cbb6c5` 22/12 G06c: Tính lại ở luồng nền, đồng nhất tổng quan và Excel, tô màu theo mức
- `07e566d` 22/12 G06c: Hiện phép bỏ qua, số liệu, điều kiện, lỗi bridge và quý TT05 mới nhất
- `f609f76` 22/12 G06c: Đối chiếu 47 quyết định, cập nhật kế hoạch và hỏi chuyên trách lần 03
- `1ed20a4` 22/12 G06c: Tách địa giới chưa rõ và bỏ phép cộng có dòng không rõ đơn vị
- `1977319` 22/12 G07b: Sinh bộ giả liên nguồn và đối chứng độc lập tám mã theo quý
- `e2432c2` 22/12 G07b: Tính riêng độ phủ HIV INFO khi cơ sở chưa đủ kỳ HMED
- `8e10f29` 22/12 G07c: Đếm lại theo đợt điều trị, ngày chốt và cơ sở đủ kỳ cho tám mã TT05
- `be0b38d` 22/12 G07c: Tra tên chuẩn hóa theo nhóm và chỉ xếp gợi ý khi mở bảng ghép
- `a42b09d` 22/12 G07d: Đối chiếu tệp đã chọn, tách Excel tổng hợp và tệp mã ca có xác nhận
- `55034fb` 22/12 G07d: Hiện đối chiếu nguồn theo trạng thái, ghép cơ sở và mở từng ô
- `6b97909` 22/12 G07d: Cho Viện xem và xuất riêng mã từ nguồn đã nạp khi đối chiếu TT05
- `1b802b6` 22/12 G07b: Tự kiểm hai biên cảnh báo và dùng số tử vong giả không âm
- `94bbf0c` 22/12 G07d: Ghi phạm vi nguồn, quyền tuyến Viện và hướng dẫn thử theo mã
- `a85f17f` 22/12 TT05: Lời giải thích dễ hiểu cho 62 quy tắc và 8 phép đối chiếu nguồn
- `433d68c` 23/12 G12a: Hợp nhất lời giải thích 70 mã và kiểm chứng ví dụ theo ngưỡng
- `b9ee90a` 23/12 G12a: Lưu lựa chọn theo hồ sơ, ghi kỳ thiếu và xuất Excel góp ý theo nhóm
- `fd8c32e` 23/12 G12a: Gom cảnh báo, mở giải thích, lọc quy tắc và tìm cơ sở khi đối chiếu
- `38cd03d` 23/12 G12a: Giữ đủ địa chỉ ô và bố trí ghi chú trên trang đối chiếu Excel
- `b3e8cdf` 23/12 G12a: Hướng dẫn thí điểm, ghi điểm cần xác minh và ảnh bốn màn sáng tối
- `cd94696` 23/12 G05, G05a, G07: Cộng dồn kỳ, đọc báo cáo năm và tính chỉ số TT05
- `6fd13d4` 23/12 G10: Mockup màn TT05 theo tuyến và câu hỏi chờ duyệt
- `97dab1b` 23/12 G10a: Vào HEAD theo tuyến và nguồn dữ liệu đang có
- `0d29dd9` 23/12 G10a: Ghi quyết định, bảng kiểm thử và ảnh giao diện
- `88c4ab2` 23/12 G05a, G07: Cộng đủ tỉnh cũ của báo cáo năm, tự tính tổng Bảng 1, 2, 6, từ chối tệp số cộng dồn
- `acf686c` 23/12 G11: Phần dựng số liệu, cầu nối và nạp báo cáo năm cho màn Thông tư 05
- `b612118` 23/12 G11: Màn Thông tư 05 bốn tab, nguồn Báo cáo năm và mốc cuối quý ngày 14
- `3ca99a7` 23/12 TT05: Sửa ToString của kỳ gọi mãi không dừng, thêm kiểm thử kỳ so sánh
- `0d96cf3` 23/12 G11: Báo cáo Bước 1b và Bước 2, ảnh màn hình từ dữ liệu giả
- `e17f9fe` 23/12 G10a: Giữ thông báo nạp nguồn qua chuyển màn đến khi đóng
- `85ef84d` 23/12 G12a: Chỉnh giải thích quy tắc TT05 theo phép kiểm thực tế
- `ccab594` 23/12 TT05: Hiện Nên xem lại khi đối chiếu nguồn và xuất Excel
- `bb9ed2c` 23/12 G12a: Giữ bảng kỹ thuật khớp với condition và advice gốc
- `dbbd9ef` 23/12 G11: Nhớ kết quả giữa các kỳ để đổi bộ lọc nhanh hơn, đo thời gian tách riêng
- `f001735` 23/12 G11: Giữ thông báo tệp năm bị bỏ qua hoặc từ chối khi chuyển màn
- `05022af` 23/12 G11: Bổ sung báo cáo và ảnh kiểm tra sau khi gộp dev
- `f6c5952` 23/12 G05a: Kiểm thử bộ đọc báo cáo năm với tiêu đề hệ thống xuất
- `21a7fc1` 23/12 G05a: Lấy số ước tính PNBD và MSM theo biểu từng tỉnh (QĐ-T62)
- `83d56c1` 23/12 G05a: Chỉ đổi chỗ số ước tính PNBD và MSM cho năm 2025, năm chưa xác nhận để trống (QĐ-T62)
- `56e2045` 23/12 QĐ-T63: Mockup nhập tay số ước tính quần thể, chờ duyệt
- `4babe54` 23/12 QĐ-T63: Nhập tay số ước tính quần thể cho độ bao phủ giảm hại
- `fb9f531` 23/12 QĐ-T63: Nêu tên tỉnh thiếu số, câu chân bảng nhập, ảnh màn hình
- `21d80a9` 23/12 QĐ-T63: Ghi đã nghiệm thu, thêm danh sách trước phát hành
- `c91033b` 23/12 G14: Ghi QĐ-T64 đến T66 và bổ sung ba việc trước phát hành
- `995add7` 23/12 G14: Thêm đường, cột kết hợp trục tỷ lệ và tròn với sổ Excel nhúng
- `988883e` 23/12 G14a, G15: Dựng hai báo cáo duyệt 3A và kiểm tra số liệu biểu đồ
- `fd63e19` 23/12 3A: Gửi hai bản Word dữ liệu giả, ảnh từng trang, mockup và danh sách thử Word
- `f52269c` 23/12 3A: Phân biệt chuỗi bằng họa tiết và kiểu nét khi in đen trắng
- `641001c` 23/12 3A: Dùng năm họa tiết khác hình cho cột, lát tròn và chú giải
- `ef12944` 23/12 3A: Bổ sung họa tiết hoa thị, sóng, chấm và gạch ngắt của Word
- `4bf2e7f` 23/12 G15: Ghi QĐ-T67 về nhóm tuổi trong báo cáo Word tuyến Tỉnh
- `1fffb75` 23/12 G14, G14a, G15: Sửa bản Word 3A theo nghiệm thu
- `e508849` 23/12 G15: Ghi QĐ-T68 về làm tròn tỷ lệ TT05, làm ở 3B
- `3c43ca1` 23/12 G15: Ghi nghiệm thu 3A, bổ sung QĐ-T68 và việc cho 3B
- `3603d45` 23/12 3B: chuyển phần dựng báo cáo Word tuyến Tỉnh sang src
- `ba8289e` 23/12 3B: tách năm nguồn của báo cáo Word tỉnh, làm tròn một lần theo QĐ-T68
- `95173ee` 23/12 3B: lệnh xuất Word tỉnh, chỉ tiêu năm và số ước tính có năm
- `d4c478c` 23/12 3B: nối chuỗi 95-95-95 từ TT05 vào báo cáo NĐ30
- `121dc49` 23/12 3B: hộp thoại Xuất Word, màn Chỉ tiêu và số ước tính
- `ceab904` 23/12 3B: tệp mẫu, ảnh màn hình, tài liệu nộp và phép thử chỉ tiêu cùng năm
- `1044ce4` 23/12 3B: bốn phép thử hồi quy theo yêu cầu nghiệm thu
- `c9b3527` 23/12 Đợt 4: mockup Word Viện và Trung ương, Excel, PowerPoint, Cài đặt ngưỡng
- `45e6c11` 23/12 Đợt 4: sửa mockup theo 9 điểm điều phối nêu
- `94c6934` 23/12 Đợt 4: sửa ghi chú G07e và G10b trong README mockup
- `cb94546` 23/12 G07e phần nền: bộ đọc HMED giữ ngày bắt đầu điều trị lao
- `ce27796` 23/12 G07e: không gán ngày lao khi trùng UUID, đánh dấu khi còn thiếu ngày
- `1f75a93` 23/12 2.1.0: thử nâng cấp từ 2.0.3, lệnh cài và lệnh quay về
- `e9e69b5` 23/12 2.1.0: sửa lệnh quay về trên PowerShell 5.1, ghi kết quả thử nâng cấp
- `fbf57da` 23/12 2.1.0: ghi kết quả thử lệnh cài và quay về, in đủ nhật ký trong CI
- `150e3a2` 23/12 2.1.0: ghi nghiệm thu phần nền G07e, hạn chế cũ và quy tắc cho X-08
- `30583f8` 23/12 2.1.0: lời báo rõ bước lỗi khi cài và quay về, thử tệp HMED của G07e bằng 2.0.3
- `e2ec8fc` 23/12 2.1.0: số người nhiễm ước tính nhận đúng địa bàn, số có năm lưu ở khóa riêng
- `d689812` 23/12 2.1.0: quay-ve.ps1 nói rõ dữ liệu nhập sau khi cài nằm ở đâu
- `6fe9534` 23/12 Không để mất tín hiệu đưa cửa sổ HEAD đang chạy lên trước
- `4a6172f` 23/12 2.1.0: hiện ngày nhập của từng số khi có hai số ước tính khác nhau
- `89c6662` 23/12 2.1.0: thử nâng cấp theo danh sách đích danh, thêm hồ sơ thông thường, nhắc sau khi cài
- `64ca4de` 23/12 Thêm hai tệp của hồ sơ mẫu thông thường bị .gitignore bỏ qua (dữ liệu giả)
- `efd2a4f` 23/12 Bộ thử cài đặt: đọc lời in của lệnh quay về bằng UTF-8 trên PowerShell 5.1
- `ef588c4` 24/12 NANG_CAP.md: ghi từng trường khác nhau kèm giá trị cũ và mới, thêm hai mục chưa thử trên PowerShell 5.1
- `3371b7c` 24/12 Lệnh cài và quay về: bỏ qua webview-tmp ở gốc, không báo hỏng khi chỉ còn sót HEAD.exe.cu
- `3aab713` 24/12 Lệnh cài: nhắc rõ số không chọn sẽ bị thay; NANG_CAP.md ghi cách chọn bản sao lưu để quay về
- `97b574a` 24/12 G10b: đọc và kiểm tệp Thông tư 05 của tài khoản xã
- `21f989d` 24/12 G10b: mockup tuyến xã, tài liệu và tên cột trong phát hiện
- `25b3d3d` 24/12 G10b: sửa lý do bỏ B4-10 trong tài liệu
- `b1bccc1` 24/12 Lệnh quay về: keystore.json chuyển sau cùng, chạy lại được khi bị ngắt
- `7579304` 24/12 G10b: giao diện Thông tư 05 cho tuyến xã
- `bab8d0e` 24/12 G10b: kiểm thử giảm hại khi một số để trống, hai số bằng 0
- `ec587a7` 24/12 Word Viện và Trung ương, số người nhiễm ước tính theo tỉnh (4a)
- `5d0d9fd` 24/12 4a: kiểm thử ca trùng ở báo cáo Trung ương, câu đếm phát hiện của vùng
- `448d98a` 24/12 G10b: ô Tổng trống của Bảng 1 là 0 khi sáu nhóm ghi 0, chặn gỡ tệp của xã khác
- `d54ea09` 24/12 4a: bản nộp Word Viện và Trung ương, sáu quyết định đợt 4
- `a409279` 24/12 4c, phần C#: đọc, lưu và áp dụng sáu ngưỡng; câu cạnh nút Giữ số này
- `98a5a9b` 24/12 4c: thẻ Cài đặt ngưỡng kiểm tra Thông tư 05, ảnh và tài liệu
- `3d573e1` 24/12 Ô Tổng Bảng 1 trống đọc là 0 ở cả bốn tuyến; Word tỉnh không lấy số quý trước
- `66315eb` 24/12 Word tuyến xã: báo cáo một quý, 1 đến 2 trang
- `458e68b` 24/12 Word Viện, Trung ương nêu ngưỡng khác mặc định; thêm kiểm thử cho bốn chỗ từng lọt
- `681d2e0` 24/12 Màn hình ghi đúng quý của số, thể thức Word xã, thêm kiểm thử Word xã
- `1b7abd3` 24/12 feat(tt05): báo cáo Excel tuyến Tỉnh, Viện và Trung ương (4b)
- `60b6e86` 24/12 feat(tt05): báo cáo PowerPoint tuyến Tỉnh, Viện và Trung ương (4b)
- `e72348f` 24/12 HEAD 2.1.0 dùng thử: ghi đúng mục tiêu 95, kiểm tra tệp xuất và cập nhật hướng dẫn
- `713e138` 24/12 Ghi QĐ-T88 thay cách tính B4-06 năm của QĐ-T31
- `bb267f7` 24/12 TT05: kiểm năm B4-06b, B7-05 và đối chiếu dân số theo quý B9-02
- `7f29492` 28/12 TT05: chốt mockup màn Kiểm tra số liệu và nội dung giao việc
- `bec2bdf` 28/12 TT05: chỉ rõ nơi lấy 54 ca thử trong bản giao việc
- `6262b62` 28/12 TT05: 54 ca thử dữ liệu giả của chuyên trách
- `d34c0fd` 28/12 TT05: báo ô lỗi, dòng trước nhãn quý, tách B4-08 theo hai mốc
- `93d89ce` 28/12 TT05: mỗi phát hiện trả đủ các ô của hai vế
- `9632f04` 28/12 TT05: kiểm thử 54 ca của trang kiểm tra cũ
- `3a6dbd9` 28/12 TT05: làm lại màn Kiểm tra số liệu theo mockup
- `43ea60e` 28/12 Ghi chú phát hành 2.1.0: cách tự sao lưu trước khi cập nhật

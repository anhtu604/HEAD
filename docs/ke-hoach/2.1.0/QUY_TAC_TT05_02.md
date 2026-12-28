# TT05 0.2 · Giải thích 65 quy tắc, 8 phép đối chiếu và hướng dẫn góp ý

Tìm mã trên trang **Kết quả kiểm tra**. Đọc điều kiện báo, rồi đối chiếu với ô của tệp gốc. Một dòng phát hiện có thể gộp nhiều ô cùng mã, biểu, đơn vị và kỳ.

- **L — Lỗi logic.** Kiểm lại phép cộng, dữ liệu nguồn hoặc mẫu biểu. Sửa ở hệ thống báo cáo, xuất lại tệp rồi nạp vào HEAD.
- **R — Nên xem lại.** Kiểm nguyên nhân trước khi kết luận. Ví dụ, số người bắt đầu điều trị lao có thể gồm người được chẩn đoán quý trước.
- **T — Thông tin.** Dùng để đối chiếu. Một thông báo không đồng nghĩa với nhập sai.

## Đọc một cảnh báo

Tìm tên quy tắc, đơn vị, kỳ và số lệch. Đọc hai cột cuối trước khi kết luận. Ô trống là thiếu dữ liệu, số 0 là đã ghi nhận không có. Mặc định hiện tất cả. Tắt một mã chỉ thay đổi cách xem và xuất kết quả. Chọn **Về mặc định** để bật lại toàn bộ.

| Mã | Nhóm | Tên | HEAD kiểm gì? | Ví dụ | Trường hợp vẫn đúng | Cần làm |
|---|---|---|---|---|---|---|
| S-01 | Cần sửa | Thiếu biểu hoặc sai mẫu | Tệp có đủ 9 biểu và tiêu đề cột đúng mẫu không. Biểu sai mẫu sẽ không được kiểm. | Tệp chỉ có 8 biểu, thiếu Bảng 7. | Đơn vị chỉ gửi riêng vài biểu. | Xuất lại tệp "Xuất theo biểu" đủ 9 biểu. |
| S-02 | Cần sửa | Không nhận ra quý | Mỗi khối số liệu phải có nhãn quý, ví dụ "Quý 1 - Năm 2026". Đơn vị nằm trước nhãn quý đầu tiên cũng được báo. | Nhãn ghi "12 tháng năm 2024". | Tệp là báo cáo cả năm. HEAD kiểm được các quy tắc logic trong cùng kỳ, không so được với quý trước. | Sửa nhãn kỳ, hoặc nạp tệp báo cáo quý. |
| S-03 | Nên xem lại | Một đơn vị xuất hiện nhiều lần | Trong cùng một quý, tên đơn vị có bị ghi lặp không. | "TTYT huyện A" có hai dòng trong Quý 1. | Hai cơ sở khác nhau nhưng trùng tên. | Xem hai dòng có cùng số không. Ghi thừa thì bỏ một dòng ở hệ thống nguồn; khác cơ sở thì sửa tên cho phân biệt. |
| S-04 | Chỉ để biết | Dòng tổng trong tệp khác tổng các tỉnh | Dòng tổng có sẵn trong tệp có bằng tổng các dòng tỉnh không. HEAD không dùng dòng tổng này mà tự cộng. | Dòng tổng ghi 200, cộng các tỉnh được 100. | Tệp liệt kê thường cộng cả tỉnh lẫn cơ sở nên ra gấp đôi. | Không cần sửa nếu số từng tỉnh đúng. Không lấy số ở dòng tổng để báo cáo. |
| S-05 | Nên xem lại | Hai cơ sở có số giống hệt nhau | Hai cơ sở khác tên trong một tỉnh có trùng số ở mọi biểu đọc được trong cùng quý không. Bỏ qua cơ sở toàn số 0. | "TTYT quận A" và "TTYT khu vực A" cùng 45 người điều trị và mọi số khác như nhau. | Rất hiếm khi hai cơ sở thật có mọi số bằng nhau. | Thường là tên cũ và tên mới của cùng một cơ sở. Kiểm tra lịch sử đổi tên để tránh cộng hai lần. |
| S-06 | Cần sửa | Ô số có giá trị lạ | Ô số có chứa chữ, số lưu dạng chữ, ô lỗi Excel, công thức chưa lưu kết quả, số âm, số lẻ hoặc số quá lớn không. | Ô ghi "-3", "12,5" hoặc "#DIV/0!". | Không có. | Sửa ô ở nguồn. Ô có công thức thì mở bằng Excel, tính và lưu lại. Chưa có số liệu thì để trống, không gõ chữ. |
| S-07 | Nên xem lại | Đơn vị bỗng trống toàn bộ | Đơn vị có số ở quý trước nhưng quý này trống mọi biểu. | Quý 1 có 30 người điều trị, Quý 2 trống hết. | Cơ sở đã ngừng hoạt động hoặc sáp nhập. | Hỏi đơn vị đã gửi báo cáo chưa. |
| S-08 | Cần sửa | Số của tỉnh khác tổng các cơ sở | Dòng tỉnh có bằng tổng các cơ sở trong tỉnh không. Chỉ kiểm tệp liệt kê. | Tỉnh ghi 500, cộng các cơ sở được 480. | Một cơ sở chưa có trong danh sách liệt kê. | Tìm cơ sở bị thiếu, bị lặp hoặc vừa đổi tên. |
| S-09 | Nên xem lại | Quý được đoán từ tên tệp | Tệp không ghi quý bên trong, HEAD lấy quý từ tên tệp. | Tên tệp có "QuyI.2026", HEAD hiểu là Quý 1/2026. | Thường là đúng. | Nhìn lại quý HEAD nhận ra trước khi dùng kết quả. |
| S-10 | Nên xem lại | Không nhận ra tên đơn vị | Tên đơn vị bị trống hoặc chỉ là một con số. | Cột tên ghi "6". | Không có. | Sửa tên đơn vị. HEAD tạm bỏ dòng này nên các phép cộng liên quan cũng không chạy. |
| C-01 | Cần sửa | Hai tệp cùng quý nhưng khác số | Khi chọn hai tệp để so, cùng đơn vị, cùng quý thì các ô phải giống nhau. Nếu phải cộng các tỉnh trước sáp nhập mà một tỉnh thiếu số thì HEAD bỏ qua phép so sánh ở ô đó. | Tệp tuyến tỉnh ghi 120, tệp tuyến trung ương ghi 118. | Một tệp được xuất trước khi đơn vị sửa số. | Xác định tệp nào là bản đã chốt. |
| B1-01 | Cần sửa | Tổng khác cộng các nhóm (Bảng 1) | Cột Tổng phải bằng cộng 6 nhóm đối tượng, kiểm riêng từng loại dịch vụ. | 6 nhóm cộng được 100, cột Tổng ghi 105. | Không có. | Cộng lại 6 nhóm và sửa ô sai. |
| B1-02 | Chỉ để biết | Người không tiêm chích nhận bơm kim tiêm | Nhóm ngoài người sử dụng ma túy có số nhận bơm kim tiêm. | Nhóm bán dâm có 12 người nhận bơm kim tiêm. | Hợp lệ. Chuyên trách đã xác nhận trường hợp này có thật. | Không cần sửa. Chỉ xem khi số lớn bất thường. |
| B1-03 | Cần sửa | Số cộng dồn bị giảm (Bảng 1) | Bảng 1 tính cộng dồn từ đầu năm, nên quý sau không được nhỏ hơn quý trước trong cùng năm. | Quý 1 ghi 120, Quý 2 ghi 110. | Quý 1 luôn bắt đầu lại từ đầu nên không so với Quý 4 năm trước. | Kiểm tra Quý 2 có bị ghi số riêng của quý thay vì số cộng dồn không. |
| B2-01 | Cần sửa | Tổng khác Nam + Nữ (Bảng 2) | Ở mỗi nhóm, Tổng phải bằng Nam + Nữ. | Nam 30, Nữ 20, Tổng ghi 52. | Không có. | Sửa ô sai trong ba ô. |
| B2-02 | Cần sửa | Tổng khác cộng các nhóm (Bảng 2) | Cột Tổng phải bằng cộng 11 nhóm từ 15 tuổi và nhóm trẻ dưới 15 tuổi. | Cộng các nhóm được 900, Tổng ghi 950. | Không có. Hai cột con của phụ nữ mang thai không được cộng thêm. | Kiểm tra phụ nữ mang thai có bị cộng hai lần không. |
| B2-03 | Cần sửa | Phụ nữ mang thai khác tổng hai giai đoạn | Số phụ nữ mang thai phải bằng số trong thai kỳ cộng số khi chuyển dạ, đẻ. | Trong thai kỳ 80, khi chuyển dạ 15, tổng ghi 100. | Không có. | Sửa ô sai trong ba ô. |
| B2-04 | Cần sửa | Số người nhiều hơn số lượt | Một người có thể xét nghiệm nhiều lượt, nên số người không thể lớn hơn số lượt. | 50 lượt nhưng ghi 60 người. | Không có. | Thường do nhập đảo cột lượt và cột người. |
| B2-05 | Cần sửa | Dương tính nhiều hơn số xét nghiệm | Số dương tính không thể lớn hơn số được xét nghiệm. | Xét nghiệm 10, dương tính 12. | Không có. | Kiểm tra lại hai ô, thường do nhập nhầm cột. |
| B2-06 | Cần sửa | Phụ nữ mang thai có số ở cột Nam | Cột Nam của nhóm phụ nữ mang thai phải bằng 0. | Cột Nam ghi 5. | Không có. | Chuyển số về đúng cột. |
| B2-07 | Cần sửa | Nhóm quan hệ tình dục đồng giới có số ở cột Nữ | Cột Nữ của nhóm này phải bằng 0. | Cột Nữ ghi 3. | Chuyên trách coi đây là lỗi. Nhưng tiêu đề mẫu chỉ ghi "quan hệ tình dục đồng giới", nên đơn vị có thể ghi cả nữ. | Chuyển số về đúng nhóm hoặc đúng cột. Người chuyển giới được ghi ở nhóm riêng. |
| B2-08 | Nên xem lại | Tỷ lệ dương tính cao ở nhóm nguy cơ thấp | Tỷ lệ dương tính của phụ nữ mang thai, nghĩa vụ quân sự hoặc "đối tượng khác" vượt 1%. Chỉ xét khi có từ 20 lượt xét nghiệm. | 200 lượt, 3 lượt dương tính, tỷ lệ 1,5%. | Nhóm "đối tượng khác" gồm nhiều loại người nên dễ vượt 1%. | Kiểm tra có ghi nhầm nhóm, hoặc ghi cả ca đã biết dương tính không. |
| B3-01 | Cần sửa | Tổng khác Nam + Nữ (Bảng 3) | Ở mỗi chỉ tiêu Methadone, Tổng phải bằng Nam + Nữ. | Nam 90, Nữ 5, Tổng ghi 96. | Không có. | Sửa ô sai trong ba ô. |
| B3-02 | Cần sửa | Thời gian điều trị Methadone không hợp lý | Số trên 12 tháng ≤ số trên 6 tháng ≤ số đang điều trị. | Trên 6 tháng 80 người, trên 12 tháng ghi 90. | Có thể đơn vị hiểu "trên 6 tháng" là từ 6 đến 12 tháng. | Người điều trị trên 12 tháng phải được tính cả vào số trên 6 tháng. |
| B3-03 | Cần sửa | Người nhiễm HIV nhiều hơn người đang điều trị Methadone | Số nhiễm HIV là một phần của số đang điều trị. | Đang điều trị 50, nhiễm HIV ghi 55. | Không có. | Kiểm tra có ghi số cộng dồn nhiều năm không. |
| B3-04 | Cần sửa | Nơi nhận thuốc cộng lại không khớp | Đang điều trị phải bằng số nhận thuốc tại cơ sở điều trị cộng số nhận tại cơ sở cấp phát. | Đang điều trị 100, tại cơ sở điều trị 70, cấp phát 25. | Không có, theo ý kiến chuyên trách. | Tìm số người chưa được ghi nơi nhận thuốc. |
| B3-05 | Cần sửa | Cấp thuốc nhiều ngày vượt số đang điều trị | Số được cấp thuốc nhiều ngày là một phần của số đang điều trị. | Đang điều trị 40, cấp nhiều ngày 45. | Không có. | Kiểm tra có đếm theo lượt thay vì theo người không. |
| B3-06 | Nên xem lại | Tỷ lệ bỏ điều trị Methadone cao | Số bỏ điều trị trong quý vượt 10% số đang điều trị. Chỉ xét khi có từ 20 người. | Đang điều trị 100, bỏ 12, tỷ lệ 12%. | Đơn vị vừa rà soát và xóa nhiều người mất dấu cùng lúc. | Hỏi nguyên nhân. Kiểm tra có ghi số cộng dồn không. |
| B4-01 | Cần sửa | Tổng khác cộng các nhóm (Bảng 4) | Tổng phải bằng Nam + Nữ, và bằng dưới 15 tuổi + từ 15 tuổi. | Nam 60, Nữ 40, Tổng ghi 105. | Không có. | Sửa ô sai. |
| B4-02 | Cần sửa | Số điều trị ARV không cân đối | Cuối kỳ = đầu kỳ + mới + điều trị lại + chuyển đến − chuyển đi − bỏ trị − tử vong. | 100 + 10 + 2 + 3 − 4 − 5 − 1 = 105, nhưng cuối kỳ ghi 108. | Không có. | Kiểm tra từng thành phần. Thường thiếu chuyển đến, chuyển đi hoặc bỏ trị. |
| B4-02b | Nên xem lại | Không cân đối theo nhóm tuổi hoặc giới | Cùng công thức B4-02, nhưng tính riêng từng nhóm tuổi và giới. | Tổng cân đối, nhưng nhóm dưới 15 tuổi thiếu 1 và nhóm từ 15 tuổi thừa 1. | Có người vừa tròn 15 tuổi nên chuyển nhóm. | Hai nhóm bù đúng cho nhau, cùng giới, thì thường không cần sửa. |
| B4-03 | Cần sửa | Đầu quý này khác cuối quý trước | Số đầu kỳ phải bằng số đang điều trị cuối kỳ của quý liền trước. | Cuối Quý 1 ghi 118, đầu Quý 2 ghi 120. | Đơn vị đã sửa số quý trước sau khi gửi, hoặc tệp quý trước là bản cũ. | Xác định quý trước có được điều chỉnh không, rồi nạp lại tệp mới nhất. |
| B4-04 | Cần sửa | Tải lượng thấp nhiều hơn số có kết quả | Số có tải lượng dưới 1.000 là một phần của số có kết quả. | Có kết quả 50, dưới 1.000 ghi 53. | Không có. | Sửa ô sai trong hai ô. |
| B4-05 | Nên xem lại | Quá nhiều xét nghiệm ở mốc 6 tháng | Số có kết quả mốc 6 tháng vượt 150% số bắt đầu điều trị hai quý trước. Chỉ xét khi có từ 20 người bắt đầu. | Hai quý trước có 20 người bắt đầu, nay có 32 kết quả, tỷ lệ 160%. | Có người điều trị lại hoặc chuyển đến cũng được xét nghiệm. | Kiểm tra có ghi nhầm xét nghiệm hằng năm vào mốc 6 tháng không. |
| B4-06 | Cần sửa | Xét nghiệm hằng năm vượt số người điều trị | Số có kết quả hằng năm trong quý không vượt tổng số người có thể điều trị trong quý. | Đầu kỳ, mới, điều trị lại và chuyển đến cộng được 530, có kết quả ghi 540. | Không có. | Kiểm tra có đếm theo lượt hoặc cộng dồn nhiều quý không. |
| B4-06b | Nên xem lại | Xét nghiệm hằng năm nhiều hơn số người điều trị trong năm | Số có kết quả hằng năm của cả năm không vượt số đang điều trị đầu quý I cộng số mới điều trị, điều trị lại và chuyển đến trong bốn quý. | Đầu năm 500 người, trong năm thêm 40, nhiều nhất 540. Bốn quý ghi 600 xét nghiệm. | Một người được xét nghiệm hai lần trong cùng năm, ví dụ tháng 1 và tháng 12. | Kiểm tra có đếm theo lượt, hoặc một người bị đếm ở nhiều quý. |
| B4-08 | Nên xem lại | Tỷ lệ ức chế tải lượng thấp | Số dưới 1.000 chia số có kết quả thấp hơn 90%. Mốc 6 tháng và lần hằng năm được xét riêng. Mỗi mốc chỉ xét khi có từ 20 kết quả. | Mốc 6 tháng có 200 kết quả, 170 dưới 1.000, tỷ lệ 85%. | Có thể là tình hình thật của cơ sở. | Kiểm tra số liệu trước. Nếu đúng thì đây là vấn đề chuyên môn cần theo dõi. |
| B4-09 | Nên xem lại | Bỏ trị và tử vong cao | (Bỏ trị + tử vong) vượt 3% số đầu kỳ. Chỉ xét khi đầu kỳ có từ 20 người. | Đầu kỳ 300, bỏ trị 10, tử vong 2, tỷ lệ 4%. | Cơ sở nhỏ chỉ cần một, hai người là vượt. | Kiểm tra có người chuyển đi bị ghi là bỏ trị không. |
| B4-10 | Nên xem lại | Chuyển đến và chuyển đi toàn quốc chênh nhau | Tổng chuyển đến và tổng chuyển đi cả nước lệch trên 10%. Chỉ chạy ở tuyến Trung ương khi đủ tỉnh. | Chuyển đến 500, chuyển đi 430, lệch 14%. | Người chuyển đi cuối quý này, đến nơi vào quý sau. | Xem tỉnh nào lệch nhiều nhất. Không kết luận cho một tỉnh từ con số này. |
| B5-01 | Cần sửa | Tổng khác cộng các nhóm (Bảng 5) | Tổng phải bằng Nam + Nữ, và bằng dưới 15 tuổi + từ 15 tuổi. | Dưới 15 tuổi 2, từ 15 tuổi 48, Tổng ghi 55. | Không có. | Sửa ô sai. |
| B5-02 | Nên xem lại | Điều trị lao tiềm ẩn nhiều hơn người mới điều trị ARV | Số người mới được điều trị lao tiềm ẩn vượt số bắt đầu ARV lần đầu trong quý. | Bắt đầu ARV 10 người, mới điều trị lao tiềm ẩn 14. | Có thể người bắt đầu ARV từ quý trước, quý này mới điều trị lao tiềm ẩn. Đang hỏi chuyên trách. | Xem quý trước có người chưa được điều trị lao tiềm ẩn không, trước khi yêu cầu sửa. |
| B5-03 | Nên xem lại | Hoàn thành lao tiềm ẩn nhiều hơn số đã bắt đầu | Số hoàn thành vượt tổng số bắt đầu của quý này và hai quý trước. | Ba quý bắt đầu 10 + 8 + 7 = 25, hoàn thành ghi 28. | Có người bắt đầu từ trước đó lâu hơn, hoặc chuyển đến. | Kiểm tra có ghi số cộng dồn không. |
| B5-04 | Nên xem lại | Điều trị lao tiềm ẩn nhiều hơn số đang ARV | Số đang ARV được điều trị lao tiềm ẩn vượt số đang điều trị ARV ở Bảng 4. | Đang ARV 100, điều trị lao tiềm ẩn 110. | Cơ sở có thể điều trị cho người ngoại tỉnh. | Hỏi cơ sở có nhận người từ nơi khác không. |
| B5-05 | Nên xem lại | Hoàn thành lao tiềm ẩn vượt số được điều trị | Trong cùng quý, số hoàn thành lớn hơn số được điều trị. | Được điều trị 20, hoàn thành 26. | Người hoàn thành có thể bắt đầu từ quý trước. | Kiểm tra hai chỉ tiêu có đếm cùng một cách không. |
| B5-06 | Chỉ để biết | Bắt đầu điều trị lao nhiều hơn số chẩn đoán | Số bắt đầu điều trị lao vượt số chẩn đoán lao trong quý. | Chẩn đoán 5, bắt đầu điều trị 7. | Hợp lệ khi người được chẩn đoán từ quý trước. | Chỉ xem khi lệch nhiều. |
| B5-07 | Chỉ để biết | Người bệnh lao bắt đầu ARV nhiều hơn số dương tính | So số người bệnh lao phát hiện HIV bắt đầu ARV (Bảng 5) với số dương tính nhóm lao (Bảng 2). | Bảng 2 có 3 người dương tính, Bảng 5 có 5 người bắt đầu ARV. | Hai bảng ghi ở nơi và thời điểm khác nhau. | Chỉ tham khảo. |
| B6-01 | Cần sửa | Tổng phụ nữ mang thai điều trị ARV không khớp | Tổng phải bằng trước khi có thai + trong thai kỳ + khi chuyển dạ, đẻ. | 20 + 8 + 2 = 30, tổng ghi 32. | Không có. | Sửa ô sai. |
| B6-02 | Chỉ để biết | Trẻ dự phòng ARV nhiều hơn trẻ đẻ sống | Số trẻ được dự phòng ARV vượt số trẻ đẻ sống trong quý. | Trẻ đẻ sống 10, dự phòng 12. | Hợp lệ khi trẻ sinh quý trước hoặc sinh ở nơi khác. | Chỉ xem khi lệch nhiều. |
| B6-03 | Nên xem lại | Trẻ dự phòng cotrimoxazole nhiều hơn trẻ đẻ sống | Số trẻ được dự phòng cotrimoxazole vượt số trẻ đẻ sống trong quý. | Trẻ đẻ sống 10, dự phòng 15. | Trẻ sinh quý trước hoặc nơi khác. Thuốc này dùng muộn hơn nên dễ lệch quý. | Kiểm tra có đếm lại trẻ của quý trước không. |
| B6-04 | Nên xem lại | Trẻ điều trị ARV nhiều hơn trẻ có PCR dương tính | Số trẻ điều trị ARV do PCR lần 1 dương tính (Bảng 6) vượt số PCR lần 1 dương tính (Bảng 7). | Bảng 7 có 1 trẻ dương tính, Bảng 6 có 2 trẻ điều trị. | Trẻ có kết quả từ quý trước, quý này mới điều trị. | Số thường rất nhỏ, nên đối chiếu từng trẻ. |
| B6-05 | Chỉ để biết | Phụ nữ mang thai dương tính khác số bắt đầu ARV | So số dương tính (Bảng 2) với số bắt đầu ARV trong thai kỳ và khi chuyển dạ (Bảng 6). | Dương tính 6, bắt đầu ARV 9. | Rất thường gặp, vì có người đã biết nhiễm HIV từ trước. | Chỉ chú ý khi dương tính nhiều hơn hẳn số được điều trị: có thể có người chưa được điều trị. |
| B7-01 | Nên xem lại | Kết quả PCR cộng lại không khớp tổng | Tổng PCR phải bằng âm tính + dương tính + không xác định. | Tổng 10; âm tính 7, dương tính 1, không xác định 1, cộng được 9. | Còn mẫu chưa có kết quả thì tổng lớn hơn. Tổng nhỏ hơn thì không hợp lý. | Tìm mẫu chưa được ghi kết quả. |
| B7-02 | Cần sửa | PCR lần 1 khác tổng hai nhóm tuổi | PCR lần 1 phải bằng nhóm dưới 2 tháng + nhóm từ 2 đến 18 tháng. | 8 + 3 = 11, tổng ghi 12. | Không có. | Sửa ô sai. |
| B7-03 | Nên xem lại | PCR lần 1 nhiều hơn số trẻ sinh ra | Số trẻ làm PCR lần 1 vượt số trẻ đẻ sống của quý này và quý trước cộng lại. | Hai quý có 5 + 4 = 9 trẻ, PCR ghi 12. | Trẻ sinh ở tỉnh khác, hoặc sinh sớm hơn hai quý. | Kiểm tra có đếm cả PCR lần 2 không. |
| B7-04 | Nên xem lại | Số trẻ sinh ra lệch nhiều so với số mẹ | Số trẻ đẻ sống và số mẹ điều trị ARV lệch trên 10%. Chỉ xét khi có từ 20 mẹ. | 40 mẹ, 33 trẻ, lệch 17,5%. | Mẹ đang mang thai chưa sinh trong quý, sinh đôi, hoặc sinh ở nơi khác. | Hỏi số mẹ chưa sinh trước khi yêu cầu sửa. |
| B7-05 | Nên xem lại | Tỷ lệ trẻ có PCR lần 1 dương tính từ 2% | Cộng số trẻ dương tính và số trẻ được xét nghiệm lần 1 của các quý có đủ hai số trong năm. Kiểm dòng tỉnh khi có từ 20 trẻ. | Trong 50 trẻ được xét nghiệm có 1 trẻ dương tính, tỷ lệ là 2%. | Dưới 50 trẻ thì chỉ 1 trẻ dương tính cũng đạt mức 2%. Có thể là tình hình thật. | Kiểm lại số trẻ dương tính và tổng số trẻ được xét nghiệm từng quý. |
| B8-01 | Cần sửa | Tổng khác cộng các nhóm (Bảng 8) | Tổng phải bằng cộng 5 nhóm đối tượng. | 5 nhóm cộng được 200, Tổng ghi 210. | Không có. | Sửa ô sai. |
| B8-02 | Cần sửa | PrEP mới hoặc đang dùng vượt số dùng trong kỳ | Người mới dùng và người đang dùng đều nằm trong số "dùng ít nhất một lần trong kỳ". | Dùng ít nhất một lần 50, mới dùng 60. | Không có. | Kiểm tra "ít nhất một lần" có tính đủ cả người mới và người cũ không. |
| B8-03 | Chỉ để biết | Số dùng PrEP trong kỳ thấp hoặc cao bất thường | Số dùng ít nhất một lần nên từ (đang dùng quý trước + mới) đến 110% số đó. Mức thấp xét cả tổng và từng nhóm. Mức cao chỉ xét cột tổng, khi có từ 20 người. | Quý trước 100, mới 30, cộng được 130. Trong kỳ ghi 120 là thấp, ghi 150 là cao (115%). | Người quay lại dùng làm số cao lên. Đang hỏi chuyên trách. | Chỉ xem khi thấp hơn ở cột Tổng, vì có thể thiếu người cũ. |
| B8-04 | Nên xem lại | Tỷ lệ duy trì PrEP thấp | Số đang dùng chia số dùng ít nhất một lần thấp hơn 70%. Chỉ xét khi có từ 20 người. | Dùng trong kỳ 200, cuối kỳ còn 120, tỷ lệ 60%. | Có thể là tình hình thật. | Kiểm tra số liệu trước. Nếu đúng thì cần xem việc giữ khách hàng. |
| B9-01 | Nên xem lại | Người được truyền thông ít hơn số lượt | Mỗi lượt truyền thông có ít nhất một người nghe, nên số lượt người phải bằng hoặc lớn hơn số lượt. | 500 lượt truyền thông, 300 lượt người. | Lượt qua phát thanh, mạng xã hội không đếm được người nghe. | Kiểm tra có nhập đảo hai cột không. |
| B9-02 | Nên xem lại | Số lượt truyền thông vượt ba lần dân số tỉnh | So số lượt trong quý với ba lần dân số tỉnh theo địa giới hiện nay. Chỉ kiểm từ 20 người. | Tỉnh có 100.000 người, quý này ghi 310.000 lượt. | Một người có thể được truyền thông nhiều lần. | Kiểm lại số lượt, phạm vi địa giới và nguồn dân số. |
| K-01 | Nên xem lại | Số tăng hoặc giảm mạnh so với quý trước | Lượt xét nghiệm, đang Methadone, mới ARV hoặc đang PrEP thay đổi trên 50%. Chỉ xét khi quý trước có từ 30. | Quý trước 40 người mới ARV, quý này 70, tăng 75%. | Có chiến dịch, dự án mới hoặc dự án kết thúc. | Hỏi lý do, ghi lại lời giải thích. |
| K-02 | Chỉ để biết | Số thay đổi mạnh so với cùng quý năm trước | Giống K-01 nhưng so với cùng quý năm trước. | Năm trước 100, năm nay 45, giảm 55%. | Thay đổi trong một năm thường có lý do. | Dùng khi viết nhận xét xu hướng, không dùng để tìm lỗi. |
| K-03 | Nên xem lại | Số đang điều trị giảm nhanh | Số đang ARV, Methadone hoặc PrEP giảm trên 10% so với quý trước. Chỉ xét khi quý trước có từ 30. | Quý trước 400 người, quý này 340, giảm 15%. | Cơ sở chuyển người bệnh đi nơi khác. | Kiểm tra có cơ sở nào chưa gửi báo cáo không. |
| X-01 | Nên xem lại | Đang điều trị: TT05 so với HMED | Số đang ARV cuối kỳ (Bảng 4) lệch trên 5% so với số đếm lại từ HMED vào ngày 14 tháng cuối quý. Tỷ lệ lệch tính trên số lớn hơn trong hai số. Số lớn hơn dưới 20 thì không xếp vào Nên xem lại. | TT05 200, HMED 180, lệch 10%. | Tệp HMED xuất muộn có thể thiếu người đã rời cơ sở. | Kiểm tra cơ sở đã ghép đúng chưa, rồi mở danh sách mã để tìm người thiếu. |
| X-02 | Nên xem lại | Mới điều trị: TT05 so với HMED | Số bắt đầu ARV lần đầu lệch trên 10% so với HMED. Tỷ lệ lệch tính trên số lớn hơn trong hai số. Số lớn hơn dưới 20 thì không xếp vào Nên xem lại. | TT05 30, HMED 25, lệch 16,7%. | TT05 tính cả người chuyển đến không có hồ sơ là "lần đầu". HMED nhập muộn cũng gây lệch. | Xem các người bệnh gần ngày 14 và 15. |
| X-03a | Chỉ để biết | Tử vong: TT05 so với HMED | Đặt hai số cạnh nhau, không báo lỗi. | TT05 2, HMED 1. | Tử vong thường được cập nhật muộn. | Chỉ tham khảo. |
| X-03b | Chỉ để biết | Tử vong: TT05 so với HIV INFO | Đặt hai số cạnh nhau, theo cơ sở điều trị. | TT05 2, HIV INFO 3. | HIV INFO cập nhật tử vong muộn hơn báo cáo quý. | Chỉ tham khảo. |
| X-04a | Nên xem lại | Xét nghiệm tải lượng: TT05 so với HMED | Số có kết quả tải lượng lệch trên 10% so với HMED. Tỷ lệ lệch tính trên số lớn hơn trong hai số. Số lớn hơn dưới 20 thì không xếp vào Nên xem lại. | TT05 150, HMED 120, lệch 20%. | TT05 cộng hai mốc nên một người có thể tính hai lần, HMED chỉ tính một lần. | Kiểm tra kết quả đã được nhập đủ vào HMED chưa. |
| X-04b | Nên xem lại | Tải lượng dưới 1.000: TT05 so với HMED | Số có tải lượng dưới 1.000 lệch trên 10% so với HMED. Tỷ lệ lệch tính trên số lớn hơn trong hai số. Số lớn hơn dưới 20 thì không xếp vào Nên xem lại. | TT05 140, HMED 115, lệch 17,9%. | Như X-04a. HMED chỉ lấy kết quả mới nhất trong quý. | Xem cùng X-04a. Hai số có thể lệch độc lập với nhau. |
| C-03 | Chỉ để biết | Mới ARV (TT05) so với mới phát hiện (HIV INFO) | Đặt hai số cạnh nhau, theo tỉnh chẩn đoán. | Mới phát hiện 40, bắt đầu ARV 32. | Hai số đếm hai việc khác nhau nên không cần bằng nhau. | Chênh nhiều thì xem có người mới phát hiện chưa được điều trị không. |
| X-05 | Chỉ để biết | Dương tính (TT05) so với mới phát hiện (HIV INFO) | Đặt hai số cạnh nhau, theo tỉnh chẩn đoán. | Bảng 2 có 60 người dương tính, HIV INFO có 40 ca mới. | Bảng 2 có thể gồm người đã biết nhiễm từ trước. | Chỉ tham khảo. |

## Cách thử và góp ý

1. Dùng tệp giả ở cột cuối. Tệp có mã quy tắc nằm trong thư mục `loi/`. Địa chỉ minh họa thuộc bộ giả mặc định, có thể khác tệp của bạn. Với B4-10 chọn tuyến TW. C-01 cần đối chiếu hai tệp.
2. Xem có báo đúng ô và đúng mức không. Khi thử ngưỡng, kiểm cả hai phía của ngưỡng. B7-05 báo ngay khi bằng 2% nếu có từ 20 trẻ. Các phép so tỷ lệ và biến động dùng dấu lớn hơn hoặc nhỏ hơn thì không báo khi bằng ngưỡng. Ví dụ giả, 18/20 đạt 90% nên B4-08 không báo, 17/20 thì báo.
3. Chọn **Kết luận** và điền **Giải thích của đơn vị** trên từng dòng. Có thể góp ý theo mã ở cuối trang hoặc theo mẫu dưới đây. Chỉ dùng ví dụ giả. Không gửi tên người, mã bệnh nhân, tên đơn vị hay tệp thật.

| Mã | Biểu, kỳ, ô | Kết quả HEAD | Mong đợi và lý do | Đề xuất sửa |
|---|---|---|---|---|
| | | | | |

## Phạm vi kiểm tra

Các ngưỡng dưới đây là mặc định. Khi đọc kết quả từ máy khác, xem bảng ngưỡng ở cuối trang kết quả. Phép so cần đủ ô số. Ô trống không thay cho 0. Tra quý trước trong tệp đang kiểm trước, rồi theo thứ tự nạp mới nhất. Ghép theo cấp, tỉnh và tên. Khi tên trùng, thiếu dòng hoặc khác địa giới mà không cộng đủ tỉnh thành phần, xem lý do bỏ qua. Khối không nhận ra quý chỉ kiểm cấu trúc và lỗi logic cùng kỳ. Chưa có cảnh báo không có nghĩa là dữ liệu đã đủ.

B4-06b và B7-05 lấy số theo quý từ tệp nạp sau cùng cho từng đơn vị. Hai mã này hiện ở kỳ năm và chỉ tính trong báo cáo cả năm. B7-05 có thể hiện ngay khi chưa đủ bốn quý. B9-02 kiểm từng quý. Cả ba mã đều thuộc nhóm Nên xem lại, không áp dụng ở tuyến xã và không có ngưỡng chỉnh được.

Các quy tắc dùng số ngoài TT05 chưa có trong bản này gồm B1-04 (ước tính) và C-02 (HIV INFO). B4-07 tạm bỏ.

## Cấu trúc, kỳ và đơn vị

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| S-01 | L | Thiếu biểu hoặc không nhận được tiêu đề bắt buộc. Biểu này chưa được kiểm. | So với mẫu Xuất theo biểu, kiểm tên biểu và cột bị thiếu. | `S-01.xlsx` · Theo biểu hoặc kỳ |
| S-02 | L | Thiếu kỳ và không suy ra được kỳ từ tên tệp, nhãn không đúng mẫu quý, hoặc dòng đơn vị nằm trước nhãn quý đầu tiên. | Kiểm lại nhãn kỳ, ví dụ Quý 1 - Năm 2026. HEAD cũng nhận Quý 1/2026 và Quý 1 năm 2026. | `S-02.xlsx` · Theo biểu hoặc kỳ |
| S-03 | R | Cùng tên đơn vị xuất hiện nhiều lần trong một kỳ. | Phân biệt hai cơ sở cùng tên với một cơ sở ghi hai lần. | `tinh-01-lietke.xlsx` · Theo biểu hoặc kỳ |
| S-04 | T | Tổng lưu ở dòng nhãn kỳ khác tổng các dòng tỉnh. | Kiểm xem công thức Excel có cộng cả tỉnh lẫn cơ sở. HEAD tự cộng các dòng tỉnh. | `tinh-01-lietke.xlsx` · Dòng tổng |
| S-05 | R | Hai cơ sở trong tỉnh có cùng số liệu ở các biểu đối chiếu trong cùng kỳ. | Kiểm lịch sử đổi tên trước khi xác nhận ghép. | `tinh-01-lietke.xlsx` · Theo biểu hoặc kỳ |
| S-06 | L | Ô số chứa chữ, số lưu dạng chữ, ô lỗi, công thức chưa lưu kết quả, số âm, số không nguyên hoặc số vượt 9.007.199.254.740.991. | Xem kiểu ô và giá trị gốc, giữ nguyên ô trống nếu chưa báo cáo. | `S-06.xlsx` · C10, D10 |
| S-07 | R | Đơn vị còn trong tệp nhưng trống mọi biểu sau quý liền trước có số liệu. | Đối chiếu quý liền trước trong các tệp đang dùng. Kiểm tra việc ngừng hoạt động. | `tinh-01-lietke.xlsx` · Theo biểu hoặc kỳ |
| S-08 | L | Số tỉnh khác tổng các cơ sở liệt kê. Bỏ qua ô tỉnh trống và không cộng ô cơ sở trống. | Kiểm tra cơ sở thiếu, trùng hoặc đổi tên. | `tinh-01-lietke.xlsx` · Dòng tỉnh |
| S-09 | T | Không có nhãn kỳ trong biểu. HEAD đã đọc được quý từ tên tệp. | Xác nhận đúng quý và năm trước khi dùng. | `khong-nhan_q2.26.xlsx` · Theo biểu hoặc kỳ |
| S-10 | R | Tên đơn vị trống hoặc chỉ có số. | Kiểm lại cột tên. Dòng này không được gán vào tỉnh. | `S-10.xlsx` · B11 |

## Đối chiếu hai tệp

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| C-01 | L | Hai tệp có ô khác nhau ở cùng biểu, nhãn kỳ và tên đơn vị, kể cả trống so với có số. | Dùng khi đối chiếu hai tệp. Xác định bản đã chốt. | `C-01.xlsx + tw.xlsx` · C10 |

## Bảng 1 · Can thiệp giảm hại

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| B1-01 | L | Tổng của từng dịch vụ khác tổng sáu nhóm đối tượng. | Cộng riêng từng dịch vụ theo nhóm. | `B1-01.xlsx` · V10 |
| B1-02 | T | Nhóm không tiêm chích có người nhận bơm kim tiêm. | Đây có thể là dịch vụ hợp lệ. Không tự xóa số. | `B1-02.xlsx` · F10 |
| B1-03 | L | Số lũy tích ở bất kỳ cột nào giảm so với quý liền trước trong năm. | Kiểm điều chỉnh lũy tích. Quý I bắt đầu lại. | `B1-03.xlsx` · C10, U10 |

## Bảng 2 · Xét nghiệm HIV

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| B2-01 | L | Tổng khác Nam + Nữ ở một nhóm hoặc dòng tổng. | Tách lượt, người, xét nghiệm và dương tính. | `B2-01.xlsx` · EQ10, FO10 |
| B2-02 | L | Tổng chung khác tổng 11 nhóm từ 15 tuổi và nhóm dưới 15 tuổi. | Chỉ cộng nhóm phụ nữ mang thai một lần, bỏ hai nhóm con khi cộng. | `B2-02.xlsx` · FO10, FP10 |
| B2-03 | L | Số phụ nữ mang thai khác tổng trong thai kỳ và khi chuyển dạ, đẻ. | So cùng loại số và cùng giới. | `B2-03.xlsx` · BK10, BM10 |
| B2-04 | L | Số người vượt số lượt xét nghiệm hoặc số người dương tính vượt số lượt dương tính. | Kiểm theo từng nhóm và giới. | `B2-04.xlsx` · I10, J10, FU10, FV10 |
| B2-05 | L | Dương tính vượt số xét nghiệm. | So lượt với lượt, người với người. | `B2-05.xlsx` · F10, G10, FR10, FS10 |
| B2-06 | L | Cột Nam khác 0 trong nhóm phụ nữ mang thai hoặc hai nhóm con. | Kiểm giới và vị trí cột. | `B2-06.xlsx` · BL10, BX10 |
| B2-07 | L | Cột Nữ khác 0 trong nhóm nam quan hệ tình dục với nam (MSM). | Kiểm cả lượt và người. | `B2-07.xlsx` · AC10 |
| B2-08 | R | Lượt dương tính / lượt xét nghiệm > 1% ở nhóm phụ nữ mang thai, nghĩa vụ quân sự hoặc đối tượng khác. | Từng nhóm có ít nhất 20 lượt xét nghiệm. | `B2-08.xlsx` · ET10 |

## Bảng 3 · Methadone

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| B3-01 | L | Tổng khác Nam + Nữ ở một chỉ tiêu Methadone. | Kiểm từng nhóm chỉ tiêu. | `B3-01.xlsx` · X10 |
| B3-02 | L | Số điều trị trên 12 tháng vượt số trên 6 tháng, hoặc số trên 6 tháng vượt số đang điều trị. | So từng cột Tổng, Nam và Nữ. | `B3-02.xlsx` · I10, J10 |
| B3-03 | L | Số người nhiễm HIV vượt số đang điều trị Methadone. | Kiểm tổng và từng giới. | `B3-03.xlsx` · L10, M10 |
| B3-04 | L | Đang điều trị khác tổng nhận thuốc tại cơ sở điều trị và tại cơ sở cấp phát. | Phải bằng nhau. Kiểm tra cả hai chiều. | `B3-04.xlsx` · C10, D10 |
| B3-05 | L | Số được cấp thuốc nhiều ngày vượt số đang điều trị. | Kiểm tổng và từng giới. | `B3-05.xlsx` · U10, V10 |
| B3-06 | R | Bỏ điều trị Methadone trong quý / đang điều trị > 10%. | Ít nhất 20 người đang điều trị. | `B3-06.xlsx` · X10 |

## Bảng 4 · ARV và tải lượng HIV

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| B4-01 | L | Tổng nhóm tuổi khác Nam + Nữ, hoặc tổng chung khác tổng hai nhóm tuổi. | Kiểm từng khối trong 13 khối chỉ tiêu. | `B4-01.xlsx` · BT10 |
| B4-02 | L | Tổng cuối kỳ khác đầu kỳ + bắt đầu lần đầu + điều trị lại + chuyển đến − chuyển đi − bỏ trị − tử vong. | Đối chiếu cột Tổng của từng thành phần. | `B4-02.xlsx` · BM10 |
| B4-02b | R | Công thức B4-02 không cân đối theo nhóm tuổi hoặc giới dù tổng chung có thể đúng. | Kiểm chuyển nhóm khi tròn 15 tuổi. | `B4-02b.xlsx` · BK10, BL10 |
| B4-03 | L | Đầu quý khác cuối quý liền trước. | Kiểm cả khi chuyển năm, từng nhóm tuổi, giới và tổng. | `B4-03.xlsx` · F10, G10, I10 |
| B4-04 | L | Số có tải lượng dưới 1.000 bản sao/ml vượt số có kết quả. | So riêng lần đầu 6 tháng và xét nghiệm hằng năm, cả cột con. | `B4-04.xlsx` · BX10, BZ10, CA10 |
| B4-05 | R | Số có kết quả mốc 6 tháng / số bắt đầu ARV lần đầu hai quý trước > 150%. | Ít nhất 20 người bắt đầu lần đầu. Không cộng điều trị lại. | `B4-05.xlsx` · BT14 |
| B4-06 | L | Số có kết quả hằng năm trong quý vượt đầu kỳ + mới lần đầu + điều trị lại + chuyển đến. | Kiểm tổng của quý. Phép kiểm năm xem B4-06b. | `B4-06.xlsx` · CH10 |
| B4-06b | R | Tổng cột 86 của bốn quý vượt cột 9 quý I cộng các cột 23, 30, 37 của bốn quý. | Chỉ kiểm đủ bốn quý và đủ số. Mỗi dòng tỉnh hoặc cơ sở chỉ báo một lần trong năm, tại tệp có quý IV. | `B4-06b.xlsx` |
| B4-08 | R | Số dưới 1.000 bản sao/ml / số có kết quả < 90%, tính riêng mốc 6 tháng và lần xét nghiệm hằng năm. | Mỗi mốc là một phát hiện riêng và cần ít nhất 20 kết quả. Mục tiêu 95 thứ ba vẫn cộng hai mốc. | `B4-08.xlsx` · CA10, CO10 |
| B4-09 | R | (Bỏ trị + tử vong) / đầu kỳ > 3% trong quý. | Ít nhất 20 người đầu kỳ. | `B4-09.xlsx` · AY10 |
| B4-10 | T | Chênh lệch tuyệt đối giữa tổng chuyển đến và tổng chuyển đi / số lớn hơn > 10%. | Chỉ tuyến TW. Cộng dòng tỉnh theo quý, số lớn hơn ít nhất 30. Cần đủ 34 tỉnh mới hoặc 63 tỉnh cũ. | `B4-10.xlsx` · AK9 |

## Bảng 5 · Lao và lao tiềm ẩn

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| B5-01 | L | Tổng nhóm tuổi khác Nam + Nữ, hoặc tổng chung khác tổng hai nhóm tuổi. | Kiểm 7 khối về lao và lao tiềm ẩn. | `B5-01.xlsx` · AS10 |
| B5-02 | L | Số mới điều trị lao tiềm ẩn vượt số bắt đầu ARV lần đầu cùng quý. | So chỉ số 1 với Bảng 4 theo tuổi, giới và tổng. | `B5-02.xlsx` · F10, G10, I10 |
| B5-03 | R | Số hoàn thành điều trị lao tiềm ẩn (2) vượt tổng số bắt đầu (1) trong quý này và hai quý trước. | Kiểm đủ ba quý, kể cả khi qua năm. | `B5-03.xlsx` · M14, N14, P14 |
| B5-04 | R | Số đang ARV được điều trị lao tiềm ẩn (3) vượt số đang ARV cuối quý ở Bảng 4. | Có thể có người ngoại tỉnh. | `B5-04.xlsx` · T10, U10, W10 |
| B5-05 | R | Số hoàn thành điều trị lao tiềm ẩn (4) vượt số được điều trị (3). | So trong cùng quý và cùng nhóm. | `B5-05.xlsx` · AA10, AB10, AD10 |
| B5-06 | R | Số bắt đầu điều trị lao vượt số chẩn đoán mắc lao trong quý. | Có thể gồm người chẩn đoán từ quý trước. | `B5-06.xlsx` · AO10, AP10, AR10 |
| B5-07 | T | Số bệnh nhân lao phát hiện HIV bắt đầu ARV vượt số người dương tính nhóm lao ở Bảng 2. | Chỉ tham khảo, kiểm thời điểm xét nghiệm và điều trị. | `B5-07.xlsx` · AY10 |

## Bảng 6 · Dự phòng lây truyền mẹ con

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| B6-01 | L | Tổng phụ nữ mang thai điều trị ARV khác tổng trước khi có thai, trong thai kỳ và khi chuyển dạ, đẻ. | Đối chiếu ba thời điểm bắt đầu điều trị. | `B6-01.xlsx` · C10 |
| B6-02 | R | Số trẻ dự phòng ARV vượt số trẻ đẻ sống. | Có thể có trẻ sinh kỳ trước hoặc nơi khác. | `B6-02.xlsx` · H10 |
| B6-03 | R | Số trẻ dự phòng cotrimoxazole (CTX) vượt số trẻ đẻ sống. | Kiểm nơi sinh và kỳ sinh. | `B6-03.xlsx` · I10 |
| B6-04 | R | Số trẻ điều trị ARV khi PCR lần 1 dương tính vượt số PCR lần 1 dương tính ở Bảng 7. | Đối chiếu cùng kỳ và cùng đơn vị. | `B6-04.xlsx` · J10 |
| B6-05 | T | Số người dương tính nhóm phụ nữ mang thai ở Bảng 2 khác tổng bắt đầu ARV trong thai kỳ và khi chuyển dạ, đẻ. | Dùng số người, không dùng số lượt. Chú ý khi số dương tính ít hơn số bắt đầu ARV. | `B6-05.xlsx` · E10 |

## Bảng 7 · Xét nghiệm PCR ở trẻ

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| B7-01 | R | Tổng khác âm tính + dương tính + không xác định trong từng khối PCR. | Ví dụ giả, tổng 10 nhưng 7 âm, 1 dương, 1 chưa xác định chỉ cộng được 9. Cần rà soát. | `B7-01.xlsx` · C10, K10 |
| B7-02 | L | PCR lần 1 khác tổng nhóm dưới 2 tháng và nhóm từ 2 đến 18 tháng. | So riêng tổng và từng loại kết quả. | `B7-02.xlsx` · C10, D10 |
| B7-03 | R | PCR lần 1 vượt tổng trẻ đẻ sống của quý này và quý liền trước ở Bảng 6. | Kiểm đủ hai quý và nguồn chuyển đến. | `B7-03.xlsx` · C10 |
| B7-04 | R | Bảng 6, chênh lệch tuyệt đối giữa số trẻ đẻ sống và tổng số mẹ chia tổng số mẹ vượt 10%. | Kiểm khi có ít nhất 20 mẹ. Đối chiếu cột 7 với tổng cột 4, 5 và 6. | `B7-04.xlsx` · G10 |
| B7-05 | R | Tổng cột 5 chia tổng cột 3 từ 2%, tổng cột 3 từ 20 trẻ. | Chỉ dòng tỉnh. Bỏ cả quý thiếu một trong hai số. Chỉ đếm trong báo cáo năm. | `B7-05.xlsx` |

## Bảng 8 · PrEP

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| B8-01 | L | Tổng khác tổng năm nhóm đối tượng ở một trong ba khối PrEP. | So riêng mới, ít nhất một lần, đang điều trị. | `B8-01.xlsx` · C10 |
| B8-02 | L | Số mới hoặc số đang điều trị vượt số điều trị ít nhất một lần trong kỳ. | So tổng và từng nhóm. | `B8-02.xlsx` · Q10 |
| B8-03 | R | Số ít nhất một lần thấp hơn đang điều trị quý trước + mới, hoặc tổng vượt 110% tổng cơ sở so sánh này. | Cận dưới kiểm từng nhóm và tổng. Cận trên chỉ kiểm tổng khi mẫu số ≥ 20. | `B8-03.xlsx` · I10 |
| B8-04 | R | Đang điều trị PrEP / điều trị ít nhất một lần trong kỳ < 70%. | Mẫu số ít nhất 20. | `B8-04.xlsx` · O10 |

## Bảng 9 · Truyền thông

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| B9-01 | R | Số lượt người được truyền thông ít hơn số lượt truyền thông. | Kiểm có đảo hai cột hay không. | `B9-01.xlsx` · C10 |
| B9-02 | R | Dòng tỉnh có cột 4 lớn hơn 3 lần dân số, dân số từ 20. | Ưu tiên dân số đơn vị nhập, sau đó dùng dân số trung bình năm 2025. Chỉ cộng khi đủ các tỉnh cũ. | `B9-02.xlsx` |

## Biến động giữa các kỳ

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| K-01 | R | Tăng hoặc giảm trên 50% so với quý trước ở lượt xét nghiệm, đang Methadone, bắt đầu ARV lần đầu hoặc đang PrEP. | Số quý trước ít nhất 30. Chia chênh lệch tuyệt đối cho số quý trước. | `K-01.xlsx` · C10 |
| K-02 | R | Bốn chỉ tiêu của K-01 tăng hoặc giảm trên 50% so với cùng quý năm trước. | Số cùng quý năm trước ít nhất 30. Kiểm đúng năm. | `K-02.xlsx` · C10 |
| K-03 | R | Số đang điều trị ARV cuối kỳ, Methadone hoặc PrEP giảm trên 10% so với quý trước. | Số quý trước ít nhất 30. Chỉ xét giảm. | `K-03.xlsx` · C10 |

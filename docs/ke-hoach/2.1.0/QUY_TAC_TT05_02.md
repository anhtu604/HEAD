# TT05 0.2 · Tra cứu 62 quy tắc và hướng dẫn góp ý

Tìm mã trên trang **Kết quả kiểm tra**. Đọc điều kiện báo, rồi đối chiếu với ô của tệp gốc. Một dòng phát hiện có thể gộp nhiều ô cùng mã, biểu, đơn vị và kỳ.

- **L — Lỗi logic.** Kiểm lại phép cộng, dữ liệu nguồn hoặc mẫu biểu. Nếu cần sửa, sửa Excel rồi nạp lại.
- **R — Cần rà soát.** Kiểm nguyên nhân trước khi kết luận. Ví dụ, số người bắt đầu điều trị lao có thể gồm người được chẩn đoán quý trước.
- **T — Thông tin.** Dùng để đối chiếu. Một thông báo không đồng nghĩa với nhập sai.

## Cách thử và góp ý

1. Dùng tệp giả ở cột cuối. Tệp có mã quy tắc nằm trong thư mục `loi/`. Địa chỉ minh họa thuộc bộ giả mặc định, có thể khác tệp của bạn. Với B4-10 chọn tuyến TW. C-01 cần đối chiếu hai tệp.
2. Xem có báo đúng ô và đúng mức không. Khi thử ngưỡng, kiểm cả hai phía của ngưỡng. Bằng đúng ngưỡng tỷ lệ hoặc biến động thì không báo. Ví dụ giả, 18/20 đạt 90% nên B4-08 không báo, 17/20 thì báo.
3. Ghi góp ý theo mẫu dưới đây hoặc trong cột **Góp ý** ở cuối trang kết quả. Chỉ dùng ví dụ giả. Không gửi tên người, mã bệnh nhân, tên đơn vị hay tệp thật.

| Mã | Biểu, kỳ, ô | Kết quả HEAD | Mong đợi và lý do | Đề xuất sửa |
|---|---|---|---|---|
| | | | | |

## Phạm vi kiểm tra

Các ngưỡng dưới đây là mặc định. Khi đọc kết quả từ máy khác, xem bảng ngưỡng ở cuối trang kết quả. Phép so cần đủ ô số. Ô trống không thay cho 0. Tra quý trước trong tệp đang kiểm trước, rồi theo thứ tự nạp mới nhất. Ghép theo cấp, tỉnh và tên. Khi tên trùng, thiếu dòng hoặc khác địa giới mà không cộng đủ tỉnh thành phần, xem lý do bỏ qua. Khối không nhận ra quý chỉ kiểm cấu trúc và lỗi logic cùng kỳ. Chưa có cảnh báo không có nghĩa là dữ liệu đã đủ.

Các quy tắc dùng số ngoài TT05 chưa có trong bản này gồm B1-04 (ước tính), B9-02 (dân số), C-02 và C-03 (HIV INFO). B4-07 tạm bỏ.

## Cấu trúc, kỳ và đơn vị

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| S-01 | L | Thiếu biểu hoặc không nhận được tiêu đề bắt buộc. Biểu này chưa được kiểm. | So với mẫu Xuất theo biểu, kiểm tên biểu và cột bị thiếu. | `S-01.xlsx` · Theo biểu hoặc kỳ |
| S-02 | L | Thiếu kỳ và không suy ra được kỳ từ tên tệp, hoặc nhãn không đúng mẫu quý. | Kiểm lại nhãn kỳ, ví dụ Quý 1 - Năm 2026. | `S-02.xlsx` · Theo biểu hoặc kỳ |
| S-03 | R | Cùng tên đơn vị xuất hiện nhiều lần trong một kỳ. | Phân biệt hai cơ sở cùng tên với một cơ sở ghi hai lần. | `tinh-01-lietke.xlsx` · Theo biểu hoặc kỳ |
| S-04 | T | Tổng lưu ở dòng nhãn kỳ khác tổng các dòng tỉnh. | Kiểm xem công thức Excel có cộng cả tỉnh lẫn cơ sở. HEAD tự cộng các dòng tỉnh. | `tinh-01-lietke.xlsx` · Dòng tổng |
| S-05 | R | Hai cơ sở trong tỉnh có cùng số liệu ở các biểu đối chiếu trong cùng kỳ. | Kiểm lịch sử đổi tên trước khi xác nhận ghép. | `tinh-01-lietke.xlsx` · Theo biểu hoặc kỳ |
| S-06 | L | Ô số chứa chữ, số âm hoặc số không nguyên. | Xem kiểu ô và giá trị gốc, giữ nguyên ô trống nếu chưa báo cáo. | `S-06.xlsx` · C10, D10 |
| S-07 | R | Đơn vị còn trong tệp nhưng trống mọi biểu sau quý liền trước có số liệu. | Đối chiếu quý liền trước trong các tệp đang dùng. Kiểm tra việc ngừng hoạt động. | `tinh-01-lietke.xlsx` · Theo biểu hoặc kỳ |
| S-08 | L | Số tỉnh khác tổng các cơ sở liệt kê. Bỏ qua ô tỉnh trống và không cộng ô cơ sở trống. | Kiểm tra cơ sở thiếu, trùng hoặc đổi tên. | `tinh-01-lietke.xlsx` · Dòng tỉnh |
| S-09 | T | Không có nhãn kỳ trong biểu. HEAD đã đọc được quý từ tên tệp. | Xác nhận đúng quý và năm trước khi dùng. | `khong-nhan_q2.26.xlsx` · Theo biểu hoặc kỳ |
| S-10 | R | Tên đơn vị trống hoặc chỉ có số. | Kiểm lại cột tên. Dòng này không được gán vào tỉnh. | `g06c/invalid.xlsx` · B11, B12 |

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
| B4-06 | L | Số có kết quả hằng năm trong quý vượt đầu kỳ + mới lần đầu + điều trị lại + chuyển đến. | Kiểm tổng của quý. Chưa kiểm riêng tổng năm. | `B4-06.xlsx` · CH10 |
| B4-08 | R | Tổng số dưới 1.000 bản sao/ml ở hai mốc / tổng số có kết quả ở hai mốc < 90%. | Cộng mốc 6 tháng và hằng năm trước khi chia. Ít nhất 20 kết quả. | `B4-08.xlsx` · CA10 |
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
| B7-04 | R | Bảng 6, chênh lệch tuyệt đối giữa số trẻ đẻ sống và tổng số mẹ chia tổng số mẹ vượt 10%. | Kiểm khi có ít nhất 20 mẹ. Đối chiếu cột 7 với tổng cột 4, 5 và 6. | `g06c/multi.xlsx` · G10 |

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

## Biến động giữa các kỳ

| Mã | Mức | Khi nào HEAD báo? | Cần đối chiếu gì? | Tệp giả và ô minh họa |
|---|---|---|---|---|
| K-01 | R | Tăng hoặc giảm trên 50% so với quý trước ở lượt xét nghiệm, đang Methadone, bắt đầu ARV lần đầu hoặc đang PrEP. | Số quý trước ít nhất 30. Chia chênh lệch tuyệt đối cho số quý trước. | `K-01.xlsx` · C10 |
| K-02 | R | Bốn chỉ tiêu của K-01 tăng hoặc giảm trên 50% so với cùng quý năm trước. | Số cùng quý năm trước ít nhất 30. Kiểm đúng năm. | `K-02.xlsx` · C10 |
| K-03 | R | Số đang điều trị ARV cuối kỳ, Methadone hoặc PrEP giảm trên 10% so với quý trước. | Số quý trước ít nhất 30. Chỉ xét giảm. | `K-03.xlsx` · C10 |

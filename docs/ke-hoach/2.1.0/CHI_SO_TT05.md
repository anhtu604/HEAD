# Chỉ số TT05 · Cách tính và nguồn số

Mỗi chỉ số ghi: cho biết điều gì, tính thế nào, lấy từ bảng và cột nào, ví dụ bằng số giả và điều cần lưu ý. Nội dung này lấy từ `src/Head.Engine/Data/tt05-indicators.json`, cũng là nội dung hiện khi bấm **Cách tính** trên màn hình.

Quy định chung:

- Nhiều đơn vị hoặc nhiều quý: cộng tử số, cộng mẫu số rồi mới chia. Không lấy trung bình các tỷ lệ.
- Mỗi đơn vị chỉ dùng các quý có đủ cả tử số và mẫu số. Đơn vị chỉ có một trong hai thì không đưa vào, và HEAD ghi số đơn vị bị bỏ ra.
- Số ở cuối kỳ lấy cùng một quý cho mọi đơn vị. Đơn vị không có số ở quý đó thì không đưa vào.
- Ô trống là chưa có số, không phải 0. Mẫu số trống hoặc bằng 0 thì không tính.
- Tỷ lệ trên 100% vẫn hiện đúng số tính được, kèm lý do có thể.

## Dùng trên màn hình và trong báo cáo

| Mã | Tên | Cho biết gì | Cách tính | Lấy từ đâu | Ví dụ | Lưu ý |
|---|---|---|---|---|---|---|
| CS-03 | Độ bao phủ giảm hại | Trong số người thuộc nhóm nguy cơ cao ước tính có ở tỉnh, bao nhiêu phần trăm đã nhận dịch vụ trong năm. | Số người nhận dịch vụ ở Quý IV (đã cộng dồn từ đầu năm) chia số người ước tính của nhóm đó. | Tử số: Bảng 1, cột của từng nhóm và từng dịch vụ, Quý IV. Mẫu số: báo cáo năm, biểu Số lượng đối tượng nguy cơ cao, cột Số ước tính (không dùng cột Số quản lý). Số ước tính nhập tay được dùng trước số trong tệp. Bản gộp HIV INFO năm 2025 ghi ngược cột này giữa phụ nữ bán dâm và nam quan hệ tình dục đồng giới, HEAD đã đổi lại. Năm chưa xác nhận đúng cột thì không lấy số ước tính của hai nhóm này. | Quý IV có 300 người nhận bơm kim tiêm, ước tính có 500 người: 300 / 500 = 60%. | Chỉ tính theo năm và cần có Quý IV. Bảng 1 ghi “người sử dụng ma tuý” và “người bán dâm”, báo cáo năm ghi “nghiện chích ma túy” và “phụ nữ bán dâm”, nên hai bên có thể không cùng một nhóm người. |
| CS-06 | Tỷ lệ ức chế vi rút | Trong số xét nghiệm tải lượng HIV đã có kết quả, bao nhiêu phần trăm dưới 1.000 bản sao/ml. | Cộng số dưới 1.000 bản sao/ml của lần xét nghiệm 6 tháng và hằng năm, chia tổng số được xét nghiệm của hai lần đó. | Bảng 4, phần Xét nghiệm tải lượng vi rút, cột Tổng: tử số cột 79 và 93; mẫu số cột 72 và 86. | Mốc 6 tháng: 19 trên 20 người. Hằng năm: 171 trên 180 người. (19 + 171) / (20 + 180) = 95%. | Mẫu số dưới 20 thì tỷ lệ dễ thay đổi mạnh, nên xem cả số người. |
| CS-07 | Độ phủ xét nghiệm tải lượng | Số xét nghiệm tải lượng hằng năm trong 4 quý gần nhất so với số người đang điều trị ARV. | Cộng số xét nghiệm tải lượng hằng năm của 4 quý gần nhất, chia số người đang điều trị ARV cuối kỳ. | Bảng 4, cột Tổng: tử số cột 86 của 4 quý liên tiếp; mẫu số cột 65 của quý cuối. | Bốn quý có 180, 200, 210 và 210 người, cuối kỳ đang điều trị 1.000 người: 800 / 1.000 = 80%. | Cần đủ 4 quý liên tiếp. Thiếu một quý thì không tính, vì tỷ lệ sẽ thấp hơn thực tế. |
| CS-08 | Bệnh nhân mới điều trị ARV được điều trị lao tiềm ẩn | Trong số người lần đầu điều trị ARV, bao nhiêu phần trăm được bắt đầu điều trị lao tiềm ẩn. | Số bệnh nhân mới điều trị ARV được bắt đầu điều trị lao tiềm ẩn, chia số bệnh nhân bắt đầu điều trị ARV lần đầu. | Tử số: Bảng 5, cột 9. Mẫu số: Bảng 4, cột 23. | Có 50 người mới điều trị ARV, 45 người được điều trị lao tiềm ẩn: 45 / 50 = 90%. | Mục tiêu 90%. Mẫu số gồm cả người chưa đủ điều kiện điều trị lao tiềm ẩn, vì TT05 không tách riêng số này. |
| CS-09 | Trẻ sinh từ mẹ nhiễm HIV được dự phòng ARV | Trong số trẻ đẻ sống từ mẹ nhiễm HIV, bao nhiêu phần trăm được dự phòng ARV. | Số trẻ được dự phòng ARV chia số trẻ đẻ sống. | Bảng 6: tử số cột 8, mẫu số cột 7. | Có 25 trẻ đẻ sống, 24 trẻ được dự phòng: 24 / 25 = 96%. | Mẫu số dưới 20 thì tỷ lệ dễ thay đổi mạnh, nên xem cả số người. |
| CS-09 | Trẻ có xét nghiệm PCR lần 1 dương tính | Trong số trẻ được xét nghiệm PCR lần 1, bao nhiêu phần trăm có kết quả dương tính. | Số trẻ PCR lần 1 dương tính chia số trẻ được xét nghiệm PCR lần 1. | Bảng 7: tử số cột 5, mẫu số cột 3. | Có 50 trẻ được xét nghiệm, 1 trẻ dương tính: 1 / 50 = 2%. | Mẫu số dưới 20 thì tỷ lệ dễ thay đổi mạnh, nên xem cả số người. |
| CS-10 | Khách hàng còn đang dùng PrEP cuối kỳ | Trong số khách hàng dùng PrEP ít nhất 1 lần, bao nhiêu phần trăm còn đang dùng ở cuối kỳ. | Số khách hàng đang điều trị PrEP cuối kỳ chia số khách hàng điều trị PrEP ít nhất 1 lần trong kỳ. | Bảng 8: tử số cột 15 đến 20, mẫu số cột 9 đến 14, theo từng nhóm. Kỳ nhiều quý lấy quý mới nhất. | Có 200 người dùng ít nhất 1 lần, cuối kỳ còn 170 người: 170 / 200 = 85%. | Mẫu số dưới 20 thì tỷ lệ dễ thay đổi mạnh, nên xem cả số người. |
| CS-11 | Bệnh nhân Methadone điều trị trên 12 tháng | Trong số người đang điều trị Methadone, bao nhiêu phần trăm đã điều trị trên 12 tháng. | Số người điều trị trên 12 tháng chia số người đang điều trị. | Bảng 3: tử số cột 9, mẫu số cột 3. Kỳ nhiều quý lấy quý mới nhất. | Có 200 người đang điều trị, 160 người trên 12 tháng: 160 / 200 = 80%. | Mẫu số dưới 20 thì tỷ lệ dễ thay đổi mạnh, nên xem cả số người. |
| CS-11 | Bệnh nhân Methadone nhiễm HIV | Trong số người đang điều trị Methadone, bao nhiêu phần trăm nhiễm HIV. | Số người HIV (+) chia số người đang điều trị. | Bảng 3: tử số cột 12, mẫu số cột 3. Kỳ nhiều quý lấy quý mới nhất. | Có 200 người đang điều trị, 30 người HIV (+): 30 / 200 = 15%. | Mẫu số dưới 20 thì tỷ lệ dễ thay đổi mạnh, nên xem cả số người. |
| CS-11 | Bệnh nhân bỏ điều trị Methadone | Số người bỏ điều trị trong kỳ so với số người đang điều trị cuối kỳ. | Số người bỏ điều trị (cộng các quý) chia số người đang điều trị ở quý mới nhất. | Bảng 3: tử số cột 24, mẫu số cột 3. | Hai quý có 4 và 6 người bỏ, cuối kỳ còn 200 người: 10 / 200 = 5%. | Mẫu số dưới 20 thì tỷ lệ dễ thay đổi mạnh, nên xem cả số người. |
| CS-12 | 95 thứ hai: người biết tình trạng nhiễm HIV đang điều trị ARV | Trong số người nhiễm HIV còn sống đã biết tình trạng, bao nhiêu phần trăm đang điều trị ARV. | Số người đang điều trị ARV cuối kỳ chia số người nhiễm HIV còn sống đã biết tình trạng. | Tử số: Bảng 4, cột 65. Mẫu số: HIV INFO. | HIV INFO có 1.000 người còn sống, 920 người đang điều trị: 920 / 1.000 = 92%. | TT05 đếm theo nơi điều trị, HIV INFO đếm theo nơi cư trú. Hai số có thể không cùng một nhóm người. |
| CS-13 | Lượt người được truyền thông so với dân số | Số lượt người được truyền thông về HIV/AIDS so với dân số của địa bàn. | Số lượt người được truyền thông (cộng các quý) chia dân số. | Tử số: Bảng 9, cột 4. Mẫu số: dân số của địa bàn. | Có 20.000 lượt người, dân số 100.000 người: 20.000 / 100.000 = 20%. | Đây là số lượt. Một người có thể được truyền thông nhiều lần. |
| QĐ-T43 | Tỷ số điều trị lại / bỏ trị | So số người quay lại điều trị ARV với số người bỏ trị trong cùng kỳ. | Số bệnh nhân điều trị lại chia số bệnh nhân bỏ trị. | Bảng 4, cột Tổng: tử số cột 30, mẫu số cột 51. | Có 12 người quay lại, 10 người bỏ trị: 12 / 10 = 1,2. | Đây là tỷ số, không phải phần trăm. Lớn hơn 1 nghĩa là số quay lại nhiều hơn số bỏ trị trong kỳ. Người quay lại có thể đã bỏ trị từ kỳ trước. |
| QĐ-T57 | Bệnh nhân ARV mắc lao được điều trị lao | Trong số người đang điều trị ARV được chẩn đoán mắc lao, bao nhiêu phần trăm bắt đầu điều trị lao. | Ở từng tỉnh và từng quý, lấy số nhỏ hơn giữa số chẩn đoán mắc lao và số bắt đầu điều trị lao. Cộng các số đó rồi chia tổng số chẩn đoán mắc lao. | Bảng 5: số bắt đầu điều trị lao cột 44, số chẩn đoán mắc lao cột 37. | Quý 1: 10 chẩn đoán, 12 điều trị, lấy 10. Quý 2: 10 chẩn đoán, 6 điều trị, lấy 6. (10 + 6) / 20 = 80%. | Đã giới hạn theo từng tỉnh, từng quý, vì người bắt đầu điều trị lao có thể được chẩn đoán từ kỳ trước. |

CS-14 (so với chỉ tiêu) là kết quả chia chỉ tiêu năm, tính khi đã nhập hoặc nạp chỉ tiêu (G13).

## Chỉ dùng trong báo cáo Word tuyến Tỉnh (QĐ-T61)

| Mã | Tên | Cho biết gì | Cách tính | Lấy từ đâu | Ví dụ | Lưu ý |
|---|---|---|---|---|---|---|
| CS-01 | Tỷ lệ lượt xét nghiệm HIV dương tính | Trong số lượt xét nghiệm HIV của một nhóm, bao nhiêu phần trăm có kết quả dương tính. | Lượt xét nghiệm dương tính của nhóm chia lượt xét nghiệm của nhóm. | Bảng 2, cột Tổng số của phần Số lượt người, theo từng nhóm. | Nhóm có 400 lượt xét nghiệm, 8 lượt dương tính: 8 / 400 = 2%. | Đếm theo lượt. Một người có thể xét nghiệm nhiều lần. |
| CS-02 | Tỷ trọng lượt xét nghiệm của nhóm | Lượt xét nghiệm của một nhóm chiếm bao nhiêu phần trăm tổng số lượt. | Lượt xét nghiệm của nhóm chia tổng lượt xét nghiệm của Bảng 2. | Bảng 2: tử số cột Tổng số của phần Số lượt người theo nhóm, mẫu số cột 171. | Nhóm có 400 lượt trong tổng số 2.000 lượt: 400 / 2.000 = 20%. | Mẫu số dưới 20 thì tỷ lệ dễ thay đổi mạnh, nên xem cả số người. |
| CS-05 | Tỷ lệ bỏ trị, tử vong | Số người bỏ trị và tử vong trong kỳ so với số người đang điều trị ARV lúc đầu kỳ. | Cộng số bỏ trị và số tử vong của các quý, chia số người đang điều trị đầu quý đầu tiên trong kỳ. | Bảng 4, cột Tổng: tử số cột 51 và 58, mẫu số cột 9. | Đầu kỳ có 1.000 người. Hai quý có 14 người bỏ trị và 6 người tử vong: 20 / 1.000 = 2%. | Ngưỡng 3% của quy tắc B4-09 chỉ đặt cho một quý. Không dùng ngưỡng này cho kỳ nhiều quý. |

## Bản Word tuyến Tỉnh

[Bản duyệt và ảnh từng trang](3A/README.md) lấy toàn tỉnh. HIV INFO tính đến ngày chốt, TT05 kết thúc vào ngày 14 tháng cuối quý. Số phát hiện mới và tử vong được so với cùng kỳ các năm trước.

- **Giảm hại (QĐ-T34, T62–T64).** Bảng 1 tách bơm kim tiêm, bao cao su, chất bôi trơn. Một người có thể nhận nhiều dịch vụ. Chỉ tính bao phủ cả năm từ số quý IV. Số ước tính nhập tay được ưu tiên theo tỉnh, năm và nhóm, sau đó mới dùng báo cáo năm. Không lấy số quản lý thay số ước tính.
- **Xét nghiệm (QĐ-T61).** Dùng 12 nhóm đã ghép ở G11, không đếm lại hai nhóm con của phụ nữ mang thai. Dòng Tổng lấy từ Bảng 2. CS-01 của dòng này bằng cột 174 chia cột 171. CS-02 của mỗi nhóm bằng lượt nhóm chia cột 171. Bảng gộp bốn quý liên tiếp gần nhất, kể cả qua năm: cộng lượt của bốn quý rồi mới chia (`Tt05Analytics.LastQuarters`). Thiếu một quý thì để trống. Tách số lượt dương tính khỏi số người được khẳng định tại tỉnh.
- **Điều trị.** CS-05 lấy bỏ trị và tử vong trong kỳ chia số đầu kỳ. Dòng "Tổng" của bảng cơ sở lấy từ dòng tỉnh; tổng các cơ sở khác dòng tỉnh thì ghi số chênh. CS-04 để trống. CS-08 dùng số bắt đầu điều trị lao tiềm ẩn trên số mới bắt đầu ARV, đường mục tiêu 90%. Tỷ lệ điều trị lao giới hạn tử số theo từng tỉnh và quý trước khi cộng theo QĐ-T57.
- **Nhóm tuổi (QĐ-T67).** Người còn sống và người mới phát hiện cùng dùng 0–14, 15–29, 30–39, 40–49, 50+ và "Không rõ" nếu có, xếp theo tuổi (`HivClassifier.ReportAgeGroup`). Chỉ dùng cho báo cáo này.
- **Tỷ lệ trên biểu đồ.** Kỳ có mẫu số dưới 20 không vẽ điểm tỷ lệ, ghi tử số/mẫu số dưới biểu đồ. Tỷ lệ trong Word làm tròn giống màn hình: một chữ số thập phân, nửa thì tròn lên (5/80 là 6,3%). Từ 3B, làm tròn một lần từ tử số và mẫu số nguyên: 23/80 là 28,8% (QĐ-T68).
- **Kinh phí.** Đổi sang triệu đồng, tối đa một chữ số thập phân. Dưới 0,1 triệu thì ghi bằng đồng.
- **Chỉ tiêu năm.** Dòng 1–4 và 8 lấy quý cuối kỳ ở các cột 1.3, 1.7, 1.10, 3.3 và 4.65. Dòng 5 dùng 8.9 theo danh mục cộng dồn. Dòng 6 lấy số phát hiện mới từ HIV INFO. Dòng 7, 9, 10 cộng 2.171, 4.86, 4.93 từ đầu năm. Dòng 11 cộng ba tổng mức hưởng BHYT ở Bảng 6 năm (I, P, W). Chỉ tính tiến độ khi cùng năm.
- **Ba mục tiêu 95.** Còn sống chia số người nhiễm ước tính, đang ARV chia số còn sống, dưới 1.000 bản sao/ml chia số có kết quả tải lượng (CS-06). CS-06 gồm cả mốc 6 tháng và hằng năm. CS-07 nêu riêng độ phủ trong bốn quý. Chênh lệch tính theo điểm phần trăm. Số tuyệt đối cần đạt bằng 95% mẫu số làm tròn lên.

## Chuỗi 95-95-95 trong báo cáo NĐ30

Dùng TT05 khi đã nạp tệp quý, không bật bộ lọc và chưa có kết quả ghép nối HMED. Lấy quý gần nhất kết thúc không sau ngày chốt.

- **95 thứ nhất:** còn sống (HIV INFO) chia số người nhiễm ước tính.
- **95 thứ hai (CS-12b):** đang điều trị ARV cuối quý chia số còn sống.
- **Độ phủ xét nghiệm tải lượng (CS-07):** tính trong bốn quý.
- **95 thứ ba (CS-06):** dưới 1.000 bản sao/ml chia số xét nghiệm tải lượng có kết quả, cộng từ đầu năm.

Khi dùng kết quả ghép nối HMED, 95 thứ ba vẫn chia cho số đang điều trị như trước. Bảng ghi rõ mẫu số đang dùng.

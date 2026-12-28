# HEAD 2.1.0: kế hoạch module Thông tư 05

**2.1.0 đang chuẩn bị phát hành** (28/12/2026). [Nội dung thông báo cập nhật](PHAT_HANH_NOTES.txt). Đã nghiệm thu và gộp 4b tại `60b6e86` ([CI 4/4](https://github.com/anhtu604/HEAD/actions/runs/51544447474)). Xem [ghi chú dùng thử](GHI_CHU.md) và mục 4a trước khi phát hành.

Khác với dự thảo 1: logic TT05 của HEAD 2.0 được **xây dựng mới**, không còn chép nguyên trạng từ HEAD 1.0. HEAD 1.0 và bộ rà soát EPIC chỉ là tài liệu tham khảo. Đã nhận ý kiến chuyên môn về Bộ quy tắc 0.1. Đợt 1 dùng các điểm đã rõ để soạn bản 0.2. Mục 1 ghi các quyết định của chủ dự án sau khi nhận phản hồi về [bản hỏi lại số 01](HOI_LAI_CHUYEN_TRACH_01.md).

## 1. Quyết định đã chốt (21/12/2026)

| Mã | Nội dung | Nguồn |
|---|---|---|
| QĐ-T01 | Tuyến Tỉnh bắt buộc nạp tệp "Xuất theo biểu". Tệp "Liệt kê" theo cơ sở là tùy chọn, dùng cho bảng theo cơ sở. Không nhận tệp "Xuất tổng hợp" (không ghi kỳ, cột STT bị đổi thành ngày) | Câu 1 |
| QĐ-T02 | Viện mặc định xem đến tỉnh. Khi mở chi tiết một tỉnh, Viện có thể xem đến cơ sở nếu đã nạp tệp liệt kê | HL-01 |
| QĐ-T03 | Tuyến TW chỉ xem đến tỉnh, không cần tệp liệt kê theo cơ sở | Câu 3 |
| QĐ-T04 | Dùng tệp quý để cộng dồn. Tệp năm bổ sung số ước tính theo QĐ-T34. HEAD tự cộng ra 6, 9 và 12 tháng theo loại chỉ tiêu | Câu 5 |
| QĐ-T05 | Đọc cả số liệu cũ: BaoCaoBieuQuy theo tỉnh cũ, TongHopQuy (Biểu số 04) | Câu 6 |
| QĐ-T06 | Logic (loại chỉ tiêu, quy tắc kiểm, chỉ số, ngưỡng, ô trống, hiệu chỉnh) do người phụ trách chuyên môn chốt theo tài liệu Bộ quy tắc | Câu 7–12 |
| QĐ-T07 | Báo cáo Word tuyến Tỉnh theo "Mẫu báo cáo tình hình dịch và hoạt động PC HIV/AIDS" (Phần II–III). Báo cáo Viện và TW do HEAD đề xuất mẫu, chủ dự án duyệt | Câu 13 |
| QĐ-T08 | Dùng mẫu Excel của HEAD cho chỉ tiêu năm còn thiếu. Số ước tính của B1 và CS-03 lấy theo QĐ-T34. Các số khác TT05 không có thì để ô trống trong Word | Câu 14 |
| QĐ-T09 | HEAD tự viết câu nhận xét, chỉ nêu số (so quý trước, so cùng kỳ, nhóm chiếm tỷ lệ lớn) | Câu 15 |
| QĐ-T10 | Biểu đồ trong Word là biểu đồ Word gốc, sửa được | Câu 16 |
| QĐ-T11 | Báo cáo TT05 là báo cáo riêng. Số TT05 được điền thêm vào các chỗ đang trống của báo cáo NĐ30 | Câu 17 |
| QĐ-T12 | HEAD gợi ý ghép cơ sở tên cũ và tên mới theo số liệu trùng khớp. Người dùng tuyến Tỉnh xác nhận. Kết quả lưu trong CSDL của máy | Câu 18 |
| QĐ-T13 | Bỏ qua hai tệp hỏng trong gói gửi ngày 21/12 | Câu 4 |
| QĐ-T14 | NT-02. Không tuyến nào được sửa số liệu trong HEAD. Sửa ở hệ thống báo cáo, xuất lại tệp rồi nạp vào HEAD (cập nhật G12a) | HL-02 |
| QĐ-T15 | NT-05. Khi thiếu nhãn kỳ, lấy kỳ từ tên tệp và báo S-09. Nếu không nhận ra kỳ, hỏi người nạp | HL-11 |
| QĐ-T16 | NT-07. Khi thiếu kỳ trước, báo "Thiếu kỳ báo cáo Quý x năm yyyy". | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T17 | B1 đếm người duy nhất từ đầu năm (NV-01). Cả năm lấy quý IV. Giữ B1-03, số không giảm giữa các quý trong năm. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T18 | B3 đang điều trị Methadone lấy quý IV cho cả năm. Khi chưa đến quý IV, lấy quý mới nhất. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T19 | B3 bỏ điều trị cộng 3 tháng cho quý, cộng 4 quý cho năm. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T20 | B5 chỉ số (3) lấy quý IV cho cả năm. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T21 | B8 "ít nhất 1 lần trong kỳ" lấy quý IV cho cả năm. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T22 | B2 "số người" cộng các quý. Tuyến báo cáo tự lọc trùng nên không ghi chú trùng người (NV-04). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T23 | B4 xét nghiệm tải lượng hằng năm cộng các quý vì số giữa các quý không trùng. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T24 | B4 "điều trị ARV trong kỳ báo cáo" là tiêu đề nhóm 2.1–2.7. Ẩn trên màn hình, không báo lỗi (NV-15). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T25 | B1-02 hạ xuống T. Nhóm không tiêm chích nhận BKT là hợp lệ (NV-02). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T26 | B2-07 nâng lên L. Nhóm MSM có cột Nữ lớn hơn 0 là lỗi (NV-03). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T27 | B5-04 hạ xuống R vì có thể điều trị cho người ngoại tỉnh (NV-08). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T28 | B4-10 giữ cảnh báo về chuyển đến và chuyển đi, chỉ xét toàn quốc hoặc khu vực (NV-06). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T29 | B4-03. Đầu kỳ quý này bằng số đang điều trị cuối kỳ của quý liền trước. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T30 | B4-05. Chỉ đối chiếu số bắt đầu điều trị lần đầu, loại số điều trị lại (NV-07). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T31 | B4-06. Kiểm thêm theo năm. Số xét nghiệm tải lượng hằng năm cả năm ≤ tổng 4 quý của (đầu kỳ + mới + điều trị lại + chuyển đến). Cách tính cả năm thay bằng QĐ-T88. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T32 | Tạm bỏ B4-07. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T33 | B4-08 và CS-06. Tử số tỷ lệ ức chế cộng số có kết quả ức chế ở lần xét nghiệm 6 tháng đầu tiên và lần xét nghiệm 12 tháng hằng năm. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T34 | CS-03 và tỷ lệ tiếp cận dịch vụ B1 chỉ tính theo năm. Tử số lấy quý IV. Mẫu số là số ước tính đối tượng nguy cơ cao trong báo cáo năm của tuyến tỉnh. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T35 | B4-02b. Người tròn 15 tuổi thuộc nhóm từ 15 tuổi trở lên (NV-05). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T36 | Tạm bỏ CS-01 và CS-02 trong bản 0.2. Riêng báo cáo Word tuyến Tỉnh: thay bằng QĐ-T61 | HL-04 và chủ dự án |
| QĐ-T37 | Tạm bỏ CS-04 và CS-05. Riêng CS-05 trong báo cáo Word tuyến Tỉnh: thay bằng QĐ-T61 | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T38 | CS-09. Chỉ tạm bỏ tỷ lệ "PCR trong 2 tháng / PCR lần 1". | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T39 | Mục tiêu điều trị lao tiềm ẩn (LTA) 90% áp dụng cho CS-08 theo cả quý và năm | HL-13 chọn CS-08, chủ dự án chốt kỳ |
| QĐ-T40 | B7-04. So số trẻ đẻ sống với tổng số mẹ nhiễm HIV trước khi mang thai, trong thai kỳ và khi chuyển dạ, đẻ. Cảnh báo nếu có ít nhất 20 mẹ và chênh lệch tuyệt đối chia tổng số mẹ vượt 10% | HL-07 |
| QĐ-T41 | B7-05. Tỷ lệ lây truyền mẹ con dưới 2%. Trong số trẻ sinh từ mẹ nhiễm HIV, lấy số trẻ PCR dương tính chia tổng số trẻ được xét nghiệm PCR. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T42 | C-03. So số bắt đầu điều trị ARV lần đầu ở Bảng 4 với số phát hiện mới trong HIV INFO từ ngày 15 tháng cuối quý trước đến ngày 14 tháng cuối quý báo cáo | HL-12 |
| QĐ-T43 | Bổ sung tỷ số điều trị lại / bỏ trị mà tuyến Viện đang tính. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T44 | S-05. Dùng tệp đối chiếu tên đơn vị cũ và mới. Khi đối chiếu giữa các tuyến, chia khu vực theo từng giai đoạn trước và sau sáp nhập. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T45 | C-02 khó đối chiếu, giữ mức T. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T46 | Số bắt đầu điều trị lao có thể gồm bệnh nhân chẩn đoán từ kỳ trước (NV-09). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T47 | B5-07 chỉ dùng để tham khảo (NV-10). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T48 | B6-05. Giữ cảnh báo ở NV-12. Đáng lưu ý hơn khi số phụ nữ mang thai dương tính ít hơn số bắt đầu ARV. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T49 | B9-02. Cảnh báo khi số lượt người được truyền thông bất thường (NV-14). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T50 | B3-04 kiểm bằng đẳng thức (NV-17). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T51 | B6-02. Trẻ được dự phòng ARV có thể gồm trẻ sinh kỳ trước hoặc sinh nơi khác (NV-11). | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T52 | Chưa có quy tắc khác cần bổ sung theo NV-18. | ý kiến người phụ trách chuyên môn, 21/12/2026 |
| QĐ-T53 | B4-02. Cuối kỳ = đầu kỳ + lần đầu + điều trị lại + chuyển đến − chuyển đi − bỏ trị − tử vong | HL-03 |
| QĐ-T54 | Tạm giữ B7-01 ở mức R. Với từng khối PCR, kiểm Tổng = âm tính + dương tính + không xác định | Chủ dự án, HL-05 |
| QĐ-T55 | Ngưỡng mặc định của Phần VI dùng mẫu số tối thiểu 20. B4-08 dưới 90%, B4-09 trên 3%, B3-06 trên 10%, B2-08 trên 1%, B8-04 dưới 70%, K-01 trên 50% khi quý trước ≥ 30, B9-02 trên 3 lần dân số. Cho chỉnh trong Cài đặt, lưu riêng từng máy và có nút khôi phục mặc định | HL-06 và chủ dự án |
| QĐ-T56 | CH-T9. Kiểm các quy tắc so sánh ở cột Tổng, Nam, Nữ và từng nhóm tuổi | HL-08 |
| QĐ-T57 | Tỷ lệ BN ARV mắc lao được điều trị lao (đã giới hạn theo tỉnh-quý). Tại từng tỉnh và quý, lấy số nhỏ hơn giữa số chẩn đoán mắc lao và số bắt đầu điều trị lao. Cộng các số đã giới hạn làm tử số, chia tổng số chẩn đoán mắc lao. Ghi cách tính dưới biểu đồ | HL-09 |
| QĐ-T58 | Số LTA cả năm là tổng 4 quý, theo TT05 Phụ lục 4, Bảng 5, Phần I, mục 1. Báo cáo năm Phụ lục 5 không có chỉ số LTA. Thay cho ý "lấy từ tệp báo cáo năm" ở HL-10 | HL-10, HL2-03 (tạm chốt), Thông tư 05/2023/TT-BYT |
| QĐ-T59 | Bảng 4 "cuối kỳ báo cáo trước": số 6, 9, 12 tháng lấy của quý đầu tiên trong kỳ cộng (cả năm là quý I) | HL2-01, chủ dự án tạm chốt theo phương án đề xuất |
| QĐ-T60 | Bảng 4 "trong đó dưới 1000 cp/ml": cả năm là tổng 4 quý như chỉ số mẹ | HL2-02, chủ dự án tạm chốt theo phương án đề xuất |
| QĐ-T61 | Tính lại ba tỷ lệ, **chỉ dùng trong báo cáo Word tuyến Tỉnh**. (1) CS-02, tỷ trọng xét nghiệm: lượt xét nghiệm của nhóm / tổng lượt xét nghiệm của Bảng 2. (2) CS-01, tỷ lệ HIV (+): lượt dương tính của nhóm / lượt xét nghiệm của nhóm. (3) CS-05, tỷ lệ bỏ trị/tử vong: (bỏ trị + tử vong) / số đang điều trị đầu kỳ, cùng công thức với B4-09. Khi cộng nhiều quý, tử số cộng các quý, mẫu số lấy quý đầu tiên trong kỳ (QĐ-T59), và không so với ngưỡng 3% vì ngưỡng này đặt cho một quý. **Phần được thay:** toàn bộ QĐ-T36 (CS-01, CS-02) và phần CS-05 của QĐ-T37, trong phạm vi báo cáo Word tuyến Tỉnh. **Phần giữ nguyên:** CS-04 vẫn tạm bỏ. Ba tỷ lệ này không lên màn hình và không thêm quy tắc kiểm tra | Chủ dự án, 23/12/2026 |
| QĐ-T62 | Số ước tính của phụ nữ bán dâm và nam quan hệ tình dục đồng giới trong bản gộp HIV INFO đọc theo từng năm. Năm 2025: hai cột bị ghi ngược, HEAD đổi lại và ghi chú. Năm 2023, 2024 và năm khác: chưa xác nhận đúng cột nên không lấy số, CS-03 của hai nhóm để trống kèm lý do. Nghiện chích ma túy, người chuyển đổi giới tính và mọi số quản lý giữ theo tiêu đề. Danh sách năm để trong `tt05-annual.json` | Chủ dự án đối chiếu tệp thật, 23/12/2026 |
| QĐ-T63 | Cho nhập tay số ước tính của 4 nhóm (nghiện chích ma túy, phụ nữ bán dâm, nam quan hệ tình dục đồng giới, người chuyển đổi giới tính) theo tỉnh hiện nay, năm và nhóm, làm mẫu số của CS-03. Số nhập tay được ưu tiên hơn số trong tệp và luôn được ghi rõ là nhập tay. **Đã nghiệm thu** tại `fb9f531` ([cách làm và ảnh](QD_T63_SO_UOC_TINH.md)) | Chủ dự án, 23/12/2026 |
| QĐ-T64 | Báo cáo Word tuyến Tỉnh trình bày riêng bơm kim tiêm, bao cao su và chất bôi trơn, không cộng ba dịch vụ. Khi chưa hết năm chỉ nêu số người, không tính độ bao phủ (QĐ-T34) | Chủ dự án, 23/12/2026 |
| QĐ-T65 | Thay mục theo quận/huyện bằng khu vực (tỉnh cũ) và 10 xã/phường cao nhất | Chủ dự án, 23/12/2026 |
| QĐ-T66 | Tệp Excel nhập tay chỉ gồm chỉ tiêu năm, số người nhiễm ước tính và số ước tính 4 nhóm nguy cơ. Mục khác thiếu nguồn để trống cho người dùng gõ trong Word | Chủ dự án, 23/12/2026 |
| QĐ-T67 | Báo cáo Word tuyến Tỉnh dùng 5 nhóm tuổi của mẫu (0–14, 15–29, 30–39, 40–49, 50+) cho cả người còn sống và người mới phát hiện, thêm "Không rõ" nếu có. Người còn sống tính tuổi theo ngày chốt, người mới phát hiện theo ngày phát hiện. Màn hình và báo cáo NĐ30 giữ nhóm tuổi hiện có | Chủ dự án, 23/12/2026 |
| QĐ-T68 | Tỷ lệ TT05 làm tròn một chữ số thập phân, đúng nửa thì tròn lên theo giá trị thật của tử số/mẫu số: 23/80 là 28,8%, không phải 28,7%. Số âm đúng nửa thì làm tròn ra xa số 0: -6,25 thành -6,3. Chỉ làm tròn một lần: 28,749% là 28,7%. Áp dụng giống nhau cho màn hình, Word và Excel của TT05, gồm cả cột chênh lệch. Làm ở 3B. Màn hình và báo cáo HIV INFO, HMED giữ nguyên | Chủ dự án, 23/12/2026 |
| QĐ-T69 | Tuyến xã không so số của quý từ Quý 3/2025 trở đi với quý trước mốc này, vì địa giới xã đã đổi. Xét mốc này trước khi xét thiếu tệp | Chủ dự án, 24/12/2026 |
| QĐ-T70 | Tuyến xã bỏ S-04, S-08 và B4-10. XA-01 thay S-08 | Chủ dự án, 24/12/2026 |
| QĐ-T71 | Hai tệp xã cùng quý khác số: người dùng chọn một tệp cho cả quý. HEAD nêu giờ nạp, tệp nạp sau, chỗ khác và không tự chọn | Chủ dự án, 24/12/2026 |
| QĐ-T72 | Tên xã có ở nhiều nơi thì hỏi mỗi lần nạp, không nhớ câu trả lời | Chủ dự án, 24/12/2026 |
| QĐ-T73 | Tuyến xã không hiện tỷ lệ dương tính, chỉ hiện số đếm. Mỗi bảng có ba trạng thái: có số khác 0, ghi 0, chưa có số | Chủ dự án, 24/12/2026 |
| QĐ-T74 | Giảm hại tuyến xã ghi "Người mới trong Quý N", bằng số cộng dồn quý này trừ quý trước cùng năm. Thiếu quý trước hoặc hiệu số âm thì ghi lý do, không hiện số | Chủ dự án, 24/12/2026 |
| QĐ-T75 | Word tuyến xã làm sau khi giao diện đạt, 1 đến 2 trang, chỉ ghi tổng số ca dương tính, không tách theo nhóm hay giới. Dòng thứ hai trùng tên xã giữ riêng, chờ đơn vị quản lý HIV INFO trả lời | Chủ dự án, 24/12/2026 |
| QĐ-T76 | Tuyến xã: ô Tổng của Bảng 1 trống mà cả sáu nhóm ghi 0 thì đọc là 0. Trường hợp khác vẫn là chưa có số, không tự cộng | Điều phối, 24/12/2026 |
| QĐ-T77 | CS-01, CS-02 và CS-05 chỉ có trong Word tuyến Tỉnh, giữ QĐ-T61 | Chủ dự án, 24/12/2026 |
| QĐ-T78 | Xếp thứ tự tỉnh theo 4 tỷ lệ: 95 thứ hai; tải lượng dưới 1.000 bản sao/ml; mới ARV được điều trị lao tiềm ẩn; còn dùng PrEP cuối kỳ | Chủ dự án, 24/12/2026 |
| QĐ-T79 | Word Trung ương nêu 5 tỉnh cao nhất và 5 tỉnh thấp nhất. Excel có đủ 34 tỉnh | Chủ dự án, 24/12/2026 |
| QĐ-T80 | Viện và Trung ương nạp số người nhiễm ước tính bằng một tệp Excel, mỗi tỉnh một dòng, vẫn sửa tay được | Chủ dự án, 24/12/2026 |
| QĐ-T81 | Chỉ 6 ngưỡng của QĐ-T55 được chỉnh: B4-08, B4-09, B3-06, B2-08, B8-04, K-01 | Chủ dự án, 24/12/2026 |
| QĐ-T82 | Word và Excel ghi "đã chỉnh, khác mặc định" cạnh ngưỡng đã sửa | Chủ dự án, 24/12/2026 |
| QĐ-T83 | Cài đặt ngưỡng chỉ cho sửa phần trăm. Số tối thiểu giữ cố định 20, riêng K-01 giữ 30, và màn hình ghi "Đơn vị ít hơn không được cảnh báo, cần tự xem" | Chủ dự án, 24/12/2026 |
| QĐ-T84 | Mở rộng QĐ-T76 cho cả bốn tuyến: ô Tổng của Bảng 1 trống mà cả sáu nhóm ghi 0 thì đọc là 0, ở dòng tỉnh và dòng cơ sở, khi hiển thị, khi cộng và khi đếm số đơn vị có số. Trường hợp khác vẫn là chưa có số, không tự cộng. Bộ kiểm tra và Excel góp ý dùng ô gốc | Điều phối, 24/12/2026 |
| QĐ-T85 | Chỉ áp dụng cho Word tuyến Tỉnh, Viện, Trung ương. Thiếu quý cuối của kỳ: số cộng dồn (Bảng 1, 8.9 đến 8.14) và số cuối kỳ (3.3, 4.65, 8.15 đến 8.20) để trống và ghi rõ thiếu quý nào, không lấy số quý trước. Số cộng theo từng quý vẫn cộng các quý đã có, kèm dấu (*). Màn hình không để trống: giữ số của quý mới nhất theo QĐ-T18, câu nhận xét ghi đúng quý của số. Excel và PowerPoint: xem QĐ-T87 | Điều phối và chủ dự án, 24/12/2026 |
| QĐ-T86 | Word tuyến xã: một quý, 1 đến 2 trang. Chỉ ghi tổng số lượt dương tính, không tách theo nhóm, giới hay đơn vị. Thể thức như báo cáo Nghị định 30 của xã: "TRẠM Y TẾ XÃ …", ký hiệu "/BC-TYT", người ký Trưởng trạm, ngày ký và nơi nhận để trống. Word Viện, Trung ương cũng để trống năm ký | Điều phối và chủ dự án, 24/12/2026 |
| QĐ-T87 | Excel và PowerPoint tuyến Tỉnh, Viện, Trung ương theo cùng cách với Word (QĐ-T85): thiếu quý cuối của kỳ thì số cộng dồn và số cuối kỳ để trống, ghi rõ quý thiếu, không lấy số quý trước | Điều phối, 24/12/2026 |
| QĐ-T88 | B4-06b, Nên xem lại. Bảng 4, tổng cột 86 của bốn quý không vượt cột 9 quý I cộng tổng cột 23, 30 và 37 của bốn quý. Chỉ kiểm đủ năm, đủ ô, cho từng dòng tỉnh và cơ sở, không áp dụng tuyến xã. Mỗi dòng mỗi năm tối đa một phát hiện, chỉ tính trong báo cáo cả năm. Giữ B4-06 quý. Thay cách tính năm của QĐ-T31 vì cộng bốn phép kiểm quý không phát hiện thêm lỗi. | Chủ dự án, 24/12/2026 |
| QĐ-T89 | B7-05, Nên xem lại. Chỉ dòng tỉnh. Tổng Bảng 7 cột 5 chia tổng cột 3 của các quý đã có trong năm, đủ 20 trẻ và từ 2% trước làm tròn thì báo. Thiếu một ô thì bỏ cả quý và ghi quý thiếu. Màn kiểm tra hiện ngay, mỗi tỉnh mỗi năm tối đa một phát hiện. Chỉ báo cáo cả năm mới tính. Không áp dụng tuyến xã. | Điều phối, 24/12/2026 |
| QĐ-T90 | B9-02, Nên xem lại. Từng quý, chỉ dòng tỉnh, không áp dụng tuyến xã. Cột 4 Bảng 9 trên ba lần dân số từ 20 người. Dùng khóa population, ưu tiên dân số đơn vị nhập rồi đến dân số trung bình năm 2025. Ghi số dân và nguồn. Tỉnh sáp nhập chỉ kiểm số đúng địa giới hiện nay, kể cả cộng đủ tỉnh cũ. Thiếu dân số hoặc không đủ địa bàn thì ghi lý do bỏ qua. | Điều phối, 24/12/2026 |
| QĐ-T91 | B4-08 xét riêng mốc 6 tháng và mốc hằng năm, là hai chỉ số riêng. Mỗi mốc giữ mức 90% và mẫu số tối thiểu 20. CS-06 vẫn cộng hai mốc vì mục tiêu 95 thứ ba cần số gộp. Thay phần B4-08 của QĐ-T33 | Chủ dự án, 28/12/2026 |
| QĐ-T92 | Màn Kiểm tra số liệu làm lại theo [mockup bản gọn](kiem-tra-so-lieu-mockup/kiem-tra-so-lieu.html). Quy tắc khác và mức cảnh báo giữ nguyên | Chủ dự án, 28/12/2026 |
| QĐ-T93 | Khi cập nhật, HEAD giữ lại bản cũ gồm dữ liệu và tệp chạy, tối đa hai bản mới nhất, làm trước khi phát hành 2.1.0 ([giao việc](LUU_BAN_CU_GIAO_VIEC.md)) | Chủ dự án nêu yêu cầu; cách làm và số bản giữ do điều phối đề xuất, 28/12/2026 |

Hệ quả với thiết kế chung: nguyên tắc NT1 ("kết quả số không đổi so với HEAD 1.0") **không áp dụng** cho logic TT05, đã ghi thành QĐ-11 trong `HEAD2_THIET_KE.md`.

Nhánh: `dev/head-2.1.0`, tạo từ `master` ngày 21/12/2026 (CH-T2).

### 1a. Cách tính cả năm theo Thông tư 05

Thông tư 05/2023/TT-BYT có hai loại báo cáo của tuyến tỉnh (Điều 2):

- **Báo cáo quý, Phụ lục 4**: 9 bảng. Thông tư ghi rõ cách lấy số cả năm cho từng chỉ số (mục III của từng bảng). Số 6, 9 và 12 tháng của HEAD tính từ các tệp quý theo bảng dưới.
- **Báo cáo năm, Phụ lục 5**: 6 bảng chỉ có trong báo cáo năm (duy trì PrEP, đồng nhiễm viêm gan C, số đối tượng nguy cơ cao, điểm cung cấp dịch vụ, kinh phí, bảo hiểm y tế). Báo cáo năm không lặp lại số của 9 bảng quý.

Kỳ chốt số liệu (Điều 3): quý tính từ ngày 15 tháng trước quý đến ngày 14 tháng cuối quý; năm tính từ ngày 15/12 năm trước đến ngày 14/12. Bốn quý nối liền nhau thành đúng kỳ năm, nên cộng 4 quý không bị trùng hay hở ngày. Riêng Phụ lục 5 Bảng 1 (duy trì PrEP) tính khách hàng bắt đầu từ 15/9 năm trước đến 14/9 năm báo cáo.

| Bảng (Phụ lục 4) | Chỉ số | Cả năm | Quyết định |
|---|---|---|---|
| B1 Giảm tác hại | Mọi chỉ số (số người lũy tích từ đầu năm) | Quý IV | QĐ-T17 |
| B2 Tư vấn xét nghiệm | Mọi chỉ số | Tổng 4 quý | QĐ-T22 |
| B3 Methadone | Đang điều trị, trên 6 tháng, trên 12 tháng, HIV (+), nhận thuốc tại cơ sở điều trị, tại cơ sở cấp phát, cấp phát nhiều ngày | Quý IV | QĐ-T18 |
| B3 Methadone | Bỏ điều trị trong kỳ | Tổng 4 quý | QĐ-T19 |
| B4 ARV | Bắt đầu lần đầu, điều trị lại, chuyển đến, chuyển đi, bỏ trị, tử vong | Tổng 4 quý | |
| B4 ARV | Hiện đang điều trị cuối kỳ | Quý IV | |
| B4 ARV | Cuối kỳ báo cáo trước | Thông tư không ghi. Lấy quý I (đầu năm) | QĐ-T59 |
| B4 Tải lượng | Xét nghiệm 6 tháng, hằng năm. Số dưới 1000 cp/ml tạm đi theo chỉ số mẹ (Thông tư không ghi riêng) | Tổng 4 quý | QĐ-T23, QĐ-T60 |
| B5 Lao tiềm ẩn | (1) BN mới bắt đầu ARV được điều trị LTA, (2) BN mới hoàn thành LTA, (4) BN đang ARV hoàn thành LTA | Tổng 4 quý | QĐ-T58 |
| B5 Lao tiềm ẩn | (3) BN đang ARV được điều trị LTA | Quý IV | QĐ-T20 |
| B5 Đồng nhiễm lao | Chẩn đoán mắc lao, bắt đầu điều trị lao, BN lao bắt đầu ARV | Tổng 4 quý | |
| B6 Mẹ sang con | Mọi chỉ số | Tổng 4 quý | |
| B7 Chẩn đoán sớm | Mọi chỉ số | Tổng 4 quý | |
| B8 PrEP | Điều trị lần đầu | Tổng 4 quý | |
| B8 PrEP | Ít nhất 1 lần trong kỳ, đang điều trị cuối kỳ | Quý IV | QĐ-T21 |
| B9 Truyền thông | Mọi chỉ số | Tổng 4 quý | |

Khi chưa đủ 4 quý, chỉ số "Quý IV" lấy quý mới nhất có số (QĐ-T18), chỉ số "Tổng 4 quý" cộng các quý đã có và báo thiếu kỳ theo NT-07 (QĐ-T16).

## 2. Đang chờ

| Việc | Ai | Chặn đợt |
|---|---|---|
| Đã nhận ý kiến về Bộ quy tắc 0.1 ngày 21/12/2026 | Người phụ trách chuyên môn | Đã nhận |
| Đã nhận mẫu tệp cũ giai đoạn 2015–2026 | Chủ dự án | Đã nhận |
| Xác nhận Hỏi lại số 02 (HL2-01 đến HL2-03). Đã tạm chốt theo phương án đề xuất, sửa sau nếu chuyên trách trả lời khác | Người phụ trách chuyên môn | Không chặn |
| Đã nhận trả lời [bản hỏi lại số 01](HOI_LAI_CHUYEN_TRACH_01.md), gồm CH-T9 | Người phụ trách chuyên môn và chủ dự án | Đã nhận |
| Chưa có tệp "theo biểu" mới của tuyến Viện | Chủ dự án | Thử bổ sung G01 |
| Chưa có tệp "Báo cáo 6 tháng" để đối chiếu cộng dồn | Chủ dự án | 1 (G05) |
| Duyệt ngoại lệ đọc `.xls` (CH-T6) | Chủ dự án | 2 |

## 3. Cách tổ chức mã

- Danh mục chỉ tiêu (`Tt05Catalog`) là **dữ liệu**, không viết cứng trong mã. Mỗi cột của 9 biểu có: khóa, đường dẫn tiêu đề, biểu, nhóm tuổi, giới, loại chỉ tiêu (Trong kỳ / Thời điểm / Đầu kỳ / Lũy tích từ đầu năm). Danh mục HEAD 1.0 chỉ có 115 khóa. Tệp thật có khoảng 400 cột (riêng Bảng 2 có 180), nên danh mục phải phủ đủ.
- Quy tắc kiểm tra cũng là **dữ liệu**: mã, biểu, công thức trên khóa chỉ tiêu, mức (L/R/T), ngưỡng, bật/tắt. Khi người phụ trách đổi mức hoặc ngưỡng, chỉ cần sửa dữ liệu và kiểm thử, không phải viết lại lõi.
- Mô hình số liệu: (đơn vị, cấp đơn vị, kỳ, khóa chỉ tiêu) → giá trị hoặc **trống**. Ô trống không bao giờ được đổi thành 0 (NT-01 của Bộ quy tắc).
- Mỗi kết quả kiểm tra ghi: mã quy tắc, đơn vị, kỳ, các ô liên quan (sheet, địa chỉ ô trong tệp gốc), giá trị, điều kiện.

## 4. Chia đợt

Mỗi đợt xong thì dừng lại chờ nghiệm thu. Mỗi commit gồm đủ mã, kiểm thử và tài liệu. Không đưa số liệu thật vào repo: mọi kiểm thử dùng dữ liệu giả có hạt giống cố định.

### Đợt 0: làm ngay, không phụ thuộc ý kiến chuyên môn

**Tiến độ.** G00 (`5d25796`) và G01–G04 (`6de1211`) đã xong ngày 21/12/2026. Đợt 0 đang chờ chủ dự án nghiệm thu.

Điều G00 phát hiện được trên tệp thật, cần đưa vào G01:
- Ô trống là chuỗi rỗng `""`, không phải ô không có giá trị.
- Bảng 8 có tiêu đề "NCMT" kèm ký tự tab, nên phải gom khoảng trắng trước khi so tiêu đề.
- Dòng nhãn kỳ là công thức `SUM` kèm giá trị tính sẵn: không được dùng làm số tổng.
- Phần sheet trong gói ZIP có tên `sheet20.xml`…`sheet28.xml`: phải tìm sheet qua `workbook.xml` theo tên biểu, không đoán tên phần.

#### Kết quả G01–G04

- **G01.** `Tt05Catalog` và `Tt05Parser` nằm trong `src/Head.Engine/Tt05/`. `SpreadsheetImport` của `Head.Import` đọc tệp thô. Bộ đọc điền nội dung ô gộp, gom khoảng trắng rồi nhận cột theo đường dẫn tiêu đề từ dòng 3 đến dòng 8. Biểu thiếu có trạng thái `Missing`. Biểu sai mẫu có trạng thái `Mismatch` kèm danh sách đường dẫn cột không nhận được. Nếu không đọc được biểu nào, bộ đọc từ chối tệp và nhắc dùng tệp "Xuất theo biểu". Tệp "Xuất tổng hợp" cũng bị từ chối.
- **G02.** `Tt05Units` tách dòng tỉnh và dòng cơ sở. Trong cùng tỉnh và kỳ, hai cơ sở có số liệu giống hệt nhau ở mọi biểu được gợi ý ghép. Tên xuất hiện đến kỳ muộn hơn được coi là tên mới. Nếu không phân biệt được theo kỳ, tên đứng trước là tên mới. Cặp đã xác nhận lưu theo tỉnh ở `tt05.merges`. Cầu nối áp dụng các cặp này trước khi kiểm tra và xuất kết quả.
- **G03.** Mỗi tệp là một bộ dữ liệu trong CSDL mã hóa. Mỗi biểu lưu thành một tài liệu JSON. Có thể nạp thay hoặc nạp thêm như HMED. Tệp trùng được bỏ qua. Khi nhiều tệp có cùng biểu, kỳ và đơn vị, `Tt05Combined` lấy số của tệp nạp sau và báo xung đột (tạm theo đề xuất CH-T7). Chỉ các tuyến `TINH`, `VIEN`, `TW` được dùng các lệnh `tt05.overview`, `tt05.findings`, `tt05.merges`, `tt05.setMerges` và `tt05.exportCheck`.
- **G04.** `src/Head.Engine/Data/tt05-rules.json` phiên bản 0.1 quy định mức L/R/T và trạng thái bật/tắt. Có 9 quy tắc dựng sẵn (S-01…S-08, C-01) và 22 quy tắc theo ô (B1-01, B2-01…06, B3-01…05, B4-01, B4-02, B4-04, B4-06, B5-01, B6-01, B7-01, B7-02, B8-01, B8-02). Tệp `<tên gốc>_kiem_tra.xlsx` gồm sheet "Kết quả kiểm tra" và 9 biểu dựng lại theo mẫu. Các ô có phát hiện được tô màu.
- **Kiểm thử.** 49 phép thử Parity TT05 kiểm tra cả kết quả đọc và phát hiện. Từng tệp giả phải khớp đúng mã quy tắc và ô trong `manifest.json`. Từng ô của các tệp không cài lỗi được so với `parsed.json` của bộ đọc tham chiếu JS. 5 phép thử App bao quát nạp, gộp tệp, ghép cơ sở, xuất, chặn tuyến xã và khóa phiên giữa lúc nạp. Đã sửa một phép thử cũ của 2.0 vốn coi TT05 là nguồn chưa hỗ trợ.

#### Điểm làm khác kế hoạch và giới hạn đã biết

- Bộ đọc đặt ở `Head.Engine` theo mẫu `HmedParser`. Bảng kế hoạch ban đầu dưới đây ghi `Head.Import/Tt05`.
- **R2.** Biểu 4 có hai nhóm cột cùng đường dẫn tiêu đề "Trong đó, số bệnh nhân có kết quả tải lượng HIV dưới 1000 cp/ml" (cột 73–79 và 87–93). Bộ đọc phân biệt theo thứ tự xuất hiện. Nếu phần mềm xuất đổi chỗ hai nhóm, bộ đọc sẽ nhận nhầm mà không báo.
- C# đã có lệnh xuất kết quả kiểm tra. Giao diện TT05 sẽ làm ở đợt 3 (G10–G12). Nút nạp ở màn Nguồn dữ liệu vẫn tắt vì `IMPORTABLE` trong `web/app/src/work/work.ts` chưa có `tt05`.
- Điều kiện giao diện không treo với tệp TW 34 tỉnh × 8 quý mới được đo ở lõi. Với tệp thử nặng nhất (khoảng 1.400 dòng mỗi biểu, nhân lên 8 quý), các bước đọc, kiểm tra, lưu và gộp trên luồng nền mất khoảng 2 giây. Chưa thử trên giao diện thật và chưa có tệp thật đủ 8 quý.

#### Thử trên tệp thật (tại máy, không đưa vào repo)

Đọc đủ 9 biểu ở tệp TW, tệp tỉnh và tệp liệt kê. Cả ba tệp "Xuất tổng hợp" đều bị từ chối đúng dự kiến.

| Loại tệp | Kết quả |
|---|---|
| TW | Có phát hiện ở B2-05, B3-02, B4-02, B4-04, B8-02 |
| Liệt kê | Có phát hiện ở B8-02, S-03, S-04, S-05, S-08 và có gợi ý ghép cơ sở |
| Tỉnh | Không có phát hiện |

Bộ kiểm tra C# soát cả cột con Nam/Nữ và nhóm tuổi nên báo nhiều hơn bản thử trước chỉ xét cột tổng. Phần lớn phát hiện B3-02 nằm ở cột nữ. Phát hiện B4-04 nằm ở cột dưới 15 tuổi. CH-T9 đã chốt tại QĐ-T56.

#### Kế hoạch ban đầu và phần bổ sung G04b

| Commit | Việc | Điều kiện hoàn thành |
|---|---|---|
| G00 | Bộ sinh dữ liệu giả `oracle/make-synth-tt05.cjs`: tệp "theo biểu" cấp tỉnh, Viện, TW; tệp liệt kê; đúng cấu trúc tiêu đề của tệp thật (gộp ô, 3–5 dòng tiêu đề). Quý xếp lộn xộn, ô trống lẫn 0, cơ sở trùng tên, cặp cơ sở tên cũ/mới cùng số liệu, dòng tổng bị cộng trùng. Mỗi quy tắc có một tệp mẫu cố ý vi phạm | Sinh lại 2 lần cho ra cùng tệp. Mỗi quy tắc nhóm L có ít nhất 1 tệp vi phạm và 1 tệp không vi phạm |
| G01 | `Tt05Catalog` (đủ cột của 9 biểu) và bộ đọc tệp "theo biểu" (`Head.Import/Tt05`): nhận biểu theo tên, nhận cột theo đường dẫn tiêu đề (không theo vị trí), nhận kỳ theo nhãn, phân biệt trống và 0, bỏ dòng tổng của tệp. Biểu không khớp mẫu thì ghi "Chưa kiểm tra" | Đọc đúng mọi tệp giả. Đổi thứ tự 2 cột ở tiêu đề thì vẫn đọc đúng. Đổi chữ một tiêu đề thì báo đúng cột không nhận được |
| G02 | Đọc tệp liệt kê: dòng tỉnh và dòng cơ sở; phát hiện S-03 (trùng tên), S-04 (dòng tổng cộng trùng), S-05 (cặp cơ sở cùng số liệu). Gợi ý ghép cơ sở, lưu xác nhận theo tỉnh (QĐ-T12) | Kiểm thử cho từng trường hợp. Tỉnh = tổng cơ sở sau khi ghép |
| G03 | Lưu nhiều tệp trong CSDL mã hóa: dấu vân tệp, thay tệp, gỡ tệp, bỏ qua tệp trùng. Hai tệp cùng đơn vị và cùng kỳ thì dùng tệp nạp sau và báo cho người dùng (CH-T7). Đọc và tính chạy nền, kiểm tra bộ đếm thế hệ phiên | Khóa phiên giữa lúc nạp thì không còn dữ liệu trong bộ nhớ. Giao diện không treo với tệp TW 34 tỉnh × 8 quý |
| G04 | Khung quy tắc và kết quả kiểm tra. Làm trước các quy tắc thuần toán học, chạy thử không có vi phạm hoặc chắc chắn là lỗi: S-01, S-02, S-06, S-08, B1-01, B2-01…06, B3-01…05, B4-01, B4-02, B4-04, B4-06, B5-01, B6-01, B7-01, B7-02, B8-01, B8-02, C-01. Xuất Excel bản sao tệp gốc, tô màu các ô lỗi | Mỗi quy tắc có kiểm thử báo đỏ khi cài lỗi. Mức và ngưỡng đọc từ dữ liệu, không viết cứng |
| G04b | **Xong** (21/12/2026). Nhận 63 tỉnh trước sáp nhập là tỉnh và quy về tỉnh hiện nay. Tìm dòng bắt đầu số liệu thay vì cố định dòng 9 (có tệp số liệu từ dòng 8). Tệp không có nhãn kỳ: kỳ lấy từ tên tệp, báo S-09 (mức T); không nhận ra thì báo S-02. Ô chỉ có dấu cách vốn đã được coi là ô trống, không phải lỗi. Nhãn "12 tháng năm yyyy" vẫn báo S-02, theo câu 5 (chỉ nhận tệp quý) | Tệp quý "theo biểu" 2023–2026 đọc được; tệp Viện cũ hết các S-08 sai. Có tệp giả và test cho từng trường hợp. HL-11 đã xác nhận cách lấy kỳ từ tên tệp. G06a bổ sung bước hỏi người nạp khi chưa xác định được kỳ |

### Đợt 1: bộ quy tắc 0.2 và cộng dồn kỳ

Áp dụng các quyết định từ QĐ-T14 ở mục 1. Chỉ làm phần đã rõ. Các mã HL dưới đây trỏ đến bản hỏi lại số 01. Các quy tắc mức R cần rà soát khi chuyển sang 0.2 gồm S-03, S-05, S-07, B1-04, B2-08, B3-06, B4-02b, B4-05, B4-08, B4-09, B5-03 đến B5-06, B6-02 đến B6-04, B7-01, B7-03, B8-03, B8-04, B9-01, B9-02 và K-01 đến K-03.

| Commit | Việc | Điều kiện hoàn thành |
|---|---|---|
| G05 | **Đã nghiệm thu 23/12/2026** ([báo cáo](G05_G07_BAO_CAO.md)). Ghi loại chỉ tiêu Phần III vào `Tt05Catalog`. Tính 6/9/12 tháng theo bảng mục 1a (QĐ-T17–T23, QĐ-T58). Giữ B1-03. Xử lý thiếu kỳ theo NT-07 | Thử số lũy tích, số cuối kỳ, số cộng, kỳ thiếu và năm chưa đủ quý. Đối chiếu tệp 6 tháng khi nhận được |
| G05a | **Đã nghiệm thu**, đọc cột ước tính PNBD và MSM theo QĐ-T62 ([báo cáo](G11_BAO_CAO.md#bước-1b)). Đọc riêng báo cáo năm Phụ lục 5 (6 biểu, nhãn "Năm - yyyy"). Ở biểu "Số lượng đối tượng nguy cơ cao", tách số quản lý và số ước tính | Lấy đúng số ước tính theo tỉnh, năm và nhóm cho B1 và CS-03. Không dùng số quản lý thay thế |
| G05b | Nạp tệp đối chiếu tên đơn vị cũ và mới cho S-05. Xác định khu vực theo kỳ khi đối chiếu giữa các tuyến | Thử cả trước và sau sáp nhập, không cộng trùng đơn vị |
| G06 | **Đã nghiệm thu, còn chờ Hỏi lại số 03** (`1c889c6`, `d9f2ad6`). [Giải thích 65 quy tắc và 8 phép đối chiếu](QUY_TAC_TT05_02.md). Kiểm theo ô, giới, nhóm tuổi, biểu và quý. B4-10 chỉ chạy ở tuyến TW khi đủ 34 tỉnh mới hoặc 63 tỉnh cũ. | Đối chiếu mã, kỳ, đơn vị và ô với bộ kiểm tra JS. Thử đúng ngưỡng, vượt ngưỡng, mẫu số nhỏ và quý I qua năm. Xuất phiên bản và các ngưỡng thực dùng. |
| G06c | **Đã nghiệm thu phần mã**. Rà lại kiểm tra TT05 trước G07b–G07d. Tra liên tệp, ghép theo tỉnh và tên, xử lý địa giới, phát hiện S-10, thống kê phép bỏ qua, hiển thị số và ngưỡng | [Báo cáo và bảng quyết định](G06C_BAO_CAO.md). Chờ [Hỏi lại số 03](HOI_LAI_CHUYEN_TRACH_03.md) |
| B7-04 | G06c, QĐ-T40. Bảng 6, mức R. Chênh lệch tuyệt đối giữa cột 7 và tổng cột 4–6 chia tổng cột 4–6 | Tổng từ 20 mẹ và tỷ lệ trên 10%. Thử cả hai chiều và hai biên |
| B7-05 | Đã làm theo QĐ-T41 và QĐ-T89, chờ nghiệm thu. Cộng các quý có đủ số trẻ và số dương tính PCR lần 1. | Dòng tỉnh, từ 20 trẻ và từ 2%. Chỉ đếm trong báo cáo năm. |
| B4-06b | Đã làm theo QĐ-T88, chờ nghiệm thu. Chỉ lấy số đầu quý I một lần. | Đủ bốn quý và đủ 17 ô. Báo cáo cả năm mới tính. |
| B9-02 | Đã làm theo QĐ-T49, QĐ-T55 và QĐ-T90, chờ nghiệm thu. | Từng quý, trên ba lần dân số tỉnh hiện nay. Thiếu dân số hoặc chưa đủ địa bàn thì ghi lý do bỏ qua. |
| G06a | Áp dụng NT-02, NT-05 và NT-07. Giữ ô trống khác số 0. Ẩn tiêu đề nhóm B4 theo NV-15 ở đợt 3 | Kiểm quyền theo tuyến, chặn sửa số và thử cả hai cách nhận kỳ khi thiếu nhãn |
| G07 | **Đã nghiệm thu phần tính** ([danh mục chỉ số](CHI_SO_TT05.md)). Phần nối vào báo cáo NĐ30 làm ở bước 3. Cập nhật chỉ số Phần V theo mục 1, gồm CS-03 năm, CS-06 và phần giữ lại của CS-09. Tính CS-08 bằng B5 chỉ số 1 chia số bắt đầu ARV lần đầu. Bổ sung tỷ số điều trị lại / bỏ trị. Nối TT05 vào 95-95-95 và báo cáo NĐ30 | Thử mẫu số trống hoặc 0 và chỉ số chỉ có theo năm. Thử giới hạn trước khi cộng theo QĐ-T57 và nguồn năm theo QĐ-T58 |
| G07b | **Đã nghiệm thu phần mã, chờ thử đối chiếu trên dữ liệu thật**. Đối chiếu nguồn ([DOI_CHIEU_NGUON.md](DOI_CHIEU_NGUON.md)): sinh dữ liệu giả TT05 khớp với HMED và HIV INFO, và bộ đếm JS tham chiếu cho các mục đợt đầu | Script tự kiểm và cho cùng byte khi cùng seed |
| G07c | **Đã nghiệm thu phần mã, chờ thử đối chiếu trên dữ liệu thật**. `Tt05Sources` và `tt05-sources.json`: số TT05 cạnh số đếm từ HMED và HIV INFO, cùng kỳ, cùng đơn vị, có ngưỡng | Thử ranh giới ngày 14, 15; nguồn chưa phủ kỳ; cơ sở chưa ghép; ô trống; đúng bằng ngưỡng |
| G07d | **Đã nghiệm thu phần mã, chờ thử đối chiếu trên dữ liệu thật**. Bridge `tt05.sources`, trang Excel "Đối chiếu nguồn", tệp riêng "Ca đã đếm", mục đối chiếu trong tab Kiểm tra (cùng G12) | Kiểm thử bridge và giao diện |
| G07e | Bộ đọc HMED giữ ngày điều trị lao và lao tiềm ẩn, rồi đối chiếu B5 (X-08). **Phần nền đã nghiệm thu tại `ce27796` và gộp vào dev:** giữ ngày bắt đầu điều trị lao kèm cột đã lấy; tệp HMED nạp từ bản trước phải nạp lại mới có ngày, bệnh nhân gộp từ tệp đó có dấu còn thiếu ngày. Nhiều người chung UUID thì không gán ngày ở `DIEU_TRI_LAO_` cho ai, cũng có dấu này. **Hạn chế cũ, giữ nguyên trong phạm vi này:** ở một số trường hợp trùng UUID, cờ có điều trị lao vẫn gán cho cả hai người như HEAD 1.0, nên báo cáo HMED có thể đếm dư. **Quy tắc cho X-08:** chỉ coi không có ngày là 0 khi `TbStartsComplete` đúng, nếu không thì báo thiếu ngày. Chưa làm: ngày lao tiềm ẩn (chờ tệp mẫu), X-08 (chờ mẫu và chốt cách khớp chuyên môn) | Kết quả HMED hiện có không đổi |

#### G07b–G07d · Thử đối chiếu nguồn

[Hướng dẫn và bảng thử theo mã](G07_BAO_CAO.md) · [Ảnh sáng](anh/G07d_sang.png) · [Ảnh tối](anh/G07d_toi.png).

Chỉ dùng tệp TT05 người dùng chọn. Khi cần dòng cơ sở, phải chọn tệp liệt kê. HEAD báo số đã ghép và số đủ kỳ. Số tỉnh của hai bên cùng giới hạn ở cơ sở đủ kỳ. C-03 và X-05 dùng dòng tỉnh. Mức, ngưỡng và cách chọn tỉnh còn chờ chuyên trách. Không bao gồm G07, G07e, X-06–X-08 hay C-02.

#### G06 · Phạm vi và các điểm đề nghị duyệt

Có 30 quy tắc mức L, 29 mức R và 6 mức T. Trang “Kết quả kiểm tra” có cột góp ý ở cuối danh sách quy tắc. Ngưỡng khác mặc định ghi “đã chỉnh, khác mặc định”. Phần cài đặt trên giao diện thuộc G12.

- Tra trong tệp đang kiểm trước, sau đó tra các tệp đang dùng từ mới đến cũ theo thứ tự nạp. Kết quả ghi tệp nguồn và lý do từng phép bị bỏ qua. C-01 đối chiếu hai tệp cùng kỳ là phép kiểm riêng.
- Chưa làm B1-04 (số ước tính từ G05a) và C-02 (sau ghép). C-03 đã có trong Đối chiếu nguồn theo tỉnh chẩn đoán, dùng ngày 15 đến hết ngày 14. B4-07 tạm bỏ.
- Cần phân biệt các quyết định nghiệp vụ trong kế hoạch với phạm vi 65 mã đã có. B4-06b kiểm cả năm theo QĐ-T88, tách khỏi B4-06 theo quý.

| Mã | Cách áp dụng trong 0.2 để chủ dự án duyệt |
|---|---|
| B2-08 | Tối thiểu 20 lượt xét nghiệm theo QĐ-T55, thay cho 100 ở bản 0.1 |
| B4-10 | Ở tuyến TW có đủ 34 tỉnh mới hoặc 63 tỉnh cũ, chênh lệch tuyệt đối chia số lớn hơn giữa tổng chuyển đến và tổng chuyển đi. Báo khi vượt 10% và số lớn hơn ≥ 30 |
| K-03 | Chỉ xét giảm khi số quý trước ≥ 30 |
| B4-08 | Xét riêng mốc 6 tháng (CA chia BT) và lần hằng năm (CO chia CH), mỗi mốc một phát hiện, mỗi mốc cần từ 20 kết quả, theo QĐ-T91. Trước đó cộng hai mốc theo QĐ-T33 |
| B8-03 | Cận trên của tổng là 110% × (số đang điều trị kỳ trước + số mới), áp dụng khi tổng làm mẫu số ≥ 20. Cận dưới kiểm cả tổng và các nhóm |

### Đợt 2: số liệu cũ

| Commit | Việc | Điều kiện hoàn thành |
|---|---|---|
| G08a | Viết bộ đọc `.xls` cho mẫu phần mềm cũ giai đoạn 2015–2023 sau khi duyệt CH-T6 | Đối chiếu kết quả với bản lưu lại dạng `.xlsx` trên tệp giả |
| G08 | Đọc BaoCaoBieuQuy theo tỉnh cũ; quy đổi 63 tỉnh cũ sang 34 tỉnh mới (dùng bảng địa giới `Head.Engine/Geo`) | Đọc đúng tệp mẫu. Tổng 34 tỉnh mới = tổng 63 tỉnh cũ |
| G09 | Đọc TongHopQuy (Biểu số 04): ánh xạ chỉ tiêu cũ sang khóa mới, chỉ tiêu nào không có thì ghi "không có ở mẫu cũ" | Đọc qua G08a và đối chiếu từng chỉ tiêu có trong mẫu cũ |

### Đợt 3: giao diện

**Cập nhật G10a.** Sau khi chọn đủ tuyến và địa bàn, có thể vào ngay hoặc nạp nhiều nguồn. Mọi tuyến có thẻ Thông tư 05. Tuyến xã có [màn riêng](G10b.md) đã nghiệm thu. [Bảng điều kiện và kiểm thử](G10a.md).

| Commit | Việc | Điều kiện hoàn thành |
|---|---|---|
| G10a | **Đã nghiệm thu**. Chọn tuyến, nguồn tùy chọn, điều hướng theo nguồn đang có và lối tới các tệp xuất sẵn có. | [Bảng thử và ảnh](G10a.md) |
| G10 | **Đã duyệt 23/12/2026, sửa thêm khi viết màn hình** ([ảnh](G05_G07_BAO_CAO.md#mockup-g10)). Mockup màn TT05 theo tuyến, 4 tab: Tổng quan, Theo chủ đề, So sánh địa bàn (Tỉnh: theo cơ sở; Viện: theo tỉnh, mở chi tiết đến cơ sở; TW: 34 tỉnh, 4 Viện), Kiểm tra số liệu | Chủ dự án duyệt |
| G11 | **Đã nghiệm thu** ([báo cáo](G11_BAO_CAO.md)). Dựng tab Tổng quan, Theo chủ đề, So sánh địa bàn | Kiểm thử giao diện. Đổi bộ lọc dưới 300 ms |
| G12a | **Đã nghiệm thu**. [Giải thích quy tắc, nhóm hiển thị và Excel góp ý](G12a.md). Mặc định hiện đủ 73 mã. Tắt mã theo hồ sơ, vẫn tính đầy đủ. | Thử giao diện và đối chiếu góp ý. Chưa chỉnh ngưỡng. |
| G12 | Dựng tab Kiểm tra: lọc theo mức, biểu, đơn vị, kỳ; xem ô gốc; xuất Excel tô màu; màn ghép cơ sở. Thêm Cài đặt ngưỡng theo QĐ-T55: [4c](4C/README.md), đã nghiệm thu | Kiểm thử giao diện |

### Đợt 4: báo cáo và phát hành

| Commit | Việc | Điều kiện hoàn thành |
|---|---|---|
| G13 | **[3B](3B/README.md) đã nghiệm thu.** Tệp Excel mẫu để nhập chỉ tiêu năm còn thiếu. Nạp, lưu theo năm và tỉnh, giữ nguồn ước tính từ G05a | Kiểm thử nạp tệp đúng, tệp sai mẫu |
| G14 | **3A đã nghiệm thu** tại `1fffb75`. Đã thêm đường, cột kết hợp đường (trục phụ cho tỷ lệ) và tròn vào `Nd30Word` | Mở được trong Word, sửa được số trong biểu đồ |
| G14a | **3A đã nghiệm thu** tại `1fffb75`. Biểu đồ LTA (CS-08) có đường mục tiêu 90% và nhãn "BN mới bắt đầu ARV được điều trị LTA". Số LTA cả năm là tổng 4 quý (QĐ-T58). Biểu đồ lao ở BN ARV theo QĐ-T57 | Trục tỷ lệ từ 0%. Dùng số kiểu Việt (ví dụ 12.131 và 88,8%). Ghi rõ thời gian khi năm chưa đủ 12 tháng (ví dụ "9 tháng/2026"). Ghi rõ tên tỷ lệ và cách tính dưới biểu đồ |
| G15 | **[Bản Word 3A](3A/README.md) đã nghiệm thu tại `1fffb75`, kèm tài liệu `e508849`; hai mockup đã duyệt. [3B](3B/README.md) đã nghiệm thu và gộp vào dev (`63afa64`).** Nút “Xuất báo cáo”, chọn Word. Khi thiếu HIV INFO, chỉ liệt kê phần thật sự để trống, gồm Phần I. 95 thứ nhất cần HIV INFO và số người nhiễm ước tính. 95 thứ hai cần HIV INFO. 95 thứ ba dùng TT05 và thuộc nhóm có số khi đủ dữ liệu. Không thay số biết tình trạng bằng HMED hay TT05. Báo cáo Word tuyến Tỉnh theo mẫu, Phần II (mục 3–8) và Phần III, có câu nhận xét tự động (QĐ-T09) | Chủ dự án duyệt bản xuất trên dữ liệu giả |
| G16 | **[Bản nộp 4a](4A/README.md) đã nghiệm thu và gộp vào dev (`d54ea09`).** Mockup rồi dựng báo cáo Word tuyến Viện và TW: bảng tỉnh × chỉ số, xếp hạng, danh sách cần rà soát theo quyền đã xác nhận ở HL-01 | Chủ dự án duyệt mockup trước khi dựng |
| G17 | **[Bản nộp 4b](4B/README.md) đã nghiệm thu và gộp vào dev (`60b6e86`).** Excel số liệu và PowerPoint cho cả 3 tuyến | Mở được trong Office |
| G18 | **Bản dùng thử, chờ nghiệm thu.** Hướng dẫn sử dụng, README, phiên bản 2.1.0, ghi chú phát hành | CI xanh trên Windows, macOS, Ubuntu. Làm xong [danh sách trước phát hành](#4a-trước-phát-hành) |

Đã nghiệm thu Word tuyến xã (`66315eb`) và cách ghi quý cuối, ô Tổng (`681d2e0`).

### 4a. Trước phát hành

Thử tay trên bản HEAD cài ở Windows. Dùng dữ liệu giả cho mọi việc, trừ việc đối chiếu nguồn TT05 với HMED và HIV INFO thật của một tỉnh. CI không thay được các bước này.

| Việc | Đạt khi | Trạng thái |
|---|---|---|
| Nhập tay số ước tính (QĐ-T63) | Lưu xong, độ bao phủ đổi ngay và ghi "Số ước tính nhập tay", ngày nhập, nguồn. Xóa xong, HEAD dùng lại số trong tệp hoặc để trống | Chưa thử |
| Đóng rồi mở lại HEAD | Số nhập tay, ngày nhập và nguồn còn nguyên | Chưa thử |
| Mở cả hai báo cáo tỉnh trong Microsoft Word trên Windows | Bố cục đúng, bấm “Sửa dữ liệu” và đổi được số trong sổ Excel nhúng của từng loại biểu đồ cột, đường, cột kết hợp đường với trục phụ và tròn. Số trên biểu đồ cập nhật sau khi sửa | Đã thử một phần tại `1fffb75`: trục hiện đủ, số kiểu Việt, "Sửa dữ liệu" mở được ở biểu đồ cột, tròn và kết hợp |
| **Bắt buộc:** trong Microsoft Word, mở "Sửa dữ liệu" ở biểu đồ đường, rồi đổi một số ở biểu đồ đường và một số ở biểu đồ kết hợp | Sổ Excel nhúng của biểu đồ đường mở được. Hình của cả hai biểu đồ đổi theo số mới | Chưa thử |
| Xuất Word từ HEAD trên Windows, rồi mở tám tệp mẫu 3B bằng Microsoft Word | Tệp mở được, không báo sửa lỗi. Nhãn tỷ lệ trên biểu đồ khớp bảng (23/80 là 28,8%) | Chưa thử |
| Mở chín tệp mẫu 4a bằng Microsoft Word, bấm "Sửa dữ liệu" ở biểu đồ cột ngang và biểu đồ đường | Tệp mở được, không báo sửa lỗi. Vạch mục tiêu và nhãn nằm đúng chỗ | Chưa thử |
| Tải tệp Excel chỉ tiêu và số ước tính, điền bằng Microsoft Excel, nạp lại | HEAD đọc đúng số, báo đúng ô sai, hỏi khi trùng số đã lưu | Chưa thử |
| "Chép ảnh" biểu đồ rồi dán vào Word | Ảnh rõ, đủ tiêu đề, chú giải và ghi chú nhập tay | Chưa thử |
| Máy chỉ có tệp TT05, không có HIV INFO | Vào được HEAD, nạp được tệp quý và báo cáo năm, mở được đủ 4 tab. Các mục cần HIV INFO ghi rõ lý do chưa có số | Chưa thử |
| Cài 2.1.0 đè lên bản 2.0.3 đang có dữ liệu | Mở được HEAD 2.1.0, dữ liệu và cài đặt cũ còn nguyên | Chưa thử |
| Đối chiếu nguồn TT05 với HMED và HIV INFO thật của một tỉnh | Chủ dự án tự đối chiếu được cả hai nguồn trên máy của mình, không đưa dữ liệu hay số thật vào repo | Chưa thử |

### 4b. Việc của đợt hoàn tất 2.1.0

| Việc | Lý do | Trạng thái |
|---|---|---|
| Màn Chỉ tiêu và số ước tính: thêm câu "Số không giữ sẽ bị thay." cạnh nút "Giữ số này" | Bấm nút là ghi đè, số kia chỉ còn trong bản sao lưu ([NANG_CAP.md](NANG_CAP.md)) | Đã làm ở [4C](4C/README.md) |

## 5. Rủi ro

| Mã | Rủi ro | Mức | Cách giảm |
|---|---|---|---|
| R1 | Lẫn số lũy tích với số cộng các quý | Cao | G05 thử riêng từng loại theo Phần III đã chốt |
| R2 | Phần mềm TT05 đổi mẫu tiêu đề hoặc thêm cột | Trung bình | Nhận cột theo đường dẫn tiêu đề; cột lạ thì báo, không đoán |
| R3 | Danh sách cơ sở thay đổi theo quý, tên cũ và tên mới lẫn lộn sau sáp nhập | Trung bình | G02 gợi ý ghép, người dùng xác nhận; tổng tỉnh luôn lấy từ dòng tỉnh khi có |
| R4 | Đọc `.xls` (TongHopQuy) trái với QĐ-09 | Trung bình | Đề xuất ở CH-T6 |
| R5 | Biểu đồ Word mới đã mở bằng LibreOffice, chưa thử sửa dữ liệu trong Microsoft Word | Trung bình | G14 tách riêng, thử mở trong Word trước khi dùng cho báo cáo |
| R6 | Thiếu số liệu thật để nghiệm thu vì số liệu thật không được đưa vào repo | Trung bình | Chạy so tại máy chủ dự án, chỉ in số lượng và mã quy tắc, không in số liệu |
| R7 | Nhầm quyền xem chi tiết với quyền sửa số liệu | Cao | Thử xem chi tiết tỉnh ở Viện và kiểm tra mọi tuyến đều không được sửa số liệu (HL-01, HL-02) |

## 6. Câu hỏi còn mở cho chủ dự án

| Mã | Câu hỏi | Đề xuất | Cần trước |
|---|---|---|---|
| CH-T6 | Số tệp `.xls` cũ nhiều hơn dự kiến. Có duyệt ngoại lệ cho QĐ-09 không? | Viết bộ đọc `.xls` cho các mẫu 2015–2023 ở đợt 2, tránh phải chuyển từng tệp | G08a |
| CH-T7 | Hai tệp có cùng đơn vị và cùng kỳ (ví dụ nạp lại sau khi tỉnh sửa) | Dùng tệp nạp sau, hiện thông báo kèm danh sách đơn vị-kỳ bị thay | G03 |
| CH-T8 | Tuyến Tỉnh có cần nạp tệp TW để so với tỉnh khác không? | Không. Tuyến Tỉnh chỉ xem tỉnh mình; so sánh vùng và toàn quốc ở tuyến Viện, TW | G10 |

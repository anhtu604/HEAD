# G06c · Rà soát kiểm tra TT05 0.2

Nhánh `dev/head-2.1.0`, mốc trước sửa `1979678`. G06 đang sửa sau nghiệm thu. [Tra cứu 62 mã](QUY_TAC_TT05_02.md) · [Phiếu hỏi số 03](HOI_LAI_CHUYEN_TRACH_03.md) · [Ảnh sáng](anh/G06c_sang.png) · [Ảnh tối](anh/G06c_toi.png).

## Kiểm chứng từng lỗi

Commit `a19244e` đặt ca thử trước khi sửa. Trên mã cũ, 16 trường hợp .NET của `Tt05BridgeTests.RegressionG06c` và ca web B6 đều thất bại. Trong bảng, ký hiệu A hoặc B ở cột phép thử chỉ đúng tham số của phép thử đó. Hai commit `585ad95` và `e426aff` bổ sung đối chứng JS.

| Mã | Commit sửa | Phép thử và kết quả mong đợi | Trạng thái |
|---|---|---|---|
| A1 | 9d07cdc, 7cbb6c5 | A1 so quý trong bốn tệp, đổi nguồn khi nạp bản sửa, khớp tổng quan và Excel. LockInvalidatesPendingChecksAndExport thử thiếu quý giữa. | Đạt |
| A2 | 9d07cdc, 7cbb6c5, 07e566d | A2 báo thiếu đúng quý. EmptyAfterPreviousQuarterIsDifferentFromZero phân biệt trống, toàn 0 và S-07. | Đạt |
| A3 | 9d07cdc | A3 kiểm hai địa chỉ trên một dòng cho từng mã B1-02, B2-07. | Đạt |
| A4 | efefedf, e426aff | A4 và MergingDoesNotDropDifferentRowsOrMixProvinces đổi thứ tự, thiếu dòng, trùng ở biểu cuối. | Đạt |
| A5 | efefedf, 9d07cdc, e426aff | A5 và cùng phép thử gộp. Hai tỉnh giữ hai giá trị, khóa trùng trong tỉnh không trả dòng đầu. | Đạt |
| A6 | efefedf, 9d07cdc | A6 thử quý II–III/2025. Đủ thành phần chạy một phép so tổng, thiếu thì ghi khác địa giới. | Đạt |
| A7 | 9d07cdc, e426aff | A7 và JS với annual.xlsx. Giữ S-02, B2-07 và B5-02 liên biểu, bỏ ngưỡng quý. | Đạt |
| A8 | efefedf, 9d07cdc | A8 và FindingsMatchManifest cho S-10. Tên số không làm phát sinh S-08. | Đạt |
| A9 | 9d07cdc | A9, NationalCheckUsesTierForImportOverviewFindingsAndExport và NationalCheckRecognizesFullFormerListButNotPartial kiểm một tỉnh, đủ 34, đủ 63 và thiếu một tỉnh cũ. | Đạt |
| A10 | 9d07cdc, 7cbb6c5, 07e566d | A10 không có dòng chung. CrossCheckUsesParsedQuarterAndShowsBothSides kiểm hai nhãn cùng quý, số dòng và hai giá trị. | Đạt |
| B1 | 9d07cdc, 7cbb6c5, 07e566d | B1 kiểm số đầu kỳ. A1 kiểm tên nguồn. Ảnh minh họa tỷ lệ và ngưỡng. | Đạt |
| B2 | 9d07cdc, 585ad95 | B2 dùng multi.xlsx cho chiều ít hơn. FindingsMatchManifest dùng B6-05.xlsx cho chiều nhiều hơn. | Đạt, giữ T |
| B3 | 9d07cdc, e426aff | B3 và BirthsAgainstMothers thử 19 và 20 mẹ, đúng 10% và vượt ở cả hai chiều. | Đạt |
| B4 | 9d07cdc, 7cbb6c5, 07e566d | B4, TextUsesBothActiveLimits và Tt05.test.tsx so mã, mức, điều kiện và gợi ý với Markdown. | Đạt |
| B5 | 7cbb6c5 | B5 và WorkbookAppliesHighestLevelEvenOnBlankCells đọc định dạng từng ô trong XLSX, kể cả ô trống có nhiều mức. | Đạt |
| B6 | 07e566d | Tt05.test.tsx kiểm thông báo nghiệp vụ do bridge trả khi nạp. | Đạt |
| B7 | 7cbb6c5, 07e566d | B7 và work.test.ts kiểm trước 7 giờ Việt Nam, qua năm, tệp ngừng dùng và thiếu quý. | Đạt |

## Rà soát bổ sung và lựa chọn kỹ thuật

- Khi tên trùng ở một biểu khác, S-05 và S-07 có thể dựa trên dữ liệu mơ hồ. Ghi lý do trùng tên. Chỉ bỏ dòng sau ghép nếu cùng kỳ, tỉnh, tên sau ghép và giống cả dữ liệu lẫn danh sách biểu có dòng. Giữ cả hai dòng có số khác.
- B5-02 là phép L liên biểu cùng kỳ. Với khối ngoài quý, chỉ so khi hai biểu có nhãn giống nhau, khác rỗng và khóa duy nhất. Không suy kỳ từ vị trí dòng.
- Sau nghiệm thu, khối có tên chỉ tồn tại trước sáp nhập là cũ. Các khối khác là mới nếu đủ 34 tỉnh hoặc từ quý III/2025, còn lại là không rõ. Tỉnh không sáp nhập luôn so được. S-10 chặn S-04 ở khối đó và S-08 của tỉnh đứng trước. Khi đổi địa giới, cộng theo danh mục Geo, yêu cầu đủ tỉnh thành phần và đủ số trong cột. Không tự nối cơ sở qua tỉnh sáp nhập nhiều thành phần. G05b vẫn cần bảng tên cũ và mới.
- Khi tra kỳ trước, ưu tiên chính tệp đang kiểm rồi đến tệp đang dùng có mã nạp lớn nhất chứa khóa cần tìm. Dòng trùng không được thay bằng dòng đầu. Số lưu lúc nạp vẫn có để tương thích, nhưng tổng quan, kết quả và Excel tính lại. C-01 chỉ chạy khi chọn tệp thứ hai. Đếm C-01 theo dòng, các phép kiểm ô theo từng phép so, kể cả khi nhiều ô cùng một phát hiện.
- Số thứ tự dòng không dùng làm khóa. JS lập danh sách ứng viên riêng từ tệp giả và danh mục địa giới. 71 tệp trong manifest và 17 tệp bổ sung ở g06c. Có tệp nhiều lỗi, tệp đổi thứ tự và cặp tệp không chung dòng. Bộ giả dùng cùng hạt giống khi sinh lại.
- Cách cũ cắt ngày UTC của thời điểm nạp nên có thể hiển thị ngày hôm trước khi nạp trước 07 giờ Việt Nam. Dùng quý mới nhất của các tệp đang dùng, thiếu thì ghi “TT05 chưa rõ kỳ”.
- Excel dùng đỏ nhạt cho L, vàng cho R, xanh cho T theo thứ tự ưu tiên đó. Ảnh chụp giao diện web bằng Chromium với dữ liệu giả từ bridge mô phỏng. Kết quả xử lý tệp thật không được suy ra từ ảnh.
- Đọc tài liệu trên luồng nền và kiểm lại phiên trước khi trả kết quả. LockDuringTt05ReadDiscardsReply khóa rồi mở lại khi luồng nền đang đọc. LockInvalidatesPendingChecksAndExport kiểm cả lệnh xuất đã chuẩn bị trước khi khóa.
- NationalEightQuarters đo một lần trên Linux Release. Tệp TW 34 tỉnh × 8 quý, thêm năm tệp trong đó có quý IV/2024. B4-03 chạy 1.904 phép so, gồm quý đầu lấy số từ tệp khác. Bước chuẩn bị 0,4 ms, tổng 342 ms gồm đọc và tạo kết quả JSON. Không tính nạp ban đầu hay vẽ màn hình. Đây là phép đo trên máy thử, chưa đo độ trễ máy người dùng.
- Giữ nguyên mức và cách tính của năm nội dung trong phiếu 03 trong lúc chờ ý kiến. Chưa làm cộng dồn, đối chiếu nguồn, chỉnh ngưỡng trên giao diện hoặc đổi quy tắc chuyên môn theo các đề xuất.

## Đối chiếu 47 quyết định

| Quyết định | Mã thực hiện hoặc việc còn lại |
|---|---|
| QĐ-T14 | G03/G12 chỉ đọc, sửa tệp ngoài HEAD. G06a kiểm quyền đầy đủ. |
| QĐ-T15 | S-09, S-02. G06a còn phần hỏi người nạp nếu không nhận ra kỳ. |
| QĐ-T16 | G06c báo thiếu đúng quý. G05 xử lý thiếu khi cộng kỳ. |
| QĐ-T17 | B1-03 trong năm. G05 lấy quý IV cho năm. |
| QĐ-T18 | G05, B3 đang điều trị lấy cuối kỳ. |
| QĐ-T19 | G05, B3 bỏ trị cộng kỳ. |
| QĐ-T20 | G05, B5 chỉ số 3 lấy quý IV. |
| QĐ-T21 | G05, B8 ít nhất một lần lấy quý IV. |
| QĐ-T22 | G05, B2 cộng quý. |
| QĐ-T23 | G05, B4 xét nghiệm hằng năm cộng quý. |
| QĐ-T24 | G06a/G10 ẩn tiêu đề nhóm B4 khi hiển thị. |
| QĐ-T25 | B1-02 mức T. |
| QĐ-T26 | B2-07 mức L. |
| QĐ-T27 | B5-04 mức R. |
| QĐ-T28 | B4-10 mức T, G06c giới hạn đủ toàn quốc. Khu vực theo kỳ thuộc G05b. |
| QĐ-T29 | B4-03, G06c tra quý liền trước kể cả qua năm. |
| QĐ-T30 | B4-05 chỉ lấy bắt đầu lần đầu. |
| QĐ-T31 | B4-06 quý đã có. Dòng B4-06 năm sau G05. |
| QĐ-T32 | B4-07 tạm bỏ theo quyết định. |
| QĐ-T33 | B4-08 dùng cả hai mốc. CS-06 thuộc G07. |
| QĐ-T34 | G05a lấy ước tính năm, G07 tính CS-03 năm và tiếp cận B1. |
| QĐ-T35 | B4-02b đang kiểm từng nhóm. HL3-03 hỏi ngoại lệ bù trừ. |
| QĐ-T36 | CS-01 và CS-02 tạm bỏ. |
| QĐ-T37 | CS-04 và CS-05 tạm bỏ. |
| QĐ-T38 | G07 giữ phần còn lại của CS-09, tạm bỏ tỷ lệ PCR trong hai tháng trên PCR lần 1. |
| QĐ-T39 | G07 tính CS-08, G14a vẽ mục tiêu 90%. |
| QĐ-T40 | G06c bổ sung B7-04 mức R ở Bảng 6. |
| QĐ-T41 | Dòng B7-05 sau G06c, mục tiêu dưới 2%. |
| QĐ-T42 | C-03 thuộc G07b–G07d, thử hai mốc 15 và 14. |
| QĐ-T43 | G07 tỷ số điều trị lại trên bỏ trị. |
| QĐ-T44 | S-05 và G06c khóa theo tỉnh, cộng thành phần. G05b còn bảng đổi tên và khu vực từng giai đoạn. |
| QĐ-T45 | C-02 mức T, đợt đối chiếu sau X-01. |
| QĐ-T46 | B5-06 mức R, lưu ý người chẩn đoán từ kỳ trước. |
| QĐ-T47 | B5-07 mức T. |
| QĐ-T48 | B6-05 mức T cả hai chiều, HL3-04 hỏi nâng một chiều. |
| QĐ-T49 | Dòng B9-02 chờ dân số. |
| QĐ-T50 | B3-04 kiểm đẳng thức. |
| QĐ-T51 | B6-02 mức R, lưu ý khác kỳ hoặc nơi sinh. |
| QĐ-T52 | NV-18 không bổ sung quy tắc. |
| QĐ-T53 | B4-02 cân đối tổng, B4-02b theo nhóm. |
| QĐ-T54 | B7-01 mức R theo khối PCR. |
| QĐ-T55 | G06 có ngưỡng B4-08, B4-09, B3-06, B2-08, B8-04, K-01. B9-02 chờ dân số, G12 còn phần chỉnh và khôi phục. |
| QĐ-T56 | G06 so các cột tổng, giới và tuổi theo từng mã có phân nhóm. |
| QĐ-T57 | G07 lấy số nhỏ hơn theo tỉnh và quý trước khi cộng, G14a vẽ biểu đồ. |
| QĐ-T58 | G05 cộng bốn quý LTA, G07/G14a dùng kết quả. |
| QĐ-T59 | G05 lấy đầu quý đầu tiên của kỳ cộng cho B4. |
| QĐ-T60 | G05 cộng số dưới 1.000 bản sao/ml theo chỉ số mẹ. |

## Kiểm thử trước khi đẩy

- Build .NET Release thành công, 0 cảnh báo và 0 lỗi. Đạt 1.099/1.099 phép thử, không bỏ qua.
- Web đã chạy npm ci, typecheck, test và build. Ba ca C15, C16, D12 quá thời gian khi chạy song song với bộ .NET. Chạy riêng toàn bộ web đạt 218/218 trên 38 tệp, không đổi thời hạn. Vite còn lưu ý về kích thước gói và hai script khởi động độc lập.
- Đạt 15/15 probe theo thứ tự CI. Không thay mã hoặc kỳ vọng HMED, HIV INFO và Ghép nối. Bộ kiểm tra JS TT05 sinh lại và đối chiếu dữ liệu giả thành công.
- [Lịch sử CI chạy thủ công trên nhánh](https://github.com/anhtu604/HEAD/actions/workflows/ci.yml?query=branch%3Adev%2Fhead-2.1.0+event%3Aworkflow_dispatch). Bản bàn giao kèm đường dẫn trực tiếp đến lần chạy theo SHA.

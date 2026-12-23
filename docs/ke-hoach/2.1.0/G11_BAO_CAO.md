# Bước 1b và Bước 2 · Màn Thông tư 05

## Sau khi gộp dev/head-2.1.0 tại `bb9ed2c`

G11 đang chờ nghiệm thu. Màn Chọn tuyến không có thẻ báo cáo năm. Nạp báo cáo năm ở Nguồn dữ liệu rồi mở Thông tư 05, HEAD vẫn hiển thị tên và lý do của từng tệp trùng hoặc bị từ chối. Người dùng có thể đóng thông báo. Khóa phiên hoặc đổi tuyến sẽ xóa thông báo.

Đã chạy 279 kiểm thử giao diện, gồm 50 ca điều hướng và nguồn dữ liệu. Ca mới nạp ba tệp năm, kiểm tra cả hai thông báo sau khi chuyển màn và xác nhận chúng biến mất khi bấm Đóng.

Hai ảnh mới chụp trực tiếp giao diện web sau khi gộp bằng Chromium với dữ liệu giả. Cầu nối phát triển trả về một tệp nhận, một tệp trùng và một tệp sai cấu trúc để thử luồng thông báo.

- [Bước 1b · Kiểm tra báo cáo năm, 6/6 biểu và nhãn Nên xem lại](anh/G11_kiem_tra_nam.png)
- [Bước 2 · Thông báo trên Tổng quan sau khi rời Nguồn dữ liệu](anh/G11_nap_nam.png)

Các số đo và ảnh ở phần dưới thuộc lần kiểm tra trước khi gộp, dùng dữ liệu giả có hạt giống cố định.

## Chưa đạt, chưa thử được

- **Bản gộp và biểu từng tỉnh của HIV INFO ghi ngược nhau số ước tính PNBD và MSM.** Chủ dự án gửi tệp thật ngày 23/12/2026; tệp chỉ đọc ngoài repo. HEAD đang lấy theo tiêu đề của bản gộp. Chờ quyết định (câu hỏi 3) trước khi dùng CS-03 của hai nhóm này.
- Đã thử bộ đọc với tiêu đề thật: đủ 6 biểu, đúng cột. Kiểm thử `AnnualReportFindsEveryColumnUnderTheExportedHeaders` giữ tiêu đề và ô gộp, không có số và tên tỉnh.
- Chưa đọc tệp biểu mẫu mỗi tỉnh một sheet. Tệp này để trống năm báo cáo.
- Chưa thử trên Windows và macOS bằng tay. CI chỉ dựng và chạy kiểm thử tự động ở hai hệ này. Đã mở ứng dụng thật trên Linux.
- Chưa thử "Chép ảnh" vào Word: đã kiểm tệp PNG do giao diện gửi sang cầu nối, chưa dán.
- 95 thứ nhất ghi "Chưa có số", chờ số ước tính ở Bước 3.

## Bước 1b

| Việc | Kết quả |
|---|---|
| Báo cáo năm tra theo tỉnh hiện nay, mọi số | Tệp theo địa giới cũ thì cộng đủ các tỉnh cũ. Thiếu tỉnh nào hoặc ghi 0 ở số ước tính thì không tính và ghi "Chưa có số ước tính của x trong y tỉnh trước sáp nhập" |
| Tỉnh trùng tên cũ và mới | Xét địa giới của cả tệp. Tệp trước 2025 chỉ có dòng trùng tên mà không rõ địa giới thì không tính (câu hỏi 1) |
| Cột Tổng của Bảng 1, 2, 6 | HEAD tự cộng. Không dùng cột 15 của Bảng 2. Bảng 1 và 6 lệch thì báo ở Kiểm tra số liệu |
| Tệp "12 tháng năm 2024" | Từ chối, ghi "Tệp số liệu cả năm, HEAD tự cộng từ 4 quý" |

## Bước 2

| Việc | Kết quả |
|---|---|
| Bốn tab, bộ lọc năm, kỳ, địa bàn, cơ sở | Xong |
| Nạp báo cáo năm ở Nguồn dữ liệu | Xong, nhiều tệp |
| Mẫu số dưới 20 | Chỉ vẽ số lượng. Ở So sánh xếp nhóm riêng phía dưới |
| Trên 100% | Hiện đúng số, thanh dừng ở mép, kèm lý do. Chỉ tô đỏ khi tử số không thể lớn hơn mẫu số |
| Bảng xét nghiệm theo nhóm của Bảng 2 | Xong, chỉ số lượng |
| 95 thứ hai | Đếm người còn sống đến ngày 14 tháng cuối quý. Tệp HIV INFO cũ hơn không quá 3 tháng thì dùng ngày dữ liệu. Cũ hơn nữa thì "Chưa có số" |
| Chỉ có TT05 | Chạy đủ. 95 thứ hai ghi "Cần HIV INFO". CS-13 dùng dân số HEAD có sẵn và ghi năm |
| Tệp thiếu biểu | Báo biểu còn thiếu, không giả định đủ 9 biểu |
| Dấu "Cần sửa" | Mở tab Kiểm tra số liệu đúng tệp, biểu, quý, đơn vị |

**Làm khác yêu cầu:** mốc cuối quý của HIV INFO là ngày 14 tháng cuối quý, theo Điều 3 và cùng mốc với Đối chiếu nguồn, không phải ngày cuối tháng.

**Lỗi tìm thấy khi làm:** `Tt05Period` và `Tt05Span` in ra chữ thì gọi mãi không dừng, làm sập chương trình. Đã sửa và có kiểm thử. Người dùng chưa gặp vì mã chạy thường không in hai kiểu này.

## Đối chiếu và tốc độ

| Phép kiểm | Số đã so | Có giá trị | Lệch |
|---|---:|---:|---:|
| C# với JS, mọi chỉ số | 141.792 | 78.566 | 0 |
| Số của báo cáo năm | 12.384 | | 0 |
| Số trên màn hình với JS | 126.811 | 72.440 | 0 |

Đổi bộ lọc, 34 tỉnh × 8 quý: phần tính trung vị 19,1 ms, chậm nhất 226,4 ms (lần đầu). Từ lúc bấm đến lúc hiện số trong trình duyệt: 59–94 ms. Lần mở đầu tiên sau khi nạp tệp đo được 240–543 ms vì phải đọc tệp đã lưu. Máy đo: 4 nhân Intel Xeon 2,10 GHz, 15 GB RAM.

Lần CI đầu (`0d96cf3`) đỏ ở Ubuntu vì phép đo này: 90% số lần dưới 495 ms, khi máy CI chạy nhiều kiểm thử cùng lúc. Đã cho phần tính nhớ kết quả của các quý trùng nhau giữa các kỳ, và chạy phép đo tách khỏi các ca khác. Ngưỡng 300 ms giữ nguyên.

Trước khi gộp, 818 ca Head.Parity.Tests, 236 ca Head.App.Tests và 275 ca giao diện đều đạt.

## Lỗi cố ý

Bước 1b, 7/7 bị bắt: chỉ lấy dòng trùng tên; cộng một phần khi thiếu tỉnh cũ; ước tính 0 vẫn tính; dùng dòng trùng tên không rõ địa giới; thành phần trống coi là 0; cột Tổng Bảng 1 tìm sau nhóm; nhận tệp 12 tháng là một quý.

Bước 2, 15/16 bị bắt:

| Lỗi cài | Bị bắt |
|---|---|
| Mẫu số nhỏ vẫn xếp hạng | Có |
| Kỳ nhiều quý vẫn so quý trước | Có, sau khi thêm kiểm thử |
| Bỏ quy tắc 3 tháng của HIV INFO | Có |
| HIV INFO đếm đến cuối tháng | Có |
| Vẽ đường tỷ lệ dù mẫu số nhỏ | Có |
| Bỏ lý do trên 100% | Có |
| Tỉnh xem được tỉnh khác | Có |
| Trung ương mở được cơ sở | Có |
| Không tìm dấu "Cần sửa" | Có |
| Bỏ một lớp kiểm phiên khi lưu bộ nhớ đệm | **Không** |
| Thanh trên 100% vẽ tràn | Có |
| Trên 100% luôn tô đỏ | Có |
| Thiếu số vẽ thành thanh | Có |
| Nhóm mẫu số nhỏ không có tiêu đề | Có |
| Bấm "Cần sửa" không đặt bộ lọc | Có |
| Cột chật thì bỏ số | Có |

Lỗi không bị bắt: phiên được kiểm ở ba chỗ (khi đọc, sau khi đọc, khi lưu). Bỏ một chỗ thì hai chỗ kia vẫn chặn trong ca thử. Việc lưu bằng phiên đã khóa có `SessionCacheTests` giữ riêng.

## Ghép 12 nhóm của mẫu Word với CS-01

| Nhóm trong mẫu Word | Nhóm CS-01 | Lượt xét nghiệm / dương tính (khóa Bảng 2) |
|---|---|---|
| Người sử dụng ma túy | NSDMT | 2.3 / 2.6 |
| Người bán dâm | NBD | 2.15 / 2.18 |
| MSM | MSM | 2.27 / 2.30 |
| Người chuyển đổi giới tính | TG | 2.39 / 2.42 |
| Vợ, chồng, bạn tình, bạn chích của người nhiễm HIV | BTBC | 2.51 / 2.54 |
| Phụ nữ mang thai | PNMT | 2.63 / 2.66 |
| Bệnh nhân lao | LAO | 2.99 / 2.102 |
| Can phạm, phạm nhân | PHAMNHAN | 2.111 / 2.114 |
| Bệnh nhân mắc NTLTQĐTD | STI | 2.123 / 2.126 |
| Thanh niên khám tuyển NVQS | NVQS | 2.135 / 2.138 |
| Các đối tượng khác | KHAC | 2.147 / 2.150 |
| Trẻ em dưới 15 tuổi | TREEM | 2.159 / 2.162 |
| Dòng Tổng | all | 2.171 / 2.174 |

Đủ 12 nhóm, không nhóm nào phải để trống. Hai nhóm con của phụ nữ mang thai (thời kỳ mang thai; chuyển dạ, đẻ) đã nằm trong PNMT nên không thành dòng riêng.

## Ảnh

Giao diện bản dựng nối với cầu nối C# thật, chụp bằng Chromium. Riêng `G11_ung_dung_photino_linux.png` chụp cửa sổ ứng dụng HEAD trên Linux.

| Tình huống | 1100×700 | 1440×900 |
|---|---|---|
| Đủ số | [sáng](anh/G11_du_so_1100_sang.png) · [tối](anh/G11_du_so_1100_toi.png) | [sáng](anh/G11_du_so_1440_sang.png) · [tối](anh/G11_du_so_1440_toi.png) |
| Thiếu quý | [sáng](anh/G11_thieu_quy_1100_sang.png) · [tối](anh/G11_thieu_quy_1100_toi.png) | [sáng](anh/G11_thieu_quy_1440_sang.png) · [tối](anh/G11_thieu_quy_1440_toi.png) |
| Trên 100% | [sáng](anh/G11_tren_100_1100_sang.png) · [tối](anh/G11_tren_100_1100_toi.png) | [sáng](anh/G11_tren_100_1440_sang.png) · [tối](anh/G11_tren_100_1440_toi.png) |
| Chỉ có TT05 | [sáng](anh/G11_chi_co_tt05_1100_sang.png) · [tối](anh/G11_chi_co_tt05_1100_toi.png) | [sáng](anh/G11_chi_co_tt05_1440_sang.png) · [tối](anh/G11_chi_co_tt05_1440_toi.png) |
| Tỉnh sáp nhập | [sáng](anh/G11_tinh_sap_nhap_1100_sang.png) · [tối](anh/G11_tinh_sap_nhap_1100_toi.png) | [sáng](anh/G11_tinh_sap_nhap_1440_sang.png) · [tối](anh/G11_tinh_sap_nhap_1440_toi.png) |

Thêm: [So sánh 34 tỉnh](anh/G11_so_sanh_34_tinh.png) · [Bấm "Cần sửa"](anh/G11_can_sua_mo_dung_dong.png) · [Chủ đề ARV](anh/G11_chu_de_arv.png) · [Ứng dụng trên Linux](anh/G11_ung_dung_photino_linux.png)

## Câu hỏi

1. Báo cáo năm trước 2025 chỉ có một dòng trùng tên cũ và mới (ví dụ tệp chỉ có Phú Thọ) thì không biết số thuộc địa giới nào. Đang không tính và ghi rõ lý do. Đề xuất giữ.
2. Mốc 95 thứ hai là ngày 14 tháng cuối quý. Đề xuất giữ, để cùng mốc với Đối chiếu nguồn.
3. Số ước tính PNBD và MSM: bản gộp và biểu từng tỉnh đổi chỗ cho nhau ở cả 34 tỉnh. Đề xuất chủ dự án đối chiếu một tỉnh với số tỉnh đã nhập. Nếu biểu từng tỉnh đúng thì HEAD đổi lại hai cột ước tính khi đọc bản gộp và ghi chú trên màn hình.
4. Bảng 6 của bản gộp: cột Nam dưới 15 tuổi chép lại cột Tổng ở cả ba mức hưởng. Không ảnh hưởng số HEAD đang dùng, vì tổng lấy từ cột Tổng của hai nhóm tuổi. Đề xuất không hiển thị cột Nam này.
5. Có đọc tệp biểu mẫu mỗi tỉnh một sheet không? Đề xuất chưa làm, vì cùng số với bản gộp và tệp không ghi năm.

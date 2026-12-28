# HEAD 2.1.0 · Làm lại phần Kiểm tra số liệu Thông tư 05

Nhánh `feature/tt05-kiem-tra-so-lieu` từ đầu nhánh `dev/head-2.1.0`. Mockup đã duyệt: `docs/ke-hoach/2.1.0/kiem-tra-so-lieu-mockup/`. 54 ca thử của chuyên trách (dữ liệu giả): `tests/tt05-54-ca/` trên nhánh `claude/gifted-keller-nxv2nh`.

Bộ ca thử lấy từ trang kiểm tra cũ của chuyên trách. Trang đó chỉ để tham khảo. HEAD đã có bộ kiểm tra C# chạy ngoại tuyến. Không chép engine.js, không thay bộ quy tắc, không ép số lỗi bằng trang cũ. Quyết định trong KE_HOACH.md có hiệu lực cao hơn tài liệu của trang cũ.

## A. Sửa chỗ HEAD bỏ sót (làm ngay)
1. Ô lỗi Excel (#DIV/0!, #N/A...) và công thức chưa lưu kết quả đang bị coi là ô trống. Phải báo S-06 đúng ô, không dùng ô đó để tính. Chỗ gây ra: `XlsxReader.cs` trả null cho ô kiểu "e". Bộ đọc chung phải khớp HEAD 1.0, nên không đổi kết quả đọc của HIV INFO, HMED. Chỉ truyền thêm thông tin cho TT05.
2. Dòng đơn vị nằm trước nhãn quý đầu tiên đang bị bỏ không báo (`Tt05Parser.cs`, nhánh `rows is null`). Phải báo S-02, nêu biểu và ô cột B.
3. Nhận thêm nhãn "Quý 3/2026" và "Quý 3 năm 2026".
4. Số lưu dạng chữ: vẫn báo S-06, đổi lời thành "Số đang lưu dạng chữ".
5. B4-08 tách thành hai phép xét riêng theo quyết định của anh Tú ngày 28/12: mốc 6 tháng (CA chia BT) và hằng năm (CO chia CH). Mỗi mốc một phát hiện, tên riêng, mẫu số riêng, vẫn giữ mức 90% và mẫu số tối thiểu 20 cho từng mốc. Quyết định đã ghi ở QĐ-T91. CS-06 của mục tiêu 95 thứ ba vẫn cộng hai mốc vì đó là chỗ cần dùng số gộp, không đổi. Sửa lời giải thích quy tắc, QUY_TAC_TT05_02.md và oracle. Liệt kê chỗ Word, Excel, PowerPoint đổi theo.

## B. Trả đủ các ô của từng phát hiện (làm ngay)
Mỗi phát hiện có thêm danh sách phép so. Mỗi phép so gồm: câu điều kiện đúng bằng tiếng Việt, các ô hai vế (tên sheet trong tệp gốc, địa chỉ, kỳ, tên chỉ số, giá trị, tệp nguồn nếu khác tệp đang kiểm) và mức lệch.
- Áp dụng cho mọi quy tắc có phép so, gồm so quý trước, liên bảng, S-04, S-08, C-01, K-01 đến K-03, B4-06b, B7-05, B9-02 (dân số ghi nguồn, không có ô). Tỉnh sáp nhập thì nêu từng dòng tỉnh cũ.
- Địa chỉ ô phải đúng khi tệp lệch cột, tệp xã và khi ô thuộc tệp khác.
- Ngoài các đổi ở mục A, không đổi số phát hiện, mức, `Cells`, `Details` hiện có. Word, PowerPoint mẫu giống từng byte trên tệp không chạm mục A.
- Excel góp ý thêm cột "Các ô liên quan".
- Đo thời gian và dung lượng với tệp nhiều phát hiện. Nếu nặng thì chỉ tải chi tiết khi bấm vào dòng.

## C. Giao diện (anh Tú đã duyệt mockup bản gọn ngày 28/12/2026, làm ngay)
Người dùng có nhiều trình độ, nên ưu tiên ít chữ và dễ hiểu. Theo đúng mockup. Mockup chỉ quyết định bố cục và câu chữ; nút Thêm trên mockup chưa bấm được, làm theo mô tả dưới đây:
- Đầu trang chỉ có tên tệp, Đổi tệp, Xuất Excel, Thêm. Mục Thêm chứa: so với tệp khác, đối chiếu nguồn, phép kiểm chưa chạy được, giải thích quy tắc, tắt quy tắc. Bỏ khối "Chưa so được" khỏi màn chính.
- Ba nút Cần sửa, Nên xem lại, Chỉ để biết kèm số lượng, và một ô tìm kiếm (không phân biệt dấu). Mở sẵn Cần sửa; nếu bằng 0 thì mở nhóm có dòng kế tiếp.
- Danh sách gom theo đơn vị. Mỗi dòng: một câu ngắn, quý và bảng, hai số so nhau. Phát hiện có nhiều phép so thì ghi số chỗ lệch.
- Bấm vào dòng: hai số lớn đặt cạnh nhau kèm tên chỉ số và địa chỉ ô, một câu nói lệch bao nhiêu, bảng các ô thành phần nếu là phép cộng, rồi ba bước cách sửa. Nhóm Nên xem lại có thêm "Không cần sửa nếu".
- Không hiện mã quy tắc, công thức, thuật ngữ kỹ thuật trong danh sách và khung chi tiết. Mã chỉ có ở Excel và phần giải thích quy tắc.
- Viết tên ngắn dễ hiểu cho từng quy tắc trong tệp dữ liệu quy tắc, có kiểm thử bắt quy tắc thiếu tên ngắn hoặc thiếu cách sửa.
- Đơn vị có quá 10 dòng thì hiện 10 dòng đầu và nút Xem thêm.
Biểu thiếu hoặc sai tiêu đề vẫn báo ngay trên đầu.
Khung chi tiết dùng `useModalFocus`, đóng bằng Esc, trả tiêu điểm về dòng vừa bấm. Giữ: mở từ dấu "Cần sửa" cạnh một số, tắt quy tắc, bảng XA-01 và XA-02 của tuyến xã, báo cáo năm, đối chiếu nguồn. Thử 383 dòng trở lên, sáng, tối, cửa sổ hẹp.

## D. Mức cảnh báo
Giữ nguyên toàn bộ mức hiện tại. Không tự đổi theo trang cũ.

## E. Kiểm thử 54 ca
- Lấy `cases.json` và 54 tệp ở nhánh nêu trên vào nhánh làm việc, có thể đổi chỗ cho hợp cấu trúc `tests/`.
- Tệp gốc không có ô gộp nên HEAD từ chối cả 54. Kiểm thử tự thêm ô gộp theo `tt05-layout.json` và đổi tên đơn vị giả thành tên tỉnh. Không nới bộ đọc.
- So ô chính của từng phát hiện. Trước khi sửa, HEAD bắt đủ 48/54 ca. Sáu ca còn lại: 04, 53 (mục A sửa), 06 (số vượt 9.007.199.254.740.991, thêm vào S-06), 29 (sau mục A5 báo thêm đúng mốc 6 tháng; mốc hằng năm chỉ có 10 kết quả, dưới mức tối thiểu 20 nên không báo, khác có chủ đích theo QĐ-T55), 43, 45 (khác có chủ đích).
- Ghi khác biệt có chủ đích thành bảng trong kiểm thử, kèm lý do: 29 mẫu số tối thiểu 20; 43, 45 so theo cột E+F (QĐ-T48); 21 đến 26 mức Nên xem lại (QĐ-T35); 07, 47, 50 khác mức; 37 mức Nên xem lại; 05, 07, 14, 18, 19 HEAD báo thêm. Không sửa `cases.json` để cho đạt.
- Bộ kiểm tra JS trong `oracle/` tính độc lập các ô hai vế. Phép làm sai phải bị bắt: đổi địa chỉ vế phải, lấy nhầm quý, bỏ một ô trong tổng, coi ô lỗi là trống.

Xuất bản sao Excel tô đỏ: chưa làm, đề xuất cách giữ nguyên tệp gốc trong báo cáo nộp.
Không dữ liệu thật, không master, tag, Release. Nộp SHA, CI 4/4, ảnh màn bằng số giả và những gì chưa đạt. Dừng chờ nghiệm thu, chưa gộp dev.

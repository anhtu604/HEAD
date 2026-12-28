# Giữ lại bản cũ khi cập nhật (QĐ-T93)

Nền: đầu nhánh `claude/gifted-keller-nxv2nh` (mã của bản ứng viên `43ea60e`, thêm tài liệu này). Làm trước khi phát hành 2.1.0.

## Vấn đề

- `HeadDatabase.Backup` chỉ chạy khi lược đồ đổi. Từ 2.0.3 lên 2.1.0 lược đồ không đổi, nên không có bản sao lưu nào.
- `UpdateInstaller.Confirm` và `Cleanup` xóa `HEAD.previous` ngay khi bản mới mở được dữ liệu.
- Muốn quay về 2.0.3 thì phải có bản sao lưu ([NANG_CAP.md](NANG_CAP.md)). Người cập nhật trong ứng dụng hiện không có.

2.0.3 đã phát hành, không sửa được. Phần lưu phải do **2.1.0 làm ở lần mở đầu tiên**.

## Phần A: làm ngay

1. **Khi nào lưu.** Lần đầu một phiên bản HEAD mở thư mục dữ liệu mà lần trước phiên bản khác đã dùng. Áp dụng cho mọi cách cập nhật: trong ứng dụng, tệp `.headupdate`, `install.ps1`, thay tệp bằng tay. 2.0.3 không ghi phiên bản đã dùng: không có dấu thì coi là bản cũ chưa rõ số, lấy số từ `updates/state.json` nếu khớp. Dữ liệu mới tạo thì không lưu.
2. **Lưu gì.** Toàn bộ dữ liệu cần để bản cũ mở lại được: `head.db` (kèm `-wal`, `-shm` nếu có), `keystore.json` và các tệp cài đặt; đối chiếu danh sách với `build/quay-ve.ps1`. Kèm tệp chạy bản cũ nếu còn `HEAD.previous`. Dữ liệu vẫn ở dạng mã hóa, không giải mã khi chép.
3. **Lưu lúc nào.** Trước lần ghi đầu tiên của bản mới vào bất kỳ tệp nào ở mục 2.
4. **Lưu ở đâu.** Trong thư mục dữ liệu: `backup/ban-cu/<phiên bản>-<thời điểm UTC>/`. Có tệp ghi phiên bản, thời điểm, kích thước, SHA-256 từng tệp, và `HUONG_DAN.txt` nêu cách quay về bằng tay.
5. **Chép an toàn.** Chép vào thư mục tạm, kiểm SHA-256, rồi mới đổi tên thành thư mục chính thức. Ngắt giữa chừng thì lần sau làm lại, không nhận bản dở. Chỉ xóa `HEAD.previous` khi tệp chạy đã nằm trong bản lưu đạt.
6. **Giữ bao nhiêu.** Hai bản lưu mới nhất. Chỉ xóa bản thứ ba sau khi bản mới đã đạt, và chỉ xóa thư mục do chính chức năng này tạo.
7. **Không lưu được** (hết chỗ, không có quyền): không chặn người dùng làm việc. Báo rõ chưa có bản lưu và đường dẫn cần chép tay. Lần mở sau thử lại, nhưng ghi trong bản lưu rằng dữ liệu đã được bản mới mở.
8. **Xóa dữ liệu máy** phải xóa cả các bản lưu này, như `backup/` hiện nay.
9. Ghi nhật ký kỹ thuật: phiên bản, kích thước, đạt hay không. Không ghi tên người, đơn vị hay số liệu.
10. Giao diện chỉ thêm một câu vào thông báo "Đã cập nhật" sẵn có: đã giữ bản cũ ở đâu, hoặc chưa giữ được. Sửa hai dòng cuối của `PHAT_HANH_NOTES.txt` cho khớp.

### Bổ sung sau khi nhánh phụ đọc mã (28/12/2026)

Các điểm này thay phần tương ứng ở trên.

- **Mật khẩu.** Đổi mật khẩu chỉ gói lại khóa dữ liệu, không đổi khóa. `keystore.json` cũ trong bản lưu cùng mật khẩu cũ sẽ mở được cả `head.db` hiện tại. Vì vậy mỗi lần đổi mật khẩu, tạo, đổi hoặc bỏ mã khôi phục, HEAD thay `keystore.json` trong mọi bản lưu bằng bản mới, sau khi kiểm khóa dữ liệu mở được `head.db` của bản lưu đó. Cập nhật SHA-256 kèm theo. Không thay được thì báo rõ, và lần mở khóa sau làm lại. Không cần hỏi người dùng.
- **Thông báo.** Hiện cùng khung "Đã cập nhật" cho mọi cách cập nhật, gồm `install.ps1` và thay tệp bằng tay.
- **Quay về 2.0.3 rồi lên lại.** Khi đóng, ghi kích thước, giờ sửa của `head.db` và cờ "đang mở". Lần sau lệch mà cờ đã tắt thì lưu lại. Chép thư mục sang máy khác cũng làm lệch giờ sửa, nên khi xóa bớt luôn giữ bản lưu gần nhất do một phiên bản khác để lại, dù đã có hai bản mới hơn.
- **`HEAD.previous`.** Lúc khởi động chỉ chép. Khi chưa lưu đạt thì chặn cả ba chỗ xóa: `Confirm`, `Cleanup`, `Install`. Riêng `Install` không được kẹt mãi: báo rõ rồi cho cập nhật tiếp khi người dùng đồng ý.
- **Lúc lưu.** Ngay sau khi lấy `head.lock`, trước màn mở khóa. Chép kèm `-wal`. Đo thời gian; quá 2 giây thì phải có dòng cho biết đang lưu bản cũ.
- Không chép `backup/` vào bản lưu.

## Phần B: chưa làm

Nút "Quay về bản trước" trong Cài đặt. Cần mockup được duyệt.

## Kiểm thử bắt buộc

- Hồ sơ mẫu 2.0.3 có sẵn (dữ liệu giả): mở bằng 2.1.0, nhập thêm số, rồi khôi phục bản lưu. Mọi giá trị giống hệt trước khi cập nhật, và **mở được bằng mã 2.0.3** (`2bd15d6`).
- Còn tệp WAL chưa dồn; ngắt giữa lúc chép; hết chỗ; không có quyền ghi; mở lần hai không lưu lại; cập nhật ba lần còn đúng hai bản; thư mục lạ trong `backup/` không bị đụng.
- Đổi mật khẩu, đổi hoặc bỏ mã khôi phục sau khi cập nhật: mật khẩu và mã cũ không mở được bản lưu lẫn dữ liệu hiện tại; mật khẩu mới mở được bản lưu bằng cả 2.1.0 và 2.0.3. Thử cả khi bị ngắt giữa chừng.
- Xóa dữ liệu máy không để sót bản lưu.
- Đo thời gian mở lần đầu với CSDL giả lớn (khoảng 250.000 ca).
- Thử đột biến: bỏ bước kiểm SHA-256, chép sau khi ghi, xóa nhầm thư mục lạ đều phải bị bắt.

## Cách nộp

Nhánh `feature/luu-ban-cu` từ nền trên. CI 4/4 trên đúng commit. Không gộp `master`, không gắn tag, không phát hành, không dùng dữ liệu thật. Nêu rõ phần chưa kiểm được trên cửa sổ Windows thật.

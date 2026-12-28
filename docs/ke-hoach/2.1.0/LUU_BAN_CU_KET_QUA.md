# Giữ lại bản cũ khi cập nhật: kết quả phần A (QĐ-T93)

Theo [bản giao việc](LUU_BAN_CU_GIAO_VIEC.md), gồm mục bổ sung. Trạng thái: chờ nghiệm thu. Phần B (nút "Quay về bản trước") chưa làm. Mọi dữ liệu thử là dữ liệu giả. Không đổi lược đồ CSDL.

## Người dùng thấy gì

| Lúc | Hiện |
|---|---|
| Lần đầu mở bản mới, lưu quá 1 giây | [Đang lưu bản cũ…](anh/T93_01_dang_luu.png) |
| Lưu đạt | Thêm một câu vào khung "Đã cập nhật": [bản cũ được giữ ở đâu](anh/T93_03_da_giu.png), tự ẩn sau 15 giây |
| Chưa lưu được | Lý do và thư mục cần chép, ở [màn Mở khóa](anh/T93_02_mo_khoa_loi.png) và trong [khung thông báo](anh/T93_04_chua_giu.png), chờ người dùng đóng |
| Cập nhật tiếp khi tệp chạy cũ chưa lưu được | Hỏi, chọn "Vẫn cập nhật" thì làm tiếp |
| Đổi mật khẩu, mã khôi phục mà có bản lưu chưa đổi khóa theo | Nói rõ còn mấy bản |

## Cách làm

- `src/Head.Session/VersionArchive.cs`: chép, kiểm SHA-256, đổi tên, xóa bớt, đổi khóa. `SessionManager` từ chối mở CSDL nếu bước này chưa chạy.
- Bản lưu gồm `du-lieu/` (`head.db`, `-wal`, `-shm`, `-journal` nếu có, `keystore.json`), `HEAD-cu.exe` hoặc `HEAD-cu.app` nếu còn, `ban-luu.json`, `HUONG_DAN.txt`. Trong thư mục dữ liệu không có tệp cài đặt nào khác: cài đặt nằm trong `head.db`. `-journal` là phần thêm so với bản giao việc, cần khi HEAD bị tắt giữa lúc nạp tệp lớn.
- Nhật ký: một dòng ở đầu ra lỗi và một dòng `version.archived` trong nhật ký hoạt động. HEAD chưa có thư mục nhật ký kỹ thuật riêng.

## Kiểm thử bắt buộc

| Yêu cầu | Kết quả |
|---|---|
| Mở hồ sơ 2.0.3 bằng bản mới, nhập thêm, khôi phục bản lưu | Đạt. `head.db` giống từng byte, mọi số như cũ |
| Mở bản lưu bằng mã 2.0.3 (`2bd15d6`) | Đạt, 0 chỗ khác (`tools/upgrade/thu-nang-cap.sh`, bước 14 đến 17) |
| WAL chưa dồn | Đạt, số nằm trong WAL còn đủ |
| Ngắt giữa lúc chép | Đạt, ngắt ở hai chỗ |
| Hết chỗ | Đạt với số chỗ trống giả lập; chưa thử ổ đĩa đầy thật |
| Không có quyền ghi | Đạt trên Linux bằng tài khoản thường; trên Windows phép thử này bỏ qua |
| Mở lần hai không lưu lại | Đạt |
| Cập nhật ba lần còn đúng hai bản | Đạt |
| Thư mục lạ trong `backup/` không bị đụng | Đạt, gồm cả thư mục lạ nằm trong `ban-cu/` |
| Đổi mật khẩu, đổi và bỏ mã khôi phục | Đạt. Mật khẩu và mã cũ không mở được bản lưu lẫn dữ liệu hiện tại; mật khẩu mới mở được bằng cả hai phiên bản. Riêng mã khôi phục chỉ thử bằng mã hiện tại, chưa thử bằng 2.0.3 |
| Đổi khóa bị ngắt giữa chừng | Đạt, lần mở khóa sau làm nốt |
| Xóa dữ liệu máy | Đạt, thư mục dữ liệu trống |
| Thời gian với 250.000 ca giả | 3,1 đến 3,5 giây (CSDL 1.115 MB, tệp chạy 60 MB, máy ảo Linux 4 nhân). Mở lại cùng phiên bản: dưới 1 mili giây |
| Tắt HEAD giữa lúc nạp tệp lớn | Đạt, `head.db-journal` được chép kèm |
| Tên thư mục có `%41`, `#`, khoảng trắng, dấu tiếng Việt | Đạt, vẫn kiểm được khóa của bản lưu |
| Lệnh cài và lệnh quay về khi đã có `phien-ban.json`, `backup/ban-cu/` | Có trong `tools/ci/thu-cai-dat.ps1`, chạy ở CI Windows |
| Đột biến | 25 phép làm sai đều bị bắt, gồm bỏ kiểm SHA-256, chép sau khi ghi, đụng thư mục lạ |

`tools/ci/shell-smoke.sh` thêm lần mở thứ ba: HEAD thật, cửa sổ thật, phải để lại đúng một bản lưu. Chạy trong CI ở cả ba hệ điều hành.

## Khác bản giao việc

1. Lỗi còn hiện ở màn Mở khóa, không chỉ trong khung "Đã cập nhật". Lý do: sau khi mở khóa thì bản mới đã ghi vào dữ liệu, chép tay lúc đó đã muộn.
2. HEAD bị tắt đột ngột khi đang mở thì lần sau không so kích thước, giờ sửa. Nếu ngay sau đó mở bằng 2.0.3 rồi lại mở bằng bản mới thì không có bản lưu mới.

## Giới hạn cần biết

- Bản lưu nằm cùng ổ đĩa với dữ liệu: hỏng ổ thì mất cả hai. Mỗi bản to bằng `head.db`; tối đa ba bản khi bản của phiên bản khác được giữ thêm.
- Cập nhật từ 2.0.3 bằng `install.ps1` hoặc thay tệp tay thì không có tệp chạy cũ trong bản lưu; `HUONG_DAN.txt` nói phải tải lại.
- Bản lưu người dùng tự chép ra nơi khác, và bản sao của `cai-dat-thu.ps1`, không được đổi khóa theo. Mật khẩu cũ vẫn mở được các bản đó.

## Chưa kiểm được

- Trên cửa sổ Windows thật: màn "Đang lưu bản cũ…", hai thông báo, thời gian chép khi có phần mềm diệt virus.
- Cập nhật thật từ gói 2.0.3 đã phát hành lên 2.1.0 bằng nút trong ứng dụng.

## Sửa kèm

`tools/upgrade/thu-nang-cap.sh` báo sai từ trước vì danh sách chỗ được phép khác thiếu bốn trường của UX06. Đã ghi thêm, khớp với `UpgradeTests`.

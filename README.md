# HEAD — HIV Epidemic Analytics Dashboard

Dashboard giám sát HIV chạy trên máy tính Windows, không cần mạng. Bản TINH và bản VIEN dùng cùng mã ứng dụng và có cấu hình đóng gói riêng.

## Build và kiểm tra

Chạy từ thư mục gốc dự án với Node.js và các gói đã có sẵn.

| Lệnh | Kết quả |
| --- | --- |
| `npm run build` | Tạo hai bản HEAD trong `out/TINH` và `out/VIEN`. |
| `npm run verify` | Build với `--brand=original` vào `out-verify` và đối chiếu với bộ gốc v9.17.1. |
| `npm run offline-check` | Giải nén payload, rà URL và API mạng, rồi kiểm tra CSP và khóa ngoại tuyến của HEAD trong `out`. |
| `BUILD_TINH.bat` hoặc `BUILD_VIEN.bat` | Cài từ bộ nhớ đệm npm, build, kiểm chứng và đóng gói bản Windows portable x64 tương ứng. |

Nguồn thương hiệu là `branding.json`. Build dùng `assets/logo-inline.svg` cho đầu trang, `assets/icon-64.png` cho favicon và `assets/icon.png` cho cửa sổ. Khi thiếu ảnh, build báo tên file thiếu và dùng tên ứng dụng ở vị trí logo. Bản đóng gói yêu cầu `assets/icon.ico` và `icon.png` đã chép vào `out`.

Tên định danh gói (`package.json`) là `head`, `appId` và `AppUserModelId` thống nhất là `vn.vadp.head`. `productName` và thư mục `userData` lấy theo `branding.json` (mặc định `HEAD`, ứng với `%APPDATA%\HEAD` trên Windows; bản legacy nếu đóng gói dùng `%APPDATA%\HEAD - TINH` và `%APPDATA%\HEAD - VIEN`). Tên file phát hành là `HEAD_<version>.exe` (legacy: `HEAD_TINH_<version>.exe`, `HEAD_VIEN_<version>.exe`).

**Lưu ý khi nâng cấp (đổi `appId`):** Khi đổi `appId` sang `vn.vadp.head` (và `productName` thành `HEAD`), thư mục `userData` nằm ở đường dẫn mới và cấu hình cũ (`preferences.json`) không tự di chuyển. Người dùng sẽ cần **chọn lại tuyến công tác và địa bàn một lần** sau khi cài bản mới.

## File không có trên repo

`src/bien_ban_v29.html` không được đưa lên vì nhúng biên bản Word thật (tên cán bộ, số ca theo xã). Cần chép file này từ máy phát triển vào `src/` thì mới build được.

## Nhật ký khóa ngoại tuyến

Mỗi request bị HEAD chặn ghi một dòng trong `offline-audit.log` tại thư mục userData. Một dòng gồm thời gian UTC, scheme và host. Đường dẫn, tham số, fragment và thông tin xác thực trong URL bị loại bỏ.

Đặt `HIV_OFFLINE_AUDIT=1` trước khi mở ứng dụng để in tổng request bị chặn trong lần chạy khi ứng dụng thoát bình thường. Bộ đếm chỉ phản ánh những request đi tới bộ lọc session. Việc xác nhận lưu lượng nền của Chromium và toàn bộ tiến trình cần đo ở tầng hệ điều hành.

Windows vẫn quản lý thư mục đồng bộ, ổ đĩa mạng đã ánh xạ và hộp thoại mở/lưu file. Khi xử lý dữ liệu thật, dùng thư mục cục bộ ngoài vùng đồng bộ để nhập hoặc lưu báo cáo.

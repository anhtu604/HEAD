# Phát hành HEAD 2.0

Quy trình của người phát hành: sinh khóa ký (một lần), dựng, ký và đưa bản phát hành lên nguồn. Thiết kế ở
`docs/HEAD2_THIET_KE.md` mục 15.1 (QĐ-10). Các lệnh chạy trong PowerShell, từ thư mục gốc của repo.

## 1. Việc làm một lần

### 1.1. Sinh hai khóa ký

Khóa ký do người phát hành tự sinh trên máy của mình. Khóa riêng không bao giờ đưa lên repo, CI hay thư điện tử.

```powershell
dotnet run --project tools/Head.Release -c Release -- keygen --role primary --out D:\HEAD-keys\head-primary.key
dotnet run --project tools/Head.Release -c Release -- keygen --role backup --out E:\HEAD-keys\head-backup.key
```

- Mỗi lệnh hỏi mật khẩu hai lần (ít nhất 12 ký tự, không hiện chữ). Khóa riêng được mã hóa bằng mật khẩu này (Argon2id
  256 MiB, XChaCha20-Poly1305); quên mật khẩu là mất khóa.
- Cất khóa chính và khóa dự phòng ở hai nơi khác nhau (ví dụ hai USB), mỗi nơi có bản sao. Ghi mật khẩu vào nơi cất mật
  khẩu của đơn vị, tách khỏi tệp khóa.
- Lệnh không ghi đè tệp khóa đã có.

### 1.2. Nhúng khóa công khai vào ứng dụng

```powershell
dotnet run --project tools/Head.Release -c Release -- trust --primary D:\HEAD-keys\head-primary.key --backup E:\HEAD-keys\head-backup.key
```

Lệnh ghi hai khóa công khai vào `src/Head.Update/keys.json` (không cần mật khẩu). Commit tệp này. Từ bản dựng sau, ứng dụng
chỉ nhận bản phát hành ký bằng một trong hai khóa. Các bản đã cài trước khi có khóa không tự cập nhật được: cài bản đầu tiên
mang khóa bằng tay.

### 1.3. Tạo nguồn phát hành

Tạo repo GitHub công khai `anhtu604/HEAD-releases`, chỉ chứa bản phát hành (không chứa mã). Địa chỉ đã khai báo ở
`src/Head.Update/sources.json`:

- tệp mô tả: `https://github.com/anhtu604/HEAD-releases/releases/latest/download/release.json` (và `.sig`);
- gói: `https://github.com/anhtu604/HEAD-releases/releases/download/v<phiên bản>/<tên gói>`.

Thêm máy chủ của đơn vị làm bản sao về sau: thêm một mục vào `sources.json` (chỉ HTTPS), ứng dụng thử lần lượt từng nguồn.

## 2. Mỗi lần phát hành

### 2.1. Dựng

1. Đặt phiên bản mới ở `<Version>` trong `Directory.Build.props` (SemVer, ví dụ `2.0.1`). Ứng dụng chỉ nhận bản mới hơn bản
   đang chạy.
2. Commit thay đổi phiên bản trên `master`, gắn tag cho mã nguồn rồi đẩy lên (tag này ở repo `anhtu604/HEAD`, khác tag bản
   phát hành ở `anhtu604/HEAD-releases`). Dựng từ đúng commit có tag, cây làm việc không có thay đổi chưa commit.

   ```powershell
   git tag v2.0.1
   git push origin master v2.0.1
   ```

3. Dựng các gói vào `dist/`:

   ```powershell
   .\build\publish.ps1
   ```

   Bản macOS và Ubuntu cũng có thể lấy từ workflow "Bản chạy một tệp" (`.github/workflows/publish.yml`), chép vào `dist/`
   cùng tên tệp.

### 2.2. Ghi chú phát hành

Viết tệp văn bản, mỗi dòng một thay đổi, tiếng Việt, câu ngắn (người dùng đọc trong thẻ Cập nhật). Ví dụ `dist/notes.txt`:

```text
- Thêm màn Thông tư 05
- Sửa lỗi xuất báo cáo NĐ30 khi kỳ báo cáo là quý
```

### 2.3. Ký

```powershell
dotnet run --project tools/Head.Release -c Release -- pack --dist dist --key D:\HEAD-keys\head-primary.key --notes dist\notes.txt
```

- Hỏi mật khẩu khóa. Từ chối khóa không có trong `keys.json` của repo.
- Ra thư mục `dist/release/<phiên bản>/`: `release.json`, `release.json.sig`, các gói và tệp cập nhật ngoại tuyến
  `HEAD_<phiên bản>_<os>_<arch>.headupdate` cho từng hệ điều hành; cuối cùng tự kiểm tra lại toàn bộ.
- Thiếu gói của hệ điều hành nào thì bỏ qua hệ điều hành đó (máy chạy hệ điều hành ấy không thấy bản mới).
- `--minimum <phiên bản>`: bản cũ hơn mức này thấy cảnh báo "nên cập nhật trước khi lập báo cáo" (không chặn dùng). Dùng
  khi bản mới sửa lỗi làm sai số liệu.

Kiểm tra lại một thư mục phát hành bất kỳ lúc nào:

```powershell
dotnet run --project tools/Head.Release -c Release -- verify --release dist\release\2.0.1
```

### 2.4. Đưa lên nguồn

Tạo bản phát hành có tag `v<phiên bản>` trong `anhtu604/HEAD-releases`, đính kèm mọi tệp của `dist/release/<phiên bản>/`.
Với GitHub CLI:

```powershell
gh release create v2.0.1 --repo anhtu604/HEAD-releases --title "HEAD 2.0.1" --notes-file dist\notes.txt dist\release\2.0.1\*
```

- Không đánh dấu "pre-release": địa chỉ `releases/latest` của GitHub bỏ qua bản pre-release, ứng dụng sẽ không thấy.
- Không sửa hay thay tệp sau khi đã đăng: tệp lệch mã băm thì ứng dụng từ chối. Cần sửa thì phát hành số phiên bản mới.

### 2.5. Máy không có mạng

Gửi tệp `HEAD_<phiên bản>_<os>_<arch>.headupdate` đúng hệ điều hành (USB, thư điện tử). Người dùng mở Cài đặt › Cập nhật ›
"Cập nhật từ tệp…". Tệp được kiểm tra chữ ký như khi tải qua mạng.

## 3. Khi mất hoặc lộ khóa

- **Mất hoặc lộ khóa chính:** sinh cặp khóa mới, chạy `trust` với khóa chính mới và khóa dự phòng hiện có, dựng bản mới rồi
  ký bản đó bằng **khóa dự phòng** (`pack --key <khóa dự phòng>`). Các máy cập nhật lên bản này sẽ tin khóa mới. Sau đó sinh
  khóa dự phòng mới theo cách tương tự.
- **Mất cả hai khóa:** các bản đã cài không nhận cập nhật nữa; sinh khóa mới, phát hành, và gửi bản mới để cài bằng tay.

## 4. Lỗi người dùng có thể gặp

| Thông báo | Nguyên nhân | Cách xử lý |
|---|---|---|
| Không kết nối được nguồn cập nhật | Máy không có mạng, nguồn chưa có bản phát hành, hoặc bị chặn | Gửi tệp `.headupdate` |
| Chữ ký không hợp lệ | Tệp không do HEAD phát hành, bị sửa, hoặc ký bằng khóa chưa nhúng | Kiểm tra lại tệp bằng `verify` |
| Tệp là bản …, không mới hơn bản đang dùng | Gửi nhầm bản cũ | Gửi bản mới hơn |
| Tệp dành cho …; máy này chạy … | Sai hệ điều hành | Gửi đúng tệp theo tên được nêu |
| Không ghi được vào thư mục chứa HEAD | HEAD nằm trong thư mục không có quyền ghi (Program Files, Applications của máy dùng chung) | Chép HEAD ra thư mục của người dùng, hoặc thay tệp chạy bằng tay |
| Chưa cập nhật được (sau khi khởi động lại) | Bản mới không chuyển được dữ liệu; dữ liệu đã được khôi phục, máy chạy lại bản cũ | Báo lỗi cho người phát triển, kèm phiên bản cũ và mới |

## 5. Thử cập nhật với khóa thử

Để thử trên máy phát triển mà không đụng khóa thật: sinh khóa thử ở thư mục tạm (`keygen`, `--password-env <biến>` để
không phải gõ), `trust --keys <thư mục tạm>\keys.json`, dựng hai phiên bản với khóa thử nhúng vào:

```powershell
dotnet publish src/Head.App/Head.App.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:Version=2.0.98 -p:HeadUpdateKeys=<thư mục tạm>\keys.json -o <thư mục tạm>\pub-2.0.98
```

rồi ký bản mới hơn bằng `pack --allow-untrusted` và chạy bản cũ với `--data-dir <thư mục tạm>\data`. Sau khi thử, dựng
lại bình thường (không có `-p:HeadUpdateKeys`) để bản dựng trong `bin/` không còn mang khóa thử.

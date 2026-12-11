# HEAD — HIV Epidemic Analytics Dashboard

Nhánh `develop` chứa HEAD 2.0 đang xây dựng: lõi nghiệp vụ C# (.NET 10), CSDL SQLite mã hóa, giao diện web chạy trong webview, phát hành cho Windows, macOS và Ubuntu. Thiết kế chi tiết: [docs/HEAD2_THIET_KE.md](docs/HEAD2_THIET_KE.md).

## Cấu trúc

| Thư mục | Nội dung |
| --- | --- |
| `legacy/` | HEAD 1.0 (Electron), giữ nguyên để làm chuẩn đối chiếu. Hướng dẫn build: [legacy/README.md](legacy/README.md) |
| `oracle/` | Script chạy HEAD 1.0 và xuất kết quả chuẩn dạng JSON |
| `src/` | Solution C# |
| `web/` | Giao diện React + TypeScript |
| `tests/` | Kiểm thử C# và so khớp với HEAD 1.0 |
| `excel-v2.4/` | Bộ công cụ Excel (Power Query, VBA), độc lập với ứng dụng |
| `docs/` | Tài liệu thiết kế HEAD 2.0 |

## Nhánh

- `master`: HEAD 1.0 đang phát hành (tag `v1.0.0-electron`). Sửa lỗi khẩn cho HEAD 1.0 làm trên `master` rồi merge sang `develop`.
- `develop`: HEAD 2.0. Merge vào `master` qua Pull Request khi HEAD 2.0 thay thế HEAD 1.0.

# Oracle HEAD 1.0

Chạy logic của HEAD 1.0 (`legacy/src/app.js`) trên Node và xuất JSON kết quả chuẩn. HEAD 2.0 so khớp với các tệp này
(thiết kế `docs/HEAD2_THIET_KE.md`, mục 16). Mã trong `legacy/` không bị sửa: `lib/legacy-app.cjs` cắt phần logic
trước đoạn gắn sự kiện giao diện, chạy trong `vm` và xuất các hàm cần dùng.

## Cách dùng

```
node oracle/make-synth-hivinfo.cjs [--rows 2000] [--seed 20261211]
node oracle/run.cjs oracle/out/data/hivinfo-synth-2000-20261211.xlsx --export-date 2026-12-01
```

- `make-synth-hivinfo.cjs` sinh tệp HIV INFO giả (`.xlsx` và `.csv` UTF-16LE) vào `oracle/out/data/`. Họ tên, số giấy
  tờ đều hư cấu; tên tỉnh, xã lấy từ danh mục hành chính trong `legacy/src/data/maprows.json`. Tệp có cài sẵn các
  trường hợp biên: trùng theo CCCD, CMND, Ngày XNKĐ; ca phụ; ngày dạng chuỗi, ô Date, số serial, năm 2 chữ số; ngày
  không tồn tại; trùng CCCD khác người. Cùng seed cho cùng tệp.
- `run.cjs` ghi `oracle/out/<tên tệp>.oracle.json`. `--export-date` cố định ngày xuất tệp (HEAD 1.0 lấy ngày sửa
  tệp), `--keep-secondary` giữ ca phụ như cờ ẩn của bộ kiểm thử e2e.
- Múi giờ luôn là `Asia/Ho_Chi_Minh`; script dừng nếu Node không nhận múi giờ này.
- `oracle/out/` không được đưa vào git. Không đặt dữ liệu thật trong repo.

## Nội dung JSON (định dạng 1)

| Mục | Nguồn trong HEAD 1.0 |
|---|---|
| `colMap` | Nhận diện cột (`Ti`) |
| `steps.secondary` | Loại ca phụ trước gộp trùng (`Bi`, `isSecondaryCaseValue`) |
| `steps.dateFormatWarnings` | Cảnh báo định dạng ngày (`inspectDateColumns`) |
| `steps.dedup` | Gộp trùng 3 bước (`wi`), nhóm nghi trùng HTNSG (`zzComputeSuspectHtnsg`) |
| `steps.records.raw`, `.deduped` | Bản ghi chuẩn hóa (`Ne`) trên dữ liệu thô và đã lọc trùng; cờ logic (`Ri`) trên dữ liệu thô |
| `steps.cccd` | Trùng CCCD khác người (`Oi`, `zzBuildCccdConflictMap`) |
| `steps.cutoff` | Ngày chốt mặc định |

Quy ước: ngày ghi `{"$date": "yyyy-mm-ddTHH:MM:SS.mmm"}` theo giờ địa phương; `Map` thành `{"$map": [[khóa, giá trị]…]}`;
`Set` thành `{"$set": […]}`. Thứ tự phần tử giữ nguyên như HEAD 1.0.

## Phạm vi hiện tại (P0)

Các bước dữ liệu của hàm `Bi()` đến ngày chốt. Các phần còn lại của mục 16.1 (KPI, 19 bảng, biểu đồ, bản đồ, cảnh
báo, PHCR, ghép nối, HMED, A6, TT05, HTML nhúng) và ma trận tuyến × bộ lọc × kỳ báo cáo được thêm ở P1–P4, cùng lúc
với phần Engine tương ứng.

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

## Hàm cơ bản (`probes.cjs`)

```
node oracle/probes.cjs
```

Chạy từng hàm cơ bản của HEAD 1.0 trên khoảng 24.600 chuỗi đầu vào và ghi `oracle/out/primitives.oracle.json` (khoảng
450.000 cặp đầu vào, kết quả). Đầu vào gồm: trường hợp biên viết tay (khoảng trắng Unicode, BOM, ký tự rộng 0, dạng
tách dấu, chữ İ, Σ cuối từ, chữ số toàn khổ), từ khóa phân loại ở nhiều cách viết, lưới ngày (ngày 0–32 × tháng 0–13 ×
năm 2 và 4 chữ số × ba dấu phân cách × giờ), số serial Excel, toàn bộ tên trong danh mục tỉnh, xã và giá trị ô của bộ
dữ liệu giả. `tests/Head.Parity.Tests` đọc tệp này (hoặc thư mục trong biến `HEAD_ORACLE_DIR`) và báo mọi cặp lệch.

| Mục JSON | Hàm HEAD 1.0 | Hàm HEAD 2.0 |
|---|---|---|
| `clean`, `provinceKey`, `alnumKey`, `toneLast`, `communeKeys`, `headerKey`, `stripProvincePrefix`, `findColumn` | `H`, `G`, `at`, `ne`, `ee`, `xe`, `Rt`, `P` | `TextNormalizer` |
| `riskGroup`, `riskRaw`, `isMsm`, `routeGroup`, `isAlive`, `isDead`, `isOnArt`, `ageGroupNew`, `ageGroupAlive` | `Jn`, `Ce`, `$i`, `$e`, `wt`, `ke`, `ie`, `Ci`, `be` | `HivClassifier` |
| `parseDate`, `parseDate1904`, `parseSerial`, `parseSerial1904`, `dateIssue`, `isSecondary` | `parseViDate`, `detectDateFormatIssue`, `isSecondaryCaseValue` | `ViDateParser` |
| `communeLookup`, `communeAmbiguousKeys`, `communeByCode` | `Dt`, `Te` | `CommuneLookup` |

## Đọc tệp (`import-probes.cjs`)

```
node oracle/import-probes.cjs
```

Chạy SheetJS 0.18.5 bản vendor (`legacy/src/vendor/xlsx.js`) với đúng tùy chọn của hàm `ki` trong `app.js` và ghi
`oracle/out/import.oracle.json` cùng các tệp mẫu trong `oracle/out/import/`. `ImportParityTests` so khớp:

| Mục JSON | Nội dung | Hàm HEAD 2.0 |
|---|---|---|
| `jsNumber` | `Number#toString`, `toFixed`, `toPrecision`, `toExponential` | `JsNumber` |
| `ssf` | `XLSX.SSF.format` trên các mã định dạng dựng sẵn và khoảng 150 định dạng tùy chỉnh, hệ 1900 và 1904 | `Ssf` |
| `dates` | `Date.parse` của V8 (dạng ISO và dạng cũ), `fuzzydate`, `fuzzynum` của SheetJS trên khoảng 27.000 chuỗi | `JsDateParser`, `CsvReader` |
| `files` | Tệp xlsx tự dựng (`lib/xlsx-cases.cjs`: kiểu ô, định dạng số, ngày, `<dimension>`, công thức, siêu liên kết, tệp thiếu phần, tiền tố namespace…) và tệp HIV-INFO giả do SheetJS ghi | `SpreadsheetImport` |
| `csv` | Tệp CSV: dấu phân cách, dấu nháy, số, ngày, BOM, UTF-16, byte UTF-8 lỗi, tệp HIV-INFO giả UTF-16LE | `SpreadsheetImport` |

Mỗi tệp được đọc bằng một bản SheetJS mới (bảng định dạng SSF là trạng thái toàn cục), như Worker của HEAD 1.0. Mục
có trường `lech` là nội dung HEAD 2.0 cố ý báo lỗi thay vì đọc như HEAD 1.0 (thiết kế, Phụ lục B.1).

## Nạp dữ liệu (`pipeline-probes.cjs`)

```
node oracle/pipeline-probes.cjs
```

Chạy các bước đầu của hàm `Bi` (đến trước `Ne`) và ghi `oracle/out/pipeline.oracle.json` cùng các tệp HIV-INFO giả
trong `oracle/out/pipeline/`. `IntakeParityTests` so khớp:

| Mục JSON | Nội dung | Hàm HEAD 2.0 |
|---|---|---|
| `columns` | `Ti` trên khoảng 850 bộ tiêu đề: mọi tên cột HEAD 1.0 chấp nhận (lấy từ mã `Ti`) và biến thể hoa thường, bỏ dấu, dạng tách dấu, khoảng trắng, dấu nháy | `ColumnMap.Detect` |
| `dedup` | 800 bảng nhỏ ngẫu nhiên có nhiều dòng trùng (biến thể dấu, khoảng trắng, ô null, ô thiếu khóa, ngày trước 1970, ngày lỗi), 40% có quyết định gỡ trùng; số CCCD có khoảng trắng Unicode: `wi`, `inspectDateColumns`, `isSecondaryCaseValue`, `findSuspectHtnsg`, `Oi`, `zzBuildCccdConflictMap` | `Deduplicator`, `DateColumnCheck`, `SuspectHtnsg`, `CccdConflicts` |
| `records` | 60 bảng ngẫu nhiên (khoảng 2.800 dòng, kèm trạng thái trùng lặp giả lập và tổng hợp chất lượng `Re` với 7 ngữ cảnh) phủ mọi cột mà `Ne` đọc: tên và mã tỉnh, xã (cả mã chỉ sang xã khác), ngày, năm sinh dạng số lạ, đối tượng, đường lây, dân tộc, cơ sở, trạng thái điều trị, nguyên nhân tử vong (mã số, ghép nhiều phần), sàng lọc nhiễm mới, AIDS, hiện trạng cư trú, số giấy tờ; mỗi bản ghi kèm 15 cờ `Ri` (ngày xuất dữ liệu cố định 01/12/2026 15:30, năm hiện tại ghi ở `currentYear`) | `RecordNormalizer`, `LogicFlags` |
| `tables` | Bảng rỗng, thiếu cột Tỉnh, thiếu cột Xã, chỉ có mã xã, toàn ca phụ, dòng đầu thiếu khóa | `CaseIntake.Prepare` |
| `files` | Tệp HIV-INFO giả 2.000 và 300 dòng, bản xlsx và CSV UTF-16LE, có và không giữ ca phụ; gồm cả bản ghi `Ne` trên dữ liệu thô (kèm 15 cờ) và đã gộp trùng; ngày chốt mặc định; tổng hợp chất lượng `Re` với 7 ngữ cảnh ngày chốt và kỳ báo cáo | `SpreadsheetImport`, `CaseIntake.Prepare` |

Ngày trong bản ghi được so theo ngày lịch: HEAD 1.0 giữ đối tượng `Date` lúc 0 giờ địa phương, HEAD 2.0 giữ `DateOnly`.

## Gỡ gộp trùng (`dedup-decision-probes.cjs`)

```
node oracle/dedup-decision-probes.cjs
```

Ghi `oracle/out/dedup-decisions.oracle.json`. Bảng lấy từ bộ sinh bảng gộp trùng của `pipeline-probes.cjs` (cùng seed); trên
mỗi bảng có nhóm gộp, chọn gỡ ngẫu nhiên một số dòng hoặc cả nhóm. `DedupDecisionParityTests` so khớp:

| Mục JSON | Hàm HEAD 1.0 | Hàm HEAD 2.0 |
|---|---|---|
| `masks` | `maskName`, `maskIdNumber`, `maskPatientCode`, `formatPatientCode` | `DedupMask` |
| `cases[].pairs`, `exclusions` | `buildPairsForRemoval`, `mergeExclusions` | `DedupDecisions.PairsForRemoval`, `Merge` |
| `cases[].audit`, `unmerged`, `maskedKeys` | `wi` với cặp loại trừ, số đã gỡ của `recomputeFromDedup`, `formatGroupKey` | `DedupResolution.Resolve`, `DedupMask.GroupKey` |
| `cases[].serialized`, `text`, `imported`, `bad` | `serializeDecisions`, `JSON.stringify(…, null, 2)`, `resolveImportedDecisions` | `DedupDecisionFile` |

`imported.audit` (gộp lại sau khi nạp tệp) còn dùng để kiểm tra cách HEAD 2.0 áp lại quyết định đã lưu theo cặp Mã bệnh
nhân.

## Bộ lọc và kỳ báo cáo (`filter-probes.cjs`)

```
node oracle/filter-probes.cjs
```

Ghi `oracle/out/filters.oracle.json` và tệp HIV-INFO giả (xlsx) trong `oracle/out/filters/`. Các phép thử ở mục `filters`
của `IntakeParityTests` so khớp:

| Mục JSON | Nội dung | Hàm HEAD 2.0 |
|---|---|---|
| `collation` | Khoảng 110 chuỗi (dấu tiếng Việt, hoa thường, Đ/D, số trong chuỗi, khoảng trắng, dấu câu, dạng tách dấu): thứ tự sắp xếp và dấu của `rt` cho mọi cặp | `ViCollation` |
| `matcher` | 4.000 ca `periodMatcher`: kỳ vắt năm, so sánh cùng kỳ và cả năm, ngày đúng ngày chốt và ngày kế tiếp, không có ngày chốt | `ReportPeriods.Matcher` |
| `files`, `tables` | Tệp giả 2.000 và 300 dòng (có ca phụ đã loại) và 20 bảng ngẫu nhiên của `pipeline-probes`: lựa chọn của bộ lọc chung (khu vực, xã theo tỉnh và khu vực đang chọn) và nâng cao, năm của dữ liệu, kỳ mặc định, rồi 40 lượt lọc ngẫu nhiên mỗi bộ (bộ lọc, kỳ, ngày chốt) với nhãn kỳ và các tập `At`, `dn`, `Le`, `secInScope`, `Ae`, `Sa` | `FilterOptions`, `ReportPeriods`, `CaseFilter`, `FilteredRecords` |

Danh sách lựa chọn được dựng lại theo đúng biểu thức của `_i` và `In` (hai hàm gắn với điều khiển giao diện), dùng hàm
so sánh, thứ tự nhóm tuổi, thứ tự đối tượng của HEAD 1.0; bộ lọc nâng cao gọi thẳng hàm của HEAD 1.0. Chưa gồm phạm vi
tuyến và hai bộ lọc HMED.

## Tổng hợp dịch tễ và KPI (`epi-probes.cjs`)

```
node oracle/epi-probes.cjs
```

Ghi `oracle/out/epi.oracle.json` và tệp HIV-INFO giả (xlsx) trong `oracle/out/epi/`. Tệp giả 2.000 và 300 dòng (14 lượt
mỗi tệp) và 20 bảng ngẫu nhiên chia thành dữ liệu thô, đã gộp trùng, ca phụ (8 lượt mỗi bảng); lượt đầu là ngày chốt và
kỳ mặc định, lượt 2 và 3 là ngày chốt 31/12/2024 và 29/02/2024, các lượt sau lấy bộ lọc, kỳ, ngày chốt ngẫu nhiên như
`filter-probes`, bản TỈNH và bản VIỆN xen kẽ. Bảng ngẫu nhiên được bổ sung (bộ ngẫu nhiên riêng) cột kết quả sinh phẩm
nhanh, giới "Female", trạng thái ARV ngừng/mất dấu, hồ sơ có ngày kết thúc ARV đúng ngày chốt, mã dân tộc dạng số, đối
tượng "Nghi ngờ", nơi lấy máu của nhóm lao/nghi AIDS đồng ý XNNM qua nhiều năm, cột họ tên và bảng không có cột giới. Mỗi lượt gọi thẳng `mn()` của HEAD 1.0 rồi ghi:

| Mục JSON | Nội dung | Hàm HEAD 2.0 |
|---|---|---|
| `A` | `Kn` trên dữ liệu phân tích, ghép số gộp trùng, số hồ sơ thô, ca phụ (thứ tự khóa như đối tượng JS) | `EpiAggregator`, `AnalysisSummary` |
| `kpi`, `notes` | `kn`, `reportKpiNotes` | `Kpi` |
| `bench` | `Kn` trên dữ liệu so sánh (`Le`) | `EpiAggregator` |
| `monthly`, `same` | `Kn` theo tháng và theo tháng đến cùng ngày (`exportSameDay`) như trang HTML nhúng | `EpiAggregator` |
| `numbers` | Định dạng số `w` (vi-VN) | `Kpi.Number` |
| `population` | `zzPopVal` (dân số theo tập tỉnh đang xem; một phần ba số lượt có số nhập tay `popOverride`, kể cả số 0) | `Population` |
| `tier`, `variant`, `tierKey`, `meta`, `compare`, `scope`, `benchScope` | Tuyến của lượt (từ lượt 4: tỉnh, xã, Viện, trung ương hoặc không chọn; tên/mã tỉnh, xã lấy từ dữ liệu hoặc danh sách phân công Viện, có biến thể và địa bàn không có), bản dựng theo tuyến, `getTierKey`, `getTierMeta`, `getCompareInfo`, hồ sơ trong phạm vi `isInTierScope` và `isInTierBenchScope` | `TierScope` |
| `kvpnInputs`, `kvpnAuto`, `kvpn`, `kvpnAfter` | Ô nhập số tham chiếu khu vực, cả nước và ngày tự điền trước đó (ngẫu nhiên, có giá trị không phải số); khối `En().kvpn`; ô nhập và ngày tự điền sau `syncAutoRefDate` | `Kvpn` |
| `instituteRows` | `buildInstituteComparisonRows` ở tuyến trung ương (bảng 12b) | `InstituteComparison` |
| `map` | Bản đồ theo xã (phần tính số của `St`, chép nguyên các bước): `epi` trên dữ liệu phân tích với 11 chỉ số `Qi`, `quality` trên dữ liệu thô lọc theo ngày tính còn sống với 4 chỉ số chất lượng `[tỷ lệ, mẫu số, tử số]`; cả hai có khóa tập tỉnh, số hồ sơ không ghép được, tháng đánh giá, xã trong bộ lọc địa bàn, khóa xã của hồ sơ trong từng xã. Mỗi lượt thứ ba (từ lượt 4) thêm bộ lọc khu vực, xã hoặc cả hai | `CommuneMap` |
| `lists` | Danh sách hồ sơ của các mục chất lượng (`zzQItems`): theo từng mục, nhóm, nhãn, có gộp trùng hay không, số hồ sơ, mã băm SHA-256 của danh sách số dòng nối bằng dấu phẩy, và danh sách số dòng khi không quá 40 | `QualityAggregator.ListItems`, `Select` |
| `phcrState`, `issues`, `phcr` | Tab Vấn đề (`sa`): tham số PHCR của lượt (từ lượt 3, bộ ngẫu nhiên riêng: k, SD, tháng T, ngưỡng tháng theo tỉnh); mỗi cảnh báo có mã, mức, nhóm, trọng số, lời mô tả, số hồ sơ liên quan, mã băm SHA-256 số dòng (kèm số dòng khi không quá 40), kiểm tra (`Gt`), khoanh vùng (`Vn`); `phcr` là `evaluatePhcrAll` của lượt: tháng T, cửa sổ, nền, từng xã (số đếm, TB, SD, ngưỡng, mức, tiêu chí, số hồ sơ của X và tháng T), xã cảnh báo, tóm tắt theo tỉnh | `IssueFinder`, `Phcr` |
| `qualityTables` | Bảng xuất Excel của từng mục chất lượng (`zzBuildQualityTable(item, rows, true)`): nhóm, nhãn, số hồ sơ, tên trang (`zzSheetName`, khi mục có hồ sơ), mã băm SHA-256 của bảng (tiêu đề, ô chữ/số/ngày, ô tô đỏ, có cột lỗi logic, có cột Mã BN); bảng đầy đủ khi không quá 10 dòng, hoặc mọi mục ở lượt đầu của tệp, bảng không quá 400 dòng | `QualityAggregator.Table`, `SheetName` |
| `reports` | 19 bảng của tab Báo cáo: `ci(A, En(bench, A))` và `pi(Q, pn(), Rn(raw))`; các lượt xen kẽ chế độ giữ ca phụ (`secKeep`) và số hồ sơ đã gỡ khỏi gộp trùng (`unmerged`) | `ReportTables` |
| `charts` | Biểu đồ của `chartExcelExport` (`excel`: số liệu đã chuẩn hóa của từng biểu đồ) và slide biểu đồ của `ua()` (`slides`: tiêu đề, cảnh báo, số liệu) | `EpiCharts` |
| `embed` | Mỗi lượt thứ tư: trang HTML nhúng với một trong năm biến thể (tiêu đề mặc định, trống, họ tên của một hồ sơ, ký tự đặc biệt, số CCCD của một hồ sơ; bốn phần bật/tắt theo biến thể): `opt`, `title`, số liệu `fa()` (`data`) và kết quả `ya(data, title)` (`blocked`). Biến thể lấy theo bộ đếm riêng, không dùng bộ ngẫu nhiên của lượt | `EmbedData` |

Ngoài các lượt, tệp có `embedRuntime` (`pa`: mã chạy, `ma`: kiểu của trang nhúng, nguyên văn; HEAD 2.0 lưu ở `src/Head.Export/Embed/`) và `geo`: địa giới đã chiếu của từng tập tỉnh gặp trong các lượt (khóa là mã tỉnh nối bằng dấu phẩy;
`Be`, `Xe`, `ea`, `je`): tên, mã, khung bao, khu vực của từng xã, mã băm SHA-256 của mọi đường SVG đủ và rút gọn (nối
bằng dấu xuống dòng), đường đủ và rút gọn của từng xã khi tập chỉ có một tỉnh (để tệp không quá lớn). Mục `scales` là thang
màu đếm ca `ti` cho các giá trị lớn nhất cho sẵn: bước, số lớp, nhãn, mức màu của từng lớp, lớp của vài giá trị.

Mỗi tệp giả có thêm `files[i][0].reasons`: với mọi hồ sơ có cờ lỗi hoặc lý do trùng, số dòng, nội dung cần rà soát của
từng cờ (`logicErrorDetail`) và lý do trùng (`zzDupReasons`, có bảng gộp trùng, CCCD trùng khác người và nhóm nghi trùng
của lần nạp). Mỗi bảng ngẫu nhiên có `input.reasons` (chỉ nội dung cần rà soát), để đủ 15 loại cờ. So với HEAD 2.0 ở
`QualityAggregator.LogicDetail`, `DuplicateReasons` (`QualityListParityTests`).

Trước các lượt của mỗi bảng ngẫu nhiên, `zzDedupMaster` và `zzCccdConflict` được đặt lại rỗng (bảng ngẫu nhiên không có
bảng gộp trùng, CCCD trùng khác người): nếu không, lý do trùng trong `qualityTables` của bảng sẽ còn trạng thái của tệp giả
nạp trước đó.

Mỗi tệp và bảng có thêm phần tử thứ ba: các lượt riêng của tab Vấn đề (24 mỗi tệp, 8 mỗi bảng; bộ ngẫu nhiên riêng),
mỗi lượt có tuyến, ngưỡng ngẫu nhiên thay cho `thresholds` của tuyến (đủ các chế độ, có giá trị thiếu và loại bị bỏ;
`"registry"` là ngưỡng của `tiers.json`), tham số PHCR, `issues` và `phcr` như trên. Mục `phcrUnits` ở gốc: khóa tỉnh và
ngưỡng tháng gợi ý (`normalizeProvinceKey`, `getSuggestedMinMonthly`), ngưỡng tháng có số nhập đè (`getEffectiveMinMonthly`),
đọc tháng (`parseYearMonth`), tháng T mặc định (`defaultEvalMonth`), 400 bộ số của `evaluatePhcrCounts` kèm `formatPhcrMessage`.

Chưa gồm phần khóa bộ lọc tỉnh, xã theo tuyến (`applyTierScopeToControls`), thuộc giao diện bộ lọc.

## Ghi xlsx (`export-probes.cjs`)

```
node oracle/export-probes.cjs
```

Cần `oracle/out/epi.oracle.json` và các tệp giả trong `oracle/out/epi/` (chạy `epi-probes` trước). Ghi `oracle/out/export.oracle.json`: 171 sổ Excel do SheetJS
0.18.5 của HEAD 1.0 ghi ra (`XLSX.write`, `type: "array"`), mỗi sổ là danh sách phần của gói zip theo đúng thứ tự (đường
dẫn và nội dung). SheetJS được nạp lại cho từng sổ, vì bảng định dạng số của nó là biến toàn cục.

| Sổ | Nội dung |
|---|---|
| `report-0` … `report-27` | "Báo cáo 19 bảng" của 28 lượt trong `epi.oracle.json`: chép phần dựng sổ của `la()` (trang "Bo loc" rồi mỗi bảng `[[tiêu đề], [], tiêu đề cột, …dòng]`, tên trang `n()`, độ rộng cột 10–45). Tuyến, khối KVPN, kỳ báo cáo lấy từ lượt; nguồn, ngày tạo, bộ lọc đang áp dụng, ngày chốt và ngày tính còn sống (có cả ô trống) lấy từ danh sách giả trong tệp |
| `report-naming` | Tên trang trùng, có ký tự cấm, dài quá 31 ký tự, rỗng; KVPN hai cấp; số gỡ gộp trùng 1.234 |
| `quality-0` … `quality-131` | "Danh sách chất lượng dữ liệu" của mọi lượt có bảng đầy đủ cho mọi mục có hồ sơ: chép `zzQExport` (trang "Muc luc", mỗi mục một trang, độ rộng cột, bộ lọc tự động) rồi `patchQualityXlsxBytes` với JSZip 3.10.1 nằm đầu `legacy/src/vendor/pptxgen.js` (nạp bằng `vm`, như trong trình duyệt): ô tô đỏ, cố định cột và hàng. Bảng lấy từ `qualityTables`; nguồn, ngày, bộ lọc giả như `report-*` |
| `dedup-<tệp>-all`, `-province`, `-every7` | "Danh sách gộp trùng" (`exportDedupExcel`, chưa có quyết định gỡ trùng) của hai tệp giả trong `out/epi`, nạp lại như hàm `Bi`; phạm vi là mọi hồ sơ, hồ sơ của một tỉnh, một trong bảy hồ sơ |
| `sheet-text`, `sheet-numbers`, `sheet-dates`, `sheet-shape` | `aoa_to_sheet` với chữ có ký tự điều khiển, khoảng trắng đầu cuối, xuống dòng, ký tự cần thoát; số nguyên, thập phân, âm, rất lớn, rất nhỏ; ngày 1899, 1900, 1911, 1944, 1960, 1975 với nhiều định dạng; ô `null`, dòng rỗng, độ rộng cột |

Phần cần cho việc dựng sổ được mở thêm ở `lib/legacy-app.cjs`: `excel.excelDateCell`, `excel.aoaToSheetVi`,
`excel.fmtDateVi`, `qualityExport` (`zzBuildQualityTable`, `zzSheetName`, `patchQualityXlsxBytes`, `zzExcelColLetters`,
`isIdentifiedExportAllowed`), `dedupExport` (`HEADDedup`, `formatRawDateCell`). So với HEAD 2.0 ở `XlsxWriter`,
`ReportWorkbook`, `QualityWorkbook`, `DedupWorkbook` (`tests/Head.Parity.Tests/ExportParityTests.cs`):
mọi phần của mọi sổ giống từng byte.

Khác biệt đã biết, không chép: trong HEAD 1.0, bảng định dạng số toàn cục của SheetJS còn giữ các định dạng của tệp đã
nạp trước đó, nên `styles.xml` của sổ xuất có thể kèm định dạng thừa tùy tệp đã mở. HEAD 2.0 chỉ ghi định dạng số 56 (luôn
có ở SheetJS) và các định dạng sổ thật sự dùng.

## Nội dung JSON của `run.cjs` (định dạng 1)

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

## Phạm vi hiện tại (P1, lớp hàm cơ bản, đọc tệp và nạp dữ liệu)

Các bước dữ liệu của hàm `Bi()` đến ngày chốt. Các phần còn lại của mục 16.1 (KPI, 19 bảng, biểu đồ, bản đồ, cảnh
báo, PHCR, ghép nối, HMED, A6, TT05, HTML nhúng) và ma trận tuyến × bộ lọc × kỳ báo cáo được thêm ở P1–P4, cùng lúc
với phần Engine tương ứng.

## Biểu đồ ra Excel (`chart-probes.cjs`)

```
node oracle/chart-probes.cjs
```

Cần `oracle/out/epi.oracle.json` (chạy `epi-probes` trước). Ghi `oracle/out/chart.oracle.json`: 21 tệp HEAD_BieuDo do
`buildChartXlsx` của HEAD 1.0 ghi với SheetJS 0.18.5 và JSZip 3.10.1 bản vendor. Biểu đồ lấy từ trường `charts.excel` của
các lượt; trang bản đồ (ảnh PNG, bảng số theo xã), tên trang khó, ô đặc biệt là bộ dựng tay. JSZip nén lại và ghi giờ hiện
tại, nên mỗi tệp ghi danh sách phần theo thứ tự (kể cả mục thư mục) và nội dung từng phần đã giải nén. So với HEAD 2.0 ở
`ChartWorkbook` (`tests/Head.Parity.Tests/ChartWorkbookParityTests.cs`).

## Trình chiếu (`pptx-probes.cjs`)

```
node oracle/pptx-probes.cjs
```

Cần `oracle/out/epi.oracle.json` (chạy `epi-probes` trước). Ghi `oracle/out/pptx.oracle.json`: 16 tệp Trinh_chieu_HIV do phần
dựng slide của `ua()` và `writeChartPptx` của HEAD 1.0 ghi với PptxGenJS 4.0.1 bản vendor (kèm JSZip 3.10.1), đồng hồ đóng
băng (13/12/2026 10:20:30 giờ Việt Nam). Slide biểu đồ lấy từ trường `charts.slides` của các lượt; KPI, bộ lọc, ảnh bản đồ
cho sẵn. Mỗi tệp ghi danh sách phần và nội dung từng phần; sổ Excel nhúng của biểu đồ cũng giải nén thành từng phần. So với
HEAD 2.0 ở `SlideDeck`, `PptxChart` (`SlideDeckParityTests.cs`; màu điểm đánh dấu của biểu đồ đường được chuẩn hóa trước khi so).

## Báo cáo theo NĐ30 (`nd30-probes.cjs`)

```
node oracle/nd30-probes.cjs
```

Cần `oracle/out/epi.oracle.json` (chạy `epi-probes` trước). Ghi `oracle/out/nd30.oracle.json`: 139 tệp do ba mô-đun báo cáo
của HEAD 1.0 (`legacy/src/modules/report/nd30-core.js`, `report-xa/report-xa.js`, `report-tier/report-tier.js`) ghi ra, nạp
cùng SheetJS 0.18.5 bản vendor và hàm ngày `HEADDateVi` của `app.js`. Mỗi tệp là danh sách phần của gói zip theo thứ tự
(tệp Word, Excel của HEAD 1.0 không nén, không ghi giờ, nên tệp Excel ghi thêm mã băm của cả tệp); sổ Excel nhúng trong tệp
Word (số liệu biểu đồ, do SheetJS nén) ghi các phần sau khi giải nén. Từ ca thứ 24 chỉ ghi mã băm của từng phần.

| Ca | Số liệu |
|---|---|
| `xa-…`, `tier-…` | Trường `nd30` của các lượt trong `epi.oracle.json` (mọi lượt của hai tệp giả, lượt 3–4 của mỗi bảng ngẫu nhiên; bỏ lượt báo lỗi) |
| `xa-manual-…`, `tinh-manual-…`, `vien-manual-…`, `tw-manual-…` | Bộ số liệu dựng tay cho các nhánh lượt tổng hợp không đi qua: thể thức nhập tay, PHCR có cảnh báo, chuỗi 95-95-95 có số liệu, HMED đã ghép, Viện và trung ương có nhiều tỉnh, ô trống, ký tự đặc biệt |

Trường `nd30` của mỗi lượt trong `epi.oracle.json` (`{ xa, tier }`) là số liệu báo cáo do `collectXaReportPayload()` và
`collectTierReportPayload(null)` của `app.js` lập (bỏ `exportDateObj`; lượt không có ngày chốt ghi `{ error }`). So với
HEAD 2.0 ở `Nd30Payload` (`tests/Head.Parity.Tests/Nd30PayloadParityTests.cs`, trừ dòng bộ lọc của trang thông tin) và
`Nd30Xa`, `Nd30Tier` (`Nd30RenderParityTests.cs`: mọi phần giống từng byte).

## Phân tích HMED (`make-synth-hmed.cjs`, `hmed-probes.cjs`)

```
node oracle/hmed-probes.cjs [--seed 20261213]
```

`make-synth-hmed.cjs` sinh 11 tệp HMED giả vào `oracle/out/hmed/` (`hmed-probes` tự gọi). Năm tệp là bản xuất của bốn
tài khoản tỉnh cũ (Bình Dương, Hồ Chí Minh xuất hai lần, Long An, Đồng Nai), sáu tệp lỗi:
- **Bố cục tệp:**
  - tiêu đề hai tầng có ô gộp (2 Cấp, 3 Cấp có con "Tỉnh/TP", "Phường/Xã");
  - cột địa chỉ phẳng và tên cột thay thế;
  - dòng tiêu đề sau các dòng ghi chú; vùng dữ liệu bắt đầu ở cột B hoặc ô C5;
  - hệ ngày 1904;
  - thiếu sheet tùy chọn; sheet dự phòng lao riêng.
- **Giá trị ô:**
  - ngày dạng ô Date, số serial (kèm giờ), chuỗi dd/mm/yyyy, yyyy-mm-dd, chuỗi serial, ngày không tồn tại;
  - tải lượng virus nhiều cách ghi;
  - CCCD hợp lệ và sai cấu trúc, CMND, giá trị lạ;
  - nhóm đối tượng ghép.
- **Ca chuyển OPC:**
  - nối theo CCCD, CMND, BHYT, họ tên + năm sinh + giới + ngày XNKĐ; chuỗi ba cơ sở (có chuỗi mà cơ sở đầu thêm một
    đợt không ngày: HEAD 1.0 vẫn coi cơ sở đầu là "chuyển đi" vì `localeCompare` xếp ô trống trước chữ số);
  - ca bị từ chối theo từng lý do nghi trùng;
  - đợt mới chồng lên đợt cũ 10, 25, 30 ngày (nối được) và 31, 45 ngày (chồng lấn); chuỗi ba cơ sở chồng 10 và 40 ngày;
  - nhóm nghi trùng có hai lý do (mâu thuẫn thông tin và khớp mơ hồ theo địa chỉ), lý do chính không phải lý do đầu.
- **Đợt điều trị không có ngày** (chỉ có loại bệnh nhân), cả trong bản xuất lại: HEAD 1.0 xếp đợt bằng `localeCompare`,
  ô trống đứng trước ngày.
- **Trùng:**
  - trùng UUID giữa hai lần xuất và trong cùng sheet;
  - cùng cơ sở + mã bệnh án khác UUID.
- **Ngày chốt giữa các mốc của đợt** (Bình Dương, ngày chốt 31/12/2025):
  - lý do "Bỏ trị" ghi kèm ngày kết thúc sau ngày chốt, lần khám cuối quá hẹn >90 ngày: bỏ trị do quá hẹn;
  - hai đợt cũ cùng ngày bắt đầu và kết thúc (khác lý do) trước một đợt bắt đầu sau ngày chốt: hai đợt cùng hạng, HEAD 1.0
    lấy đợt đứng sau.

`hmed-probes.cjs` chạy `legacy/src/modules/linkage/engine.js` và phần không giao diện của `hmed/hmed.js` trong một ngữ cảnh
`vm`. Đồng hồ cố định 01/12/2026 15:30 giờ Việt Nam, vì HEAD 1.0 lấy năm hiện tại để kiểm tra năm sinh. Luồng chạy giống
HEAD 1.0:
1. Worker của tab Ghép nối đọc từng tệp bằng SheetJS 0.18.5 bản vendor (`XLSX.read`, `dense`), mỗi tệp một bản SheetJS mới.
2. `parseHmed` từng tệp.
3. `mergeHmed` theo thứ tự nạp. Ngày chốt mặc định là ngày khám mới nhất.
4. `classifyHmed` thêm trường `status`; tóm tắt bằng `analyzeHmed`.
5. Kết quả qua structured clone, nên mất thuộc tính không liệt kê `maxVisitDate`.
6. Tab Phân tích HMED gọi `prepareRecords` và `computeReport` (kèm nhận định) với 18 bộ lọc.

Kết quả ghi vào `oracle/out/hmed.oracle.json`:

| Mục JSON | Nội dung | Hàm HEAD 1.0 |
|---|---|---|
| `files` | Kết quả đọc từng tệp (bệnh nhân, `maxVisitDate`, `meta`) hoặc thông báo lỗi | `parseHmed` |
| `scenarios[].merged`, `summaryLine` | 9 kịch bản gộp (một tệp, xuất hai lần, bốn tỉnh, cả năm tệp, thứ tự nạp khác, không có tệp) | `mergeHmed`, `formatHmedSummary` |
| `scenarios[].runs[]` | Mỗi ngày chốt (mặc định và 1–3 ngày chốt khác): trạng thái từng bệnh nhân, `analyzeHmed`, bản ghi đã chuẩn bị (bỏ `raw`, ghi `idx`), báo cáo theo từng bộ lọc | `classifyHmed`, `analyzeHmed`, `prepareRecords`, `computeReport` |

Trường có giá trị `undefined` trong HEAD 1.0 không có mặt trong JSON. HEAD 2.0 so khớp từ bước H2 (đọc và gộp tệp) và H3
(phân tích).

### Hai tệp xuất HMED (`hmed-export-probes.cjs`)

```
node oracle/hmed-probes.cjs
node oracle/hmed-export-probes.cjs
```

Chạy sau `hmed-probes.cjs` (đọc báo cáo và phần `meta` từ `oracle/out/hmed.oracle.json`). Nạp `engine.js` và `hmed.js` trong
`vm` (thay `__VERSION__`, `__VARIANT__` như `legacy/scripts/build.mjs`), PptxGenJS 4.0.1 và JSZip bản vendor; chép nguyên
văn `autoCols`, `embedPngsIntoXlsx`, phần dựng sổ của `exportExcel` và phần dựng slide của `exportPpt`. Ảnh biểu đồ là PNG
giả do probe tự tạo. Ghi `oracle/out/hmed-export.oracle.json`: 58 lượt, mỗi lượt có đầu vào (báo cáo, dòng bộ lọc, tuyến,
phiên bản, chế độ xu hướng, dòng trạng thái bản đồ, ảnh, thời điểm tạo), các phần của sổ Excel và của tệp trình chiếu, số
slide. `HmedExportParityTests` so khớp (bước H5).

### Bộ lọc và bản đồ xã HMED (`hmed-view-probes.cjs`)

```
node oracle/hmed-probes.cjs
node oracle/hmed-view-probes.cjs
```

Các hàm `initFilterControls`, `cascadeCommunes`, `getFilterSummaryRows`, `loadGeoData`, `buildCountLegendScale`,
`renderMapSection` nằm ở phần giao diện của `hmed.js`, sau đoạn `module.exports`. Probe nạp `hmed.js` trong `vm` có chèn
một dòng `ns.__eval = (src) => eval(src);` ở cuối phần lõi, rồi chạy nguyên văn các hàm trên (cắt từ mã nguồn) trong phạm vi
của `hmed.js`, với DOM giả tối thiểu; `setOptions`, `active` của ô chọn nhiều cũng cắt nguyên văn. `renderMapSection` được
chèn một lời gọi ghi lại kết quả ghép xã ngay trước khi vẽ. Địa giới đọc từ `legacy/src/data/geo.json`. Với mọi lượt của
`hmed.oracle.json`: chọn trên các ô như người dùng (tỉnh trước, rồi xã) theo 18 bộ lọc và bốn cách chọn thêm, ghi lựa chọn
của sáu ô và dòng bộ lọc; bản đồ tỉnh mặc định, ở bộ lọc đầu thêm từng tỉnh và một khóa tỉnh không có, ghi tỉnh được vẽ,
số BN theo mã xã, số ghép được và chưa khớp, thang, 10 xã nhiều nhất, dòng trạng thái. Ghi
`oracle/out/hmed-view.oracle.json`; `HmedViewParityTests` so khớp (bước H6).

## Ghép nối và Sổ A6 (`make-synth-linkage.cjs`, `linkage-probes.cjs`)

```
node oracle/linkage-probes.cjs [--seed 20261214]
```

`make-synth-linkage.cjs` sinh dữ liệu giả vào `oracle/out/linkage/` (`linkage-probes` tự gọi):
- **HMED:** năm tệp hợp lệ của `make-synth-hmed.cjs` (cùng seed, giữ nguyên từng byte; `makeCohortFiles` trả thêm mô hình
  người và đợt) và tệp `HMED_HoChiMinh_GhepNoi_T11.xlsx` cho các ca ghép đặc biệt:
  - cầu nối: HMED không giấy tờ, khác ngày XNKĐ và địa chỉ với HIV INFO; Sổ A6 khớp HIV INFO theo CCCD, khớp HMED theo
    địa chỉ;
  - một hồ sơ HIV INFO có CCCD và CMND, mỗi số khớp một bệnh nhân HMED (khớp nhiều ở tầng 1);
  - hai bệnh nhân HMED cùng họ tên, năm sinh, giới, ngày XNKĐ (khớp nhiều ở tầng 2).
- **HIV INFO** (`HIVINFO_GhepNoi.xlsx`, qua luồng nạp của `app.js`):
  - người lấy từ mô hình HMED, mỗi người giữ đúng một khóa chung với HMED theo tầng định sẵn (CCCD/CMND, ngày XNKĐ, BHYT,
    địa chỉ thường trú, địa chỉ hiện tại), hoặc lệch tên để không ghép được; họ tên viết hoa, bỏ dấu, thừa khoảng trắng;
    tên xã bỏ tiền tố, tên tỉnh bỏ "Thành phố"/"Tỉnh";
  - người chỉ có ở HIV INFO; cặp hồ sơ cùng địa chỉ thường trú, khác ngày XNKĐ (khớp nhiều ở tầng 4);
  - trạng thái sống còn, điều trị khớp hoặc lệch với đợt cuối của HMED; ngày tử vong lệch, không có, không hợp lệ, trước
    ngày XNKĐ; ARV trước XNKĐ; ngày kết thúc điều trị ARV; tải lượng virus; bản sao trùng CCCD, ca phụ.
- **Sổ A6:**
  - `A6_Xa_mau_so.xlsx`: mẫu sổ 21 cột, ghi chú đầu trang, dòng đánh số cột, dòng "Cộng", giấy tờ ghi dạng số (mất số 0
    đầu), đơn vị nhập "Việt Nam/Tỉnh/Xã/", địa chỉ "Ấp, Xã, Tỉnh";
  - `A6_Xa_gon.xlsx`: sheet hướng dẫn đứng trước, cột Nam, Nữ đánh dấu, địa chỉ "xã/tỉnh" hoặc "xã, tỉnh", ô Date;
  - `A6_Xa_1904.xlsx`: hệ ngày 1904 (ngày là số serial), cột "CMND/CCCD", địa chỉ thường trú, BHYT, ngày XNKĐ, bản ghi
    trùng tệp mẫu sổ (gộp, điền ô trống);
  - `A6_Loi_khong_tieu_de.xlsx`: không có tiêu đề (lỗi dừng cả lệnh ghép);
  - ca tử vong ở cả ba nguồn, chỉ HIV INFO, chỉ HMED, chỉ A6, A6 khi HMED còn điều trị, A6 sau ngày chốt, hai dòng A6 cho
    cùng người, dòng thiếu năm sinh hoặc giới; nguyên nhân và mã VN (ICD) phủ các nhánh ánh xạ nguyên nhân tử vong.

`linkage-probes.cjs` chạy `engine.js` trong `vm` (đồng hồ cố định 01/12/2026 15:30) theo luồng của tab Ghép nối: worker
nhận dòng gốc HIV INFO đã gộp trùng (`row._raw || row`), đọc và gộp HMED theo thứ tự nạp, đọc và gộp Sổ A6; lệnh "link"
(`linkRecords`, `buildCombined`, `reconcileDeaths`, `crossCheck` từng cặp, `cascadePopulation`); `cascade959595` theo các bộ
lọc của giao diện và theo nguồn TT05 (bản ghi Ne của app); lệnh "export" cho từng loại tệp, kể cả phần bỏ sheet và cột Sổ A6
ở tuyến không dùng Sổ A6. Chín lượt: tuyến xã (Sổ A6, không có chuỗi 95-95-95) với ngày chốt mặc định, 31/12/2025,
30/06/2024, không có Sổ A6, có tệp A6 lỗi; tuyến tỉnh (không Sổ A6, có chuỗi 95-95-95) với ngày chốt mặc định, hai tỉnh tham
chiếu, 30/06/2024. Tệp xuất ghi theo từng phần của gói zip ở lượt mặc định của mỗi tuyến. Thêm `mapDeathCause` trên mọi cặp
mã VN (ICD) và nguyên nhân; hồ sơ HIV INFO sau `mapHivRecord` (`hiv.mapped`) và vài dòng tự dựng (`hiv.mapCases`: tên cột
bỏ dấu, chữ hoa, tên trường, nhiều cột ngày kết thúc điều trị); trường hợp biên (`edges`): `linkRecords` trên hồ sơ tự dựng
(thành phần liên thông có chỉ số vào không theo thứ tự, CCCD có cờ, khớp nhiều ở tầng ngày XNKĐ và BHYT, thiếu họ tên, năm
sinh, giới, tầng địa chỉ của Sổ A6), `crossCheck` của các cặp đại diện cho từng trạng thái HMED khi hồ sơ HIV INFO đổi trạng
thái sống còn, điều trị, ngày tháng, `buildCombined` và `summarizeCombined` trên bộ nhỏ (địa bàn lấy từ bên kia, trong tỉnh,
ngoại tỉnh, nhóm tuổi tại ngày tử vong), `reconcileDeaths` trên bộ nhỏ (Sổ A6 khớp HMED ở tầng 1 khi cặp khớp tầng 1,
dòng A6 khớp nhiều làm hồ sơ của cặp phải xác minh, tử vong đúng ngày chốt và sau ngày chốt, cầu nối, HMED tử vong không
rõ ngày), `mergeA6` (họ tên viết khác, điền ô trống); `mapHivRecord` trên bản ghi của app như nguồn TT05 (`hiv.mappedApp`).
Ghi `oracle/out/linkage.oracle.json`.

## Sắp xếp của V8 (`sort-probes.cjs`)

```
node oracle/sort-probes.cjs [--seed 20261214]
```

Sinh mảng ngẫu nhiên 2 đến 2.000 phần tử, bốn dạng (ngẫu nhiên, nhiều giá trị trùng, có "Không rõ", gồm các đoạn tăng hoặc
giảm sẵn), sắp bằng `Array.prototype.sort` của Node với một hàm so sánh nhất quán và ba hàm không nhất quán (như "Không rõ"
luôn đứng sau của HEAD 1.0), ghi thứ tự kết quả vào `oracle/out/sort.oracle.json`. `JsArrayParityTests` so với
`Head.Domain.Js.JsArray`. TimSort của V8 không đổi từ 2019, nên Node của CI cho cùng thứ tự với Electron của HEAD 1.0.

## Tệp TT05 giả (`make-synth-tt05.cjs`, HEAD 2.1.0)

```
node oracle/make-synth-tt05.cjs [--seed 20261221] [--out oracle/out/tt05]
```

Khác các mục trên, phần này **không** đối chiếu với HEAD 1.0: logic TT05 của HEAD 2.0 được xây mới (QĐ-11). Script sinh tệp
"Xuất theo biểu" của HIV-INFO với số liệu hư cấu. Tên tỉnh lấy từ `legacy/src/data/maprows.json`; tên cơ sở là tên giả.
Cấu trúc tiêu đề 9 biểu (chữ và ô gộp của dòng 1–8) nằm trong `lib/tt05-layout.json`, chép từ tệp xuất thật. Phần này
không chứa số liệu, và giữ nguyên các chỗ lạ của mẫu, như ô "NCMT" có ký tự tab ở Bảng 8.
`src/Head.Engine/Data/tt05-layout.json` là bản sao của `oracle/lib/tt05-layout.json`.
Phép thử `Tt05ReaderTests.LayoutMatchesOracleCopy` yêu cầu hai tệp giống nhau từng byte.

Tệp ghi ra cũng giữ cách HIV-INFO ghi:

- Ô trống là chuỗi rỗng.
- Khối "trong kỳ báo cáo" của Bảng 4 luôn trống.
- Cơ sở không có dịch vụ thì trống cả biểu.
- Dòng nhãn kỳ ("Quý x - Năm yyyy", cột A trống) có công thức `SUM` của mọi dòng bên dưới kèm giá trị tính sẵn.
- Kỳ không xếp theo thứ tự thời gian.

Số liệu thỏa mọi quy tắc nhóm L (cân đối ARV theo từng ô tuổi-giới, người ≤ lượt, dương tính ≤ xét nghiệm…). Dòng tỉnh
bằng tổng các cơ sở, nên tệp tỉnh và tệp TW khớp nhau.

| Tệp | Nội dung |
|---|---|
| `tinh-<mã>.xlsx` | Một tỉnh, Q2, Q1, Q3 |
| `tinh-<mã>-lietke.xlsx` | Dòng tỉnh và cơ sở. Có hai cơ sở trùng tên (S-03); dòng nhãn kỳ cộng cả tỉnh lẫn cơ sở (S-04); hai cơ sở tên cũ trùng số với tên mới ở Q1 (S-05, S-08); một cơ sở trống toàn dòng ở Q3 (S-07) |
| `vien-gia.xlsx`, `tw.xlsx` | 8 tỉnh; 34 tỉnh (Q3, Q1, Q2) |
| `doi-cot.xlsx` | Bảng 1 đổi chỗ hai cột (cả tiêu đề và số): đọc theo tiêu đề thì không có phát hiện nào |
| `vien-tinh-cu.xlsx` | Tệp Viện trước sáp nhập 2025: dòng đầu là tỉnh còn giữ tên, các dòng sau là tên tỉnh cũ, viết theo nhiều cách ("Thừa Thiên Huế", "Hoà Bình", "Đăk Nông"). Tỉnh cũ phải được nhận là tỉnh, không phải cơ sở: không có phát hiện nào (G04b) |
| `tieu-de-ngan.xlsx` | Bảng 3 có tiêu đề đến dòng 7, số liệu bắt đầu từ dòng 8 (gặp ở tệp thật). Phải đọc đủ cột, không có phát hiện nào (G04b) |
| `khong-nhan_q2.26.xlsx` | Một quý, không có nhãn kỳ (NT-05). Kỳ lấy từ tên tệp, có phát hiện S-09 (mức thông tin) (G04b) |
| `loi/<mã>.xlsx` | Mỗi tệp chỉ vi phạm một mã. Xem [bảng tệp và ô kỳ vọng](../docs/ke-hoach/2.1.0/QUY_TAC_TT05_02.md). B4-10 dùng tệp TW, C-01 so với `tw.xlsx`, K-02 có thêm cùng quý năm trước. |
| `loi/B4-08-2.xlsx`, `loi/B4-08-3.xlsx` | Không báo khi đúng 90% (18/20) hoặc dưới mẫu số tối thiểu (16/19). |
| `loi/B4-08-4.xlsx` đến `loi/B4-08-6.xlsx` | Hai mốc xét riêng (QĐ-T91): mỗi mốc 19 kết quả thì không báo dù cộng lại đủ 20; chỉ lần hằng năm thấp; cả hai mốc thấp thì ra hai phát hiện. |
| `loi/K-01-2.xlsx`, `loi/K-01-3.xlsx` | Không báo khi tăng đúng 50% (30 lên 45) hoặc kỳ trước dưới 30 (29 lên 46). |
| `loi/S-01-2.xlsx`, `loi/S-02-2.xlsx`, `loi/S-06-2.xlsx` | Đổi tiêu đề, thiếu cả nhãn kỳ lẫn quý trong tên tệp, ô số chứa chữ. |
| `loi/S-02-3.xlsx`, `loi/S-06-3.xlsx` | Đơn vị nằm trước nhãn quý đầu tiên; ô lỗi Excel, công thức chưa lưu kết quả, số lưu dạng chữ và số vượt 9.007.199.254.740.991. |
| `manifest.json` | Với mỗi tệp: loại (`tinh`, `lietke`, `vien`, `tw`), đơn vị, kỳ, và phát hiện mong đợi (quy tắc, biểu, kỳ, đơn vị, ô) |
| `parsed.json` | Kết quả bộ đọc tham chiếu JS cho các tệp không cài lỗi (ngoài thư mục `loi/`). `Tt05ReaderTests` dùng kết quả này để so từng ô trong C# |

Với mỗi tệp lỗi, `manifest.json` ghi chính xác những ô phải báo. `Tt05CheckTests` so cả mã quy tắc và địa chỉ ô.

`lib/tt05-check.cjs` là bộ kiểm tra tham chiếu. Nó đọc tệp theo đường dẫn tiêu đề, không theo vị trí cột, và chạy các quy
tắc trên. Ô trống không được coi là 0: phép so nào có ô trống thì bỏ qua. Tiêu đề lấy từ dòng 3 đến trước dòng số liệu đầu
tiên (dòng đầu tiên từ dòng 4 có số ở cột A hoặc cột số liệu; không có thì dòng 9). Dòng có cột A, B trống mà có số là dòng
nhãn kỳ của tệp không có nhãn. Khi biểu có đúng một khối không nhãn và tên tệp có quý ("q2.26", "QuyII.2026", "Quý 1_2023")
thì kỳ lấy từ tên tệp. Bộ C# (`Tt05Parser`, `Tt05Period.FromFileName`) làm đúng như vậy.

Script đọc lại mọi tệp vừa ghi. Nếu phát hiện khác `manifest.json` thì script dừng với mã lỗi 1. Cùng seed cho cùng byte
(ZIP không nén).

### TT05 0.2 · Cách đọc quy tắc

Bộ kiểm tra JS tính độc lập với C#. Khi đổi định nghĩa, đối chiếu cả hai và các ô trong tệp giả. Seed mặc định 20261221 sinh 69 tệp Excel. Tệp liệt kê vẫn chỉ có S-03, S-04, S-05, S-07, S-08. Hai tên cũ chỉ có ở quý I nên thiếu dòng đối chiếu cho quý II, không phát sinh B4-03.

| Cú pháp trong `tt05-rules.json` | Cách hiểu |
|---|---|
| `17+i`, `Bảng 4!17+i` | Cột theo mẫu, đếm từ 1. Thay `i` bằng từng giá trị của vòng `for`. Có tiền tố biểu thì tra cùng đơn vị ở biểu đó. |
| `59+i@-1`, `23@-2` | Lùi một hoặc hai quý theo nhãn kỳ trong cùng tệp. `sameYear: true` bỏ phép so qua năm. Thiếu kỳ, dòng hoặc ô cần so thì bỏ phép so. |
| `report: "rhs"` | Ưu tiên ô trên dòng hiện tại ở vế phải. Ví dụ B8-03 báo ô “ít nhất một lần”. |
| `ratio`, `change` | Chia tổng vế trái cho tổng vế phải, hoặc so biến động tương đối với kỳ lùi `lag` quý. `gt` xét vượt, `lt` xét dưới, `down` xét giảm. |
| `threshold`, `minDen` | Ngưỡng dạng phân số và mẫu số tối thiểu. Bằng ngưỡng không báo. Mẫu số bằng mức tối thiểu vẫn được xét. |

### Các ô hai vế của từng phép so

Sau `node oracle/tt05-indicators.cjs`, chạy `node oracle/tt05-pairs.cjs` để ghi `out/tt05/pairs.json`. Bộ JS khai báo riêng hai vế của từng quy tắc trong `lib/tt05-check.cjs`, không đọc trường `checks` của tệp quy tắc C#. Có đủ tệp lệch cột, ô thuộc tệp quý khác, tỉnh sáp nhập với từng dòng tỉnh cũ. `Tt05PairTests` so mọi ô với kết quả C# và cộng lại các ô để ra đúng hai số đang hiện.

Trong `explain` của tệp quy tắc, bốn trường `short`, `must`, `step`, `unless` là tên ngắn, câu điều kiện đúng, bước cần làm và phần sau "Không cần sửa nếu" của màn Kiểm tra số liệu. Phép so có câu riêng thì ghi `short`, `must`, `say` ngay trong `checks`.

### TT05 đối chiếu nguồn

Sau `node oracle/make-synth-tt05.cjs`, chạy `node oracle/tt05-boundary.cjs` để thử địa giới và dòng không rõ đơn vị.
Chạy `node oracle/make-synth-tt05-sources.cjs` trước `dotnet test`. Bộ riêng trong `out/tt05-sources` lấy mẫu từ makeLinkage với seed 20261214 và dùng bộ ghi TT05 hiện có. Hai tệp nguồn giả, 12 báo cáo và manifest chỉ phục vụ kiểm thử. Bộ đếm JS dùng sự kiện mô phỏng, không đọc cấu hình C#.

| Báo cáo | Kiểm tra |
|---|---|
| match | Khớp cả tám mã, các ngày 14 và 15 hai đầu quý, chuyển cơ sở, tỉnh cũ, HIV INFO trùng |
| X-01, X-02, X-03a, X-03b, X-04a, X-04b, C-03, X-05 | Thay cột tương ứng mỗi mã. Các mã dùng chung cột có thể cùng lệch |
| edge, beyond | Đúng ngưỡng, vượt một đơn vị, dưới mẫu số 20 |
| missing | Ô trống và số 0, cơ sở chưa ghép và HMED chưa phủ kỳ |

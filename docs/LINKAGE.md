# Lõi ghép nối HIV INFO, HMED và Sổ A6

Engine nằm tại [engine.js](../src/modules/linkage/engine.js). Trình duyệt dùng `window.HEADLink`, Node dùng `require()`. Các hàm nhận dữ liệu trong bộ nhớ, xử lý ngoại tuyến và dùng SheetJS có sẵn. Chỉ các hàm đọc nguồn và ánh xạ đầu vào giữ trường định danh trong bộ nhớ. Kết quả dùng cho giao diện sử dụng chỉ số mảng, số thứ tự, phân nhóm, dữ liệu điều trị và số đếm. Bốn workbook xác minh chỉ được tạo khi giao diện gọi `buildExportWorkbooks` theo thao tác xuất của người dùng. Engine trả workbook, quyền đặt tên và ghi tệp thuộc giao diện.

## Tích hợp API

| Hàm | Đầu vào và kết quả |
| --- | --- |
| `normalize` | `name`, `nameKey`, `id`, `birthYear(namSinh, ngaySinh[, date1904])`, `date(value[, date1904])`, `address`, `sex`. Giá trị chuẩn hóa thiếu là chuỗi rỗng, riêng năm sinh là `null`. |
| `validateIdOpc(id, sex, birthYear)` | `{kind, flags}`. Giá trị có đúng 12 chữ số vẫn có loại `CCCD12` khi vi phạm một hay nhiều quy tắc nội dung. |
| `mapHivRecord(row[, {date1904}])` | Nhận dòng HIV INFO đã gộp 3 bước, đối tượng chuẩn hóa hoặc kết quả `Ne()` của app có `_raw`. Trả các trường ở bảng HIV INFO bên dưới. |
| `parseHmed(workbook[, {xlsx}])` | `{patients, meta:{facilities, provinces, maxVisitDate, sheetsFound}}`. |
| `classifyHmed(patient, cutoffDate)` | Trạng thái chính của đợt điều trị. Mặc định là ngày khám mới nhất của workbook đã đọc. Truyền ngày người dùng chọn nếu chốt tại một mốc khác. |
| `analyzeHmed(patients[, cutoffDate])` | `kpi`, phân bố tuổi, giới, địa bàn, nguy cơ, ARV theo năm/quý, giữ chân, TLVR, lao, định danh và chất lượng. |
| `linkRecords(hivRows, hmedPatients[, {date1904}])` | `{pairs, ambiguous, unmatchedHiv, unmatchedHmed}`. `tier` từ 1 đến 5. Mỗi phần tử `ambiguous` có `hivIdxs` và `hmedIdxs`. |
| `crossCheck({hiv, hmed, cutoffDate})` | `cmnd, permanent, current, risk, dxDate, dxDateDeltaDays, flags, statusFlags` và trạng thái nguồn. `dxDateDeltaDays` bằng ngày HMED trừ ngày HIV INFO, `null` nếu thiếu một mốc. |
| `buildCombined(hivRows, hmedPatients, linkResult, cutoffDate[, {localProvince}])` | Mảng có `id` thứ tự, `hivIdx`, `hmedIdx`, `nhom`, `subGroup`, `jurisdiction`, các chiều tổng hợp và thông tin điều trị. Mỗi nhóm khớp nhiều giữ một dòng mỗi hồ sơ nguồn. |
| `summarizeCombined(rows)` | `{counts, treatmentConnection:{connected,alive,rate}}`. `rate` là tỷ lệ 0–1, `null` khi mẫu số bằng 0. |
| `parseA6(workbook[, {xlsx}])` | Mảng bản ghi A6. Đọc mọi sheet có cột họ tên và ngày tử vong trong 30 dòng đầu. |
| `reconcileDeaths(hivRows, hmedPatients, a6Rows, linkResult, cutoffDate)` | `{cutoffDate,cases,scenarios,unmatchedA6,ambiguousA6,afterCutoffA6,kpi}`. Mỗi ca có chỉ số nguồn, tình huống, cờ, nguồn/ngày đề xuất và hướng xử lý. |
| `mapDeathCause(icd, cause)` | `{id,label,source,needsReview}` theo danh mục trong app. |
| `buildExportWorkbooks(options)` | Nhận `hivRecords, hmedPatients, a6Rows, linkResult, deaths, combined, cutoffDate, sources, localProvince, xlsx`. Trả `{reconciliation,warnings,combined,deaths}`. Giao diện truyền tên nguồn qua `sources.hiv`, `sources.hmed`, `sources.a6`; mỗi nguồn là một chuỗi hoặc mảng chuỗi. Có thể dùng lại kết quả đã tính bằng cách truyền `linkResult`, `deaths` và `combined`. |

Chỉ số nguồn bắt đầu từ 0 và bám vào thứ tự mảng đầu vào. Dùng cùng thứ tự khi đối soát và xuất. Ngày truyền vào nên dùng `YYYY-MM-DD`. Với workbook, giữ chế độ đọc ngày serial của SheetJS để engine áp dụng hệ ngày 1900/1904. Với đối tượng `Date` từ app, engine lấy ngày/tháng/năm địa phương. Nếu app ghép mảng bệnh nhân từ nhiều OPC, truyền ngày chốt qua tham số hoặc dùng ngày lớn nhất từ các `meta.maxVisitDate`.

## Cột HIV INFO

So khớp tiêu đề bằng chữ thường, bỏ dấu và ký tự phân cách, theo cách nhận diện của `Ti`. Các trường chuẩn hóa bằng tiếng Anh ở cột trái cũng là đầu vào hợp lệ. Với kết quả `Ne()`, ưu tiên giá trị cột gốc trong `_raw` để giữ được họ tên và thông tin điều trị.

| Trường | Tiêu đề chấp nhận |
| --- | --- |
| `patientCode` | Mã bệnh nhân, Mã BN, Mã HIV Info 3.1 |
| `name`, `sex` | Họ và tên, Họ tên. Giới, Giới tính |
| `birthYear`, `birthDate` | Năm sinh. Ngày sinh, Ngày tháng năm sinh |
| `cccd`, `cmnd`, `bhyt` | Số CCCD, CCCD. Số CMND, CMND. Số thẻ BHYT, Thẻ BHYT |
| `dxDate`, `arvDate` | Ngày XNKĐ, Ngày XN khẳng định đầu tiên. Ngày ARV, Ngày điều trị ARV lần đầu |
| `permProvince`, `permCommune`, `permAddress` | Tỉnh/TP thường trú, Tỉnh thường trú. Xã/Phường thường trú, Xã thường trú, Phường/Xã thường trú. Địa chỉ thường trú chi tiết |
| `curProvince`, `curCommune`, `curAddress` | Tỉnh HT, Tỉnh/TP hiện tại, Tỉnh hiện tại. Xã HT, Xã/Phường hiện tại, Phường/Xã hiện tại, Xã hiện tại, Phường xã hiện tại. Địa chỉ hiện tại chi tiết |
| `status`, `treatStatus` | Trạng thái người nhiễm, Trạng thái 2. Trạng thái điều trị hiện tại, Trạng thái điều trị, `artStatus` |
| `facility`, `risk` | Cơ sở điều trị hiện tại. Đối tượng 2, Đối tượng |
| `deathDate`, `deathCause` | Ngày tử vong. Nguyên nhân tử vong, Nguyên nhân TV, Lý do tử vong |

## Cột HMED

Engine tìm tiêu đề theo tên cột thay vì gán cố định dòng 2. Khi có hai tầng, engine đọc cột Tỉnh, Xã và Địa chỉ bên trong nhóm cha. Khóa liên kết giữa các sheet là **Mã UUID của bệnh nhân** (cũng nhận Mã UUID, UUID). Mã bệnh án (hoặc Mã OPC) dùng trong báo cáo. Quy tắc ưu tiên địa bàn là lấy cặp tỉnh/xã đầy đủ cùng nhóm, ưu tiên 2 cấp rồi 3 cấp, sau đó dùng địa chỉ một phần nếu có. Địa chỉ chi tiết dùng để xác minh. Cột Huyện 3 cấp và tên tự do của địa chỉ chi tiết không tham gia khóa.

| Sheet | Cột được đọc |
| --- | --- |
| `THONG_TIN_BENH_NHAN_` | Mã bệnh án, Mã UUID, Họ tên/Họ và tên, Ngày sinh/Ngày tháng năm sinh, Năm sinh, Giới/Giới tính, CMND/CCCD/CCCD/CMND/Số CCCD/Số CMND, Số thẻ BHYT/Thẻ BHYT, Ngày hết hạn BHYT, Địa chỉ thường trú và tạm trú (2 Cấp)/(3 Cấp), Cơ sở/Tên cơ sở, Tỉnh/Tên tỉnh, Loại bệnh nhân, Ngày khẳng định HIV/Ngày XNKĐ, Nơi khẳng định HIV, Nhóm đối tượng, Ngày bắt đầu ĐT thuốc kháng HIV, Ngày bắt đầu/kết thúc điều trị, Lý do kết thúc điều trị, Cơ sở chuyển đi, Ngày chuyển đến cơ sở hiện tại, Ngày khám/hẹn gần nhất, Phác đồ hiện tại/ban đầu/tại CS trước, CD4 gần nhất, Tải lượng virut/virus gần nhất, Đang điều trị lao, Ngày bắt đầu ĐT lao lần đầu. |
| `DOT_DIEU_TRI` | Mã UUID, Loại bệnh nhân, Ngày bắt đầu điều trị, Ngày bắt đầu ĐT thuốc kháng HIV, Ngày kết thúc điều trị, Lý do kết thúc điều trị, Ngày khám/hẹn khám cuối cùng, Ngày chuyển đến cơ sở hiện tại, Cơ sở chuyển đi, Cơ sở, Tỉnh, Ngày khẳng định HIV, CD4/TLVR gần nhất, Phác đồ hiện tại/ban đầu. |
| `LICH_SU_KHAM_` | Mã UUID, Ngày khám, Ngày hẹn khám, Ngày bắt đầu điều trị, Phác đồ điều trị mới/cũ, Sàng lọc lao. |
| `XET_NGHIEM_` | Mã UUID, Loại xét nghiệm (TLVR), Ngày có kết quả xét nghiệm, Ngày xét nghiệm, Ngày lấy mẫu, Ngày khám, Kết quả xét nghiệm, Kết quả xét nghiệm chi tiết. |
| `DIEU_TRI_LAO_` | Mã UUID, Ngày sàng lọc, Kết quả sàng lọc lao, Có điều trị bệnh, Ngày bắt đầu điều trị lao. |

Đợt mới nhất lấy theo ngày bắt đầu đợt, dùng mốc chuyển đến/ARV/khám/kết thúc để xếp khi thiếu ngày bắt đầu. Cùng mốc thì dùng dữ liệu cuối có ngày kết thúc hoặc ngày khám mới hơn và thứ tự sheet khi còn hòa. Lượt khám dùng ngày khám mới nhất của đợt khi nhận diện được đợt. Ngày hẹn lấy theo mốc khám tương ứng. Phác đồ ưu tiên lượt khám mới nhất, phác đồ hiện tại và phác đồ ban đầu theo thứ tự. Phác đồ ghi ở cơ sở trước được dùng khi các trường kia thiếu.

Tệp HMED thật có **4.337 dòng, 4.330 UUID khác nhau**. Bảy UUID lặp có một dòng thông tin đợt và một dòng trống các trường đợt, cùng mã bệnh án. Parser giữ dòng nguồn và áp lịch sử vào dòng có bằng chứng đợt. Khi nạp dashboard, `mergeHmed` tiếp tục gộp cùng UUID hoặc cùng mã bệnh án tại một cơ sở. 914 dòng thuộc nhóm chưa có đợt điều trị. BHYT lấy duy nhất từ sheet bệnh nhân. Kiểm tra dạng dữ liệu cho thấy sheet đợt điều trị còn ô BHYT có giá trị dù sheet bệnh nhân đã xóa trường này.

### Nạp nhiều file HMED và khóa khử trùng / nối ca chuyển OPC

Sau sáp nhập tỉnh, dữ liệu HMED có thể xuất thành nhiều tệp (mỗi tệp theo tài khoản một tỉnh cũ). Bộ nạp HMED được hợp nhất dùng chung giữa tab **Phân tích HMED** và tab **Ghép nối** qua Web Worker (`window.HEADLinkUI` / `window.HEADData`), chỉ lưu trong bộ nhớ phiên làm việc (không dùng `localStorage`).

> **Quy tắc nghiệp vụ:** UUID HMED đổi khi chuyển OPC (anh Tú xác nhận 9/12/2026). Vì vậy UUID chỉ định danh bệnh nhân trong phạm vi **một cơ sở OPC** và không dùng để nối ca chuyển OPC.

1. **Khử tệp trùng và kiểm tra cấu trúc từng tệp:**
   - Tệp trùng tên + kích thước hoặc trùng mã băm SHA-256 nội dung với tệp đã nạp bị bỏ qua và báo rõ cho người dùng.
   - Từng tệp được kiểm tra bắt buộc có sheet `THONG_TIN_BENH_NHAN_` (đủ cột `Họ tên / Họ và tên` và `Mã bệnh án / Mã OPC`), và mọi sheet HMED có mặt (`DOT_DIEU_TRI`, `LICH_SU_KHAM_`, `XET_NGHIEM_`, `DIEU_TRI_LAO_`) phải có đủ cột bắt buộc. Tệp sai cấu trúc bị từ chối riêng kèm thông báo thiếu sheet/cột cụ thể; các tệp hợp lệ khác vẫn nạp bình thường.
   - Mỗi tệp đã phân tích được giữ trong bộ nhớ Worker nên khi bấm **Gỡ** một tệp, hệ thống gộp lại ngay trên các tệp còn lại mà không phải đọc lại Excel.
2. **Bước 1 — Gộp trong cùng một OPC (giữ nguyên):**
   - **Mã UUID bệnh nhân** (`Mã UUID của bệnh nhân`, chữ thường, không rỗng) khi cùng cơ sở OPC (không gộp hai bản ghi khác cơ sở chỉ vì trùng UUID).
   - **Cặp Cơ sở + Mã bệnh án** (`key(facility)` + `caseCode.toUpperCase()`, cả hai không rỗng): mã bệnh án duy nhất trong phạm vi cùng một cơ sở OPC.
3. **Bước 2 — Nối ca chuyển OPC (giữa các file và cả trong cùng một file):**
   - Xét 4 khóa theo thứ tự ưu tiên, khóa đầu tiên khớp chắc chắn thì dùng:
     1. **CCCD 12 số hợp lệ** (`validateIdOpc` đạt `kind === "CCCD12"` và `flags.length === 0`);
     2. **CMND 9 số hoặc 12 số hợp lệ** (9 chữ số hoặc 12 chữ số không phải chuỗi lặp ký tự/số 0);
     3. **Số thẻ BHYT** (chuẩn hóa);
     4. **Họ tên chuẩn hóa + Năm sinh + Giới + Ngày XNKĐ** (cả bốn trường đều phải có).
   - **Điều kiện chắc chắn để tự động nối:**
     - Khóa khớp đúng **2 cụm bệnh nhân** (hoặc một chuỗi chuyển nhiều lần `>= 3` cụm có thứ tự thời gian rõ ràng, mỗi cụm trước đều kết thúc `Chuyển đi`). Khớp nhiều cụm hơn mà không tạo thành chuỗi rõ ràng thì không tự gộp.
     - Không mâu thuẫn họ tên chuẩn hóa, giới tính, năm sinh; không có hai CCCD 12 số hợp lệ hoặc hai thẻ BHYT hợp lệ khác nhau.
     - Các cụm phải ở **các cơ sở OPC khác nhau**. Cùng cơ sở mà khác UUID và khác mã bệnh án thì không gộp, chỉ đếm nghi trùng.
     - **Thời gian hợp lý:** cụm cũ có đợt kết thúc `Chuyển đi` (hoặc ngày kết thúc / lần khám cuối) **không sau** ngày bắt đầu đợt hoặc `Ngày chuyển đến cơ sở hiện tại` của cụm mới quá **30 ngày**. Hai đợt đang điều trị song song quá 30 ngày thì không gộp, đếm nghi trùng.
4. **Gộp dữ liệu khi nối ca chuyển OPC hoặc trùng liên file:**
   - Hợp nhất và khử trùng danh sách `episodeHistory`, `visits` (`visitDates`), `viralLoads`, giữ cờ sàng lọc/điều trị lao và lao tiềm ẩn (OR), giữ `firstArvDate` của đợt sớm nhất.
   - Chọn đợt điều trị mới nhất để xác định tình trạng theo thứ tự: có đợt ĐT → ngày bắt đầu/chuyển đến của đợt → ngày hoạt động mới nhất (`lastVisitDate`/`endDate`) → ưu tiên đợt không có lý do `Chuyển đi` trước đợt `Chuyển đi` khi có hoạt động bằng hoặc muộn hơn → có lý do kết thúc. Nhờ vậy ca chuyển đi từ OPC cũ sang OPC mới được gộp thành 1 bệnh nhân, giữ lịch sử khám cả hai nơi và lấy tình trạng đợt mới nhất (không bị đếm là 2 người và không bị tính là `Chuyển đi`).
   - `sourceFile` của mỗi bệnh nhân là **mảng tên các tệp** chứa bệnh nhân đó (chỉ lưu tên tệp, không lưu đường dẫn).
5. **Nghi trùng (KHÔNG gộp, chỉ đếm kèm lý do theo nhóm — không định danh):**
   - Các cụm khớp mơ hồ, mâu thuẫn thông tin, cùng cơ sở (khác UUID và khác mã bệnh án), khớp nhiều hồ sơ hoặc đợt điều trị chồng lấn > 30 ngày không tự động gộp mà đếm vào `meta.suspectedDuplicates` và tách số đếm theo lý do trong `meta.suspectedByReason` (ví dụ `khớp nhiều hồ sơ`, `đợt điều trị chồng lấn`, `cùng cơ sở`, `mâu thuẫn thông tin`).
   - Dòng tóm tắt trên cả tab **Phân tích HMED** và tab **Ghép nối** hiển thị thêm số ca chuyển OPC đã nối tách theo khóa (ví dụ `nối 12 ca chuyển OPC (CCCD 8 · CMND 2 · BHYT 1 · HT+NS+Giới+XNKĐ 1)`) và số nghi trùng theo nhóm lý do.
6. **Ngày chốt mặc định và cảnh báo lệch ngày:**
   - Ngày chốt mặc định là `maxVisitDate` lớn nhất trên tất cả các tệp đã nạp. Nếu chênh lệch giữa tệp cũ nhất và tệp mới nhất vượt quá **30 ngày** (`meta.maxDateSpreadDays > 30`), giao diện hiển thị cảnh báo có thể có tệp xuất cũ.

## Cột Sổ A6

Các tên trong mỗi hàng là những phương án engine nhận diện sau khi bỏ dấu và ký tự phân cách. Tiêu đề có Họ tên và Ngày tử vong nằm trong 30 dòng đầu sẽ được sử dụng. Nếu địa chỉ chỉ có một trường, engine tách các thành phần có tiền tố tỉnh/thành phố và xã/phường/thị trấn. Với tệp A6 chuẩn, tiêu đề đặt ở dòng 6, dòng đánh số 1–21 bị bỏ qua. Dữ liệu bắt đầu từ dòng 8. Nếu các cấp địa bàn chưa có, lấy tỉnh và xã/phường từ “Đơn vị nhập” theo cấu trúc Việt Nam/Tỉnh/Xã/. Với đúng tiêu đề `Địa chỉ (xã/tỉnh)`, engine cũng nhận hai phần theo thứ tự xã rồi tỉnh, ngăn bằng dấu phẩy hoặc dấu gạch chéo.

| Trường | Tên cột chấp nhận |
| --- | --- |
| Họ tên | Họ và tên, Họ tên, Họ và tên người tử vong, Họ tên người tử vong, Họ tên người chết |
| Năm sinh | Năm sinh, Năm sinh người tử vong |
| Ngày sinh | Ngày sinh, Ngày tháng năm sinh, Ngày tháng năm sinh người tử vong, Ngày sinh/Năm sinh, Ngày tháng năm sinh/Năm sinh |
| Giới | Giới, Giới tính, Nam/Nữ. Hai cột Nam và Nữ cũng được nhận nếu chỉ một cột được đánh dấu |
| CCCD | Số CCCD, CCCD, Số căn cước, Số căn cước công dân, Số định danh cá nhân, ĐDCN/ Giấy tờ tùy thân |
| CMND hoặc giấy tờ dùng chung | CMND, Số CMND, CMND/CCCD, CCCD/CMND, Số CMND/CCCD, ĐDCN/ Giấy tờ tùy thân |
| BHYT (nếu có) | Số thẻ BHYT, Thẻ BHYT, BHYT |
| XNKĐ (nếu có) | Ngày XNKĐ, Ngày XN khẳng định đầu tiên, Ngày khẳng định HIV |
| Tỉnh thường trú | Tỉnh/TP thường trú, Tỉnh thường trú |
| Xã thường trú | Xã thường trú, Phường/Xã thường trú, Xã/Phường thường trú |
| Địa chỉ thường trú chi tiết | Địa chỉ thường trú, Địa chỉ thường trú chi tiết |
| Tỉnh nơi ở hiện tại | Tỉnh, Tỉnh/TP, Tỉnh/thành phố, Tỉnh hiện tại, Tỉnh tạm trú |
| Xã nơi ở hiện tại | Xã, Xã/Phường, Phường/Xã, Xã/phường/đặc khu, Xã hiện tại, Xã tạm trú |
| Địa chỉ nơi ở hiện tại | Địa chỉ (xã/tỉnh), Địa chỉ, Địa chỉ cư trú, Nơi cư trú, Địa chỉ người tử vong, Địa chỉ tạm trú, Địa chỉ hiện tại |
| Ngày tử vong | Ngày tháng tử vong, Ngày tháng năm tử vong, Ngày tử vong, Ngày chết, Ngày tháng năm chết, Ngày mất |
| Nơi tử vong | Nơi tử vong, Nơi chết, Địa điểm tử vong |
| Nguyên nhân chính | Nguyên nhân chính gây tử vong, Nguyên nhân tử vong, Nguyên nhân chính, Nguyên nhân chết |
| Giấy báo tử | Được cấp giấy báo tử, Có giấy báo tử |
| Mã ICD | Mã VN (ICD), Mã VN, Mã ICD, ICD, Mã ICD-10, ICD-10 |

## Ghép và đối soát

1. Khóa chung dùng họ tên bỏ dấu và ký tự phân cách, năm sinh, giới tính. Năm sinh hợp lệ từ 1900 đến năm hiện tại được ưu tiên trước ngày sinh. CCCD và CMND giữ số 0 đầu khi Excel lưu dạng chuỗi. Chuỗi ngày được đọc theo thứ tự Việt Nam DD/MM/YYYY hoặc theo YYYY-MM-DD. Phép trừ hai ngày dùng mốc UTC theo lịch.
2. T1 thêm CCCD hợp lệ hoặc CMND 9 số. T2 thêm ngày XNKĐ. T3 thêm BHYT. T4 thêm tỉnh và xã thường trú. T5 thêm tỉnh và xã tạm trú/hiện tại. T1 là **Trùng hoàn toàn**, T2–T5 là **Nghi trùng**. CCCD được kiểm tra 63 mã tỉnh từ app, mã giới/thế kỷ và hai số cuối năm sinh. Giấy tờ trống, toàn số 0 hoặc sai định dạng không tạo khóa T1.
3. Ghép 1–1 trên các hồ sơ chưa xử lý. Một cụm có nhiều ứng viên bên trái hoặc bên phải dừng tại tầng phát hiện. Cụm chuyển vào danh sách **Khớp nhiều – cần xác minh** cùng các chỉ số nguồn và tầng.
4. Đối soát CMND, hai địa bàn, nhóm đối tượng, ngày XNKĐ và cờ trạng thái. Thiếu một mốc XNKĐ hoặc một nhóm đối tượng sinh cảnh báo riêng theo mục 3.3. So sánh địa bàn gắn cờ khi hai giá trị biết được khác nhau. Thiếu một cấp địa bàn được biểu diễn bằng `missingOne`.
5. A6 dùng cùng năm tầng để ghép độc lập với HIV INFO và HMED. Một dòng A6 có liên kết rõ ràng với đúng một hồ sơ độc lập từ mỗi nguồn có thể nối hai hồ sơ đó trong báo cáo tử vong. Khi các nguồn chỉ đến hai cặp đã ghép khác nhau, có nhiều ứng viên, hoặc có nhiều dòng A6 cùng nhắm vào một người, engine đếm dòng A6 chưa ghép và đánh dấu hồ sơ HIV INFO/HMED liên quan cần xác minh. Kết quả này không sửa lại kết quả ghép HIV INFO–HMED của người gọi.
6. Ba trạng thái được đối chiếu theo ma trận TH1–TH6. Các tổ hợp ngoài ma trận vẫn vào danh sách tử vong hoặc rà soát khi có bằng chứng nguồn, gồm ca A6 ghép riêng với HIV INFO hoặc HMED và ca OPC bỏ trị/mất dấu trong khi HIV INFO còn sống. Thứ tự ngày đề xuất là A6 → ngày tử vong hoặc ngày kết thúc do tử vong từ HMED → HIV INFO. Ca TH6 có đề xuất tử vong và cờ chờ xác nhận với A6. KPI lệch tử vong đếm ca có ít nhất một nguồn ghi tử vong và có nội dung cần xác minh. Ca bỏ trị/mất dấu chưa có nguồn tử vong đếm riêng vào `lostToReview`.

### Ánh xạ nguyên nhân tử vong

Mã số dưới đây là khóa của danh mục `yn` trong app. Nhãn là nhãn hiển thị sau khi app rút gọn qua `zzDC`. Engine đọc cả số/tên nhóm VN và mã ICD trong ngoặc. Các nhóm ICD trong khoảng phải dẫn đến cùng nhóm HIV INFO để dùng khoảng mã. Khi mơ hồ, ưu tiên mô tả đặc hiệu hoặc đánh dấu xác minh. Bảng ánh xạ hỗ trợ đối chiếu và đề xuất bổ sung vào ô HIV INFO còn trống hoặc ghi không rõ. Cờ xác minh áp dụng cho nhóm không rõ, bệnh khác hoặc khi ICD và mô tả dẫn đến nhóm khác nhau.

| Mã | Nhóm HIV INFO | Quy tắc đề xuất từ A6 |
| --- | --- | --- |
| 0 | Không rõ | R95–R99, Y10–Y34, nội dung không xác định hoặc không có quy tắc phù hợp |
| 1 | AIDS | B20–B24 hoặc mô tả AIDS/bệnh liên quan HIV |
| 2 | Hay sốt về buổi chiều tối | Mô tả thời điểm sốt. ICD triệu chứng đơn lẻ thiếu chi tiết |
| 3 | Sốc do sử dụng ma túy quá liều | Mô tả nêu quá liều ma túy, heroin hoặc opioid. X40–X44 và mã chất T cần xác minh thêm |
| 4 | Tiêu chảy kéo dài | Mô tả nêu tiêu chảy kéo dài |
| 5 | Ho kéo dài > 1 tháng | Mô tả nêu ho kéo dài và mốc 1 tháng |
| 6 | Viêm phổi | J12–J18 hoặc mô tả viêm phổi |
| 7 | Lao | A15–A19 hoặc mô tả lao |
| 8 | Khác (Ghi rõ) | Nội dung ghi rõ là khác |
| 9 | Zona | B02 hoặc mô tả zona |
| 10 | Hạch toàn thân | R59.1 hoặc mô tả, tên mã chính xác hơn cần xác nhận trên mẫu vận hành |
| 11 | Sút cân > 10% | Mô tả nêu sút cân và ngưỡng 10% |
| 12 | Bệnh khác | Mã thuộc các chương bệnh thông thường ngoài những nhóm đặc hiệu, hoặc mô tả bệnh lý khác. Đánh dấu xác minh |
| 13 | Tự tử | X60–X84, Y87.0 hoặc mô tả tự tử/tự gây hại |
| 14 | Tai nạn | V, W, X00–X39, X45–X59, Y85–Y86 hoặc mô tả tai nạn |

## Định nghĩa KPI và phạm vi dữ liệu

- **Trạng thái OPC (7 nhóm loại trừ lẫn nhau).** Thứ tự ưu tiên: **Tử vong** → **Chuyển đi** → **Thiếu ngày khám** *(khi không có tình trạng ra khỏi chương trình — không có lý do kết thúc Tử vong/Chuyển đi/Bỏ trị/Mất dấu — và thiếu cả ngày khám gần nhất lẫn ngày hẹn tái khám)* → **Bỏ trị / Mất dấu** *(lý do kết thúc Bỏ trị/Mất dấu hoặc quá hẹn tái khám > 90 ngày tính đến ngày chốt khi chưa ghi nhận lần khám sau lịch hẹn)* → **Chuyển đến** → **Đang điều trị**; hồ sơ thiếu đợt điều trị xếp **Chưa có đợt điều trị**. Nhóm **Thiếu ngày khám** không tính là đang điều trị và không tính là mất dấu. Danh sách quản lý hiện tại gồm Đang điều trị và Chuyển đến.
- **Phạm vi ngày chốt.** Trạng thái sử dụng đợt đã bắt đầu và lần khám có dữ liệu tại ngày chốt. Lý do kết thúc có ngày sau ngày chốt được áp dụng từ mốc kết thúc. Lịch sử không đầy đủ có thể hạn chế kết quả hồi cứu.
- **Tuổi và nguy cơ.** Dùng 6 nhóm tuổi của app. Với dữ liệu chung, ca tử vong dùng năm tử vong khi biết mốc ngày. Nhóm nguy cơ dùng 16 nhóm của app, hỗ trợ nhiều nhóm trong một hồ sơ. Nhóm “Vợ/chồng/bạn tình của người nguy cơ cao” tạm xếp “Khác”. Cần xác nhận nhóm này và cách tính nhiều nhóm.
- **Kết nối điều trị.** Tử số là hồ sơ HIV INFO còn sống đã ghép với HMED **Đang điều trị hoặc Chuyển đến**. Mẫu số là toàn bộ hồ sơ HIV INFO còn sống sau gộp trùng, kể cả nhóm chờ xác minh. Cần xác nhận có tính hồ sơ từng có đợt HMED nhưng đã chuyển đi, bỏ trị hoặc mất dấu vào tử số hay không.
- **Phân địa bàn HMED.** So tỉnh thường trú với `localProvince` do giao diện truyền, hoặc với tỉnh cơ sở khi tất cả hồ sơ cùng một tỉnh. Nếu đa tỉnh và chưa truyền tỉnh tham chiếu, để “Không rõ”. Tổng hợp dùng địa chỉ hiện tại khi có tỉnh, rồi thường trú. So khớp địa bàn theo văn bản, cần xác nhận nguồn bảng quy đổi địa danh sau sáp nhập.
- **Mới điều trị theo quý.** Đếm theo ngày bắt đầu ARV đầu tiên trong nguồn và loại “Bệnh nhân mới” của đợt đầu có mốc tương ứng. **Giữ chân 6/12 tháng** chỉ tính các ca mới có đủ thời gian từ mốc bắt đầu. Khi xác định được đúng đợt đầu, cần có lượt khám từ mốc kỷ niệm trở đi trong đợt đó hoặc ngày kết thúc sau mốc. Đợt kết thúc trước hoặc đúng mốc tính dừng. Hồ sơ thiếu bằng chứng để xác định nằm trong nhóm `unknown`. Tỷ lệ dùng mẫu số các ca xác định được kết cục. Cần thống nhất cách xử lý chuyển đi, lịch thuốc bao phủ mốc và dữ liệu thiếu theo định nghĩa báo cáo chính thức.
- **TLVR và lao.** TLVR dùng xét nghiệm mới nhất, bổ sung từ ô TLVR gần nhất của bệnh nhân nếu thiếu kết quả có thể dùng. “Dưới 1000” gồm không phát hiện, trị số dưới 1000 và ký hiệu `<1000`. Lao đếm mỗi hồ sơ có bằng chứng sàng lọc hoặc điều trị từ các sheet tương ứng. Cần xác nhận kỳ báo cáo và cách dùng kết quả TLVR không có ngày.
- **Sổ A6 và ICD.** Bộ kiểm thử dựng 21 cột theo mô tả vận hành. Workbook thật không được dùng. Các tháng/trạm trùng họ tên chuẩn hóa, ngày sinh đầy đủ và ngày tử vong được gộp. Danh sách rà soát có cột đầu mối xã và CDC trong workbook để tách theo địa bàn. Không tự ghi thay đổi vào hồ sơ nguồn.

## Tích hợp với dashboard

- `window.HEADBridge` là API đóng băng trong IIFE của app. `getHivRecords()` trả đúng tham chiếu mảng HIV INFO sau gộp, gồm `_raw` và `_src`. Module đọc mảng tại thời điểm cần dùng. `getColumns()` trả ánh xạ tiêu đề, `getCutoffDate()` trả ngày ISO, `getVariant()` trả TINH/VIEN và `getHivSourceName()` trả tên tệp. `getFilterState()` trả các lựa chọn và kỳ báo cáo. `filterHivRecords()` áp dụng các chiều Bộ lọc chung như hàm `At()` của app. Module ghép dùng toàn bộ đầu vào. Chuỗi 95-95-95 có bộ lọc riêng.
- `ensureLib("xlsx" | "chart" | "pptx")` dùng gói nhúng của app. Tùy chọn `{ source: true }` trả mã gói để nạp SheetJS trong Worker. `saveFile(name, bytes)` nhận `Blob`, `ArrayBuffer` hoặc mảng byte có kiểu. Với HTML trên VIEN, bridge gọi `dashboardAPI.chooseSavePath` và `dashboardAPI.writeDashboard`. Với XLSX, cả hai bản dùng cơ chế tải Blob như chức năng Excel hiện tại. IPC VIEN hiện phục vụ lưu HTML UTF-8. Lưu XLSX bằng hộp thoại IPC riêng cần mở rộng main và preload của HEAD.
- App phát `document` event `head:hiv-ready` sau khi phân tích thành công. Định nghĩa bridge và lời gọi sự kiện nằm trong hai khối `@feature:bridge` độc lập. Xóa hai khối sẽ phục hồi nội dung gốc của app.
- Tab GHÉP NỐI và TỬ VONG A6 dùng chung khung Nguồn dữ liệu. HMED được nạp ngay khi chọn, kể cả khi chưa phân tích HIV INFO. A6 được đọc khi bấm chạy đối soát. Ngày chốt mặc định lấy ngày khám HMED mới nhất. Khi thiếu mốc này, dùng ngày chốt HIV INFO. Xóa ngày nhập để trở về mặc định.
- Web Worker lưu và phân tích các tệp cục bộ. Các bước đọc tệp, chuẩn hóa HIV INFO, ghép OPC và đối soát A6 phát tiến trình bằng tiếng Việt. Worker chỉ lưu phần thông tin A6 phục vụ báo cáo cho ca ghép được và trả về giao diện số đếm của các dòng khác. Không lưu dữ liệu trình duyệt giữa các phiên.

### Hợp đồng HEADData

Các trường được đọc qua getter của `window.HEADData`. Đọc lại chúng khi `document` phát sự kiện `head:data-changed`. Xem dữ liệu nhận được là chỉ đọc. Chỉ số `hivIdx` và `hmedIdx` là vị trí gốc, bắt đầu từ 0.

| Getter | Giá trị |
| --- | --- |
| `hmed` | `null` trước khi nạp, sau đó là `{ patients, meta, summary }`. Mỗi phần tử `patients` có `idx`, `status` từ `classifyHmed(patient, cutoff)` và `sourceFile` là mảng tên các tệp chứa bệnh nhân đó. `meta` có `facilities, provinces, maxVisitDate, minMaxVisitDate, maxDateSpreadDays, dateSpreadWarning, sheetsFound, fileCount, files, fileEntries, duplicateRows, withinFileDuplicateRows, mergedPatientsCount, crossFileDuplicateRows, transferMergedCount, transferMergedByKey, suspectedDuplicates, suspectedByReason, suspectedGroups`. `summary` là kết quả `analyzeHmed(patients, cutoff)`. |
| `cutoff` | Chuỗi `YYYY-MM-DD` hoặc rỗng. Cập nhật theo ô ngày chốt nguồn. |
| `link` | `null` trước khi ghép, sau đó là `{ pairs, ambiguous, unmatchedHiv, unmatchedHmed }`. |
| `combined` | `null` trước khi ghép, sau đó là mảng từ `buildCombined`. |
| `a6Summary` | `null` trước khi ghép, sau đó là kết quả `reconcileDeaths` kèm dữ liệu hiển thị đã giới hạn ở địa bàn, giới, năm sinh và mã nhóm VN cho những ca được phép hiển thị. `unmatchedA6` là số dòng chưa xác lập ghép nối tại ngày chốt, gồm `ambiguousA6`. `afterCutoffA6` đếm riêng. |

Thay nguồn, ngày chốt hoặc tỉnh tham chiếu đặt `link`, `combined` và `a6Summary` về `null` cho tới lần ghép tiếp theo. `hmed` và `cutoff` có hiệu lực ngay sau khi nạp/phân loại. Mã hiển thị `HV000123`, `OP000045` là mã thứ tự của nguồn trong phiên hiện tại.

### Chuỗi 95-95-95

`cascade959595({ hivRecords, hmedPatients, linkResult, deaths, cutoffDate, filters, estimate, confirmed, treatmentSource })` tính số người và tỷ lệ 0–1 (không cắt ngưỡng khi tỷ lệ vượt 100%). `filters` nhận `residence: "current" | "permanent"`, `province`, `commune`, `sex` và `ageGroup`. `cascadePopulation(options)` tạo dữ liệu trung gian với các chiều tổng hợp để giao diện lọc mà không ghép lại. Các hàm trả `null` cho tỷ lệ không có mẫu số.

- **Mẫu số “người nhiễm HIV còn sống” (Bước 0):** Hồ sơ HIV INFO có ngày XNKĐ không sau ngày chốt và còn sống theo **HIV INFO** (HIV INFO ghi tử vong sau ngày chốt được tính còn sống tại mốc đó). **Chỉ loại người tử vong theo HIV INFO**; không dùng tử vong của HMED hay Sổ A6 để loại khỏi mẫu số. Đối soát tử vong A6 vẫn hiển thị riêng ở tab TỬ VONG A6 để rà soát nhưng không ảnh hưởng mẫu số 95-95-95.
- **95 thứ nhất (Biết tình trạng nhiễm):** Số người nhiễm HIV còn sống theo HIV INFO chia cho ước tính số người nhiễm HIV còn sống do người dùng nhập cho đúng phạm vi lọc.
- **Hai nguồn cho “Nguồn số đang điều trị ARV”** (áp dụng đồng nhất cho cả tử số 95 thứ hai và cả 95 thứ ba; chỉ lưu trong phiên, không dùng `localStorage`):
  1. **Bản ghi sau ghép HIV INFO – HMED (mặc định; khi không truyền `treatmentSource`):**
     - **95 thứ hai (Đang điều trị ARV):** Tử số chỉ gồm người **đang điều trị ARV tại thời điểm chốt** — tách rõ **HMED** (trạng thái **Đang điều trị** và **Chuyển đến**) và **bổ sung từ HIV INFO (chưa có HMED)** (hồ sơ HIV INFO ghi đang điều trị chưa có cặp HMED và không thuộc nhóm khớp nhiều). Người đã bỏ trị/mất dấu, chuyển đi, tử vong, chưa có đợt điều trị hoặc **thiếu ngày khám** không được tính. Mẫu số là số người nhiễm HIV còn sống theo HIV INFO.
     - **95 thứ ba (Ức chế TLVR < 1.000 bản sao/ml):** Dùng lần xét nghiệm TLVR có ngày gần nhất trong khoảng 12 tháng đến ngày chốt, gồm cả ngày đầu và ngày cuối. Nếu cùng ngày, ưu tiên HMED. Xét nghiệm có ngày với kết quả chưa diễn giải được vẫn tính vào độ phủ. Mẫu số của độ phủ và ức chế đều là số đang điều trị. Ngưỡng là < 1.000 bản sao/ml, với số riêng < 200 và không phát hiện. TLVR không có ngày nằm ngoài chỉ số 12 tháng.
     - *Giới hạn:* Phụ thuộc phạm vi tệp HMED đã nạp (nếu thiếu OPC trên địa bàn, số đang điều trị có thể thấp hơn thực tế); một số hồ sơ chưa ghép được dựa vào trường trạng thái điều trị của HIV INFO.
  2. **Số báo cáo TT05 (Bảng 4)** (truyền qua `treatmentSource: { kind: "tt05", treated, viralTested, suppressed, period, units }` lấy từ hàm đọc thuần `HEADTT05.getTreatmentTotals({ provinces, period })`):
     - **95 thứ hai (Đang điều trị ARV):** Tử số = `b4_dang_dt` (hiện đang điều trị ARV cuối kỳ theo Bảng 4 TT05); mẫu số giữ nguyên là số người nhiễm HIV còn sống theo HIV INFO.
     - **Độ phủ XN TLVR 12 tháng:** `b4_tlvr12_xn / b4_dang_dt`.
     - **95 thứ ba (Ức chế TLVR):** `b4_tlvr12_ucche / b4_dang_dt`. Bảng 4 TT05 không tách riêng ngưỡng < 200 và Không phát hiện.
     - **Kỳ TT05:** Danh sách quý lấy từ dữ liệu TT05 hiện có trong ứng dụng (nhúng sẵn + tệp đã tải lên). Mặc định chọn quý gần nhất có ngày kết thúc ≤ ngày chốt; nếu không có quý nào thỏa mãn thì lấy quý mới nhất và hiện cảnh báo lệch kỳ.
     - **Phạm vi và khóa nguồn TT05:** Cộng các đơn vị TT05 thuộc tỉnh (mới) trong phạm vi lọc; tuyến VIEN/TW cộng tất cả tỉnh trong phạm vi có số liệu TT05 và ghi rõ số tỉnh có / thiếu số liệu. Phương án TT05 bị khóa (kèm lý do và tự quay về nguồn ghép nếu đang chọn) khi tỉnh trong phạm vi không có số liệu TT05 hoặc khi đang lọc theo xã/phường, giới tính hay nhóm tuổi (TT05 không chia theo các chiều này).
     - *Giới hạn:* **TT05 đếm theo nơi điều trị, mẫu số HIV INFO đếm theo nơi cư trú; tỷ lệ có thể lệch hoặc vượt 100%.** Tỷ lệ > 100% được hiển thị nguyên số kèm cảnh báo, không cắt về 100%.
- **Ghi chú nguồn trên giao diện và tệp xuất:** Biểu đồ, bảng `lk-cascade`, phần định nghĩa `lk-cascade-defs` và dòng `Nguồn số đang điều trị` trong sheet `Ghi chu` của tệp xuất đều ghi rõ tên nguồn, quý TT05 và phạm vi tỉnh đang dùng.

## Xuất và kiểm thử

`buildExportWorkbooks` tạo `reconciliation` (6 sheet), `warnings` (5 sheet), `combined` (2 sheet) và `deaths` (2 sheet, chỉ ca A6 ghép được). Truyền `exportKind` để tạo một workbook. Hai tệp cuối có thêm sheet `Ghi chu`. Tên tệp xuất có ngày và người dùng xác nhận nội dung chứa định danh trước khi tạo tệp. File xuất không có trường số điện thoại.

```powershell
node scripts/make-synth-linkage.cjs
node scripts/test-linkage.cjs --benchmark
node scripts/build.mjs
$env:NODE_PATH = 'C:/Users/anhtu/AppData/Local/Temp/claude/s/387626219326/scratchpad/tools/node_modules'
node scripts/verify.cjs
node scripts/offline-check.cjs
node scripts/e2e/linkage.cjs tinh
```

Đáp án trong `testdata/synth/expected.json` chứa chỉ số và tình huống đã biết trước. Benchmark mở rộng bộ mẫu lên 30.000 HIV INFO, 20.000 HMED và 100 A6, tính thời gian chuẩn hóa, ghép, lập bộ chung, đối soát và tính chuỗi trong Node. Kịch bản chạy trên HEAD kiểm KPI, bộ lọc, bốn lượt tải, hợp đồng số sheet, nội dung bị cấm và chụp hai tab trong `out/e2e-linkage/`. Đặt `ELECTRON_PATH` nếu file chạy HEAD nằm ngoài các đường dẫn mặc định. Có thể truyền `vien` để chạy bản VIEN.

### Cần xác nhận khi đưa vào vận hành

- Căn cứ nguồn đối chiếu tên xã, tỉnh sau sáp nhập và danh sách tên cột TLVR có ngày trong tệp HIV INFO/HMED đang dùng. (Ghi chú 08/12/2026: đã chốt trạng thái **Thiếu ngày khám** riêng cho HMED và định nghĩa chuỗi **95-95-95** dùng mẫu số còn sống theo HIV INFO, tử số 95 thứ hai chỉ tính đang điều trị tại thời điểm chốt.)
- Bảng Mã VN chính thức và danh sách các tên cột TLVR có ngày trong tệp HIV INFO và HMED đang dùng.
- Tỉnh tham chiếu khi tổng hợp nhiều tỉnh và nguồn đối chiếu tên xã, tỉnh sau sáp nhập. Dòng ghi chưa ghép chỉ cho biết nguồn chưa xác lập được liên kết với dữ liệu đã nạp.

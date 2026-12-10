// =====================================================================
// HIV_FULL – Làm sạch, chuẩn hóa, tạo biến (CHỈ KẾT NỐI – không ghi ra sheet; còn Mã BN để xuất danh sách xác minh)
// Nguồn: file dữ liệu riêng (CAI_DAT: DuongDanData, SheetData); gộp bản ghi trùng 2 bước ngay trong query này
// Ánh xạ khu vực tỉnh cũ: bảng tblMapping (sheet MAPPING)
// Tham số: tên vùng NgayChot, NgayXuat (sheet CAI_DAT); bảng tblMapDT (sheet DANH_MUC)
// Nguyên tắc: không sửa biến gốc; chỉ tạo biến mới + cờ rà soát; KHÔNG xuất họ tên/CCCD
// =====================================================================
let
    // ---------- 1. Tham số ----------
    NgayChot = Date.From(Excel.CurrentWorkbook(){[Name="NgayChot"]}[Content]{0}[Column1]),
    NgayXuat = Date.From(Excel.CurrentWorkbook(){[Name="NgayXuat"]}[Content]{0}[Column1]),
    NamChot  = Date.Year(NgayChot),
    VL_Tu    = Date.AddMonths(NgayChot, -12),
    MapDT    = Table.ToRecords(Excel.CurrentWorkbook(){[Name="tblMapDT"]}[Content]),

    // ---------- 2. Hàm tiện ích ----------
    Txt = (x as any) as nullable text =>
        if x = null then null else
        let t = Text.Trim(Text.Clean(Text.From(x))) in if t = "" then null else t,
    Num = (x as any) as nullable number =>
        if x = null then null else if x is number then x
        else try Number.From(Text.Trim(Text.From(x))) otherwise null,
    Ngay = (x as any) as nullable date =>
        if x = null then null
        else if x is date then x
        else if x is datetime then Date.From(x)
        else if x is number then Date.From(x)              // số seri Excel -> ngày
        else let t = Txt(x) in
             if t = null then null
             else try Date.From(DateTime.From(t, "vi-VN")) otherwise try Date.From(DateTime.From(t, "en-GB")) otherwise null,
    ChuSo = (x as any) as text => let t = Txt(x) in if t = null then "" else Text.Select(t, {"0".."9"}),
    Nhom4 = (a as nullable number) as text =>
        if a = null then "Không rõ" else if a < 15 then "<15" else if a < 25 then "15-24" else if a < 50 then "25-49" else "50+",
    Nhom5 = (a as nullable number) as text =>
        if a = null then "Không rõ" else if a < 15 then "0-14" else if a >= 50 then "50+"
        else let lo = Number.IntegerDivide(a, 5) * 5 in Text.From(lo) & "-" & Text.From(lo + 4),
    DT2 = (x as any) as text =>
        let t = Txt(x) in
        if t = null then "Không rõ" else
        let l = Text.Lower(t),
            m = List.First(List.Select(MapDT, each Text.Contains(l, Text.Lower(Text.From([#"Từ khóa"]))) ), null)
        in if m = null then t else m[#"Nhóm"],
    DL2 = (x as any) as text =>
        let t = Txt(x) in
        if t = null then "Không rõ" else
        let l = Text.Lower(t) in
        if Text.StartsWith(l, "mã 1") then "Đường máu"
        else if Text.StartsWith(l, "mã 2") then "Tình dục"
        else if Text.StartsWith(l, "mã 3") then "Mẹ truyền sang con"
        else if Text.StartsWith(l, "mã 4") then "Không rõ"
        else if Text.Contains(l, "mẹ") then "Mẹ truyền sang con"
        else if Text.Contains(l, "máu") or Text.Contains(l, "tiêm chích") then "Đường máu"
        else if Text.Contains(l, "tình dục") then "Tình dục"
        else "Không rõ",

    // ---------- 3. Nguồn ----------
    // Gộp bản ghi trùng 2 bước (xem mô tả trong DS_TRUNG)
    CoMa   = (
let
    Txt = (x as any) as nullable text =>
        if x = null then null else
        let t = Text.Trim(Text.Clean(Text.From(x))) in if t = "" then null else t,
    Num = (x as any) as nullable number =>
        if x = null then null else if x is number then x
        else try Number.From(Text.Trim(Text.From(x))) otherwise null,
    Ngay = (x as any) as nullable date =>
        if x = null then null
        else if x is date then x
        else if x is datetime then Date.From(x)
        else if x is number then Date.From(x)
        else let t = Txt(x) in
             if t = null then null
             else try Date.From(DateTime.From(t, "vi-VN")) otherwise try Date.From(DateTime.From(t, "en-GB")) otherwise null,
    ChuSo = (x as any) as text => let t = Txt(x) in if t = null then "" else Text.Select(t, {"0".."9"}),
    ChuanTen = (x as any) as nullable text =>
        let t = Txt(x) in if t = null then null else Text.Lower(Text.Combine(List.Select(Text.Split(t, " "), each _ <> ""), " ")),

    // Dữ liệu gốc nằm ở FILE RIÊNG (đường dẫn ở CAI_DAT) – file xử lý không lưu dữ liệu định danh
    DuongDan = Text.Trim(Text.From(Excel.CurrentWorkbook(){[Name="DuongDanData"]}[Content]{0}[Column1])),
    TenSheet0 = try Excel.CurrentWorkbook(){[Name="SheetData"]}[Content]{0}[Column1] otherwise null,
    TenSheet = if TenSheet0 = null then "" else Text.Trim(Text.From(TenSheet0)),
    TepData  = Excel.Workbook(File.Contents(DuongDan), null, true),
    CacSheet = Table.SelectRows(TepData, each [Kind] = "Sheet"),
    // tự tìm dòng tiêu đề (dòng có ô "Mã bệnh nhân") trong 30 dòng đầu – file xuất có thể có dòng tiêu đề/báo cáo phía trên
    TimTieuDe = (t as table) as number =>
        List.PositionOf(List.Transform(Table.ToRows(Table.FirstN(t, 30)),
            (row) => List.Contains(List.Transform(row, each try Text.Trim(Text.From(_)) otherwise null), "Mã bệnh nhân")), true),
    CoTieuDe = Table.SelectRows(Table.AddColumn(CacSheet, "_h", each TimTieuDe([Data])), each [_h] >= 0),
    ChonSheet = if TenSheet = "" then CoTieuDe else Table.SelectRows(CoTieuDe, each [Item] = TenSheet),
    KiemSheet = if Table.IsEmpty(ChonSheet)
                then error Error.Record("Không đọc được file dữ liệu",
                     "Không tìm thấy sheet nào có dòng tiêu đề chứa cột ""Mã bệnh nhân"" (trong 30 dòng đầu)"
                     & (if TenSheet = "" then "" else " ở sheet """ & TenSheet & """")
                     & ". Kiểm tra lại file đã chọn ở CAI_DAT: phải là file xuất danh sách ca bệnh HIV INFO, giữ nguyên tên cột.")
                else ChonSheet,
    SheetGoc = Table.Skip(KiemSheet{0}[Data], KiemSheet{0}[_h]),
    Nguon0 = Table.PromoteHeaders(SheetGoc, [PromoteAllScalars = true]),
    Nguon  = Table.TransformColumnNames(Nguon0, each Text.Trim(Text.Clean(_))),
    CoMa0  = Table.SelectRows(Nguon, each Txt(Record.FieldOrDefault(_, "Mã bệnh nhân", null)) <> null),
    CoMa1  = if Table.IsEmpty(CoMa0)
             then error Error.Record("Không có dữ liệu", "File dữ liệu không có dòng nào có Mã bệnh nhân. Kiểm tra lại file đã chọn ở CAI_DAT.")
             else CoMa0,
    B0 = Table.AddIndexColumn(CoMa1, "_idx", 1, 1),
    B1 = Table.AddColumn(B0, "_nx", each Ngay(Record.FieldOrDefault(_, "Ngày XN khẳng định đầu tiên", null))),
    B2 = Table.AddColumn(B1, "_cu", each let d = Ngay(Record.FieldOrDefault(_, "Ngày cập nhật", null)) in if d = null then #date(1900,1,1) else d),
    Goc = Table.AddColumn(B2, "_gop", each 0),

    KhoaTen = (r as record) as nullable text =>
        let t = ChuanTen(Record.FieldOrDefault(r, "Họ tên", null)), n = Num(Record.FieldOrDefault(r, "Năm sinh", null))
        in if t = null or n = null then null else t & "|" & Text.From(Number.RoundDown(n)),
    Khoa = {
        (r as record) => let a = KhoaTen(r), c = ChuSo(Record.FieldOrDefault(r, "Số CCCD", null)) in if a = null or c = "" then null else a & "|" & c,
        (r as record) => let a = KhoaTen(r), c = ChuSo(Record.FieldOrDefault(r, "Số CMND", null)) in if a = null or c = "" then null else a & "|" & c
    },
    TenBuoc = {"1. Họ tên + Năm sinh + CCCD", "2. Họ tên + Năm sinh + CMND"},
    Rong = (v as any) as logical => v = null or v = "",

    // Gộp 1 nhóm trùng thành 1 bản ghi
    Gop = (t as table) as record =>
        let
            s     = Table.Sort(Table.AddColumn(t, "_nxs", each if [_nx] = null then #date(9999,12,31) else [_nx]),
                               {{"_nxs", Order.Ascending}, {"_idx", Order.Ascending}}),
            dau   = Record.RemoveFields(s{0}, "_nxs"),
            conlai = Table.ToRecords(Table.Sort(Table.Skip(s, 1), {{"_cu", Order.Descending}})),
            cot   = Record.FieldNames(dau),
            gt    = List.Transform(cot, (c) =>
                        let v = Record.Field(dau, c) in
                        if not Rong(v) then v
                        else List.First(List.Select(List.Transform(conlai, (r) => Record.FieldOrDefault(r, c, null)), each not Rong(_)), null)),
            ghep  = Record.FromList(gt, cot)
        in
            Record.TransformFields(ghep, {"_gop", (x) => List.Sum(Table.Column(t, "_gop")) + Table.RowCount(t) - 1}),

    Buoc = (tbl as table, i as number) as record =>
        let
            k      = Table.AddColumn(tbl, "_k", each Khoa{i}(_)),
            khong  = Table.RemoveColumns(Table.SelectRows(k, each [_k] = null), {"_k"}),
            nhom   = Table.Group(Table.SelectRows(k, each [_k] <> null), {"_k"},
                        {{"_t", each Table.RemoveColumns(_, {"_k"}), type table}, {"_n", each Table.RowCount(_), Int64.Type}}),
            don    = Table.SelectRows(nhom, each [_n] = 1)[_t],
            trung  = Table.SelectRows(nhom, each [_n] > 1)[_t],
            gopRec = List.Transform(trung, Gop),
            data   = Table.Combine({khong} & don & {Table.FromRecords(gopRec)}),
            log    = List.Combine(List.Transform(trung, (g) =>
                        let s    = Table.Sort(Table.AddColumn(g, "_nxs", each if [_nx] = null then #date(9999,12,31) else [_nx]),
                                              {{"_nxs", Order.Ascending}, {"_idx", Order.Ascending}}),
                            dau  = s{0},
                            giu  = Txt(dau[#"Mã bệnh nhân"]),
                            khac = Table.ToRecords(Table.Sort(Table.Skip(s, 1), {{"_cu", Order.Descending}})),
                            cot  = List.Select(Record.FieldNames(dau), each not Text.StartsWith(_, "_")),
                            // trường trống ở ca chính được lấy từ ca nào (ca cập nhật mới nhất có dữ liệu)
                            bs   = List.RemoveNulls(List.Transform(cot, (c) =>
                                     if not Rong(Record.Field(dau, c)) then null else
                                     let src = List.First(List.Select(khac, (r) => not Rong(Record.FieldOrDefault(r, c, null))), null)
                                     in if src = null then null else {c, Txt(src[#"Mã bệnh nhân"])}))
                        in List.Transform(khac, (r) =>
                            let ma = Txt(r[#"Mã bệnh nhân"]),
                                ds = List.Transform(List.Select(bs, each _{1} = ma), each _{0}),
                                n  = List.Count(ds)
                            in [#"Bước" = TenBuoc{i},
                                #"Ca chính (giữ lại)" = giu,
                                #"Ngày XNKĐ ca chính" = dau[_nx],
                                #"Ca bị gộp" = ma,
                                #"Ngày XNKĐ ca bị gộp" = r[_nx],
                                #"Ngày cập nhật ca bị gộp" = if r[_cu] = #date(1900,1,1) then null else r[_cu],
                                #"Thông tin lấy từ ca bị gộp" = if n = 0 then "Không (ca chính đã có đủ thông tin)"
                                    else Text.Combine(List.FirstN(ds, 15), "; ") & (if n > 15 then " … (+" & Text.From(n - 15) & " trường)" else ""),
                                #"Tỉnh hiện tại" = Txt(Record.FieldOrDefault(r, "Tỉnh/TP hiện tại", null)),
                                #"Xã hiện tại" = Txt(Record.FieldOrDefault(r, "Phường/Xã hiện tại", null))])))
        in [Data = data, Log = log],

    S1 = Buoc(Goc, 0),
    S2 = Buoc(S1[Data], 1),
    NhatKy = Table.Combine({#table({"Bước","Ca chính (giữ lại)","Ngày XNKĐ ca chính","Ca bị gộp","Ngày XNKĐ ca bị gộp","Ngày cập nhật ca bị gộp","Thông tin lấy từ ca bị gộp","Tỉnh hiện tại","Xã hiện tại"}, {}),
                            Table.FromRecords(S1[Log] & S2[Log])})
in
    [Data = S2[Data], Log = NhatKy]
    )[Data],
    // ---------- Ánh xạ xã hiện tại -> tỉnh cũ (khu vực) ----------
    NT = (t as any) as text =>
        let l = if t = null then "" else Text.Lower(Text.Trim(Text.From(t))) in
        if Text.StartsWith(l, "tỉnh ") then Text.Middle(l, 5)
        else if Text.StartsWith(l, "thành phố ") then Text.Middle(l, 10)
        else if Text.StartsWith(l, "tp. ") then Text.Middle(l, 4)
        else if Text.StartsWith(l, "tp ") then Text.Middle(l, 3) else l,
    Ngan = (t as text) as text =>
        if Text.StartsWith(t, "Tỉnh ") then Text.Middle(t, 5)
        else if Text.StartsWith(t, "Thành phố ") then Text.Middle(t, 10) else t,
    MapTbl = Excel.CurrentWorkbook(){[Name="tblMapping"]}[Content],
    MapTen = Table.Distinct(Table.AddColumn(
                Table.SelectRows(MapTbl, each [#"Tên xã sau sáp nhập"] <> null and [#"Tỉnh sau sáp nhập"] <> null and [#"Tỉnh/Thành phố"] <> null),
                "_k", each NT([#"Tỉnh sau sáp nhập"]) & "|" & Text.Lower(Text.Trim(Text.From([#"Tên xã sau sáp nhập"])))), {"_k"}),
    RecTen = Record.FromList(List.Transform(MapTen[#"Tỉnh/Thành phố"], Text.From), MapTen[_k]),
    MapMa  = Table.Distinct(Table.AddColumn(
                Table.SelectRows(MapTbl, each [#"Mã xã sau sáp nhập"] <> null and [#"Tỉnh/Thành phố"] <> null),
                "_m", each Text.Trim(Text.From([#"Mã xã sau sáp nhập"]))), {"_m"}),
    RecMa  = Record.FromList(List.Transform(MapMa[#"Tỉnh/Thành phố"], Text.From), MapMa[_m]),
    KhuVuc = (tinh as nullable text, xa as nullable text, ma as nullable text) as text =>
        if xa = null then "Không xác định" else
        let old0 = Record.FieldOrDefault(RecTen, NT(tinh) & "|" & Text.Lower(xa), null),
            old  = if old0 <> null then old0 else if ma = null then null else Record.FieldOrDefault(RecMa, ma, null)
        in if old = null then "Chưa ghép được" else "KV " & Ngan(old),
    NhomMPH = (a as nullable number) as text =>
        if a = null then "Không rõ" else if a < 15 then "<15" else if a < 20 then "15-19" else if a < 25 then "20-24" else if a < 50 then "25-49" else "50+",
    Nhom6 = (a as nullable number) as text =>
        if a = null then "Không rõ" else if a < 18 then "<18" else if a < 30 then "18-29" else if a < 45 then "30-44"
        else if a < 60 then "45-59" else if a < 75 then "60-74" else "75+",

    // ---------- 4. Xử lý từng hồ sơ ----------
    XuLy = (r as record) as record =>
        let
            G      = (n as text) => Record.FieldOrDefault(r, n, null),
            gioi0  = Txt(G("Giới tính")),
            gioi   = if gioi0 = "Nam" or gioi0 = "Nữ" then gioi0 else "Không rõ",
            ns0    = Num(G("Năm sinh")),
            ns     = if ns0 = null then null else Number.RoundDown(ns0),
            nx     = Ngay(G("Ngày XN khẳng định đầu tiên")),
            namcd  = if nx = null then null else Date.Year(nx),
            tcd0   = if nx = null or ns = null then null else namcd - ns,
            tcd    = if tcd0 = null or tcd0 < 0 or tcd0 > 110 then null else tcd0,
            tht0   = if ns = null then null else NamChot - ns,
            tht    = if tht0 = null or tht0 < 0 or tht0 > 120 then null else tht0,
            dt2    = DT2(G("Đối tượng")),
            dlGoc  = Txt(G("Đường lây")),
            dl2    = DL2(dlGoc),
            ntv    = Ngay(G("Ngày tử vong")),
            st     = Txt(G("Trạng thái người nhiễm")),
            tt2    = if st = "Tử vong" or ntv <> null then "Tử vong" else "Còn sống",
            ttv0   = if ntv = null or ns = null then null else Date.Year(ntv) - ns,
            ttv    = if ttv0 = null or ttv0 < 0 or ttv0 > 120 then null else ttv0,
            na     = Ngay(G("Ngày điều trị ARV lần đầu")),
            dARV   = if na = null or nx = null then null else Duration.Days(na - nx),
            ketnoi = if na = null then "Chưa điều trị" else if dARV = null then "Không rõ"
                     else if dARV < 0 then "ARV trước XNKĐ" else if dARV <= 7 then "≤7 ngày"
                     else if dARV <= 30 then "8-30 ngày" else ">30 ngày",
            cd4    = Num(G("Kết quả kiểm tra CD4 lần đầu")),
            gd     = let t = Txt(G("Giai đoạn lâm sàng lần đầu")) in if t = null then "" else t,
            muon   = (cd4 <> null and cd4 < 200) or Text.Contains(gd, "3") or Text.Contains(gd, "4"),
            nm0    = Txt(G("Kết luận chẩn đoán nhiễm mới")),
            nv     = Ngay(G("Ngày XN tải lượng virus gần đây nhất")),
            vl     = Num(G("Tải lượng virus ARV lần gần đây nhất")),
            vl12   = if nv <> null and vl <> null and nv > VL_Tu and nv <= NgayChot then 1 else 0,
            nn     = Ngay(G("Ngày nhập liệu")),
            cu     = Ngay(G("Ngày cập nhật")),
            htct   = let t = Txt(G("Hiện trạng cư trú - Tỉnh Hiện tại")) in if t = null then "Không có thông tin" else t,
            xa0    = Txt(G("Phường/Xã hiện tại")),
            xa     = if xa0 = null then "Không rõ" else xa0,
            cccd   = ChuSo(G("Số CCCD")),
            cmnd   = ChuSo(G("Số CMND")),
            ten    = Txt(G("Họ tên")),
            dsNgay = List.RemoveNulls({nx, na, ntv, nv, cu, nn}),
            lDTDL  = ( List.Contains({"MSM","NCMT","Người bán dâm","Người mua dâm","Tình dục khác giới"}, dt2) and dl2 = "Mẹ truyền sang con" )
                     or ( dt2 = "MSM" and dl2 = "Đường máu" )
                     or ( dt2 = "Không rõ" and dlGoc <> null and Text.Contains(Text.Lower(dlGoc), "đồng giới") )
                     or ( dl2 = "Mẹ truyền sang con" and tcd <> null and tcd >= 18 ),
            // ---- chi tiết lỗi (để rà soát): nêu rõ trường nào, giá trị nào ----
            D      = (d as nullable date) as text => if d = null then "trống" else Date.ToText(d, "dd/MM/yyyy"),
            Ts     = (x as any) as text => if x = null or x = "" then "trống" else Text.From(x),
            DaiSo  = (s as text, can as text) as text => if s = "" then "trống" else Text.From(Text.Length(s)) & " chữ số (cần " & can & ")",
            dtGoc  = Txt(G("Đối tượng")),
            bhyt   = Txt(G("Số thẻ BHYT")),
            dsTen  = {{"Ngày XN khẳng định", nx}, {"Ngày điều trị ARV", na}, {"Ngày tử vong", ntv}, {"Ngày XN tải lượng virus", nv}, {"Ngày cập nhật", cu}, {"Ngày nhập liệu", nn}},
            sauX   = List.Select(dsTen, each _{1} <> null and _{1} > NgayXuat),
            ctNgay = Text.Combine((if nx = null then {"Thiếu ngày XN khẳng định"} else {})
                     & List.Transform(sauX, each _{0} & " " & D(_{1}) & " sau ngày xuất dữ liệu " & D(NgayXuat)), "; "),
            lyDTDL = List.RemoveNulls({
                       if List.Contains({"MSM","NCMT","Người bán dâm","Người mua dâm","Tình dục khác giới"}, dt2) and dl2 = "Mẹ truyền sang con" then "Đối tượng " & dt2 & " nhưng đường lây mẹ truyền sang con" else null,
                       if dt2 = "MSM" and dl2 = "Đường máu" then "Đối tượng MSM nhưng đường lây qua đường máu" else null,
                       if dt2 = "Không rõ" and dlGoc <> null and Text.Contains(Text.Lower(dlGoc), "đồng giới") then "Đối tượng không rõ nhưng đường lây ghi đồng giới" else null,
                       if dl2 = "Mẹ truyền sang con" and tcd <> null and tcd >= 18 then "Lây mẹ truyền sang con nhưng tuổi lúc chẩn đoán là " & Text.From(tcd) else null}),
            ctNS   = "Năm sinh: " & Ts(ns) & (if ns = null then "" else if ns < 1900 then " (trước 1900)" else if ns > NamChot then " (sau năm báo cáo)"
                     else if namcd <> null and ns > namcd then " (sau năm chẩn đoán " & Text.From(namcd) & ")" else ""),
            coGT   = List.RemoveNulls({if cccd <> "" then "CCCD" else null, if cmnd <> "" then "CMND" else null, if bhyt <> null then "BHYT" else null})
        in
        [
            #"Mã BN"               = Txt(G("Mã bệnh nhân")),
            #"Cơ sở ĐT"            = Txt(G("Cơ sở điều trị hiện tại")),
            #"Tỉnh HT"             = let t = Txt(G("Tỉnh/TP hiện tại")) in if t = null then "Không rõ" else t,
            #"Xã HT"               = xa,
            #"Giới"                = gioi,
            #"Năm sinh"            = ns,
            #"Ngày XNKĐ"           = nx,
            #"Năm CĐ"              = namcd,
            #"Tháng CĐ"            = if nx = null then null else Date.Month(nx),
            #"Tuổi CĐ"             = tcd,
            #"Nhóm tuổi CĐ"        = Nhom4(tcd),
            #"Nhóm tuổi 5"         = Nhom5(tcd),
            #"Tuổi hiện tại"       = tht,
            #"Nhóm tuổi HT"        = Nhom4(tht),
            #"Đối tượng 2"         = dt2,
            #"Đường lây 2"         = dl2,
            #"Trạng thái 2"        = tt2,
            #"Ngày TV"             = ntv,
            #"Năm TV"              = if ntv = null then null else Date.Year(ntv),
            #"Nhóm tuổi TV"        = if tt2 = "Tử vong" then Nhom4(ttv) else "",
            #"Nguyên nhân TV"      = if tt2 = "Tử vong" then (let t = Txt(G("Nguyên nhân tử vong")) in if t = null then "Không rõ" else t) else "",
            #"TV ≤12 tháng sau CĐ" = if ntv <> null and nx <> null and Duration.Days(ntv - nx) >= 0 and Duration.Days(ntv - nx) <= 365 then 1 else 0,
            #"Ngày ARV"            = na,
            #"Kết nối ARV"         = ketnoi,
            #"Trạng thái điều trị" = let t = Txt(G("Trạng thái điều trị hiện tại")) in if t = null then "Chưa có thông tin" else t,
            #"CD4 lần đầu"         = cd4,
            #"Chẩn đoán muộn"      = if muon then "Muộn" else if cd4 <> null or gd <> "" then "Không muộn" else "Không có TT",
            #"Nhiễm mới"           = if nm0 = "Nhiễm mới" or nm0 = "Nhiễm lâu" then nm0 else "Không làm XN",
            #"Ngày TLVR gần nhất"  = nv,
            #"TLVR gần nhất"       = vl,
            #"TLVR trong 12 tháng" = vl12,
            #"Ức chế VR"           = if vl12 = 1 and vl < 1000 then 1 else 0,
            #"Loại dịch vụ"        = let t = Txt(G("Loại dịch vụ")) in if t = null then "Không rõ" else t,
            #"Ngoại tỉnh"          = let t = Txt(G("Ngoại tỉnh")) in if t = null then "Không rõ" else t,
            #"Phân loại ca"        = let t = Txt(G("Phân loại ca (Ca chính/phụ)")) in if t = null then "Ca chính" else t,
            #"HTCT tỉnh HT"        = htct,
            #"Trễ nhập liệu (ngày)"= if nn = null or nx = null then null else Duration.Days(nn - nx),
            #"Thiếu CCCD"          = if Text.Length(cccd) = 12 or Text.Length(cmnd) = 9 or Text.Length(cmnd) = 12 then 0 else 1,
            #"Thiếu xã"            = if xa = "Không rõ" then 1 else 0,
            #"Thiếu đối tượng"     = if dt2 = "Không rõ" then 1 else 0,
            #"Thiếu đường lây"     = if dl2 = "Không rõ" then 1 else 0,
            #"HTCT cần rà soát"    = if List.Contains({"Không có thực tế","Mất dấu","Chưa xác định","Không có thông tin"}, htct) then 1 else 0,
            #"Lỗi ĐT–ĐL"           = if lDTDL then 1 else 0,
            #"ARV trước XNKĐ"      = if na <> null and nx <> null and na < nx then 1 else 0,
            #"AIDS thiếu ngày"     = if Txt(G("Tình trạng AIDS")) = "Có" and Ngay(G("Ngày chẩn đoán AIDS")) = null then 1 else 0,
            #"TV trước XNKĐ"       = if ntv <> null and nx <> null and ntv < nx then 1 else 0,
            #"Có ngày TV nhưng còn sống" = if ntv <> null and st = "Còn sống" then 1 else 0,
            #"PNMT giới nam"       = if dt2 = "PNMT" and gioi <> "Nữ" then 1 else 0,
            #"Ngày không hợp lệ"   = if nx = null or List.AnyTrue(List.Transform(dsNgay, each _ > NgayXuat)) then 1 else 0,
            #"Năm sinh không hợp lệ" = if ns = null or ns < 1900 or ns > NamChot or (namcd <> null and ns > namcd) then 1 else 0,
            #"Nghi trùng (HIV INFO)" = if Txt(G("Trạng thái nghi trùng")) = "Có" then 1 else 0,
            #"Không có thực tế nhưng có giấy tờ" = if htct = "Không có thực tế" and (Text.Length(cccd) > 0 or Text.Length(cmnd) > 0 or Txt(G("Số thẻ BHYT")) <> null) then 1 else 0,
            #"Dân tộc 2"           = let d = Txt(G("Dân tộc")) in if d = null then "Không rõ" else if d = "Kinh" then "Kinh" else "Dân tộc thiểu số",
            #"Nhóm tuổi MPH"       = NhomMPH(tcd),
            #"Nhóm tuổi HT 6"      = Nhom6(tht),
            #"Nhóm tuổi TV 6"      = if tt2 = "Tử vong" then Nhom6(ttv) else "",
            #"Khu vực (tỉnh cũ)"   = KhuVuc(Txt(G("Tỉnh/TP hiện tại")), xa0, Txt(G("Mã Phường/Xã hiện tại"))),
            #"Số bản ghi đã gộp"   = let g = G("_gop") in if g = null then 0 else g,
            // chi tiết lỗi (cột CT|<tên cờ>, văn bản) – dùng cho danh sách rà soát; bị loại khỏi DATA
            #"CT|Thiếu CCCD" = "CCCD: " & DaiSo(cccd, "12") & "; CMND: " & DaiSo(cmnd, "9 hoặc 12"),
            #"CT|Thiếu xã" = "Xã/phường hiện tại: trống",
            #"CT|Thiếu đối tượng" = "Đối tượng: " & Ts(dtGoc) & " → không xếp được nhóm",
            #"CT|Thiếu đường lây" = "Đường lây: " & Ts(dlGoc) & " → không xếp được nhóm",
            #"CT|HTCT cần rà soát" = "Hiện trạng cư trú: " & htct,
            #"CT|Lỗi ĐT–ĐL" = Text.Combine(lyDTDL, "; ") & " (đối tượng: " & Ts(dtGoc) & "; đường lây: " & Ts(dlGoc) & ")",
            #"CT|ARV trước XNKĐ" = "Ngày điều trị ARV " & D(na) & " trước ngày XN khẳng định " & D(nx),
            #"CT|AIDS thiếu ngày" = "Tình trạng AIDS: Có – thiếu Ngày chẩn đoán AIDS",
            #"CT|TV trước XNKĐ" = "Ngày tử vong " & D(ntv) & " trước ngày XN khẳng định " & D(nx),
            #"CT|Có ngày TV nhưng còn sống" = "Có ngày tử vong " & D(ntv) & " nhưng trạng thái người nhiễm: " & Ts(st),
            #"CT|PNMT giới nam" = "Đối tượng: phụ nữ mang thai nhưng giới tính: " & Ts(gioi0),
            #"CT|Ngày không hợp lệ" = ctNgay,
            #"CT|Năm sinh không hợp lệ" = ctNS,
            #"CT|Không có thực tế nhưng có giấy tờ" = "Hiện trạng cư trú: Không có thực tế nhưng có " & Text.Combine(coGT, ", "),
            #"CT|Nghi trùng (HIV INFO)" = "HIV INFO đánh dấu Trạng thái nghi trùng = Có",
            // khóa tạm để tìm trùng – bị loại bỏ ở bước 6
            #"_kCCCD"              = if Text.Length(cccd) = 12 then cccd else null,
            #"_kToHop"             = if ten = null then null else Text.Lower(ten) & "|" & (if ns = null then "" else Text.From(ns)) & "|" & gioi,
            #"_kXN"                = if ten = null or ns = null or nx = null then null
                                     else Text.Lower(Text.Combine(List.Select(Text.Split(ten, " "), each _ <> ""), " ")) & "|" & Text.From(ns) & "|" & Date.ToText(nx, "yyyy-MM-dd")
        ],
    // Buffer: tính mỗi hồ sơ 1 lần và giữ đủ cột (kể cả khóa tạm _kCCCD, _kToHop) cho các bước tìm trùng
    Bang = Table.Buffer(Table.FromRecords(List.Transform(Table.ToRecords(CoMa), XuLy))),

    // ---------- 5. Trùng CCCD / trùng tổ hợp Họ tên + Năm sinh + Giới ----------
    // nhóm trùng: ca xử lý = ca có ngày XNKĐ sớm nhất (rồi theo mã BN); các ca còn lại "trùng với" ca xử lý
    DaiDien = (t as table) as text =>
        Text.From(Table.Sort(Table.AddColumn(t, "_s", each if [#"Ngày XNKĐ"] = null then #date(9999,12,31) else [#"Ngày XNKĐ"]),
                             {{"_s", Order.Ascending}, {"Mã BN", Order.Ascending}}){0}[#"Mã BN"]),
    DSMa = (t as table) as list => List.Transform(t[#"Mã BN"], each if _ = null then "?" else Text.From(_)),
    DemCCCD  = Table.Group(Table.SelectRows(Bang, each [_kCCCD] <> null), {"_kCCCD"}, {{"_nC", each Table.RowCount(_), Int64.Type},
                   {"_dsC", DSMa, type list}, {"_repC", DaiDien, type text}}),
    DemToHop = Table.Group(Table.SelectRows(Bang, each [_kToHop] <> null), {"_kToHop"}, {{"_nT", each Table.RowCount(_), Int64.Type},
                   {"_dsT", DSMa, type list}, {"_repT", DaiDien, type text}}),
    J1 = Table.ExpandTableColumn(Table.NestedJoin(Bang, {"_kCCCD"}, DemCCCD, {"_kCCCD"}, "_j1", JoinKind.LeftOuter), "_j1", {"_nC", "_dsC", "_repC"}),
    J2a = Table.ExpandTableColumn(Table.NestedJoin(J1, {"_kToHop"}, DemToHop, {"_kToHop"}, "_j2", JoinKind.LeftOuter), "_j2", {"_nT", "_dsT", "_repT"}),
    // nghi trùng Họ tên + Năm sinh + Ngày XNKĐ: KHÔNG tự gộp, chỉ báo để rà soát
    DemXN = Table.Group(Table.SelectRows(Bang, each [_kXN] <> null), {"_kXN"}, {{"_nX", each Table.RowCount(_), Int64.Type},
                   {"_dsX", DSMa, type list}, {"_repX", DaiDien, type text}}),
    J2 = Table.ExpandTableColumn(Table.NestedJoin(J2a, {"_kXN"}, DemXN, {"_kXN"}, "_j3", JoinKind.LeftOuter), "_j3", {"_nX", "_dsX", "_repX"}),
    ThemTrung0 = Table.AddColumn(Table.AddColumn(J2,
                    "Trùng CCCD",   each if [_nC] <> null and [_nC] > 1 then 1 else 0, Int64.Type),
                    "Trùng tổ hợp", each if [_nT] <> null and [_nT] > 1 then 1 else 0, Int64.Type),
    ThemTrungX = Table.AddColumn(ThemTrung0, "Trùng ngày XNKĐ", each if [_nX] <> null and [_nX] > 1 then 1 else 0, Int64.Type),
    ThemNhom0 = Table.AddColumn(Table.AddColumn(ThemTrungX,
                    "Nhóm trùng CCCD",   each if [#"Trùng CCCD"] = 1 and Text.From([#"Mã BN"]) = [_repC] then 1 else 0, Int64.Type),
                    "Nhóm trùng tổ hợp", each if [#"Trùng tổ hợp"] = 1 and Text.From([#"Mã BN"]) = [_repT] then 1 else 0, Int64.Type),
    ThemNhom = Table.AddColumn(ThemNhom0, "Nhóm trùng ngày XNKĐ", each if [#"Trùng ngày XNKĐ"] = 1 and Text.From([#"Mã BN"]) = [_repX] then 1 else 0, Int64.Type),
    // chi tiết trùng: ca xử lý → trùng với các mã BN nào; ca còn lại → trùng với ca xử lý nào
    Khac = (ds as nullable list, ma as any) as text => Text.Combine(List.RemoveItems(if ds = null then {} else ds, {Text.From(ma)}), ", "),
    ThemCT1 = Table.AddColumn(ThemNhom, "CT|Trùng CCCD", each
                 if [#"Trùng CCCD"] <> 1 then null
                 else if [#"Nhóm trùng CCCD"] = 1 then "Ca xử lý (XNKĐ sớm nhất) – trùng số CCCD với: " & Khac([_dsC], [#"Mã BN"]) & ". Khác họ tên hoặc năm sinh: kiểm tra là cùng 1 người hay nhập sai CCCD"
                 else "Trùng số CCCD với ca xử lý " & [_repC], type text),
    ThemCT2 = Table.AddColumn(ThemCT1, "CT|Trùng ngày XNKĐ", each
                 if [#"Trùng ngày XNKĐ"] <> 1 then null
                 else if [#"Nhóm trùng ngày XNKĐ"] = 1 then "Ca xử lý (mã BN nhỏ nhất) – cùng họ tên + năm sinh + ngày XN khẳng định với: " & Khac([_dsX], [#"Mã BN"]) & ". Không tự gộp: kiểm tra là cùng 1 người (gộp trên HIV INFO) hay 2 người khác nhau"
                 else "Cùng họ tên + năm sinh + ngày XN khẳng định với ca xử lý " & [_repX], type text),
    ThemTrung = Table.AddColumn(ThemCT2, "CT|Trùng tổ hợp", each
                 if [#"Trùng tổ hợp"] <> 1 then null
                 else if [#"Nhóm trùng tổ hợp"] = 1 then "Ca xử lý (XNKĐ sớm nhất) – cùng họ tên + năm sinh + giới với: " & Khac([_dsT], [#"Mã BN"]) & ". Khác CCCD/CMND: kiểm tra là cùng 1 người hay trùng tên"
                 else "Cùng họ tên + năm sinh + giới với ca xử lý " & [_repT], type text),
    CacLoi = {"Lỗi ĐT–ĐL","ARV trước XNKĐ","AIDS thiếu ngày","TV trước XNKĐ","Có ngày TV nhưng còn sống","PNMT giới nam",
              "Ngày không hợp lệ","Năm sinh không hợp lệ","Không có thực tế nhưng có giấy tờ","Nghi trùng (HIV INFO)","Trùng CCCD","Trùng tổ hợp","Trùng ngày XNKĐ"},
    ThemSoLoi = Table.AddColumn(ThemTrung, "Số lỗi", each List.Sum(List.Transform(CacLoi, (c) => Record.Field(_, c))), Int64.Type),
    CacLoiLG = List.FirstN(CacLoi, 9),   // 9 lỗi logic (không gồm 3 cờ trùng lặp)
    ThemSoLoiLG = Table.AddColumn(ThemSoLoi, "Số lỗi logic", each List.Sum(List.Transform(CacLoiLG, (c) => Record.Field(_, c))), Int64.Type),

    // ---------- 6. Cố định thứ tự cột (các công thức Dashboard dựa vào thứ tự này) ----------
    ThuTu = {"Mã BN","Tỉnh HT","Xã HT","Giới","Năm sinh","Ngày XNKĐ","Năm CĐ","Tháng CĐ","Tuổi CĐ","Nhóm tuổi CĐ","Nhóm tuổi 5","Tuổi hiện tại","Nhóm tuổi HT","Đối tượng 2","Đường lây 2","Trạng thái 2","Ngày TV","Năm TV","Nhóm tuổi TV","Nguyên nhân TV","TV ≤12 tháng sau CĐ","Ngày ARV","Kết nối ARV","Trạng thái điều trị","CD4 lần đầu","Chẩn đoán muộn","Nhiễm mới","Ngày TLVR gần nhất","TLVR gần nhất","TLVR trong 12 tháng","Ức chế VR","Loại dịch vụ","Ngoại tỉnh","Phân loại ca","HTCT tỉnh HT","Trễ nhập liệu (ngày)","Thiếu CCCD","Thiếu xã","Thiếu đối tượng","Thiếu đường lây","HTCT cần rà soát","Lỗi ĐT–ĐL","ARV trước XNKĐ","AIDS thiếu ngày","TV trước XNKĐ","Có ngày TV nhưng còn sống","PNMT giới nam","Ngày không hợp lệ","Năm sinh không hợp lệ","Không có thực tế nhưng có giấy tờ","Nghi trùng (HIV INFO)","Trùng CCCD","Trùng tổ hợp","Số lỗi","Dân tộc 2","Nhóm tuổi MPH","Nhóm tuổi HT 6","Nhóm tuổi TV 6","Khu vực (tỉnh cũ)","Số bản ghi đã gộp","Số lỗi logic","Nhóm trùng CCCD","Nhóm trùng tổ hợp","Trùng ngày XNKĐ","Nhóm trùng ngày XNKĐ","Cơ sở ĐT"}
            & List.Select(Table.ColumnNames(ThemSoLoiLG), each Text.StartsWith(_, "CT|")),
    ChonCot = Table.SelectColumns(ThemSoLoiLG, ThuTu),
    KieuDL = Table.TransformColumnTypes(ChonCot, {
        {"Ngày XNKĐ", type date}, {"Ngày TV", type date}, {"Ngày ARV", type date}, {"Ngày TLVR gần nhất", type date},
        {"Năm sinh", Int64.Type}, {"Năm CĐ", Int64.Type}, {"Tháng CĐ", Int64.Type}, {"Tuổi CĐ", Int64.Type},
        {"Tuổi hiện tại", Int64.Type}, {"Năm TV", Int64.Type}, {"CD4 lần đầu", type number}, {"TLVR gần nhất", type number},
        {"Trễ nhập liệu (ngày)", Int64.Type}, {"Số bản ghi đã gộp", Int64.Type}, {"Số lỗi logic", Int64.Type}, {"Nhóm trùng CCCD", Int64.Type}, {"Nhóm trùng tổ hợp", Int64.Type}, {"Trùng ngày XNKĐ", Int64.Type}, {"Nhóm trùng ngày XNKĐ", Int64.Type}}),
    SapXep = Table.Sort(KieuDL, {{"Ngày XNKĐ", Order.Ascending}})
in
    SapXep

// DS_TRUNG – Nhật ký bản ghi trùng đã gộp (CHỈ KẾT NỐI; xuất ra file riêng bằng nút XUẤT DS XÁC MINH)
// Quy tắc: B1 Họ tên+Năm sinh+CCCD → B2 Họ tên+Năm sinh+CMND;
// giữ bản có Ngày XNKĐ sớm nhất, ô trống lấy từ bản cập nhật mới nhất.
let
    Nguon = (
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
    )[Log],
    SapXep = Table.Sort(Nguon, {{"Bước", Order.Ascending}, {"Ca chính (giữ lại)", Order.Ascending}})
in
    SapXep

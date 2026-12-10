// BAN_DO_XA – Bảng tổng hợp theo xã/phường để vẽ bản đồ (easy-map). Chỉ số tổng hợp, KHÔNG có mã BN.
// Tính đến Ngày chốt (CAI_DAT). Mỗi dòng = 1 xã/phường hiện tại; cột Tỉnh/thành phố giúp easy-map ghép đúng xã trùng tên.
let
    NgayChot = Date.From(Excel.CurrentWorkbook(){[Name="NgayChot"]}[Content]{0}[Column1]),
    DauNam   = #date(Date.Year(NgayChot), 1, 1),
    CK_Tu    = #date(Date.Year(NgayChot) - 1, 1, 1),
    CK_Den   = Date.AddYears(NgayChot, -1),
    T12_Tu   = Date.AddDays(Date.AddYears(NgayChot, -1), 1),
    Nguon    = Table.SelectRows(HIV_CLEAN, each [#"Ngày XNKĐ"] <> null and [#"Ngày XNKĐ"] <= NgayChot and [#"Xã HT"] <> "Không rõ"),
    Dem      = (t as table, f as function) as number => Table.RowCount(Table.SelectRows(t, f)),
    Nhom     = Table.Group(Nguon, {"Tỉnh HT", "Xã HT"}, {
        {"Khu vực (tỉnh cũ)", each List.First([#"Khu vực (tỉnh cũ)"]), type text},
        {"Lũy tích HIV", each Table.RowCount(_), Int64.Type},
        {"Còn sống", each Dem(_, each [#"Trạng thái 2"] = "Còn sống"), Int64.Type},
        {"Tử vong", each Dem(_, each [#"Trạng thái 2"] = "Tử vong"), Int64.Type},
        {"Ca mới 12 tháng gần nhất", each Dem(_, each [#"Ngày XNKĐ"] >= T12_Tu), Int64.Type},
        {"Ca mới từ đầu năm", each Dem(_, each [#"Ngày XNKĐ"] >= DauNam), Int64.Type},
        {"Ca mới cùng kỳ năm trước", each Dem(_, each [#"Ngày XNKĐ"] >= CK_Tu and [#"Ngày XNKĐ"] <= CK_Den), Int64.Type},
        {"Còn sống đang điều trị ARV", each Dem(_, each [#"Trạng thái 2"] = "Còn sống" and [#"Trạng thái điều trị"] = "Đang điều trị"), Int64.Type},
        {"Có XN tải lượng virus 12 tháng", each Dem(_, each [#"Trạng thái 2"] = "Còn sống" and [#"Trạng thái điều trị"] = "Đang điều trị" and [#"TLVR trong 12 tháng"] = 1), Int64.Type},
        {"Tải lượng virus < 1000", each Dem(_, each [#"Trạng thái 2"] = "Còn sống" and [#"Trạng thái điều trị"] = "Đang điều trị" and [#"Ức chế VR"] = 1), Int64.Type},
        {"Chẩn đoán muộn (12 tháng)", each Dem(_, each [#"Ngày XNKĐ"] >= T12_Tu and [#"Chẩn đoán muộn"] = "Muộn"), Int64.Type}
    }),
    TyLe     = Table.AddColumn(Nhom, "% điều trị ARV trên người còn sống",
                 each if [#"Còn sống"] = 0 then null else Number.Round([#"Còn sống đang điều trị ARV"] / [#"Còn sống"] * 100, 1), type number),
    DoiTen   = Table.RenameColumns(TyLe, {{"Tỉnh HT", "Tỉnh/thành phố"}, {"Xã HT", "Xã/phường"}}),
    SapXep   = Table.Sort(DoiTen, {{"Tỉnh/thành phố", Order.Ascending}, {"Lũy tích HIV", Order.Descending}})
in
    SapXep

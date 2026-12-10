// HIV_CLEAN – Bảng phân tích ghi ra sheet DATA: đã KHỬ ĐỊNH DANH (Mã BN thay bằng ID thứ tự, không truy ngược được)
let
    Nguon  = HIV_FULL,
    CoSTT  = Table.AddIndexColumn(Nguon, "_i", 1, 1),
    CoID   = Table.AddColumn(CoSTT, "ID", each "ID" & Text.PadStart(Text.From([_i]), 6, "0"), type text),
    BoMa   = Table.RemoveColumns(CoID, {"Mã BN", "Cơ sở ĐT", "_i"} & List.Select(Table.ColumnNames(CoID), each Text.StartsWith(_, "CT|"))),
    ThuTu  = Table.ReorderColumns(BoMa, {"ID"} & List.Select(List.Skip(Table.ColumnNames(Nguon), 1), each _ <> "Cơ sở ĐT" and not Text.StartsWith(_, "CT|")))
in
    ThuTu

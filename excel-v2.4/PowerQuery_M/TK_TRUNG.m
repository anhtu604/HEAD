// TK_TRUNG – Số bản ghi trùng đã gộp theo từng bước (chỉ số tổng hợp, ghi ra sheet TK_TRUNG)
let
    Nguon = DS_TRUNG,
    Nhom  = Table.Group(Nguon, {"Bước"}, {{"Số bản ghi bị gộp", each Table.RowCount(_), Int64.Type}}),
    Du    = Table.Combine({#table(type table [#"Bước" = text, #"Số bản ghi bị gộp" = Int64.Type], {}), Nhom}),
    SapXep = Table.Sort(Du, {{"Bước", Order.Ascending}})
in
    SapXep

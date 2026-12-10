// DM_XA – Danh mục Tỉnh/Xã/Khu vực (tỉnh cũ) lấy từ HIV_CLEAN
let
    Nguon = HIV_CLEAN,
    Chon  = Table.SelectColumns(Nguon, {"Tỉnh HT", "Xã HT", "Khu vực (tỉnh cũ)"}),
    KhongTrung = Table.Distinct(Chon, {"Tỉnh HT", "Xã HT"}),
    SapXep = Table.Sort(KhongTrung, {{"Tỉnh HT", Order.Ascending}, {"Xã HT", Order.Ascending}})
in
    SapXep

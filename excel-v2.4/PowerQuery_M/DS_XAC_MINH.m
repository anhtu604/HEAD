// DS_XAC_MINH – Danh sách hồ sơ có cờ lỗi cần xác minh (CHỈ KẾT NỐI; xuất ra file riêng bằng nút XUẤT DS XÁC MINH)
let
    Nguon = HIV_FULL,
    CacLoi = {"Lỗi ĐT–ĐL","ARV trước XNKĐ","AIDS thiếu ngày","TV trước XNKĐ","Có ngày TV nhưng còn sống","PNMT giới nam","Ngày không hợp lệ","Năm sinh không hợp lệ","Không có thực tế nhưng có giấy tờ","Nghi trùng (HIV INFO)","Trùng CCCD","Trùng tổ hợp","Trùng ngày XNKĐ"},
    CoLoi = Table.SelectRows(Nguon, each [#"Số lỗi"] > 0),
    NoiDung = Table.AddColumn(CoLoi, "Nội dung cần xác minh",
        each Text.Combine(List.Transform(List.Select(CacLoi, (c) => Record.Field(_, c) = 1),
                           (c) => c & ": " & (let t = Record.FieldOrDefault(_, "CT|" & c, null) in if t = null then "" else t)), " | "), type text),
    Chon = Table.SelectColumns(NoiDung, {"Mã BN","Tỉnh HT","Xã HT","Cơ sở ĐT","Năm CĐ","Trạng thái 2","Số lỗi","Nội dung cần xác minh"}),
    SapXep = Table.Sort(Chon, {{"Số lỗi", Order.Descending}, {"Tỉnh HT", Order.Ascending}, {"Xã HT", Order.Ascending}})
in
    SapXep

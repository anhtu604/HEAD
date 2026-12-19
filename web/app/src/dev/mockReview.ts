// Dữ liệu tổng hợp giả cho màn thử. Hạt giống 20304.
export function mockReview(tier: string, unit?: string) {
  const labels = tier === "TINH" ? ["Phường An Lạc", "Xã Bình An", "Xã Tân Phú", "Phường Bình Minh"]
    : tier === "XA" ? ["Phường An Lạc"] : ["Tỉnh An Hòa", "Tỉnh Bình Minh", "Tỉnh Phú Sơn", "Tỉnh Đông Hải"];
  let seed = 20304;
  const make = (label: string, i: number) => {
    const affected = [104, 56, 48, 41][i]!;
    return { label, total: 400 + i * 32, affected,
      counts: [0.27, 0.31, 0.23, 0.04, 0.14, 0.13, 0.02, 0.01, 0.24].map(n => Math.round(affected * n + (seed = seed * 16807 % 2147483647) % 3)) };
  };
  const units = labels.map(make);
  const mean = units.reduce((n, u) => n + u.affected / u.total, 0) / units.length;
  const threshold = mean + Math.sqrt(units.reduce((n, u) => n + (u.affected / u.total - mean) ** 2, 0) / units.length);
  const issues = [
    ["Thiếu/sai ngày XNKĐ", "Ngày XNKĐ trống", "Đối chiếu phiếu khẳng định và bổ sung ngày"],
    ["Lỗi logic", "Ngày ARV trước ngày XNKĐ", "Đối chiếu ngày bắt đầu điều trị"],
    ["Địa bàn", "Xã chưa mapping", "Chọn lại xã hiện tại"],
    ["Tử vong thiếu ngày", "Thiếu ngày tử vong", "Xác minh ngày tử vong với sổ A6"],
    ["Định dạng ngày", "Ngày chuyển GSCB", "Sửa ngày về dd/mm/yyyy"],
  ];
  const rows = tier === "VIEN" || (!unit && tier !== "XA") ? [] : issues.map((issue, i) =>
    [String(i + 2), "Mẫu " + (i + 1), "Hồ sơ giả", "", "", "", unit ?? labels[0], "", ...issue]);
  return { units, years: ["2023", "2024", "2025", "2026"].map(make), mean, threshold, size: rows.length, rows,
    groups: ["Thiếu/sai ngày XNKĐ", "Lỗi logic", "Địa bàn", "Tử vong thiếu ngày", "Định dạng ngày", "Nghi trùng", "Cờ HIV INFO", "Trùng giấy tờ", "Vấn đề"],
    period: "Kỳ 2022–2026 · Ngày chốt 30/11/2026" };
}

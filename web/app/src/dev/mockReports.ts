// Bảng báo cáo bịa cho máy chủ giả khi phát triển (không có trong bản dựng): số liệu, xã, tỉnh đều bịa, đủ dạng bảng của
// tab Báo cáo HEAD 1.0 để xem màn Báo cáo.
import type { ExportResult, Nd30Info, ReportsResult, ReportTable } from "../work/reports";

const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` : "—");
const years = [2022, 2023, 2024, 2025, 2026];
const yoy = (title: string, groups: [string, number][]) =>
  ({
    title: `${title} • So sánh cùng kỳ tháng 1–11 các năm (đến ngày 30/11)`,
    headers: ["Nhóm", ...years.map(String)],
    rows: groups.map(([g, base]) => [g, ...years.map((y, i) => Math.max(0, Math.round(base * (1 + 0.07 * i) - (y % 3))))]),
  }) satisfies ReportTable;

export function mockReports(cutoff: string | null, tierId: string | null = null): ReportsResult {
  const life = cutoff ? cutoff.split("-").reverse().join("/") : "30/11/2026";
  const alive = 4128;
  const dead = 1365;
  const tables: ReportTable[] = [
    {
      title: `1. Tổng quan tính tại ${life}`,
      headers: ["Chỉ số", "Giá trị"],
      rows: [
        ["HIV lũy tích", alive + dead],
        ["Còn sống", alive],
        ["Tử vong", dead],
        ["Tỷ số còn sống/tử vong", "3,02"],
        ["Số xã/phường", 42],
        ["Chưa xác định địa bàn", 17],
      ],
    },
    yoy("2. HIV mới phát hiện và tử vong theo năm", [["Ca mới phát hiện", 212], ["Tử vong", 38]]),
    yoy("3. Ca mới theo giới tính", [["Nam", 148], ["Nữ", 64]]),
    yoy("4. Ca mới theo nhóm tuổi", [["<15", 3], ["15–24", 31], ["25–49", 152], ["≥50", 26]]),
    yoy("5. Ca mới theo đường lây", [["Tình dục khác giới", 98], ["Tình dục đồng giới nam", 71], ["Tiêm chích ma túy", 24], ["Không rõ", 19]]),
    yoy("6. Ca mới theo nhóm đối tượng", [["MSM", 69], ["NCMT", 22], ["Bạn tình", 41], ["Khác", 80]]),
    {
      title: "7. Top 5 xã/phường cao nhất",
      headers: ["Xã/phường", "Còn sống", "Tỷ lệ"],
      rows: [["Phường An Lạc", 412, pct(412, alive)], ["Xã Bình Minh", 305, pct(305, alive)], ["Phường Tân Hòa", 288, pct(288, alive)], ["Xã Phú Thạnh", 241, pct(241, alive)], ["Phường Long Bình", 233, pct(233, alive)]],
    },
    {
      title: "8. 5 xã/phường thấp nhất",
      headers: ["Xã/phường", "Còn sống", "Tỷ lệ"],
      rows: [["Xã Đông Sơn", 4, pct(4, alive)], ["Xã Tây Hưng", 6, pct(6, alive)], ["Xã Mỹ Lộc", 7, pct(7, alive)], ["Xã An Phú", 9, pct(9, alive)], ["Xã Hòa Thuận", 11, pct(11, alive)]],
    },
    {
      title: "9. Người còn sống theo nhóm đối tượng",
      headers: ["Nhóm đối tượng", "Số người", "Tỷ lệ"],
      rows: [["MSM", 1102, pct(1102, alive)], ["NCMT", 986, pct(986, alive)], ["Bạn tình", 744, pct(744, alive)], ["Khác", 1296, pct(1296, alive)]],
    },
    yoy("10. Tử vong theo nhóm tuổi (năm tử vong)", [["<15", 0], ["15–24", 2], ["25–49", 21], ["≥50", 15]]),
    {
      title: "11. Tử vong theo nhóm đối tượng",
      headers: ["Nhóm đối tượng", "Số người", "Tỷ lệ"],
      rows: [["NCMT", 602, pct(602, dead)], ["Bạn tình", 211, pct(211, dead)], ["MSM", 98, pct(98, dead)], ["Khác", 454, pct(454, dead)]],
    },
    {
      title: "12. Tử vong theo nguyên nhân tử vong",
      headers: ["Nguyên nhân", "Số người", "Tỷ lệ"],
      rows: [["Liên quan AIDS", 702, pct(702, dead)], ["Không rõ", 421, pct(421, dead)], ["Khác", 242, pct(242, dead)]],
    },
    {
      title: "13. Gộp trùng 3 bước",
      headers: ["Chỉ số", "Số hồ sơ"],
      rows: [["Hồ sơ thô", 5612], ["Trùng mã bệnh nhân", 41], ["Trùng CCCD", 63], ["Trùng họ tên + năm sinh + giới", 15], ["Còn lại sau gộp", 5493]],
    },
    {
      title: "14. Thiếu thông tin trong số còn sống",
      headers: ["Chỉ số", "Số hồ sơ", "Mẫu số", "Tỷ lệ"],
      rows: [["Thiếu năm sinh", 318, alive, pct(318, alive)], ["Thiếu đối tượng", 207, alive, pct(207, alive)], ["Thiếu đường lây", 96, alive, pct(96, alive)], ["Thiếu xã/phường hiện tại", 17, alive, pct(17, alive)]],
    },
    {
      title: "15. Xét nghiệm nhiễm mới (dữ liệu đã lọc trùng 3 bước)",
      headers: ["Chỉ số", "Số hồ sơ / tỷ lệ"],
      rows: [["Ca mới có ngày XNKĐ", 212], ["Đồng ý làm XN nhiễm mới", 188], ["Có kết quả XN nhanh", 176], ["XN nhanh: nhiễm mới", 23], ["Tỷ lệ nhiễm mới", "13,1%"]],
    },
    {
      title: "17. Lỗi logic và cờ chất lượng (hồ sơ thô còn sống, các mục 6 và 13–15 tính trên toàn bộ hồ sơ thô)",
      headers: ["Mục", "Số hồ sơ", "Tỷ lệ"],
      rows: [["1. Ngày XNKĐ sau ngày tử vong", 4, pct(4, alive)], ["2. Năm sinh ngoài khoảng hợp lệ", 2, pct(2, alive)], ["6. Trùng CCCD khác người", 9, pct(9, 5612)], ["13. CCCD sai độ dài", 31, pct(31, 5612)]],
    },
    {
      title: "18. Top 10 xã/phường có vấn đề chất lượng dữ liệu",
      headers: ["Xã/phường", "Số cờ", "Còn sống", "Cờ / 100 người"],
      rows: [["Phường An Lạc", 61, 412, "14,8"], ["Xã Bình Minh", 44, 305, "14,4"], ["Phường Tân Hòa", 30, 288, "10,4"], ["Xã Phú Thạnh", 19, 241, "7,9"]],
    },
    {
      title: "19. Thời gian chuyển GSCB – ca mới 12 tháng gần nhất",
      headers: ["Thời gian chuyển GSCB", "Số ca", "Tỷ lệ"],
      rows: [["≤ 7 ngày", 121, pct(121, 230)], ["8–30 ngày", 67, pct(67, 230)], ["> 30 ngày", 38, pct(38, 230)], ["Chưa chuyển", 4, pct(4, 230)]],
    },
  ];
  const tierCode = tierId ?? "TINH";
  return {
    fileName: "Bao_cao_HIV_20261213.xlsx",
    chartsFile: `HEAD_BieuDo_${tierCode}_20261213.xlsx`,
    slidesFile: "Trinh_chieu_HIV_20261213.pptx",
    embedFile: "HIV_Dashboard_Nhung_Web_20261213.html",
    nd30: mockNd30(tierId),
    epiCount: 12,
    filters: [],
    tables,
  };
}

/** Như MapPicture.Parse của C#: ảnh bản đồ gửi kèm phải là PNG (base64) có chỉ số và tỷ lệ hợp lệ. */
export function checkMapPictures(maps: unknown): void {
  if (maps == null) return;
  for (const pic of Object.values(maps as Record<string, unknown>)) {
    if (pic == null) continue;
    const { metric, png, ratio } = pic as { metric?: unknown; png?: unknown; ratio?: unknown };
    if (typeof metric !== "string" || typeof png !== "string" || !png.startsWith("iVBORw0KGgo") || typeof ratio !== "number" || !(ratio > 0.05 && ratio < 20)) {
      throw new Error("Ảnh bản đồ không hợp lệ.");
    }
  }
}

export const mockExport = (prefix: string, ext = "xlsx"): ExportResult => ({ saved: true, fileName: `${prefix}20261213.${ext}`, folder: "D:\\Bao cao" });

/** Phần NĐ30 của analysis.reports theo tuyến (tên tệp, thể thức mặc định như C#). */
function mockNd30(tierId: string | null): Nd30Info {
  if (tierId === "XA") return { kind: "xa", title: "Báo cáo tuyến xã", docx: "Bao_cao_HIV_tuyen_xa_20261213.docx", xlsx: "Bao_cao_HIV_tuyen_xa_20261213.xlsx" };
  const central = tierId === "TW";
  const defaults = central
    ? { parentAgency: "BỘ Y TẾ", issuingAgency: "CỤC PHÒNG BỆNH", signerTitle: "CỤC TRƯỞNG" }
    : { parentAgency: "SỞ Y TẾ ......", issuingAgency: "TRUNG TÂM KIỂM SOÁT BỆNH TẬT", signerTitle: "GIÁM ĐỐC" };
  const stem = central ? "Bao_cao_HIV_toan_quoc_20261213" : "Bao_cao_HIV_tuyen_tinh_20261213";
  return { kind: "tier", title: central ? "Báo cáo toàn quốc" : "Báo cáo tuyến tỉnh", docx: `${stem}.docx`, xlsx: `${stem}.xlsx`, header: defaults, defaults };
}

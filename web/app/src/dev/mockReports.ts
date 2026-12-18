// Bảng báo cáo bịa cho máy chủ giả khi phát triển (không có trong bản dựng): số liệu, xã, tỉnh đều bịa, đủ dạng bảng của
// tab Báo cáo HEAD 1.0 để xem màn Báo cáo.
import {
  DEFAULT_TT07_OPTIONS,
  type ExportResult,
  type Nd30Header,
  type Nd30Info,
  type ReportsResult,
  type ReportTable,
  type Tt07Options,
  type Tt07Period,
  type Tt07Result,
  type Tt07Row,
  type Tt07Section,
} from "../work/reports";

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

/** Số liệu giả cho Phụ lục 4 – TT07 trong máy chủ phát triển (phản ánh đầy đủ quý/năm, Đ1–Đ6 và 4 tuyến). */
export function mockTt07(
  cutoff: string | null,
  tier: { id?: string; area?: Record<string, string | null> } | null,
  periodInput?: Tt07Period | null,
  optionsInput?: Tt07Options | null,
  savedHeader?: Nd30Header | null,
): Tt07Result {
  const options: Tt07Options = { ...DEFAULT_TT07_OPTIONS, ...(optionsInput ?? {}) };
  const dataCutoff = cutoff ?? "2026-11-30";
  const period: Tt07Period = periodInput ?? { kind: "quarter", year: 2026, quarter: 3 };
  const pStart = period.kind === "quarter" ? `${period.year}-${String((period.quarter - 1) * 3 + 1).padStart(2, "0")}-01` : `${period.year}-01-01`;
  const endMonth = period.kind === "quarter" ? period.quarter * 3 : 12;
  const endDay = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][endMonth - 1]!;
  const pEnd = `${period.year}-${String(endMonth).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`;
  const effectiveCutoff = dataCutoff < pEnd ? dataCutoff : pEnd;
  const cutoffDisplay = effectiveCutoff.split("-").reverse().join("/");
  const label = period.kind === "quarter" ? `Quý ${period.quarter}/${period.year}` : `Năm ${period.year}`;
  const token = period.kind === "quarter" ? `Q${period.quarter}_${period.year}` : `${period.year}`;

  const tierId = tier?.id ?? "TINH";
  const provName = tier?.area?.provinceName ?? "Tỉnh An Hòa";
  const commName = tier?.area?.communeName ?? "Phường An Lạc";
  const recipient =
    tierId === "XA"
      ? `Trung tâm Kiểm soát bệnh tật ${provName}`
      : tierId === "VIEN"
        ? "Cục Phòng bệnh – Bộ Y tế"
        : tierId === "TW"
          ? "Bộ Y tế"
          : "Cục Phòng bệnh – Bộ Y tế; Viện Pasteur TP. Hồ Chí Minh";

  const headerDefaults: Nd30Header =
    tierId === "XA"
      ? { parentAgency: `ỦY BAN NHÂN DÂN ${commName.toUpperCase()}`, issuingAgency: `TRẠM Y TẾ ${commName.toUpperCase()}`, signerTitle: "TRƯỞNG TRẠM" }
      : tierId === "VIEN"
        ? { parentAgency: "BỘ Y TẾ", issuingAgency: "VIỆN PASTEUR TP. HỒ CHÍ MINH", signerTitle: "VIỆN TRƯỞNG" }
        : tierId === "TW"
          ? { parentAgency: "BỘ Y TẾ", issuingAgency: "CỤC PHÒNG BỆNH", signerTitle: "CỤC TRƯỞNG" }
          : { parentAgency: `SỞ Y TẾ ${provName.toUpperCase()}`, issuingAgency: "TRUNG TÂM KIỂM SOÁT BỆNH TẬT", signerTitle: "GIÁM ĐỐC" };
  const header: Nd30Header = {
    parentAgency: savedHeader?.parentAgency || headerDefaults.parentAgency,
    issuingAgency: savedHeader?.issuingAgency || headerDefaults.issuingAgency,
    signerTitle: savedHeader?.signerTitle || headerDefaults.signerTitle,
  };

  const formulaDescriptions = [
    `Đ1. Ngày phát hiện mới: ${options.d1 === "entry" ? "Ngày nhập liệu" : options.d1 === "transfer" ? "Ngày chuyển GSCB" : "Ngày XNKĐ"}`,
    `Đ2. Ngoại tỉnh: ${options.d2 === "currentVsPerm" ? "Tỉnh hiện tại khác tỉnh thường trú" : options.d2 === "htct" ? "Theo hiện trạng cư trú hiện tại (HTCT)" : "Tỉnh XNKĐ khác tỉnh thường trú"}`,
    `Đ3. Nhiễm mới theo phương cách (RITA = "Nhiễm mới"): ${options.d3 === "recentTestDate" ? "Theo ngày XNNM" : "Theo ngày XNKĐ"}`,
    `Đ4. Tử vong không rõ ngày: ${options.d4 === "exclude" ? "Không tính" : "Không tính mục I–II, tính mục III"}`,
    `Đ5. Phạm vi địa bàn: ${options.d5 === "permanent" ? "Thường trú" : options.d5 === "dxPlace" ? "Nơi XNKĐ" : "Địa bàn hiện tại"}`,
    `Đ6. Giới tính không rõ: ${options.d6 === "exclude" ? "Bỏ khỏi Tổng" : "Tính vào Tổng, ghi chú số ca"}`,
  ];

  const missingRow = (id: string, order: string, rowLabel: string, isSubRow: boolean, missing: string[]): Tt07Row => ({
    id,
    order,
    label: rowLabel,
    isSubRow,
    male: null,
    female: null,
    total: null,
    unknownSex: 0,
    available: false,
    allMissing: true,
    missingColumns: missing,
  });

  // Tuyến xã + Nơi XNKĐ: luôn thiếu cột Xã/Phường nơi XNKĐ -> toàn bảng "Không đủ dữ liệu".
  if (tierId === "XA" && options.d5 === "dxPlace") {
    const miss = ["Xã/Phường nơi XNKĐ"];
    const mkP = (roman: string, title: string): Tt07Section => ({
      id: roman,
      roman,
      title,
      rows: [
        missingRow(`${roman}.1`, "1", "Phát hiện mới", false, miss),
        missingRow(`${roman}.1a`, "", "Trong đó: ngoại tỉnh", true, miss),
        missingRow(`${roman}.2`, "2", "Nhiễm mới theo phương cách", false, miss),
        missingRow(`${roman}.3`, "3", "Tử vong", false, miss),
      ],
    });
    const s3: Tt07Section = {
      id: "III",
      roman: "III",
      title: "Đến cuối kỳ",
      rows: [
        missingRow("III.1", "1", "Lũy tích", false, miss),
        missingRow("III.2", "2", "Còn sống", false, miss),
        missingRow("III.3", "3", "Tử vong", false, miss),
      ],
    };
    return {
      period: { kind: period.kind, year: period.year, quarter: period.kind === "quarter" ? period.quarter : null, label, start: pStart, end: pEnd },
      dataCutoff,
      effectiveCutoff,
      cutoffDisplay,
      recipient,
      docx: `Phu_luc_4_TT07_${token}_20261213.docx`,
      xlsx: `Phu_luc_4_TT07_${token}_20261213.xlsx`,
      header,
      headerDefaults,
      options,
      defaults: DEFAULT_TT07_OPTIONS,
      formulaDescriptions,
      scopeAvailable: false,
      scopeMissingColumns: miss,
      unknownDeathCount: 0,
      availableYears: [2026, 2025, 2024, 2023, 2022],
      filters: [],
      sections: period.kind === "quarter" ? [mkP("I", "Trong quý"), mkP("II", "Từ 01/01 đến cuối kỳ"), s3] : [mkP("II", "Từ 01/01 đến cuối kỳ"), s3],
      notes: ['Không đủ dữ liệu cho phạm vi "Nơi XNKĐ": thiếu cột Xã/Phường nơi XNKĐ.'],
    };
  }

  const d1Shift = options.d1 === "entry" ? -3 : options.d1 === "transfer" ? -1 : 0;
  const d2Shift = options.d2 === "currentVsPerm" ? -4 : options.d2 === "htct" ? -6 : 0;
  const d3Shift = options.d3 === "recentTestDate" ? 2 : 0;
  const d5Shift = options.d5 === "permanent" ? 18 : options.d5 === "dxPlace" ? -24 : 0;
  const unknownDeath = 19;
  const incSex = options.d6 === "includeInTotal";

  const mkRow = (id: string, order: string, rowLabel: string, isSubRow: boolean, m: number, f: number, u: number): Tt07Row => ({
    id,
    order,
    label: rowLabel,
    isSubRow,
    male: m,
    female: f,
    total: incSex ? m + f + u : m + f,
    unknownSex: u,
    available: true,
    allMissing: false,
    missingColumns: [],
  });

  const qScale = period.kind === "quarter" ? period.quarter : 4;
  const sI: Tt07Section = {
    id: "I",
    roman: "I",
    title: "Trong quý",
    rows: [
      mkRow("I.1", "1", "Phát hiện mới", false, 38 + d1Shift, 19, 2),
      mkRow("I.1a", "", "Trong đó: ngoại tỉnh", true, 12 + d2Shift, 6, 1),
      mkRow("I.2", "2", "Nhiễm mới theo phương cách", false, 8 + d3Shift, 4, 0),
      mkRow("I.3", "3", "Tử vong", false, 9, 4, 1),
    ],
  };
  const sII: Tt07Section = {
    id: "II",
    roman: "II",
    title: "Từ 01/01 đến cuối kỳ",
    rows: [
      mkRow("II.1", "1", "Phát hiện mới", false, 38 * qScale + d1Shift * 2, 19 * qScale, 3),
      mkRow("II.1a", "", "Trong đó: ngoại tỉnh", true, 12 * qScale + d2Shift * 2, 6 * qScale, 1),
      mkRow("II.2", "2", "Nhiễm mới theo phương cách", false, 7 * qScale + d3Shift, 4 * qScale, 0),
      mkRow("II.3", "3", "Tử vong", false, 9 * qScale, 4 * qScale, 1),
    ],
  };

  const aliveM = 2810 + d5Shift;
  const aliveF = 1314;
  const aliveU = 4;
  const deadKnownM = 915;
  const deadKnownF = 430;
  const deadKnownU = 1;
  const deadUnkM = 12;
  const deadUnkF = 7;
  const s3DeadM = options.d4 === "includeSection3" ? deadKnownM + deadUnkM : deadKnownM;
  const s3DeadF = options.d4 === "includeSection3" ? deadKnownF + deadUnkF : deadKnownF;
  const s3TotalM = aliveM + deadKnownM + deadUnkM;
  const s3TotalF = aliveF + deadKnownF + deadUnkF;
  const s3TotalU = aliveU + deadKnownU;

  const sIII: Tt07Section = {
    id: "III",
    roman: "III",
    title: "Đến cuối kỳ",
    rows: [
      mkRow("III.1", "1", "Lũy tích", false, s3TotalM, s3TotalF, s3TotalU),
      mkRow("III.2", "2", "Còn sống", false, aliveM, aliveF, aliveU),
      mkRow("III.3", "3", "Tử vong", false, s3DeadM, s3DeadF, deadKnownU),
    ],
  };

  const notes = [
    `Giới tính không rõ (${incSex ? "đã tính vào Tổng" : "đã bỏ khỏi Tổng"}): III.1 Lũy tích: ${s3TotalU} ca (Còn sống: ${aliveU}, Tử vong: ${deadKnownU}).`,
    options.d4 === "includeSection3"
      ? `Có ${unknownDeath} ca tử vong không rõ ngày: không tính vào Mục I–II, đã tính vào Mục III (Tử vong đến cuối kỳ).`
      : `Có ${unknownDeath} ca tử vong không rõ ngày: không tính vào Mục I–II và không tính vào Tử vong Mục III (vẫn nằm trong Lũy tích Mục III).`,
  ];

  return {
    period: { kind: period.kind, year: period.year, quarter: period.kind === "quarter" ? period.quarter : null, label, start: pStart, end: pEnd },
    dataCutoff,
    effectiveCutoff,
    cutoffDisplay,
    recipient,
    docx: `Phu_luc_4_TT07_${token}_20261213.docx`,
    xlsx: `Phu_luc_4_TT07_${token}_20261213.xlsx`,
    header,
    headerDefaults,
    options,
    defaults: DEFAULT_TT07_OPTIONS,
    formulaDescriptions,
    scopeAvailable: true,
    scopeMissingColumns: [],
    unknownDeathCount: unknownDeath,
    availableYears: [2026, 2025, 2024, 2023, 2022],
    filters: [],
    sections: period.kind === "quarter" ? [sI, sII, sIII] : [sII, sIII],
    notes,
  };
}


// Kết quả analysis.run bịa cho máy chủ giả khi phát triển (không có trong bản dựng). Số liệu theo concept, co giãn theo
// bộ lọc để thấy giao diện đổi; tên xã, tỉnh đều bịa.
import type { AnalysisQuery, AnalysisResult, Count, FilterKey, FilterOption } from "../work/analysis";

const COMMUNES = ["Phường An Lạc", "Phường Tân Phú", "Xã Bình Minh", "Phường Hòa Bình", "Xã Long Thạnh", "Xã Phước Hòa", "Phường Phú Lợi", "Xã Thạnh Mỹ", "Xã Đông Hưng", "Phường Bến Gỗ", "Xã Mỹ Lộc"];
const ALIVE = [612, 548, 497, 431, 388, 352, 309, 287, 244, 198, 121];

const opts = (values: string[]): FilterOption[] => values.map((v) => ({ value: v, label: v }));
const scale = (n: number, k: number) => Math.round(n * k);
const counts = (rows: [string, number][], k: number): Count[] => rows.map(([label, v]) => ({ label, value: scale(v, k) }));

export function mockAnalysis(
  q: Partial<AnalysisQuery>,
  tier: { id: string; area: Record<string, string | null> } | null,
  dataset: { fileName: string; exportDate: string; rowCount: number },
): AnalysisResult {
  const filter = q.filter ?? {};
  const province = tier?.area.provinceName ?? "Tỉnh An Hòa";
  const keys = Object.keys(filter) as FilterKey[];
  // Mỗi bộ lọc đang dùng giảm số liệu một nửa; ngày chốt sớm hơn giảm thêm.
  let k = keys.reduce((s, key) => s * (key === "communeKey" ? (filter.communeKey?.length ?? 1) * 0.1 : 0.5), 1);
  if (tier?.id === "XA") k *= 0.08;
  const cutoff = q.cutoff ?? "2026-11-30";
  if (cutoff < "2026-01-01") k *= 0.85;
  const period = q.period ?? { y1: 2022, y2: 2026, m1: 1, m2: 11, full: false };
  const years = Array.from({ length: Math.max(0, period.y2 - period.y1 + 1) }, (_, i) => period.y1 + i);
  const nv = [362, 388, 401, 376, 341, 359, 372, 395, 388, 412];
  const dv = [118, 124, 109, 131, 142, 127, 119, 113, 104, 98];
  const monthShare = (period.m2 - period.m1 + 1) / 12;
  const yearRows = years.map((y, i) => ({
    year: String(y),
    label: String(y),
    newCases: scale(nv[(i + 10 - years.length) % 10]! * (period.full ? 1 : monthShare), k),
    deaths: scale(dv[(i + 10 - years.length) % 10]! * (period.full ? 1 : monthShare), k),
  }));
  const periodNew = yearRows.reduce((s, y) => s + y.newCases, 0);
  const alive = scale(6035, k);
  const dead = scale(2179, k);
  const xa = tier?.id === "XA";

  const options: AnalysisResult["filters"]["options"] = {};
  if (!xa) {
    if (tier?.id !== "TINH") options.province = opts(["Tỉnh An Hòa", "Tỉnh Bình Sơn", "Thành phố Hải Đông"]);
    options.region = opts(["Khu vực trung tâm", "Khu vực ven biển", "Chưa mapping"]);
    options.communeKey = COMMUNES.map((c) => ({ value: `${province}|${c}`, label: c }));
  }
  options.residence = opts(["Đang cư trú", "Đi khỏi địa bàn", "Không có thực tế", "Chưa xác định"]);
  options.sex = opts(["Nam", "Nữ"]);
  options.age = opts(["<15", "15–19", "20–24", "25–49", "50+"]);
  options.risk = opts(["Nghiện chích ma túy", "Phụ nữ bán dâm", "MSM", "Vợ/chồng/bạn tình của người nhiễm", "Khác", "Không rõ"]);

  return {
    dataset,
    inScope: scale(8214, k),
    cutoff,
    defaultCutoff: "2026-11-30",
    lifeCutoff: cutoff,
    period: {
      ...period,
      label: `${period.y1 === period.y2 ? period.y1 : `${period.y1}–${period.y2}`}, tháng ${period.m1}–${period.m2}`,
      comparisonLabel: period.full ? "Cả năm" : `So sánh cùng kỳ tháng ${period.m1}–${period.m2} các năm`,
    },
    dataYears: Array.from({ length: 34 }, (_, i) => 1993 + i),
    filters: { options, applied: filter },
    epi: {
      total: alive + dead,
      alive,
      dead,
      unknownDeath: 0,
      ratio: dead ? (alive / dead).toFixed(2).replace(".", ",") : "–",
      onArt: scale(5275, k),
      notes: scale(37, k) > 0 ? `${scale(37, k)} ca chưa xác định ARV tại mốc báo cáo` : "",
      firstYear: 1993,
      population: xa || filter.communeKey ? null : { value: 3_000_000, perHundredK: (alive / 3_000_000) * 100_000 },
      periodNew,
      periodDeaths: yearRows.reduce((s, y) => s + y.deaths, 0),
      change: yearRows.length >= 2 ? { year: yearRows.at(-1)!.year, previous: yearRows.at(-2)!.year, percent: (yearRows.at(-1)!.newCases / Math.max(1, yearRows.at(-2)!.newCases) - 1) * 100 } : null,
      years: yearRows,
      communes: xa ? [] : COMMUNES.map((c, i) => ({ key: `${province}|${c}`, name: c, province, total: scale(ALIVE[i]! * 1.36, k), alive: scale(ALIVE[i]!, k), dead: scale(ALIVE[i]! * 0.36, k) })),
      bench: xa ? { label: province, total: 8214, alive: 6035, dead: 2179 } : null,
      newAge: counts([["<15", 8], ["15–19", 21], ["20–24", 61], ["25–49", 264], ["50+", 58]], (k * periodNew) / 412),
      newSex: counts([["Nam", 294], ["Nữ", 118]], (k * periodNew) / 412),
      newRoute: counts([["Tình dục khác giới", 190], ["Tình dục đồng giới nam", 128], ["Tiêm chích ma túy", 49], ["Mẹ truyền sang con", 4], ["Không rõ", 41]], (k * periodNew) / 412),
      newRisk: counts([["MSM", 128], ["Vợ/chồng/bạn tình của người nhiễm", 96], ["Nghiện chích ma túy", 49], ["Phụ nữ bán dâm", 17], ["Khác", 80], ["Không rõ", 42]], (k * periodNew) / 412),
      pyramid: [["<18", 21, 14], ["18–29", 402, 141], ["30–44", 1810, 688], ["45–59", 1688, 771], ["60–74", 284, 164], ["75+", 31, 21]].map(([label, m, f]) => ({ label: String(label), male: scale(Number(m), k), female: scale(Number(f), k), unknown: 0 })),
      ethnicity: counts([["Kinh", 5402], ["Khmer", 318], ["Hoa", 164], ["Chăm", 41], ["Không rõ", 72], ["Tày", 38]], k),
    },
    quality: {
      records: scale(8526, k),
      alive: scale(6035, k),
      aliveIssue: scale(531, k),
      anyIssue: scale(744, k),
      dedup: { total: scale(312, k), cccd: scale(201, k), cmnd: scale(64, k), xnkd: scale(47, k) },
      cccdChecked: true,
      cccdInvalid: scale(128, k),
      cccdPresent: scale(5810, k),
      cccdConflict: scale(13, k),
      suspectAvailable: true,
      suspect: scale(86, k),
      suspectGroups: scale(41, k),
      secondary: scale(37, k),
      missing: [
        { label: "Thiếu cả CMND/CCCD", count: scale(96, k), base: scale(6035, k) },
        { label: "Thiếu Xã/Phường hiện tại", count: scale(58, k), base: scale(6035, k) },
        { label: "Thiếu Hiện trạng cư trú – Tỉnh hiện tại", count: scale(23, k), base: scale(6035, k) },
        { label: "Thiếu Hiện trạng cư trú – Tỉnh thường trú", count: 0, base: scale(6035, k) },
        { label: "Thiếu thông tin dân tộc", count: scale(44, k), base: scale(6035, k) },
        { label: "Thiếu/Không rõ đối tượng", count: scale(171, k), base: scale(6035, k) },
        { label: "Thiếu/không có/không rõ đường lây hoặc đường lây không hợp lý", count: scale(214, k), base: scale(6035, k) },
        { label: "Thiếu/sai ngày XNKĐ", count: scale(9, k), base: scale(8214, k) },
      ],
      logic: [
        ["Không có thực tế nhưng có số CCCD/CMND/BHYT", 39],
        ["Đối tượng nguy cơ không phù hợp với đường lây truyền", 87],
        ["Ngày bắt đầu điều trị ARV trước ngày XN khẳng định", 18],
        ["Tình trạng AIDS nhưng thiếu ngày chẩn đoán AIDS", 31],
        ["Ngày tử vong trước ngày XN khẳng định", 0],
        ["Có ngày tử vong nhưng trạng thái vẫn còn sống", 0],
        ["Phụ nữ mang thai nhưng giới tính không phải nữ", 0],
        ["MSM nhưng giới tính không phải nam", 3],
        ["Thiếu ngày XN khẳng định hoặc có ngày sau ngày xuất dữ liệu", 0],
        ["Năm sinh không hợp lệ", 7],
        ["HTCT “Đang điều trị không yêu cầu rà soát” nhưng trạng thái điều trị hiện tại không phải Đang điều trị/Chuyển đi", 64],
        ["Trạng thái điều trị hiện tại là Tử vong nhưng người nhiễm còn sống", 2],
        ["HTCT “Đang điều trị” (tỉnh hiện tại/thường trú) nhưng người nhiễm đã tử vong", 0],
        ["HTCT “Không có thực tế” nhưng người nhiễm đã tử vong (có ngày tử vong)", 0],
        ["Tử vong không rõ ngày (thiếu hoặc sai ngày tử vong)", 0],
      ].map(([label, n], i) => ({ label: String(label), count: scale(Number(n), k), allRecords: [5, 12, 13, 14].includes(i) })),
      logicAny: scale(241, k),
      xnnm: { years: `${period.y1}–${period.y2}`, steps: counts([["Ca mới có ngày XNKĐ", 1874], ["Đồng ý làm XN nhiễm mới", 1520], ["Có kết quả XN nhanh", 1466], ["XN nhanh: nhiễm mới", 212], ["Kết luận nhiễm mới", 188]], k) },
    },
  };
}

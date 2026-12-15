// Kết quả analysis.run bịa cho máy chủ giả khi phát triển (không có trong bản dựng). Số liệu theo concept, co giãn theo
// bộ lọc để thấy giao diện đổi; tên xã, tỉnh đều bịa.
import type { AnalysisQuery, AnalysisResult, Count, FilterKey, FilterOption } from "../work/analysis";
import type { MapData, MapScale, MapShapes } from "../work/communeMap";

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
        { id: "missing.0", label: "Thiếu cả CMND/CCCD", count: scale(96, k), base: scale(6035, k) },
        { id: "missing.1", label: "Thiếu Xã/Phường hiện tại", count: scale(58, k), base: scale(6035, k) },
        { id: "missing.2", label: "Thiếu Hiện trạng cư trú – Tỉnh hiện tại", count: scale(23, k), base: scale(6035, k) },
        { id: "missing.3", label: "Thiếu Hiện trạng cư trú – Tỉnh thường trú", count: 0, base: scale(6035, k) },
        { id: "missing.4", label: "Thiếu thông tin dân tộc", count: scale(44, k), base: scale(6035, k) },
        { id: "missing.5", label: "Thiếu/Không rõ đối tượng", count: scale(171, k), base: scale(6035, k) },
        { id: "missing.6", label: "Thiếu/không có/không rõ đường lây hoặc đường lây không hợp lý", count: scale(214, k), base: scale(6035, k) },
        { id: null, label: "Thiếu/sai ngày XNKĐ", count: scale(9, k), base: scale(8214, k) },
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
      ].map(([label, n], i) => ({ id: `logic.${i}`, label: String(label), count: scale(Number(n), k), allRecords: [5, 12, 13, 14].includes(i) })),
      logicAny: scale(241, k),
      xnnm: { years: `${period.y1}–${period.y2}`, steps: counts([["Ca mới có ngày XNKĐ", 1874], ["Đồng ý làm XN nhiễm mới", 1520], ["Có kết quả XN nhanh", 1466], ["XN nhanh: nhiễm mới", 212], ["Kết luận nhiễm mới", 188]], k) },
    },
    map: mockMap(province, k, filter.communeKey, cutoff),
  };
}

// Bản đồ bịa: lưới lệch cố định 6 × 2 (bỏ một ô) cho 11 xã của tỉnh bịa, khóa "00".
const jit = (a: number, b: number) => (Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1;
const corner = (i: number, j: number) => [130 + i * 95 + jit(i, j) * 22, 150 + j * 210 + jit(j + 3, i + 7) * 30];

export function mockMapShapes(province = "Tỉnh An Hòa"): MapShapes {
  const units = COMMUNES.map((name, n) => {
    const i = n % 6;
    const j = Math.floor(n / 6);
    const pts = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)].map(([x, y]) => [Math.round(x!), Math.round(y!)]);
    const d = `M${pts[0]![0]} ${pts[0]![1]}` + pts.slice(1).map((p, k) => `l${p[0]! - pts[k]![0]!} ${p[1]! - pts[k]![1]!}`).join("") + "z";
    const xs = pts.map((p) => p[0]!);
    const ys = pts.map((p) => p[1]!);
    return { code: String(10000 + n), name, province, region: "Khu vực bịa", island: false, d, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  return { key: "00", island: false, insets: [], labels: [], units };
}

function mockScale(max: number): MapScale {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((a) => Math.ceil(max / a) <= 5) ?? Math.ceil(max / 5);
  const n = Math.max(1, Math.ceil(Math.max(max, 1) / step));
  const labels = Array.from({ length: n }, (_, a) => (step === 1 ? `${a + 1} ca` : `${(a * step + 1).toLocaleString("vi-VN")}–${((a + 1) * step).toLocaleString("vi-VN")} ca`));
  return { step, labels, palette: labels.map((_, r) => (n === 1 ? 2 : Math.round((r * 4) / (n - 1)))) };
}

function mockMap(province: string, k: number, communeKeys: string[] | undefined, cutoff: string): MapData {
  const keys = COMMUNES.map((c) => [`${province}|${c}`]);
  const inFilter = keys.map((key) => !communeKeys || communeKeys.length === 0 || communeKeys.includes(key[0]!));
  const per = (f: number) => ALIVE.map((v, i) => (inFilter[i] ? Math.round(v * f * Math.max(k, 0.05)) : null));
  const count = (id: string, label: string, f: number) => {
    const values = per(f);
    return { id, label, kind: "count" as const, values, scale: mockScale(Math.max(0, ...values.map((v) => v ?? 0))) };
  };
  const common = { key: "00", provinces: [province], unmatched: Math.round(37 * k), latest: cutoff, inFilter, communeKeys: keys };
  return {
    epi: {
      ...common,
      metrics: [
        count("cumulative", "Lũy tích", 1.36),
        count("alive", "Còn sống", 1),
        count("dead", "Tử vong", 0.36),
        count("period", "Ca mới trong kỳ báo cáo (Bộ lọc chung)", 0.07),
        count("new12", "Ca mới 12 tháng gần nhất", 0.05),
        count("ytd", "Ca mới từ đầu năm", 0.045),
        count("prevYtd", "Ca mới cùng kỳ năm trước", 0.04),
        count("aliveArt", "Còn sống đang điều trị ARV", 0.87),
        { id: "arvPct", label: "Tỷ lệ điều trị ARV trên người còn sống", kind: "percent", values: ALIVE.map((_, i) => (inFilter[i] ? 62 + ((i * 7) % 35) : null)) },
        count("vlSuppressed", "Có tải lượng virus dưới 1.000", 0.8),
        count("late12", "Chẩn đoán muộn trong 12 tháng gần nhất", 0.012),
      ],
    },
    quality: {
      ...common,
      fields: [
        ["missId", "Thiếu cả CCCD/CMND", 0.04],
        ["missRoute", "Thiếu/không rõ hoặc không hợp lý đường lây", 0.09],
        ["resReview", "HTCT cần rà soát", 0.02],
        ["flag", "Có cờ lỗi logic hoặc trùng", 0.14],
      ].map(([id, label, f]) => {
        const den = ALIVE.map((v, i) => (inFilter[i] ? Math.round(v * Math.max(k, 0.05)) : 0));
        const bad = den.map((d, i) => Math.round(d * Number(f) * (0.3 + ((i * 37) % 17) / 10)));
        return {
          id: String(id),
          label: String(label),
          available: true,
          values: den.map((d, i) => (inFilter[i] && d > 0 ? (100 * bad[i]!) / d : null)),
          denominators: den,
          bad,
        };
      }),
    },
  };
}

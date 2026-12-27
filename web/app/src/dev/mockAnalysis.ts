// Kết quả analysis.run bịa cho máy chủ giả khi phát triển (không có trong bản dựng). Số liệu theo concept, co giãn theo
// bộ lọc để thấy giao diện đổi; tên xã, tỉnh đều bịa.
import type {
  AnalysisQuery,
  AnalysisResult,
  CompareBlock,
  Count,
  EpiChart,
  EpiChartId,
  FilterKey,
  FilterOption,
  FunnelStep,
  KpiAvailability,
  KpiFieldAvailability,
  KvpnInputs,
  Movement,
  MovementRow,
} from "../work/analysis";
import type { MapData, MapScale, MapShapes } from "../work/communeMap";
import type { PhcrParams } from "../work/issues";

const COMMUNES = ["Phường An Lạc", "Phường Tân Phú", "Xã Bình Minh", "Phường Hòa Bình", "Xã Long Thạnh", "Xã Phước Hòa", "Phường Phú Lợi", "Xã Thạnh Mỹ", "Xã Đông Hưng", "Phường Bến Gỗ", "Xã Mỹ Lộc"];
const ALIVE = [612, 548, 497, 431, 388, 352, 309, 287, 244, 198, 121];

const opts = (values: string[]): FilterOption[] => values.map((v) => ({ value: v, label: v }));
const scale = (n: number, k: number) => Math.round(n * k);
const counts = (rows: [string, number][], k: number): Count[] => rows.map(([label, v]) => ({ label, value: scale(v, k) }));
const REGIONS = ["Thành phố An Hòa cũ", "Long Thạnh cũ", "Bình Minh cũ", "Mỹ Lộc cũ"];
const XNNM_STEPS: [string, number][] = [["Ca mới có ngày XNKĐ", 1874], ["Đồng ý làm XN nhiễm mới", 1520], ["Có kết quả XN nhanh", 1466], ["XN nhanh: nhiễm mới", 212], ["Kết luận nhiễm mới", 188]];

/** Chuỗi XNNM: chia số của cả kỳ cho từng năm (năm sau nhiều hơn chút) để cộng lại đúng tổng như C#. */
function mockXnnm(period: { y1: number; y2: number }, k: number) {
  const years = Array.from({ length: period.y2 - period.y1 + 1 }, (_, i) => period.y1 + i);
  const weights = years.map((_, i) => 1 + i * 0.15);
  const sum = weights.reduce((a, b) => a + b, 0);
  const byYear = years.map((year, i) => ({ year, values: XNNM_STEPS.map(([, v]) => Math.floor((scale(v, k) * weights[i]!) / sum)) }));
  const last = byYear.at(-1);
  if (last) XNNM_STEPS.forEach(([, v], j) => (last.values[j]! += scale(v, k) - byYear.reduce((a, y) => a + y.values[j]!, 0)));
  return { years: `${period.y1}–${period.y2}`, steps: counts(XNNM_STEPS, k), byYear };
}

/** Hai năm cuối kỳ theo nhóm (số giả): chia theo tỷ trọng, phần dư dồn vào nhóm đầu để cộng đúng tổng. */
function mockMovement(years: { year: string; newCases: number }[], full: boolean, tierId?: string): Movement | null {
  const [a, b] = years.slice(-2);
  if (!a || !b) return null;
  const rows = (parts: [string, number, number][]): MovementRow[] => {
    const out = parts.map(([label, x, y]) => ({ label, before: Math.floor(a.newCases * x), after: Math.floor(b.newCases * y), unknown: /^(Không rõ|Chưa xác định)/.test(label) }));
    out[0]!.before += a.newCases - out.reduce((n, r) => n + r.before, 0);
    out[0]!.after += b.newCases - out.reduce((n, r) => n + r.after, 0);
    return out.sort((p, q) => Number(p.unknown) - Number(q.unknown) || q.after - q.before - (p.after - p.before));
  };
  const groups: Movement["groups"] = [
    { id: "risk", label: "Nhóm đối tượng", rows: rows([["MSM", 0.29, 0.32], ["Khác", 0.2, 0.198], ["Người bán dâm", 0.04, 0.04], ["Bạn tình/vợ chồng NN HIV", 0.237, 0.22], ["NCMT", 0.152, 0.122], ["Không rõ", 0.082, 0.1]]) },
    { id: "age", label: "Nhóm tuổi", rows: rows([["25–49", 0.66, 0.64], ["20–24", 0.12, 0.15], ["15–19", 0.04, 0.05], ["50+", 0.16, 0.14], ["<15", 0.02, 0.02]]) },
    { id: "route", label: "Đường lây", rows: rows([["Tình dục", 0.76, 0.79], ["Đường máu", 0.15, 0.12], ["Mẹ truyền sang con", 0.01, 0.01], ["Không rõ", 0.08, 0.08]]) },
  ];
  if (tierId !== "XA") {
    const province = tierId === "TW" || tierId === "VIEN";
    const names = province ? PROVINCES : COMMUNES;
    groups.push({ id: "area", label: province ? "Tỉnh, thành phố" : "Xã, phường",
      rows: rows([...names.map((n, i): [string, number, number] => [n, 0.95 / names.length, (0.95 / names.length) * (1 + ((i * 7) % 5 - 2) / 12)]), ["Chưa xác định địa bàn", 0.02, 0.02]]) });
  }
  return { previous: a.year, year: b.year, before: a.newCases, after: b.newCases, comparable: !full, groups: full ? [] : groups };
}

function mockAvailability(missingCols: Set<string>): KpiAvailability {
  const hasDx = !missingCols.has("dx");
  const hasDeath = !missingCols.has("death");
  const hasLife = hasDeath || !missingCols.has("status");
  const hasArv = !missingCols.has("arv");
  const hasCommune = !missingCols.has("commune");
  const check = (...reqs: [boolean, string][]): KpiFieldAvailability => {
    const missing = reqs.filter(([ok]) => !ok).map(([, label]) => label);
    return { available: missing.length === 0, missing };
  };
  return {
    total: check([hasDx, "Ngày XNKĐ"]),
    alive: check([hasDx, "Ngày XNKĐ"], [hasLife, "Ngày tử vong hoặc Trạng thái người nhiễm"]),
    dead: check([hasDx, "Ngày XNKĐ"], [hasDeath, "Ngày tử vong"]),
    ratio: check([hasDx, "Ngày XNKĐ"], [hasDeath, "Ngày tử vong"]),
    periodNew: check([hasDx, "Ngày XNKĐ"]),
    periodDeaths: check([hasDx, "Ngày XNKĐ"], [hasDeath, "Ngày tử vong"]),
    onArt: check([hasDx, "Ngày XNKĐ"], [hasArv, "Ngày điều trị ARV"], [hasLife, "Ngày tử vong hoặc Trạng thái người nhiễm"]),
    population: check([hasDx, "Ngày XNKĐ"], [hasLife, "Ngày tử vong hoặc Trạng thái người nhiễm"]),
    places: check([hasDx, "Ngày XNKĐ"], [hasCommune, "Xã/Phường hiện tại"]),
  };
}

export function mockAnalysis(
  q: Partial<AnalysisQuery>,
  tier: { id: string; area: Record<string, string | null> } | null,
  dataset: { fileName: string; exportDate: string; rowCount: number },
  kvpn?: KvpnInputs,
  missingCols: Set<string> = new Set(),
  popOverrides?: ReadonlyMap<string, number>,
  phcr?: PhcrParams,
  estimates?: ReadonlyMap<string, number>,
): AnalysisResult {
  const filter = q.filter ?? {};
  const province = tier?.area.provinceName ?? "Tỉnh An Hòa";
  const keys = Object.keys(filter) as FilterKey[];
  // Mỗi bộ lọc đang dùng giảm số liệu một nửa; ngày chốt sớm hơn giảm thêm.
  let k = keys.reduce((s, key) => s * (filter[key]?.length === 0 ? 0 : key === "communeKey" ? (filter.communeKey?.length ?? 1) * 0.1 : 0.5), 1);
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
  const total = alive + dead;
  const xa = tier?.id === "XA";
  const availability = mockAvailability(missingCols);
  const secondaryCount = scale(37, k);
  const dedupTotal = scale(312, k);
  const missingDx = scale(9, k);
  const outOfCutoff = scale(18, k);
  const readCount = total + missingDx + outOfCutoff + dedupTotal + secondaryCount;
  const funnel: FunnelStep[] = [
    { id: "funnel.read", label: "Dòng trong phạm vi", title: "Số dòng trong phạm vi", count: readCount, kind: "read" },
    { id: "funnel.secondary", label: "Bỏ ca phụ", title: "Ca phụ đã loại", count: secondaryCount, kind: "drop" },
    { id: "funnel.dedup", label: "Gộp trùng", title: "Bản ghi trùng đã gộp", count: dedupTotal, kind: "drop" },
    { id: "funnel.missingDx", label: "Thiếu/sai ngày XNKĐ", title: "Thiếu/sai ngày XNKĐ", count: missingDx, kind: "drop" },
    { id: "funnel.outOfCutoff", label: "Ngoài kỳ, ngày chốt", title: "Ngoài kỳ, sau ngày chốt", count: outOfCutoff, kind: "drop" },
    { id: "funnel.counted", label: "Số tính", title: "Số hồ sơ tính (lũy tích)", count: total, kind: "result" },
  ];
  const communeCount = k === 0 ? 0 : (filter.communeKey?.length ?? (xa ? 1 : COMMUNES.length));
  const unmapped = xa ? 0 : scale(37, k);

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
  if (!missingCols.has("route")) options.route = opts(["Tình dục", "Đường máu", "Mẹ truyền sang con", "Không rõ"]);
  if (!missingCols.has("ethnicity")) options.ethnicity = opts(["Kinh", "Dân tộc thiểu số", "Ba Na", "Chăm", "Hoa", "Khmer", "Tày", "Không rõ"]);
  if (!missingCols.has("status") || !missingCols.has("death")) options.lifeStatus = opts(["Còn sống", "Tử vong", "Tử vong không rõ ngày"]);
  if (!missingCols.has("artStatus")) options.artStatus = opts(["Đang điều trị", "Bỏ trị", "Chưa điều trị", "Chuyển đi", "Tử vong"]);
  if (!missingCols.has("aids")) options.aids = opts(["Có AIDS", "Không ghi nhận AIDS"]);
  if (!missingCols.has("diagnosisFacility")) {
    options.diagnosisFacility = opts(["CDC tỉnh An Hòa", "Bệnh viện Đa khoa tỉnh", "Bệnh viện Nhiệt đới", "TTYT Long Thạnh", "Không rõ"]);
  }
  if (!missingCols.has("treatmentFacility")) {
    options.treatmentFacility = opts(["OPC An Lạc", "OPC Bình Minh", "OPC Hòa Bình", "OPC Long Thạnh", "Không rõ"]);
  }
  if (!missingCols.has("screeningFacility")) {
    options.screeningFacility = opts(["BV Đa khoa tỉnh An Hòa", "TTYT Long Thạnh", "Phòng khám An Lạc", "Bệnh viện Phổi tỉnh", "Không rõ"]);
  }
  if (!missingCols.has("screeningProvince")) {
    options.screeningProvince = opts(["Tỉnh An Hòa", "Tỉnh Bình Sơn", "Thành phố Hải Đông", "Không xác định"]);
  }

  const popProvinces =
    filter.province && filter.province.length > 0
      ? [...filter.province].sort()
      : tier?.id === "VIEN" || tier?.id === "TW"
        ? ["Thành phố Hải Đông", "Tỉnh An Hòa", "Tỉnh Bình Sơn"]
        : [province];
  const subProvince = xa || filter.communeKey !== undefined || filter.region !== undefined;
  const popKey = subProvince
    ? JSON.stringify([tier?.id, tier?.area, popProvinces, filter.region?.slice().sort(), filter.communeKey?.slice().sort()])
    : popProvinces.join("|");
  const popDefault = subProvince ? 0 : popProvinces.length * 3_000_000;
  const overridden = Boolean(popOverrides?.has(popKey));
  const popValue = overridden ? popOverrides!.get(popKey)! : popDefault;
  const populationInfo = { key: popKey, default: popDefault, value: popValue, overridden, missing: [] as string[], subProvince };

  return {
    dataset,
    inScope: scale(8214, xa ? 0.08 : 1),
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
      total,
      alive,
      dead: availability.dead.available ? dead : 0,
      unknownDeath: 0,
      ratio: availability.ratio.available && dead ? (alive / dead).toFixed(2).replace(".", ",") : "–",
      onArt: availability.onArt.available ? scale(5275, k) : 0,
      communeCount,
      unmapped,
      availability,
      funnel,
      notes: scale(37, k) > 0 ? `${scale(37, k)} ca chưa xác định ARV tại mốc báo cáo` : "",
      firstYear: 1993,
      population:
        overridden || !subProvince
          ? {
              value: popValue,
              perHundredK: (alive / popValue) * 100_000,
              key: popKey,
              default: popDefault,
              overridden,
              missing: [],
            }
          : null,
      populationInfo,
      ...(!xa && tier ? { cascade: {
        key: popKey, estimate: estimates?.get(popKey) ?? null, alive, treated: scale(5275, k), suppressed: scale(4830, k),
        rates: [estimates?.get(popKey) ? alive / estimates.get(popKey)! : null, alive ? scale(5275, k) / alive : null,
          scale(5275, k) ? scale(4830, k) / scale(5275, k) : null],
        lacking: [[alive, estimates?.get(popKey) ?? 0], [scale(5275, k), alive], [scale(4830, k), scale(5275, k)]]
          .map(([part, whole]) => (whole ? Math.max(0, Math.ceil(0.95 * whole) - part!) : null)),
        tested: scale(5010, k), interpretable: scale(5000, k),
      } } : {}),
      periodNew,
      periodDeaths: availability.periodDeaths.available ? yearRows.reduce((s, y) => s + y.deaths, 0) : 0,
      change: yearRows.length >= 2 && k > 0 ? { year: yearRows.at(-1)!.year, previous: yearRows.at(-2)!.year, percent: (yearRows.at(-1)!.newCases / Math.max(1, yearRows.at(-2)!.newCases) - 1) * 100 } : null,
      movement: mockMovement(yearRows, period.full, tier?.id),
      years: yearRows,
      communes: xa || k === 0 ? [] : COMMUNES.map((c, i) => ({ key: `${province}|${c}`, name: c, province, total: scale(ALIVE[i]! * 1.36, k), alive: scale(ALIVE[i]!, k), dead: scale(ALIVE[i]! * 0.36, k) })),
      bench: xa ? { label: province, total: 8214, alive: 6035, dead: 2179 } : null,
      newAge: counts([["<15", 8], ["15–19", 21], ["20–24", 61], ["25–49", 264], ["50+", 58]], (k * periodNew) / 412),
      newSex: counts([["Nam", 294], ["Nữ", 118]], (k * periodNew) / 412),
      newRoute: counts([["Tình dục khác giới", 190], ["Tình dục đồng giới nam", 128], ["Tiêm chích ma túy", 49], ["Mẹ truyền sang con", 4], ["Không rõ", 41]], (k * periodNew) / 412),
      newRisk: counts([["MSM", 128], ["Vợ/chồng/bạn tình của người nhiễm", 96], ["Nghiện chích ma túy", 49], ["Phụ nữ bán dâm", 17], ["Khác", 80], ["Không rõ", 42]], (k * periodNew) / 412),
      pyramid: [["<18", 21, 14], ["18–29", 402, 141], ["30–44", 1810, 688], ["45–59", 1688, 771], ["60–74", 284, 164], ["75+", 31, 21]].map(([label, m, f]) => ({ label: String(label), male: scale(Number(m), k), female: scale(Number(f), k), unknown: 0 })),
      ethnicity: counts([["Kinh", 5402], ["Khmer", 318], ["Hoa", 164], ["Chăm", 41], ["Không rõ", 72], ["Tày", 38], ["Nùng", 21], ["Mường", 17], ["Thái", 12], ["Ê Đê", 9], ["Gia Rai", 6], ["Ba Na", 4], ["Xơ Đăng", 2]], k),
      provinces:
        (tier?.id === "VIEN" || tier?.id === "TW") && k > 0
          ? PROVINCES.map((name, i) => ({ key: name, name, province: "", total: scale(PROV_ALIVE[i]! * 1.4, k), alive: scale(PROV_ALIVE[i]!, k), dead: scale(PROV_ALIVE[i]! * 0.4, k) }))
          : [],
      charts: mockCharts(yearRows, k, tier?.id ?? "TINH", period),
      compare: mockCompare(tier?.id ?? "TINH", province, alive, dead, cutoff, kvpn),
    },
    quality: {
      records: scale(8526, k),
      alive: scale(6035, k),
      aliveIssue: scale(531, k),
      anyIssue: scale(744, k),
      dedup: {
        total: scale(312, k),
        cccd: scale(201, k),
        cmnd: scale(64, k),
        xnkd: scale(47, k),
        groups: { cccd: scale(180, k), cmnd: scale(58, k), xnkd: scale(41, k) },
      },
      cccdChecked: true,
      cccdInvalid: scale(128, k),
      cccdPresent: scale(5810, k),
      cccdConflict: scale(13, k),
      suspectAvailable: true,
      suspect: scale(86, k),
      suspectGroups: scale(41, k),
      secondary: scale(37, k),
      keepSecondary: false,
      unmerged: 0,
      exclusions: 0,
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
      xnnm: mockXnnm(period, k),
      dateWarnings: k === 1 ? ["Ngày XN khẳng định (cột “Ngày XNKĐ”): 12 ô có thể ghi tháng trước ngày.", "Ngày XN khẳng định (cột “Ngày XNKĐ”): 3 ô không đọc được ngày."] : [],
      suspectFlag: scale(19, k),
      recent: { tested: scale(1466, k), tbAids: scale(108, k), rtri: scale(212, k), rtriNoConclusion: scale(24, k) },
      sites: [
        ["Bệnh viện Phổi tỉnh", [9, 11, 8, 12, 7]],
        ["Trung tâm Kiểm soát bệnh tật tỉnh", [4, 6, 5, 3, 6]],
        ["Bệnh viện Đa khoa tỉnh", [2, 3, 4, 5, 3]],
        ["Trung tâm Y tế khu vực Long Thạnh", [1, 2, 0, 3, 2]],
        ["Trạm Y tế xã Phước Hòa", [0, 1, 2, 1, 0]],
        ["Bệnh viện Quân y 7", [1, 0, 1, 0, 1]],
        ["Phòng khám ngoại trú An Lạc", [0, 1, 0, 1, 1]],
        ["Trạm Y tế phường Hòa Bình", [1, 0, 0, 1, 0]],
        ["Bệnh viện Nhi tỉnh", [0, 0, 1, 0, 0]],
      ].flatMap(([site, n]) => (n as number[]).map((c, i) => ({ site: String(site), year: 2022 + i, count: scale(c, k) })).filter((s) => s.count > 0)),
      transfer: { base: scale(431, k), labels: ["≤7 ngày", "8–30 ngày", "31–90 ngày", ">90 ngày"], counts: [scale(181, k), scale(139, k), scale(58, k), scale(24, k)] },
      communes: COMMUNES.map((name, i) => {
        const alive = scale(ALIVE[i]!, k);
        const f = 0.04 + ((i * 37) % 19) / 100;
        return { key: `${province}|${name}`, name, region: REGIONS[i % REGIONS.length]!, alive, noId: Math.round(alive * f * 0.2), route: Math.round(alive * f * 0.45), residence: Math.round(alive * f * 0.15), flagged: Math.round(alive * f) };
      })
        .filter((c) => c.flagged > 0)
        .sort((a, b) => b.flagged - a.flagged || b.alive - a.alive)
        .slice(0, 10),
      screeningVsDx:
        missingCols.has("screeningProvince") || missingCols.has("provinceDx")
          ? null
          : (() => {
              const otherA = province === "Tỉnh Bình Sơn" ? "Tỉnh An Hòa" : "Tỉnh Bình Sơn";
              const otherB = province === "Thành phố Hải Đông" ? "Tỉnh Long Phú" : "Thành phố Hải Đông";
              const rawPairs: [string, string, number, boolean][] = [
                [province, province, 7612, false],
                [otherA, province, 318, true],
                [otherB, province, 146, true],
                [province, otherB, 64, true],
                ["Không xác định", province, 52, false],
                [province, "Không xác định", 22, false],
              ];
              const pairs = rawPairs
                .map(([screening, dx, n, different]) => ({ screening, dx, count: scale(n, k), different }))
                .filter((p) => p.count > 0)
                .sort(
                  (a, b) =>
                    b.count - a.count ||
                    Number(b.different) - Number(a.different) ||
                    (a.screening === "Không xác định" || a.dx === "Không xác định" ? 1 : 0) -
                      (b.screening === "Không xác định" || b.dx === "Không xác định" ? 1 : 0) ||
                    a.screening.localeCompare(b.screening, "vi") ||
                    a.dx.localeCompare(b.dx, "vi"),
                );
              const pairTotal = pairs.reduce((s, p) => s + p.count, 0);
              const different = pairs.filter((p) => p.different).reduce((s, p) => s + p.count, 0);
              const unknown = pairs
                .filter((p) => p.screening === "Không xác định" || p.dx === "Không xác định")
                .reduce((s, p) => s + p.count, 0);
              return { total: pairTotal, same: pairTotal - different - unknown, different, unknown, pairs };
            })(),
    },
    map: mockMap(mapProvinces(tier?.id, filter.province, province), k, filter.communeKey, cutoff, phcr),
  };
}

const PROVINCES = ["Tỉnh An Hòa", "Thành phố Hải Đông", "Tỉnh Bình Sơn", "Tỉnh Long Phú", "Tỉnh Tân Lập", "Tỉnh Đông Giang", "Tỉnh Phước Long", "Tỉnh Hòa Mỹ", "Tỉnh Bắc Sơn", "Tỉnh Nam Lộc", "Tỉnh Kim Thành", "Tỉnh Vĩnh Hưng"];
const PROV_ALIVE = [6035, 5410, 3180, 2860, 2410, 1990, 1620, 1405, 1170, 880, 610, 420];

function chartOf(title: string, note: string, labels: string[], series: EpiChart["series"], empty = ""): EpiChart {
  return { title, note, empty, labels, series };
}

/** Phần trăm từng nhóm theo năm (tổng 100), lệch dần theo năm. */
function shares(years: string[], groups: string[], base: number[], drift: number[]): EpiChart["series"] {
  return groups.map((name, g) => ({
    name,
    data: years.map((_, y) => {
      const raw = base.map((b, j) => Math.max(0.5, b + drift[j]! * y));
      const total = raw.reduce((s, v) => s + v, 0);
      return (raw[g]! * 100) / total;
    }),
  }));
}

/** Đặc tả các biểu đồ như EpiCharts.Epidemic (C#), số bịa theo năm của kỳ. */
function mockCharts(
  years: { label: string; newCases: number; deaths: number }[],
  k: number,
  tierId: string,
  period: { y1: number; y2: number; m1: number; m2: number; full: boolean },
): Partial<Record<EpiChartId, EpiChart>> {
  const labels = years.map((y) => y.label);
  const nw = years.map((y) => y.newCases);
  const dd = years.map((y) => y.deaths);
  const cmp = period.full ? "Cả năm" : `So sánh cùng kỳ tháng ${period.m1}–${period.m2} các năm`;
  const life = "Tính tại 30/11/2026";
  const byProvince = tierId === "VIEN" || tierId === "TW";
  const months = Array.from({ length: period.m2 - period.m1 + 1 }, (_, i) => period.m1 + i);
  const last2 = years.slice(-2);
  const het = nw.map((v, i) => Math.round(v * (0.42 - i * 0.03)));
  const msm = nw.map((v, i) => Math.round(v * (0.26 + i * 0.05)));
  const places = byProvince ? PROVINCES : COMMUNES.slice(0, 5);
  const dead = Math.round(2179 * k);
  return {
    trend: chartOf("Xu hướng số ca HIV mới phát hiện và tử vong", cmp, labels, [
      { name: "Mới phát hiện", data: nw },
      { name: "Tử vong", data: dd },
      { name: "Tỷ lệ tử vong/mới phát hiện (%)", data: nw.map((v, i) => (v ? (100 * dd[i]!) / v : null)) },
    ]),
    monthlyPeriod: chartOf("Ca mới và tử vong theo tháng", `Kỳ báo cáo ${period.y2}, tháng ${period.m1}–${period.m2}`, months.map((m) => `Tháng ${m}`), [
      { name: "Mới phát hiện", data: months.map((m) => Math.round(((nw.at(-1) ?? 0) / months.length) * (0.75 + ((m * 37) % 11) / 20))) },
      { name: "Tử vong", data: months.map((m) => Math.round(((dd.at(-1) ?? 0) / months.length) * (0.7 + ((m * 53) % 9) / 15))) },
    ]),
    regionChart: chartOf(
      byProvince ? "Phân bố người nhiễm theo Tỉnh/thành phố" : tierId === "XA" ? "Phân bố người nhiễm theo khu vực tỉnh cũ (toàn tỉnh)" : "Phân bố người nhiễm theo khu vực tỉnh cũ",
      life,
      byProvince ? PROVINCES : ["Khu vực tỉnh An Hòa cũ", "Khu vực tỉnh Bình Lộc cũ", "Khu vực tỉnh Tân Phước cũ", "Chưa xác định"],
      (() => {
        const al = byProvince ? PROV_ALIVE.map((v) => Math.round(v * k)) : [3120, 1688, 1015, 212].map((v) => Math.round(v * (tierId === "XA" ? 1 : k)));
        const de = al.map((v, i) => Math.round(v * (0.33 + (i % 3) * 0.04)));
        return [
          { name: "Lũy tích", data: al.map((v, i) => v + de[i]!) },
          { name: "Còn sống", data: al },
          { name: "Tử vong", data: de },
        ];
      })(),
    ),
    periodCompare: chartOf(
      "Số HIV mới phát hiện và tử vong giữa hai năm cuối kỳ",
      cmp,
      ["Số HIV mới phát hiện", "Tử vong"],
      last2.map((y, i) => ({
        name: y.label,
        data: [y.newCases, y.deaths],
        ...(i === 1 && last2.length === 2
          ? { labels: [y.newCases, y.deaths].map((v, j) => { const p = j === 0 ? last2[0]!.newCases : last2[0]!.deaths; return `${v} (${v >= p ? "+" : ""}${p ? ((100 * (v - p)) / p).toFixed(1).replace(".", ",") : "0"}%)`; }) }
          : {}),
      })),
    ),
    riskTrend: chartOf("Xu hướng số ca HIV mới phát hiện theo nhóm đối tượng", cmp, labels, [
      { name: "Tổng số MPH", data: nw },
      { name: "Tình dục khác giới", data: het },
      { name: "MSM", data: msm },
      { name: "Các nhóm còn lại", data: nw.map((v, i) => Math.max(0, v - het[i]! - msm[i]!)) },
    ]),
    communeTrend: chartOf(
      byProvince ? "Xu hướng số ca HIV mới phát hiện tại tỉnh/thành phố" : "Xu hướng số ca HIV mới phát hiện tại các xã, phường trọng điểm",
      cmp,
      places,
      years.map((y, i) => ({ name: y.label, data: places.map((_, p) => Math.round((y.newCases / (byProvince ? 4 : 9)) * (1 - p * (byProvince ? 0.07 : 0.15)) * (0.85 + ((i + p) % 3) * 0.08))) })),
    ),
    sexNew: chartOf("Số HIV mới phát hiện theo giới tính", cmp, labels, shares(labels, ["Nam", "Nữ"], [71, 29], [0.4, -0.4])),
    ageChart: chartOf("Số HIV mới phát hiện theo nhóm tuổi", cmp, labels, shares(labels, ["<15", "15–19", "20–24", "25–49", "50+"], [2, 6, 16, 62, 14], [-0.2, 0.3, 0.8, -1.2, 0.3])),
    routeChart: chartOf("Số HIV mới phát hiện theo đường lây", cmp, labels, shares(labels, ["Tình dục", "Đường máu", "Mẹ truyền sang con", "Không rõ"], [78, 12, 1, 9], [1.2, -0.8, -0.1, -0.3])),
    riskTrend2: chartOf(
      "Xu hướng số ca mới phát hiện theo nhóm đối tượng",
      cmp,
      ["MSM", "Vợ/chồng/bạn tình của người nhiễm", "Nghiện chích ma túy", "Phụ nữ bán dâm", "Khác", "Các đối tượng khác"],
      years.map((y, i) => ({ name: y.label, data: [0.26 + i * 0.05, 0.24 - i * 0.01, 0.13 - i * 0.01, 0.05, 0.2, 0.12].map((s) => Math.round(y.newCases * s)) })),
    ),
    aliveRisk: chartOf("Số HIV còn sống theo nhóm đối tượng", life, ["Vợ/chồng/bạn tình của người nhiễm", "Nghiện chích ma túy", "MSM", "Phụ nữ bán dâm", "Khác", "Không rõ", "Người hiến máu", "Phạm nhân"], [
      { name: "Còn sống", data: [1712, 1405, 1188, 402, 760, 448, 72, 48].map((v) => Math.round(v * k)) },
    ]),
    deadAge: chartOf("Phân bố ca tử vong theo nhóm tuổi", cmp, labels, shares(labels, ["<18", "18–29", "30–44", "45–59", "60–74", "75+"], [1, 7, 42, 35, 12, 3], [0, -0.4, -1.5, 1, 0.7, 0.2])),
    deadRisk: chartOf("Phân bố ca tử vong theo nhóm đối tượng", life, ["Nghiện chích ma túy", "Vợ/chồng/bạn tình của người nhiễm", "MSM", "Phụ nữ bán dâm", "Khác", "Không rõ"], [
      { name: "Tử vong", data: [0.478, 0.224, 0.081, 0.056, 0.1, 0.061].map((s) => Math.round(dead * s)) },
    ]),
    deadCause: chartOf("Phân bố ca tử vong theo nguyên nhân tử vong", life, [], [{ name: "Tử vong", data: [] }], "Không có trường Nguyên nhân tử vong trong file HIV INFO"),
  };
}

/** Khối so sánh như CompareJson (C#): tuyến xã so với toàn tỉnh; các tuyến khác theo số đã nhập. */
function mockCompare(tierId: string, province: string, alive: number, dead: number, cutoff: string, kvpn: KvpnInputs | undefined): CompareBlock {
  const mode = (["XA", "TINH", "VIEN", "TW"].includes(tierId) ? tierId : "TINH") as CompareBlock["mode"];
  const inputs = kvpn ?? { natAlive: "", natDead: "", natDate: "", regAlive: "", regDead: "", regDate: "" };
  const label = (iso: string) => (iso || cutoff).split("-").reverse().join("/");
  const level = (name: string, a: string, d: string, date: string) => {
    const has = a !== "" && d !== "";
    const stale = has && (Date.parse(cutoff) - Date.parse(date || cutoff)) / 86_400_000 > 90;
    return { label: name, hasData: has, alive: has ? Number(a) : null, dead: has ? Number(d) : null, date: label(date), stale };
  };
  const region = mode === "XA" ? { label: `Toàn tỉnh ${province}`, hasData: true, alive: 6035, dead: 2179, date: label(""), stale: false } : mode === "TINH" ? level("Khu vực phía Nam", inputs.regAlive, inputs.regDead, inputs.regDate) : null;
  const national = mode === "XA" ? null : level("Cả nước", inputs.natAlive, inputs.natDead, inputs.natDate);
  const levels = [region, national].filter((l) => l?.hasData);
  const stale = levels.filter((l) => l?.stale).map((l) => l!.label.toLowerCase());
  return {
    mode,
    title: mode === "TINH" ? "Số HIV còn sống, tử vong: Tỉnh so với khu vực và cả nước" : "Số HIV còn sống, tử vong so với cả nước",
    localName: mode === "XA" ? "Địa phương (theo bộ lọc)" : mode === "TINH" ? `${province.replace("Tỉnh ", "")} (theo bộ lọc)` : "Địa phương (theo bộ lọc)",
    alive,
    dead,
    region,
    national,
    missing: levels.length === 0,
    periodNote: levels.some((l) => l!.date !== label("")) ? `Số ${levels.filter((l) => l!.date !== label("")).map((l) => l!.label.toLowerCase()).join(", ")} tính tại ngày khác ngày chốt của tỉnh.` : "",
    warnNote: stale.length > 0 ? "Số tham chiếu cách mốc báo cáo hơn 90 ngày, so sánh chỉ mang tính tham khảo" : "",
    inputs,
  };
}

// Bản đồ bịa: lưới lệch cố định 6 × 2 (bỏ một ô) cho 11 xã của tỉnh bịa, khóa "00".
const jit = (a: number, b: number) => (Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1;
const corner = (i: number, j: number) => [130 + i * 95 + jit(i, j) * 22, 150 + j * 210 + jit(j + 3, i + 7) * 30];

/**
 * Hình xã bịa. Khóa "00": một tỉnh (tên của tuyến). Tuyến Trung ương, Viện: khóa là mã tỉnh bịa ("01".."04", thứ tự trong
 * PROVINCES) nối bằng dấu phẩy; một mã thì một tỉnh, nhiều mã thì mỗi tỉnh một góc 2 × 2 (bản đồ nhiều tỉnh, có lớp tỉnh).
 */
export function mockMapShapes(province = "Tỉnh An Hòa", key = "00"): MapShapes {
  const codes = key === "00" ? [] : key.split(",");
  const many = codes.length > 1;
  const places = codes.length === 0 ? [{ name: province, at: 0 }] : codes.map((c, at) => ({ name: PROVINCES[Number(c) - 1] ?? province, at }));
  const units = places.flatMap(({ name: prov, at }) =>
    COMMUNES.map((name, n) => {
      const i = n % 6;
      const j = Math.floor(n / 6);
      // Nhiều tỉnh: thu nhỏ một nửa, đặt vào góc của tỉnh.
      const place = ([x, y]: number[]) =>
        many ? [Math.round(40 + (at % 2) * 350 + (x! - 130) * 0.55), Math.round(90 + Math.floor(at / 2) * 290 + (y! - 150) * 0.55)] : [Math.round(x!), Math.round(y!)];
      const pts = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)].map(place);
      const d = `M${pts[0]![0]} ${pts[0]![1]}` + pts.slice(1).map((p, k) => `l${p[0]! - pts[k]![0]!} ${p[1]! - pts[k]![1]!}`).join("") + "z";
      const xs = pts.map((p) => p[0]!);
      const ys = pts.map((p) => p[1]!);
      return { code: String(10000 + at * 100 + n), name, province: prov, region: "Khu vực bịa", island: false, d, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    }),
  );
  return { key, island: false, insets: [], labels: [], units };
}

/**
 * Tỉnh của bản đồ bịa: tuyến tỉnh, xã một tỉnh (khóa "00"); tuyến Trung ương, Viện theo bộ lọc Tỉnh/TP trong 4 tỉnh bịa đầu
 * (không lọc thì cả 4, có lớp tỉnh).
 */
function mapProvinces(tierId: string | undefined, picked: string[] | undefined, own: string): { key: string; names: string[] } {
  if (tierId !== "TW" && tierId !== "VIEN") return { key: "00", names: [own] };
  const four = PROVINCES.slice(0, 4);
  const chosen = picked && picked.length > 0 ? four.filter((p) => picked.includes(p)) : four;
  const names = chosen.length > 0 ? chosen : [picked?.[0] ?? four[0]!];
  return { key: names.map((n) => String(Math.max(1, PROVINCES.indexOf(n) + 1)).padStart(2, "0")).join(","), names };
}

function mockScale(max: number): MapScale {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((a) => Math.ceil(max / a) <= 5) ?? Math.ceil(max / 5);
  const n = Math.max(1, Math.ceil(Math.max(max, 1) / step));
  const labels = Array.from({ length: n }, (_, a) => (step === 1 ? `${a + 1} ca` : `${(a * step + 1).toLocaleString("vi-VN")}–${((a + 1) * step).toLocaleString("vi-VN")} ca`));
  return { step, labels, palette: labels.map((_, r) => (n === 1 ? 2 : Math.round((r * 4) / (n - 1)))) };
}

const EPI_METRICS: [string, string, number][] = [
  ["cumulative", "Lũy tích", 1.36],
  ["alive", "Còn sống", 1],
  ["dead", "Tử vong", 0.36],
  ["period", "Ca mới trong kỳ báo cáo (Bộ lọc chung)", 0.07],
  ["new12", "Ca mới 12 tháng gần nhất", 0.05],
  ["ytd", "Ca mới từ đầu năm", 0.045],
  ["prevYtd", "Ca mới cùng kỳ năm trước", 0.04],
  ["aliveArt", "Còn sống đang điều trị ARV", 0.87],
  ["arvPct", "Tỷ lệ điều trị ARV trên người còn sống", 0],
  ["vlSuppressed", "Có tải lượng virus dưới 1.000", 0.8],
  ["late12", "Chẩn đoán muộn trong 12 tháng gần nhất", 0.012],
];

const QUALITY_FIELDS: [string, string, number][] = [
  ["missId", "Thiếu cả CCCD/CMND", 0.04],
  ["missRoute", "Thiếu/không rõ hoặc không hợp lý đường lây", 0.09],
  ["resReview", "HTCT cần rà soát", 0.02],
  ["flag", "Có cờ lỗi logic hoặc trùng", 0.14],
];

/** Số liệu bản đồ bịa theo xã (11 xã mỗi tỉnh); bản đồ từ 2 tỉnh có lớp tỉnh: tổng các xã cộng hồ sơ chưa ghép được xã. PHCR tính trên toàn bộ xã. */
function mockMap(places: { key: string; names: string[] }, k: number, communeKeys: string[] | undefined, cutoff: string, phcr?: PhcrParams): MapData {
  const { key, names } = places;
  const weight = names.map((n) => (PROV_ALIVE[Math.max(0, PROVINCES.indexOf(n))] ?? 1) / PROV_ALIVE[0]!);
  const units = names.flatMap((prov, p) => COMMUNES.map((c, n) => ({ prov, p, n, key: `${prov}|${c}`, alive: ALIVE[n]! * weight[p]! })));
  const keys = units.map((u) => [u.key]);
  const inFilter = units.map((u) => !communeKeys || communeKeys.includes(u.key));
  const sampleFactor = k === 0 ? 0 : Math.max(k, 0.05);
  const per = (f: number) => units.map((u, i) => (inFilter[i] ? Math.round(u.alive * f * sampleFactor) : null));
  const counts = (id: string, label: string, values: (number | null)[]) => ({
    id,
    label,
    kind: "count" as const,
    values,
    scale: mockScale(Math.max(0, ...values.map((v) => v ?? 0))),
  });
  const arv = (n: number) => 62 + ((n * 7) % 35);
  const metrics = EPI_METRICS.map(([id, label, f]) =>
    id === "arvPct"
      ? { id, label, kind: "percent" as const, values: units.map((u, i) => (inFilter[i] && sampleFactor > 0 ? arv(u.n) : null)) }
      : counts(id, label, per(f)),
  );
  const fields = QUALITY_FIELDS.map(([id, label, f]) => {
    const den = units.map((u, i) => (inFilter[i] ? Math.round(u.alive * sampleFactor) : 0));
    const bad = den.map((d, i) => Math.round(d * f * (0.3 + (((units[i]!.n + units[i]!.p * 5) * 37) % 17) / 10)));
    return { id, label, available: true, values: den.map((d, i) => (inFilter[i] && d > 0 ? (100 * bad[i]!) / d : null)), denominators: den, bad };
  });
  const unmatched = Math.round(37 * k * names.length);
  const common = { key, provinces: names, unmatched, latest: cutoff, inFilter, communeKeys: keys };

  const evalYm = phcr?.evalMonth || cutoff.slice(0, 7);
  const [yy, mm] = evalYm.split("-").map(Number);
  const evalMonth = `${String(mm).padStart(2, "0")}/${yy}`;
  const aStart = new Date(Date.UTC(yy!, (mm ?? 1) - 1 - 47, 1));
  const windowAStart = `${String(aStart.getUTCMonth() + 1).padStart(2, "0")}/${aStart.getUTCFullYear()}`;
  const excessOverMean = phcr?.minExcess ?? 2;
  const sdLabel = phcr?.sdMode === "population" ? "SD tổng thể (n)" : "SD mẫu (n−1)";
  const hasSufficientBaseline = cutoff >= "2024-01-01";
  const phcrNoBaseDemo = typeof location !== "undefined" && new URLSearchParams(location.search).get("phcrNoBase") === "1";

  const phcrUnits = units.map((u) => {
    const provKey = u.prov.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/^(?:tinh|thanh pho|tp\.?)\s+/, "").trim();
    const minMonthly = phcr?.minMonthlyByProvince && provKey in phcr.minMonthlyByProvince ? (phcr.minMonthlyByProvince[provKey] ?? null) : 3;
    const isRed = hasSufficientBaseline && u.n === 0;
    const isYellow = !isRed && minMonthly !== null && u.n === 2;
    const isNoBase = !hasSufficientBaseline || (phcrNoBaseDemo && (u.n === 4 || u.n === 9));
    const a = isRed ? 5 : isYellow ? 3 : Math.max(1, Math.round(u.alive * 0.03 * k));
    const b = isRed ? 6 : isYellow ? 4 : Math.max(1, Math.round(u.alive * 0.032 * k));
    const c = isRed ? 8 : isYellow ? 3 : Math.max(1, Math.round(u.alive * 0.034 * k));
    const mean = (a + b + c) / 3;
    const varSum = (a - mean) ** 2 + (b - mean) ** 2 + (c - mean) ** 2;
    const sd = Math.sqrt(varSum / (phcr?.sdMode === "population" ? 3 : 2));
    const threshold = mean + 2 * sd;
    const meanPlusK = mean + excessOverMean;
    const x = isRed ? 14 : isYellow ? 5 : Math.round(mean);
    const monthT = isRed ? 2 : isYellow ? Math.max(3, minMonthly ?? 3) : 1;
    const level: "red" | "yellow" | "ok" | "noBase" = isRed ? "red" : isYellow ? "yellow" : isNoBase ? "noBase" : "ok";
    const criteriaStatus = isRed ? "Chính" : isYellow ? "Bổ sung" : isNoBase ? "Không đủ nền" : "Không";
    return {
      level,
      a,
      b,
      c,
      x,
      mean,
      sd,
      threshold,
      meanPlusK,
      excess: x - mean,
      monthT,
      minMonthly,
      primaryMet: isRed,
      supplementMet: isYellow || (isRed && minMonthly !== null && monthT >= minMonthly),
      criteriaStatus,
    };
  });

  const phcrBlock = {
    evalMonth,
    evalYm,
    windowAStart,
    sdLabel,
    excessOverMean,
    hasSufficientBaseline,
    baselineMessage: hasSufficientBaseline ? "" : `Không đủ 48 tháng dữ liệu nền (cần từ ${windowAStart})`,
    red: phcrUnits.filter((u, i) => inFilter[i] && u.level === "red").length,
    yellow: phcrUnits.filter((u, i) => inFilter[i] && u.level === "yellow").length,
    units: phcrUnits,
  };

  if (names.length < 2) return { epi: { ...common, metrics, phcr: phcrBlock }, quality: { ...common, fields } };

  // Lớp tỉnh: tổng các xã của tỉnh, cộng 3% hồ sơ chưa ghép được xã; 12 hồ sơ (theo k) chưa rõ tỉnh.
  const provIn = names.map((_, p) => units.some((u, i) => u.p === p && inFilter[i]));
  const sum = (values: (number | null)[], p: number) => units.reduce((s, u, i) => s + (u.p === p ? (values[i] ?? 0) : 0), 0);
  const plus = (v: number) => v + Math.round(v * 0.03);
  const layer = { provinces: names, unknown: Math.round(12 * k), inFilter: provIn, filterValues: names.map((n) => [n]) };
  const provMetrics = metrics.map((m) =>
    m.kind === "percent"
      ? { ...m, values: names.map((_, p) => (provIn[p] ? 64 + p * 6.5 : null)) }
      : counts(m.id, m.label, names.map((_, p) => (provIn[p] ? plus(sum(m.values, p)) : null))),
  );
  const provFields = fields.map((f) => {
    const den = names.map((_, p) => (provIn[p] ? plus(sum(f.denominators, p)) : 0));
    const bad = names.map((_, p) => (provIn[p] ? sum(f.bad, p) : 0));
    return { ...f, values: den.map((d, p) => (provIn[p] && d > 0 ? (100 * bad[p]!) / d : null)), denominators: den, bad };
  });
  return {
    epi: { ...common, metrics, phcr: phcrBlock, byProvince: { ...layer, metrics: provMetrics } },
    quality: { ...common, fields, byProvince: { ...layer, fields: provFields } },
  };
}

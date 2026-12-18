// Kết quả link.run, link.rows, link.cascade bịa cho máy chủ giả khi phát triển (không có trong bản dựng). Họ tên, mã hồ sơ, địa
// chỉ đều bịa; số liệu cố định theo ngày chốt để thấy giao diện đổi khi chọn ngày khác. Danh sách lọc bằng các hàm tham chiếu
// của link.ts (C# lọc như vậy).
import {
  DEATH_SCOPES,
  WARNINGS,
  comparisonMatches,
  deathMatches,
  isTwoSourceDiscrepancy,
  unmatchedMatches,
  type CascadeFilters,
  type CascadeReply,
  type Cmnd9Row,
  type Comparison,
  type ComparisonFilter,
  type DeathCase,
  type DeathScope,
  type DeathSummary,
  type FieldView,
  type IdentityRow,
  type LinkResult,
  type LinkRowsList,
  type UnmatchedFilter,
  type UnmatchedRow,
} from "../work/link";

const STATES = ["Đang điều trị", "Chuyển đến", "Chuyển đi", "Bỏ trị / Mất dấu", "Thiếu ngày khám", "Tử vong", "Chưa có đợt điều trị", "Chưa xác định ARV tại ngày chốt", "Đã ngừng điều trị"];
const TIER_LABELS = ["CCCD/CMND", "Ngày XNKĐ", "BHYT", "Địa chỉ thường trú", "Địa chỉ tạm trú/hiện tại"];
const FAMILY = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Võ", "Đặng", "Bùi"];
const MIDDLE = ["Văn", "Thị", "Minh", "Ngọc", "Hữu", "Thanh"];
const GIVEN = ["An", "Bình", "Cường", "Dung", "Hải", "Hoa", "Khánh", "Lan", "Long", "Mai", "Nam", "Phúc", "Quân", "Thảo", "Tú", "Yến"];
const COMMUNES = ["Phường An Lạc", "Phường Tân Phú", "Xã Bình Minh", "Phường Hòa Bình", "Xã Long Thạnh", "Xã Phước Hòa"];
const RISKS = ["Tình dục khác giới", "MSM", "NCMT", "Bạn tình/vợ chồng NN HIV"];

const name = (i: number) => `${FAMILY[i % 8]} ${MIDDLE[(i * 5) % 6]} ${GIVEN[(i * 7) % 16]}`;
const code = (prefix: string, i: number) => `${prefix}${String(260000 + i * 37).padStart(7, "0")}`;
const day = (i: number, year = 2026) => `${year}-${String(1 + (i % 11)).padStart(2, "0")}-${String(1 + ((i * 3) % 27)).padStart(2, "0")}`;

function view(i: number, shift = 0): FieldView {
  const commune = COMMUNES[(i + shift) % 6]!;
  return {
    sex: i % 3 === 0 ? "Nữ" : "Nam",
    birthYear: 1970 + (i % 30),
    dxDate: day(i, 2012 + (i % 12)),
    arvDate: day(i + 1, 2013 + (i % 12)),
    permanent: `${commune}, Tỉnh An Hòa`,
    current: `${COMMUNES[(i + 2 * shift) % 6]}, Tỉnh An Hòa`,
    risk: RISKS[(i + shift) % 4]!,
  };
}

const PAIR_FLAGS = [[], [], ["Chưa khớp Địa chỉ Thường trú"], ["Chưa khớp Nhóm đối tượng"], ["Lệch Ngày xét nghiệm khẳng định"], ["Chưa khớp Địa chỉ Hiện tại / Tạm trú"], []];
const STATUS_FLAGS = [[], [], [], ["HIV INFO ghi đang điều trị, HMED đã chuyển đi"], [], [], ["Bỏ trị/mất dấu ở OPC, cần rà soát tử vong trong cộng đồng"]];

function comparisons(n: number): Comparison[] {
  return Array.from({ length: n }, (_, i) => {
    const tier = i % 9 === 0 ? 2 + (i % 4) : 1;
    const statusFlags = STATUS_FLAGS[i % 7]!;
    return {
      hivIdx: i * 2,
      hmedIdx: i * 3,
      tier,
      left: view(i),
      right: view(i, PAIR_FLAGS[i % 7]!.length ? 1 : 0),
      cmnd9: i % 11 === 0,
      flags: [...PAIR_FLAGS[i % 7]!, ...statusFlags],
      statusFlags,
      hivStatus: "Còn sống",
      hivTreatment: "Đang điều trị",
      hmedStatus: statusFlags.length ? (i % 7 === 3 ? "Chuyển đi" : "Bỏ trị / Mất dấu") : "Đang điều trị",
      hivCode: code("HIV", i),
      hmedCode: code("OPC", i),
      name: name(i),
    };
  });
}

const SCENARIOS = ["TH1", "TH2", "TH3", "TH4", "TH5", "TH6", ""];
const ACTIONS: Record<string, string> = {
  TH1: "Đối chiếu ngày tử vong giữa ba nguồn",
  TH2: "Rà soát cập nhật tử vong trên HIV INFO",
  TH3: "Xác minh và cập nhật HIV INFO, đồng thời rà soát kết thúc điều trị trên OPC",
  TH4: "Xác minh tử vong và người nhận thuốc tại OPC",
  TH5: "Xác minh với trạm y tế xã/phường và bổ sung Sổ A6 nếu thuộc địa bàn",
  TH6: "Kiểm tra bệnh án OPC, xác minh với trạm y tế và rà soát cập nhật HIV INFO",
};

function deaths(n: number, withA6: boolean): DeathCase[] {
  return Array.from({ length: n }, (_, i) => {
    let scenario = SCENARIOS[i % 7]!;
    if (!withA6 && ["TH1", "TH2", "TH3"].includes(scenario)) scenario = "";
    const lost = scenario === "" && i % 2 === 0;
    const hivDead = scenario === "TH1" || scenario === "TH4" || scenario === "TH5";
    const hmedDead = ["TH1", "TH2", "TH5", "TH6"].includes(scenario);
    const a6 = withA6 && ["TH1", "TH2", "TH3"].includes(scenario);
    const community = !hivDead && (hmedDead || a6);
    const mismatch = scenario === "TH1" && i % 2 === 1;
    const flags = [
      ...(community ? ["Tử vong cộng đồng chưa báo cáo HIV INFO"] : []),
      ...(mismatch ? ["Lệch ngày tử vong"] : []),
      ...(lost ? ["Bỏ trị/mất dấu ở OPC, cần rà soát tử vong trong cộng đồng"] : []),
    ];
    const date = day(i + 4);
    return {
      hivIdx: scenario === "" && i % 3 === 0 ? null : i,
      hmedIdx: i + 100,
      a6Idx: a6 ? i : null,
      scenario,
      hivStatus: hivDead ? "Tử vong" : "Còn sống",
      hmedStatus: lost ? "Bỏ trị / Mất dấu" : hmedDead ? "Tử vong" : "Đang điều trị",
      a6Status: a6 ? "Tử vong" : "",
      hivDate: hivDead ? date : "",
      hmedDate: hmedDead ? (mismatch ? day(i + 6) : date) : "",
      a6Date: a6 ? date : "",
      dateMismatch: mismatch,
      missingDate: false,
      communityDeath: community,
      targetStatus: lost ? "Bỏ trị / Mất dấu" : "Tử vong",
      standardDeathDate: lost ? "" : date,
      deathDateSource: a6 ? "A6" : hmedDead ? "HMED" : hivDead ? "HIV INFO" : "",
      proposedCause: lost ? null : { id: 1 + (i % 4), label: ["AIDS", "Lao", "Tai nạn", "Bệnh khác"][i % 4]!, source: a6 ? "Nguyên nhân A6" : "HMED", needsReview: i % 4 === 3 },
      missingCause: i % 5 === 0,
      flags,
      deathEvidence: !lost,
      needsReview: flags.length > 0 || i % 4 === 3,
      action: scenario ? ACTIONS[scenario]! : lost ? "Xác minh tình trạng tử vong trong cộng đồng" : "Đối chiếu nguồn tử vong còn thiếu",
      vnGroup: i % 4 === 0 ? "1" : "",
      demo: view(i),
      hivCode: code("HIV", i + 500),
      hmedCode: code("OPC", i + 500),
      name: name(i + 3),
    };
  });
}

type MockLinkData = Omit<LinkResult, "counts" | "deaths"> & {
  deaths: DeathSummary & { cases: DeathCase[] };
  comparisons: Comparison[];
  identities: IdentityRow[];
  cmnd9: Cmnd9Row[];
  unmatched: UnmatchedRow[];
};

type LinkParams = { cutoff?: unknown; localProvince?: unknown };

export function mockLink(tierId: string, p: LinkParams, hmedFiles: number, a6Files: number): LinkResult {
  const { comparisons: cmp, identities, cmnd9, unmatched, deaths: d, ...rest } = mockLinkData(tierId, p, hmedFiles, a6Files);
  const { cases, ...summary } = d;
  const count = <T,>(rows: T[], keep: (row: T) => boolean) => rows.filter(keep).length;
  return {
    ...rest,
    counts: {
      pairs: cmp.length,
      warnings: Object.fromEntries(WARNINGS.filter((w) => w.key !== "cmnd").map((w) => [w.key, count(cmp, (c) => comparisonMatches(c, w.key))])) as LinkResult["counts"]["warnings"],
      cmnd9: cmnd9.length,
      mismatch: count(cmp, (c) => c.statusFlags.length > 0),
      identities: identities.length,
      unmatched: Object.fromEntries((["", "hiv", "hmed", "ambiguous"] as UnmatchedFilter[]).map((f) => [f, count(unmatched, (u) => unmatchedMatches(u, f))])) as Record<UnmatchedFilter, number>,
      opcDeaths: {
        matchedTwo: count(cases, (c) => c.deathEvidence && c.hivStatus === "Tử vong" && c.hmedStatus === "Tử vong"),
        discrepancies: count(cases, isTwoSourceDiscrepancy),
      },
      deathScopes: Object.fromEntries(DEATH_SCOPES.map((s) => [s.id, count(cases, (c) => deathMatches(c, s.id))])) as Record<DeathScope, number>,
    },
    deaths: summary,
  };
}

/** Một trang của danh sách (link.rows). */
export function mockLinkRows(tierId: string, p: LinkParams & { list?: unknown; filter?: unknown; offset?: unknown; limit?: unknown }, hmedFiles: number, a6Files: number) {
  const data = mockLinkData(tierId, p, hmedFiles, a6Files);
  const list = String(p.list ?? "") as LinkRowsList;
  const filter = String(p.filter ?? "");
  const offset = typeof p.offset === "number" ? p.offset : 0;
  const limit = typeof p.limit === "number" ? p.limit : 50;
  const lists: Record<LinkRowsList, () => unknown[]> = {
    compare: () => data.comparisons.filter((c) => comparisonMatches(c, filter as ComparisonFilter)),
    mismatch: () => data.comparisons.filter((c) => c.statusFlags.length > 0),
    cmnd9: () => data.cmnd9,
    identities: () => data.identities,
    unmatched: () => data.unmatched.filter((u) => unmatchedMatches(u, filter as UnmatchedFilter)),
    opcDeaths: () => data.deaths.cases.filter(isTwoSourceDiscrepancy),
    deaths: () => data.deaths.cases.filter((c) => deathMatches(c, filter as DeathScope)),
  };
  const rows = lists[list]?.();
  if (!rows) return null;
  return { list, filter, total: rows.length, offset, rows: rows.slice(offset, offset + limit) };
}

function mockLinkData(tierId: string, p: LinkParams, hmedFiles: number, a6Files: number): MockLinkData {
  const withA6 = tierId === "XA";
  const central = tierId === "TW";
  const local = typeof p.localProvince === "string" ? p.localProvince : "";
  const cutoff = typeof p.cutoff === "string" && p.cutoff ? p.cutoff : "2026-11-27";
  const k = cutoff < "2026-01-01" ? 0.8 : 1;
  const hasHmed = hmedFiles > 0;
  const pairs = hasHmed ? Math.round(524 * k) : 0;
  const cmp = comparisons(hasHmed ? 60 : 0);
  const cases = deaths(withA6 ? 48 : hasHmed ? 30 : 0, withA6 && a6Files > 0);
  const states = STATES.map((label, i) => {
    const all = hasHmed ? Math.round([640, 72, 41, 58, 33, 30, 19, 0, 9][i]! * k) : 0;
    return { label, all, matched: Math.round(all * 0.71) };
  });
  return {
    tier: central
      ? { a6: false, cascade: true, reference: true, national: local === "", provinceKey: mockProvinceKey(local) }
      : { a6: withA6, cascade: tierId === "TINH" },
    source: {
      hivRecords: 1094,
      hmedFiles,
      hmedPatients: hasHmed ? 902 : 0,
      a6Files: withA6 ? a6Files : 0,
      a6Rows: withA6 ? a6Files * 31 : 0,
      hmedProvinces: hasHmed ? ["Tỉnh An Hòa", "Tỉnh Bình Lâm"] : [],
      ...(central ? { provinceChoices: ["Tỉnh An Hòa", "Tỉnh Bình Lâm", "Tỉnh Cẩm Giang", "Tỉnh Đông Sơn"] } : {}),
    },
    cutoff,
    defaultCutoff: "2026-11-27",
    dataCutoff: "2026-11-30",
    localProvince: typeof p.localProvince === "string" ? p.localProvince : "",
    elapsedMs: 412,
    opc: hasHmed ? { total: 902, identity: { cmnd9: 37, cccd12: 811, cccdErrors: 6, invalidFormat: 4, missingId: 44 } } : null,
    link: { pairs, ambiguous: hasHmed ? 12 : 0, unmatchedHiv: Math.round(487 * k), unmatchedHmed: hasHmed ? 279 : 0 },
    tiers: TIER_LABELS.map((label, i) => ({ tier: i + 1, label, count: hasHmed ? Math.round([431, 52, 18, 15, 8][i]! * k) : 0 })),
    states,
    combined: {
      groups: [
        { nhom: "Có ở cả hai – đã bổ sung thông tin điều trị", subGroup: "", jurisdiction: "", count: pairs },
        { nhom: "Có ở HIV INFO, không có thông tin điều trị HMED", subGroup: "Còn sống", jurisdiction: "", count: Math.round(421 * k) },
        { nhom: "Có ở HIV INFO, không có thông tin điều trị HMED", subGroup: "Tử vong", jurisdiction: "", count: 59 },
        { nhom: "Có ở HIV INFO, không có thông tin điều trị HMED", subGroup: "Tử vong không rõ ngày", jurisdiction: "", count: 7 },
        ...(hasHmed
          ? [
              { nhom: "Có ở HMED, không có ở HIV INFO", subGroup: "Đang điều trị", jurisdiction: "Trong tỉnh", count: 96 },
              { nhom: "Có ở HMED, không có ở HIV INFO", subGroup: "Đang điều trị", jurisdiction: "Ngoài tỉnh", count: 24 },
              { nhom: "Có ở HMED, không có ở HIV INFO", subGroup: "Chuyển đến", jurisdiction: "Không rõ", count: 48 },
              { nhom: "Có ở HMED, không có ở HIV INFO", subGroup: "Bỏ trị / Mất dấu", jurisdiction: "Không rõ", count: 31 },
              { nhom: "Khớp nhiều – cần xác minh", subGroup: "", jurisdiction: "", count: 26 },
            ]
          : []),
      ],
      connection: { connected: Math.round(313 * k), alive: 923, rate: (313 * k) / 923 },
    },
    comparisons: cmp,
    identities: hasHmed
      ? Array.from({ length: 14 }, (_, i) => ({
          hmed: i * 5,
          hmedCode: code("OPC", i + 900),
          name: name(i + 9),
          birthYear: 1975 + i,
          sex: i % 2 ? "Nam" : "Nữ",
          kind: i % 3 === 0 ? "Thiếu giấy tờ" : "CCCD 12 số",
          flags: i % 3 === 0 ? ["Không có CCCD/CMND hợp lệ"] : [["Sai mã tỉnh trên CCCD", "Sai giới/thế kỷ trên CCCD", "Sai năm sinh trên CCCD"][i % 3]!],
        }))
      : [],
    cmnd9: hasHmed
      ? Array.from({ length: 9 }, (_, i) => ({ hiv: i % 3 ? i : null, hmed: i * 7, hivCode: i % 3 ? code("HIV", i + 700) : "", hmedCode: code("OPC", i + 700), name: name(i + 5), birthYear: 1980 + i, sex: i % 2 ? "Nam" : "Nữ", area: `${COMMUNES[i % 6]}, Tỉnh An Hòa` }))
      : [],
    unmatched: Array.from({ length: 40 }, (_, i) => {
      const fromHiv = !hasHmed || i % 2 === 0;
      return {
        hiv: fromHiv ? i : null,
        hmed: fromHiv ? null : i,
        hivCode: fromHiv ? code("HIV", i + 300) : "",
        hmedCode: fromHiv ? "" : code("OPC", i + 300),
        name: name(i + 11),
        nhom: i % 13 === 0 && hasHmed ? "Khớp nhiều – cần xác minh" : fromHiv ? "Có ở HIV INFO, không có thông tin điều trị HMED" : "Có ở HMED, không có ở HIV INFO",
        status: fromHiv ? (i % 6 === 0 ? "Tử vong" : "Còn sống") : STATES[i % 5]!,
        area: `${COMMUNES[i % 6]}, Tỉnh An Hòa`,
        sex: i % 3 ? "Nam" : "Nữ",
        ageGroup: ["18–29", "30–44", "45–59", "60–74"][i % 4]!,
      };
    }),
    deaths: {
      cutoffDate: cutoff,
      cases,
      scenarios: Object.fromEntries(["TH1", "TH2", "TH3", "TH4", "TH5", "TH6"].map((s) => [s, cases.filter((c) => c.scenario === s).length])),
      unmatchedA6: withA6 && a6Files ? 7 : 0,
      ambiguousA6: withA6 && a6Files ? 2 : 0,
      afterCutoffA6: withA6 && a6Files ? 3 : 0,
      kpi: {
        hivDeaths: cases.filter((c) => c.hivStatus === "Tử vong").length,
        hmedDeaths: cases.filter((c) => c.hmedStatus === "Tử vong").length,
        a6Deaths: cases.filter((c) => c.a6Idx != null).length,
        matchedThree: cases.filter((c) => c.scenario === "TH1").length,
        discrepancies: cases.filter((c) => c.deathEvidence && c.needsReview).length,
        lostToReview: cases.filter((c) => !c.deathEvidence).length,
      },
    },
    scenarioActions: ACTIONS,
  };
}

/** Khóa tỉnh như HmedText.NormalizeAddress (giản lược cho dữ liệu giả): bỏ "Tỉnh", bỏ dấu, chữ thường. */
const mockProvinceKey = (name: string) =>
  name
    .replace(/^Tỉnh\s+/u, "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();

const PROVINCES = [
  { value: "an hoa", label: "Tỉnh An Hòa" },
  { value: "binh lam", label: "Tỉnh Bình Lâm" },
];

export function mockCascade(p: { cutoff?: unknown; filters?: Partial<CascadeFilters>; estimate?: unknown }): CascadeReply {
  const f = p.filters ?? {};
  let k = 1;
  if (f.province) k *= f.province === "an hoa" ? 0.82 : 0.18;
  if (f.commune) k *= 0.2;
  if (f.sex) k *= f.sex === "Nam" ? 0.68 : 0.32;
  if (f.ageGroup) k *= 0.3;
  if (f.residence === "permanent") k *= 0.96;
  const n = (x: number) => Math.round(x * k);
  const cutoff = typeof p.cutoff === "string" && p.cutoff ? p.cutoff : "2026-11-27";
  const estimate = Number(String(p.estimate ?? "").replace(/\./g, "")) || null;
  const alive = n(923);
  const treated = n(629);
  const tested = n(311);
  const suppressed = n(193);
  const div = (a: number, b: number | null) => (b ? a / b : null);
  return {
    cutoff,
    options: {
      provinces: PROVINCES,
      communes: f.province ? COMMUNES.map((c) => ({ value: c.toLowerCase(), label: c })) : [],
      sexes: [
        { value: "Nam", label: "Nam" },
        { value: "Nữ", label: "Nữ" },
      ],
      ages: ["<15", "15–17", "18–29", "30–44", "45–59", "60–74", "75+"].map((a) => ({ value: a, label: a })),
    },
    result: {
      cutoffDate: cutoff,
      missingDx: n(53),
      arvUnknown: n(29),
      aliveHivInfo: alive,
      treatedHmed: n(376),
      treatedHivInfo: n(253),
      viralTested: tested,
      testedHmed: n(186),
      testedHivInfo: n(125),
      interpretable: n(284),
      suppressed,
      below200: n(155),
      undetected: n(67),
      treated,
      estimate,
      first95: estimate ? alive / estimate : null,
      second95: div(treated, alive),
      third95: div(suppressed, treated),
      coverage: div(tested, treated),
    },
  };
}

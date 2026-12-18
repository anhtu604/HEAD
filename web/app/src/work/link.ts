// Ghép nối HMED và Tử vong A6 (tab Ghép nối, Tử vong A6 của HEAD 1.0, linkage/ui.js): kiểu kết quả của link.run, link.rows,
// link.cascade và các hàm hiển thị (việc cần làm, bộ lọc của các danh sách, dòng chuỗi 95-95-95). link.run chỉ trả số liệu tổng
// và số dòng của từng danh sách; các dòng (có họ tên, mã hồ sơ, chỉ ở tuyến xã và tuyến tỉnh) lấy theo trang qua link.rows, lọc ở
// C#. Các hàm lọc ở đây (deathMatches, isTwoSourceDiscrepancy) là bản tham chiếu cho máy chủ giả và kiểm thử.
import { formatDate, formatNumber } from "./work";
import { rate } from "./hmed";

export type FieldView = { sex: string; birthYear: number | null; dxDate: string; arvDate: string; permanent: string; current: string; risk: string };

export type Comparison = {
  hivIdx: number;
  hmedIdx: number;
  tier: number;
  left: FieldView;
  right: FieldView;
  cmnd9: boolean;
  flags: string[];
  statusFlags: string[];
  hivStatus: string;
  hivTreatment: string;
  hmedStatus: string;
  hivCode: string;
  hmedCode: string;
  name: string;
};

export type DeathCause = { id: number; label: string; source: string; needsReview: boolean };

export type DeathCase = {
  hivIdx: number | null;
  hmedIdx: number | null;
  a6Idx: number | null;
  scenario: string;
  hivStatus: string;
  hmedStatus: string;
  a6Status: string;
  hivDate: string;
  hmedDate: string;
  a6Date: string;
  dateMismatch: boolean;
  missingDate: boolean;
  communityDeath: boolean;
  targetStatus: string;
  standardDeathDate: string;
  deathDateSource: string;
  proposedCause: DeathCause | null;
  missingCause: boolean;
  flags: string[];
  deathEvidence: boolean;
  needsReview: boolean;
  action: string;
  vnGroup?: string;
  demo?: FieldView;
  hivCode: string;
  hmedCode: string;
  name: string;
};

export type DeathKpi = { hivDeaths: number; hmedDeaths: number; a6Deaths: number; matchedThree: number; discrepancies: number; lostToReview: number };

/** Phần tổng của đối soát tử vong; danh sách ca lấy theo trang (link.rows "deaths", "opcDeaths"). */
export type DeathSummary = {
  cutoffDate: string;
  scenarios: Record<string, number>;
  unmatchedA6: number;
  ambiguousA6: number;
  afterCutoffA6: number;
  kpi: DeathKpi;
};

export type IdentityRow = { hmed: number; hmedCode: string; name: string; birthYear: number | null; sex: string; kind: string; flags: string[] };
export type Cmnd9Row = { hiv: number | null; hmed: number; hivCode: string; hmedCode: string; name: string; birthYear: number | null; sex: string; area: string };
export type UnmatchedRow = {
  hiv: number | null;
  hmed: number | null;
  hivCode: string;
  hmedCode: string;
  name: string;
  nhom: string;
  status: string;
  area: string;
  sex: string;
  ageGroup: string;
};

export type LinkResult = {
  /**
   * Cờ theo tuyến. Tuyến Trung ương thêm `reference` (chọn tỉnh tham chiếu: "Toàn quốc" hoặc một tỉnh), `national` (đang để
   * "Toàn quốc") và `provinceKey` (tỉnh tham chiếu đã chuẩn hóa như khóa bộ lọc tỉnh của `link.cascade`).
   */
  tier: { a6: boolean; cascade: boolean; reference?: boolean; national?: boolean; provinceKey?: string };
  /** `provinceChoices`: chỉ ở tuyến Trung ương, các tỉnh của HIV INFO và HMED đã nạp để chọn làm tỉnh tham chiếu. */
  source: { hivRecords: number; hmedFiles: number; hmedPatients: number; a6Files: number; a6Rows: number; hmedProvinces: string[]; provinceChoices?: string[] };
  cutoff: string;
  defaultCutoff: string;
  dataCutoff: string;
  localProvince: string;
  elapsedMs: number;
  opc: { total: number; identity: { cmnd9: number; cccd12: number; cccdErrors: number; invalidFormat: number; missingId: number } } | null;
  link: { pairs: number; ambiguous: number; unmatchedHiv: number; unmatchedHmed: number };
  tiers: { tier: number; label: string; count: number }[];
  states: { label: string; all: number; matched: number }[];
  combined: {
    groups: { nhom: string; subGroup: string; jurisdiction: string; count: number }[];
    connection: { connected: number; alive: number; rate: number | null };
  };
  counts: LinkCounts;
  deaths: DeathSummary;
  scenarioActions: Record<string, string>;
};

export type UnmatchedFilter = "" | "hiv" | "hmed" | "ambiguous";

/** Số dòng của từng danh sách và bộ lọc (bằng "total" của link.rows cùng danh sách, bộ lọc). */
export type LinkCounts = {
  pairs: number;
  warnings: Record<"permanent" | "current" | "risk" | "dxDate", number>;
  cmnd9: number;
  mismatch: number;
  identities: number;
  unmatched: Record<UnmatchedFilter, number>;
  opcDeaths: { matchedTwo: number; discrepancies: number };
  deathScopes: Record<DeathScope, number>;
};

/** Danh sách của link.rows và kiểu dòng của từng danh sách. */
export type LinkRowTypes = {
  compare: Comparison;
  mismatch: Comparison;
  cmnd9: Cmnd9Row;
  identities: IdentityRow;
  unmatched: UnmatchedRow;
  opcDeaths: DeathCase;
  deaths: DeathCase;
};
export type LinkRowsList = keyof LinkRowTypes;
export type LinkRowsReply<L extends LinkRowsList> = { list: L; filter: string; total: number; offset: number; rows: LinkRowTypes[L][] };

/** Tham số của lần ghép đang xem (link.run); link.rows và link.export gửi lại đúng các tham số này. */
export type LinkRunParams = { cutoff: string; localProvince: string; dataCutoff: string };

export type LinkQuery = { cutoff: string | null; localProvince: string };
export const emptyLinkQuery = (): LinkQuery => ({ cutoff: null, localProvince: "" });

export type CascadeFilters = { residence: "current" | "permanent"; province: string; commune: string; sex: string; ageGroup: string };
export const emptyCascadeFilters = (): CascadeFilters => ({ residence: "current", province: "", commune: "", sex: "", ageGroup: "" });

export type CascadeValue = {
  cutoffDate: string;
  missingDx: number;
  arvUnknown: number;
  aliveHivInfo: number;
  treatedHmed: number | null;
  treatedHivInfo: number | null;
  viralTested: number | null;
  testedHmed: number | null;
  testedHivInfo: number | null;
  interpretable: number | null;
  suppressed: number | null;
  below200: number | null;
  undetected: number | null;
  treated: number | null;
  estimate: number | null;
  first95: number | null;
  second95: number | null;
  third95: number | null;
  coverage: number | null;
};

export type Option = { value: string; label: string };
export type CascadeReply = {
  cutoff: string;
  options: { provinces: Option[]; communes: Option[]; sexes: Option[]; ages: Option[] };
  result: CascadeValue;
};

/** Năm trạng thái quản lý OPC đầu tiên (Đang điều trị, Chuyển đến) là đang quản lý. */
export const MANAGED = ["Đang điều trị", "Chuyển đến"];

/** Số thứ tự hồ sơ của bảng (HV000001, OP000001), như các tệp xuất của HEAD 1.0. */
export function ordinal(prefix: "HV" | "OP", index: number | null | undefined): string {
  return index == null ? "–" : prefix + String(index + 1).padStart(6, "0");
}

/** "1980 / Nam". */
export function demoText(v: { birthYear: number | null; sex: string } | undefined): string {
  return v ? [v.birthYear ?? "", v.sex].filter((x) => x !== "" && x != null).join(" / ") : "";
}

/** "Tử vong · 12/03/2026". */
export function statusDate(status: string, date: string): string {
  return [status, date ? formatDate(date) : ""].filter(Boolean).join(" · ");
}

/** Tỷ lệ của bảng chuỗi 95-95-95: "–" khi không có, "vượt 100%" giữ nguyên số. */
export function cascadeRate(r: number | null | undefined): { text: string; over: boolean } {
  return { text: rate(r ?? null), over: r != null && r > 1 };
}

// ——— Đối soát tử vong ———

/** Lệch tử vong HIV INFO – OPC (tuyến tỉnh, không có Sổ A6): isTwoSourceDeathDiscrepancy. */
export function isTwoSourceDiscrepancy(row: DeathCase): boolean {
  if (!row.deathEvidence) return false;
  if (row.communityDeath) return true;
  if (row.hivStatus === "Tử vong" && (row.hmedStatus === "Đang điều trị" || row.hmedStatus === "Chuyển đến")) return true;
  if (row.hivStatus === "Tử vong" && row.hmedStatus === "Tử vong" && (row.dateMismatch || row.missingDate)) return true;
  return row.flags.includes("Khớp nhiều – cần xác minh");
}

/** Hướng xử lý khi không dùng Sổ A6: bỏ phần nhắc Sổ A6 (sanitizeTwoSourceAction, sanitizeTwoSourceFlags). */
export function twoSourceAction(row: DeathCase): string {
  const action =
    row.scenario === "TH5"
      ? row.dateMismatch || row.missingDate
        ? "Đối chiếu ngày tử vong giữa HIV INFO và OPC"
        : "Khớp tử vong giữa HIV INFO và OPC"
      : row.action;
  return [action, ...row.flags.filter((f) => !/sổ\s*a6/i.test(f))].filter(Boolean).join(" · ");
}

export type DeathScope = "" | "death" | "a6" | "alerts" | "verify" | "lost" | "cause" | "TH1" | "TH2" | "TH3" | "TH4" | "TH5" | "TH6";

/** Các lựa chọn "Hiển thị" của danh sách rà soát (deathScopes của HEAD 1.0, thêm nguyên nhân cần xem lại của concept). */
export const DEATH_SCOPES: { id: DeathScope; label: string }[] = [
  { id: "", label: "Tất cả" },
  { id: "death", label: "Tất cả ca tử vong" },
  { id: "a6", label: "Có trong Sổ A6" },
  { id: "alerts", label: "Cần rà soát cập nhật HIV INFO" },
  { id: "verify", label: "Cần xác minh" },
  { id: "lost", label: "Bỏ trị / Mất dấu cần rà soát" },
  { id: "cause", label: "Nguyên nhân cần xem lại" },
  ...(["TH1", "TH2", "TH3", "TH4", "TH5", "TH6"] as const).map((id) => ({ id, label: id })),
];

/** deathMatches của HEAD 1.0; "cause": nguyên nhân đề xuất cần rà soát hoặc còn thiếu. */
export function deathMatches(row: DeathCase, scope: DeathScope): boolean {
  switch (scope) {
    case "":
      return true;
    case "death":
      return row.deathEvidence;
    case "a6":
      return row.a6Idx != null;
    case "alerts":
      return row.communityDeath;
    case "verify":
      return row.deathEvidence && row.needsReview;
    case "lost":
      return !row.deathEvidence;
    case "cause":
      return causeNeedsReview(row);
    default:
      return row.scenario === scope;
  }
}

/** Nguyên nhân cần xem lại: ánh xạ cần xác minh hoặc chỉ là gợi ý bổ sung. */
export function causeNeedsReview(row: DeathCase): boolean {
  return row.proposedCause != null && (row.proposedCause.needsReview || row.missingCause);
}

/** Cột nguyên nhân: "AIDS · Mã VN 1 · Đối chiếu". */
export function causeText(row: DeathCase): string {
  const c = row.proposedCause;
  if (!c) return "";
  return [c.label, row.vnGroup ? `Mã VN ${row.vnGroup}` : c.source, row.missingCause ? "Gợi ý bổ sung" : "Đối chiếu"].filter(Boolean).join(" · ");
}

/** Ma trận đối soát (concept Tử vong A6): hai nguồn × có hay không có trong Sổ A6. */
export const DEATH_MATRIX: { hiv: string; hmed: string; withA6: string | null; withoutA6: string | null }[] = [
  { hiv: "Tử vong", hmed: "Tử vong", withA6: "TH1", withoutA6: "TH5" },
  { hiv: "Còn sống", hmed: "Tử vong", withA6: "TH2", withoutA6: "TH6" },
  { hiv: "Còn sống", hmed: "Đang điều trị", withA6: "TH3", withoutA6: null },
  { hiv: "Tử vong", hmed: "Đang điều trị", withA6: null, withoutA6: "TH4" },
];

// ——— Bảng so sánh song song ———

export const FLAG_PERMANENT = "Chưa khớp Địa chỉ Thường trú";
export const FLAG_CURRENT = "Chưa khớp Địa chỉ Hiện tại / Tạm trú";
export const FLAG_RISK = "Chưa khớp Nhóm đối tượng";
export const FLAG_DX = "Lệch Ngày xét nghiệm khẳng định";
export const CMND_FLAG = "Ca bệnh đang dùng CMND 9 số - Cần thu thập và cập nhật đổi sang số CCCD 12 số mới";

export type ComparisonFilter = "" | "cmnd" | "permanent" | "current" | "risk" | "dxDate" | `tier${1 | 2 | 3 | 4 | 5}`;

/** Các nút cảnh báo của bảng so sánh (warningLabels). */
export const WARNINGS: { key: Exclude<ComparisonFilter, "" | `tier${number}`>; label: string; flag: string }[] = [
  { key: "cmnd", label: "Đổi CCCD", flag: CMND_FLAG },
  { key: "permanent", label: "Lệch thường trú", flag: FLAG_PERMANENT },
  { key: "current", label: "Lệch hiện tại / tạm trú", flag: FLAG_CURRENT },
  { key: "risk", label: "Lệch đối tượng", flag: FLAG_RISK },
  { key: "dxDate", label: "Lệch XNKĐ", flag: FLAG_DX },
];

/** Số dòng của mỗi nút cảnh báo; "Đổi CCCD" đếm mọi bệnh nhân HMED dùng CMND 9 số. */
export function warningCount(r: LinkResult, key: (typeof WARNINGS)[number]["key"]): number {
  return key === "cmnd" ? r.counts.cmnd9 : r.counts.warnings[key];
}

/** Danh sách link.rows của bảng so sánh theo bộ lọc: "cmnd" là bảng riêng các bệnh nhân CMND 9 số. */
export function comparisonRows(filter: ComparisonFilter): { list: "compare" | "cmnd9"; filter: string } {
  return filter === "cmnd" ? { list: "cmnd9", filter: "" } : { list: "compare", filter };
}

/** Bộ lọc của bảng so sánh (renderComparison của HEAD 1.0): bản tham chiếu của C#. */
export function comparisonMatches(c: Comparison, filter: ComparisonFilter): boolean {
  if (!filter) return true;
  const w = WARNINGS.find((x) => x.key === filter);
  if (w) return c.flags.includes(w.flag);
  return `tier${c.tier}` === filter;
}

/** Bộ lọc "Hiển thị" của danh sách chưa ghép được: bản tham chiếu của C#. */
export function unmatchedMatches(u: UnmatchedRow, filter: UnmatchedFilter): boolean {
  const ambiguous = u.nhom.startsWith("Khớp nhiều");
  return filter === "" ? true : filter === "ambiguous" ? ambiguous : filter === "hiv" ? u.hiv != null && !ambiguous : u.hiv == null && !ambiguous;
}

const SUGGESTIONS: Record<string, string> = {
  [FLAG_PERMANENT]: "Xác minh lại địa bàn thường trú",
  [FLAG_CURRENT]: "Xác minh địa bàn đang quản lý",
  [FLAG_RISK]: "Đối chiếu nhóm đối tượng",
  [FLAG_DX]: "Đối chiếu mốc XNKĐ",
};

/** Cờ và đề xuất của một cặp (cột "Cờ đối soát", "Đề xuất"). */
export function comparisonAdvice(c: Comparison): { flags: string[]; actions: string } {
  const flags = c.cmnd9 ? [CMND_FLAG, ...c.flags] : c.flags;
  const actions = flags.map((f) => SUGGESTIONS[f]).filter((x): x is string => Boolean(x));
  if (c.cmnd9) actions.push("Thu thập CCCD 12 số");
  if (c.tier > 1) actions.push("Xác minh cặp nghi trùng");
  if (c.statusFlags.length) actions.push("Rà soát tình trạng điều trị");
  return { flags, actions: actions.join(" · ") || (flags.length ? "Đối chiếu hồ sơ nguồn" : "–") };
}

// ——— Việc cần làm ưu tiên ———

export type PriorityTarget = { screen: "link" | "a6"; section: string; deathScope?: DeathScope };
export type Priority = { key: string; label: string; sub: string; count: number; level: "red" | "yellow"; target: PriorityTarget };

/** Việc cần làm ưu tiên (renderSummary của HEAD 1.0 và concept Ghép nối HMED). */
export function priorities(r: LinkResult): Priority[] {
  const alerts = r.counts.deathScopes.alerts;
  const list: Priority[] = [
    {
      key: "alerts",
      label: "Rà soát cập nhật tử vong HIV INFO",
      sub: r.tier.a6 ? "OPC hoặc Sổ A6 ghi tử vong, HIV INFO còn sống" : "OPC ghi tử vong, HIV INFO còn sống",
      count: alerts,
      level: "red",
      target: r.tier.a6 ? { screen: "a6", section: "a6-list", deathScope: "alerts" } : { screen: "link", section: "lk-opc-deaths" },
    },
    r.tier.a6
      ? {
          key: "verify",
          label: "Ca tử vong cần xác minh",
          sub: "Lệch giữa HIV INFO, OPC và Sổ A6",
          count: r.deaths.kpi.discrepancies,
          level: "red",
          target: { screen: "a6", section: "a6-list", deathScope: "verify" },
        }
      : {
          key: "two-source",
          label: "Lệch tử vong HIV INFO – OPC",
          sub: "OPC ghi tử vong, HIV INFO còn sống, hoặc ngược lại",
          count: r.counts.opcDeaths.discrepancies,
          level: "red",
          target: { screen: "link", section: "lk-opc-deaths" },
        },
    {
      key: "ambiguous",
      label: "Khớp nhiều – cần xác minh",
      sub: "Nhiều ứng viên ở cùng tầng",
      count: r.link.ambiguous,
      level: "red",
      target: { screen: "link", section: "lk-unmatched" },
    },
    {
      key: "mismatch",
      label: "Lệch trạng thái HIV INFO và OPC",
      sub: "Trạng thái điều trị hai bên khác nhau",
      count: r.counts.mismatch,
      level: "yellow",
      target: { screen: "link", section: "lk-mismatch" },
    },
  ];
  if (r.opc) {
    list.push({
      key: "identity",
      label: "Rà soát CCCD/CMND OPC",
      sub: "Sai mã tỉnh, giới, thế kỷ hoặc năm sinh trên CCCD 12 số; thiếu giấy tờ",
      count: r.counts.identities,
      level: "yellow",
      target: { screen: "link", section: "lk-identity" },
    });
  }
  list.push({
    key: "unmatched",
    label: "Chưa ghép được",
    sub: "Chỉ có ở một nguồn, phân theo trạng thái",
    count: r.link.unmatchedHiv + r.link.unmatchedHmed,
    level: "yellow",
    target: { screen: "link", section: "lk-unmatched" },
  });
  return list;
}

// ——— Tệp xuất đối soát ———

export type LinkExportKind = "reconciliation" | "warnings" | "combined" | "deaths";

/** Bốn sổ đối soát (nút xuất của tab Ghép nối, Tử vong A6 HEAD 1.0): nhãn và tiền tố tên tệp như HEAD 1.0. */
export const LINK_EXPORTS: Record<LinkExportKind, { label: string; prefix: string }> = {
  reconciliation: { label: "Danh sách đối soát", prefix: "HEAD_Danh_sach_doi_soat" },
  warnings: { label: "Ca chưa khớp và cảnh báo", prefix: "HEAD_Ca_chua_khop_Canh_bao" },
  combined: { label: "Bộ dữ liệu chung", prefix: "HEAD_Bo_du_lieu_chung" },
  deaths: { label: "Đối soát tử vong A6", prefix: "HEAD_Doi_soat_tu_vong_A6" },
};

/** Tên tệp mặc định: tiền tố, gạch dưới, ngày yyyy-mm-dd (như C#, giờ của máy). */
export function linkExportFileName(kind: LinkExportKind, now: Date = new Date()): string {
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${LINK_EXPORTS[kind].prefix}_${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}.xlsx`;
}

/** Dòng nguồn ở đầu màn: "1.094 hồ sơ HIV INFO · 876 bệnh nhân HMED · ghép trong 0,4 giây". */
export function linkSourceLine(r: LinkResult, withA6: boolean): string {
  const parts = [`${formatNumber(r.source.hivRecords)} hồ sơ HIV INFO`];
  if (r.source.hmedFiles > 0) parts.push(`${formatNumber(r.source.hmedPatients)} bệnh nhân HMED`);
  if (withA6 && r.source.a6Files > 0) parts.push(`Sổ A6: ${formatNumber(r.source.a6Files)} tệp, ${formatNumber(r.source.a6Rows)} dòng`);
  return parts.join(" · ");
}

// ——— Chuỗi 95-95-95 ———

export type CascadeRow = { label: string; count: string; rate: { text: string; over: boolean } | null; note: string };

/** Bảng chuỗi 95-95-95 với nguồn "Bản ghi sau ghép HIV INFO – HMED" (renderCascade). */
export function cascadeRows(v: CascadeValue): CascadeRow[] {
  const n = (x: number | null) => (x == null ? "–" : formatNumber(x));
  const breakdown = `HMED: ${n(v.treatedHmed)} · bổ sung từ HIV INFO (chưa có HMED): ${n(v.treatedHivInfo)}`;
  return [
    {
      label: "0 · Người nhiễm HIV còn sống (HIV INFO)",
      count: n(v.aliveHivInfo),
      rate: null,
      note: "Có ngày XNKĐ không sau ngày chốt và còn sống theo HIV INFO (chỉ loại tử vong theo HIV INFO; không trừ tử vong HMED).",
    },
    ...(v.estimate
      ? [
          {
            label: "95 thứ nhất · Biết tình trạng HIV",
            count: n(v.aliveHivInfo),
            rate: cascadeRate(v.first95),
            note: `Mẫu số là ước tính ${n(v.estimate)} người nhiễm HIV còn sống trong phạm vi lọc.`,
          },
        ]
      : []),
    {
      label: "95 thứ hai · Đang điều trị ARV",
      count: n(v.treated),
      rate: cascadeRate(v.second95),
      note: `${breakdown}. Chỉ tính HMED Đang điều trị hoặc Chuyển đến; không tính bỏ trị/mất dấu, chuyển đi, tử vong, chưa có đợt hoặc thiếu ngày khám. Mẫu số: còn sống theo HIV INFO.`,
    },
    {
      label: "Độ phủ xét nghiệm TLVR 12 tháng",
      count: n(v.viralTested),
      rate: cascadeRate(v.coverage),
      note: `${n(v.testedHmed)} từ HMED • ${n(v.testedHivInfo)} từ HIV INFO. Có ${n(v.interpretable)} kết quả đọc được. Mẫu số là số đang điều trị.`,
    },
    {
      label: "95 thứ ba · Ức chế TLVR < 1.000 bản sao/ml",
      count: n(v.suppressed),
      rate: cascadeRate(v.third95),
      note: "Dùng lần xét nghiệm gần ngày chốt nhất trong 12 tháng. Mẫu số là toàn bộ số đang điều trị.",
    },
    {
      label: "TLVR < 200 / Không phát hiện",
      count: `${n(v.below200)} / ${n(v.undetected)}`,
      rate: null,
      note: "Không phát hiện được tính vào cả hai ngưỡng ức chế. Kết quả không có ngày nằm ngoài độ phủ.",
    },
  ];
}

/** Các cột của biểu đồ chuỗi 95-95-95 (ước tính chỉ khi có). */
export function cascadeBars(v: CascadeValue): { label: string; value: number | null }[] {
  return [
    ...(v.estimate ? [{ label: "Ước tính nhiễm HIV còn sống", value: v.estimate }] : []),
    { label: `Còn sống (HIV INFO) tại ${formatDate(v.cutoffDate)}`, value: v.aliveHivInfo },
    { label: "Đang điều trị ARV", value: v.treated },
    { label: "Có XN TLVR 12 tháng", value: v.viralTested },
    { label: "Ức chế TLVR < 1.000", value: v.suppressed },
  ];
}

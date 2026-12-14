import { describe, expect, it } from "vitest";
import { mockCascade, mockLink, mockLinkRows } from "../dev/mockLink";
import { a6SourceLine } from "../screens/analysis/A6";
import {
  linkExportFileName,
  CMND_FLAG,
  DEATH_SCOPES,
  FLAG_PERMANENT,
  cascadeBars,
  cascadeRows,
  causeNeedsReview,
  causeText,
  comparisonAdvice,
  comparisonRows,
  deathMatches,
  demoText,
  isTwoSourceDiscrepancy,
  priorities,
  statusDate,
  twoSourceAction,
  warningCount,
  type Comparison,
  type DeathCase,
} from "./link";
import { a6Origin, a6Range, type Dataset } from "./work";

const death = (change: Partial<DeathCase>): DeathCase => ({
  hivIdx: 0,
  hmedIdx: 0,
  a6Idx: null,
  scenario: "",
  hivStatus: "Còn sống",
  hmedStatus: "Đang điều trị",
  a6Status: "",
  hivDate: "",
  hmedDate: "",
  a6Date: "",
  dateMismatch: false,
  missingDate: false,
  communityDeath: false,
  targetStatus: "Tử vong",
  standardDeathDate: "",
  deathDateSource: "",
  proposedCause: null,
  missingCause: false,
  flags: [],
  deathEvidence: true,
  needsReview: false,
  action: "",
  hivCode: "",
  hmedCode: "",
  name: "",
  ...change,
});

describe("lệch tử vong hai nguồn (isTwoSourceDeathDiscrepancy của HEAD 1.0)", () => {
  it("chỉ xét ca có bằng chứng tử vong", () => {
    expect(isTwoSourceDiscrepancy(death({ deathEvidence: false, communityDeath: true }))).toBe(false);
    expect(isTwoSourceDiscrepancy(death({ communityDeath: true }))).toBe(true);
  });

  it("HIV INFO tử vong mà OPC còn quản lý; hai bên tử vong nhưng lệch hoặc thiếu ngày; khớp nhiều", () => {
    expect(isTwoSourceDiscrepancy(death({ hivStatus: "Tử vong", hmedStatus: "Chuyển đến" }))).toBe(true);
    expect(isTwoSourceDiscrepancy(death({ hivStatus: "Tử vong", hmedStatus: "Tử vong" }))).toBe(false);
    expect(isTwoSourceDiscrepancy(death({ hivStatus: "Tử vong", hmedStatus: "Tử vong", missingDate: true }))).toBe(true);
    expect(isTwoSourceDiscrepancy(death({ flags: ["Khớp nhiều – cần xác minh"] }))).toBe(true);
    expect(isTwoSourceDiscrepancy(death({ hivStatus: "Tử vong", hmedStatus: "Bỏ trị / Mất dấu" }))).toBe(false);
  });

  it("hướng xử lý không nhắc Sổ A6 khi không dùng Sổ A6", () => {
    expect(twoSourceAction(death({ scenario: "TH5", action: "Xác minh với trạm y tế xã/phường và bổ sung Sổ A6 nếu thuộc địa bàn" }))).toBe("Khớp tử vong giữa HIV INFO và OPC");
    expect(twoSourceAction(death({ scenario: "TH5", dateMismatch: true, flags: ["Lệch ngày tử vong", "Chưa có trong Sổ A6"] }))).toBe(
      "Đối chiếu ngày tử vong giữa HIV INFO và OPC · Lệch ngày tử vong",
    );
    expect(twoSourceAction(death({ scenario: "TH4", action: "Xác minh tử vong và người nhận thuốc tại OPC" }))).toBe("Xác minh tử vong và người nhận thuốc tại OPC");
  });
});

describe("phạm vi danh sách tử vong (deathMatches)", () => {
  const rows = [
    death({ scenario: "TH1", a6Idx: 3, needsReview: true }),
    death({ scenario: "TH2", a6Idx: 4, communityDeath: true }),
    death({ deathEvidence: false, hmedStatus: "Bỏ trị / Mất dấu" }),
    death({ scenario: "TH4", proposedCause: { id: 12, label: "Bệnh khác", source: "HMED", needsReview: true } }),
  ];
  const count = (scope: Parameters<typeof deathMatches>[1]) => rows.filter((r) => deathMatches(r, scope)).length;

  it("mỗi phạm vi lọc đúng nhóm", () => {
    expect(count("")).toBe(4);
    expect(count("death")).toBe(3);
    expect(count("a6")).toBe(2);
    expect(count("alerts")).toBe(1);
    expect(count("verify")).toBe(1);
    expect(count("lost")).toBe(1);
    expect(count("cause")).toBe(1);
    expect(count("TH2")).toBe(1);
    expect(count("TH6")).toBe(0);
  });

  it("có đủ phạm vi của HEAD 1.0 và sáu trường hợp", () => {
    expect(DEATH_SCOPES.map((s) => s.id)).toEqual(["", "death", "a6", "alerts", "verify", "lost", "cause", "TH1", "TH2", "TH3", "TH4", "TH5", "TH6"]);
  });

  it("nguyên nhân: nhóm Mã VN nếu có, gợi ý bổ sung khi nguồn thiếu nguyên nhân", () => {
    const c = death({ proposedCause: { id: 1, label: "AIDS", source: "Nguyên nhân A6", needsReview: false }, vnGroup: "1" });
    expect(causeText(c)).toBe("AIDS · Mã VN 1 · Đối chiếu");
    expect(causeNeedsReview(c)).toBe(false);
    const d = death({ proposedCause: { id: 12, label: "Bệnh khác", source: "HMED", needsReview: false }, missingCause: true });
    expect(causeText(d)).toBe("Bệnh khác · HMED · Gợi ý bổ sung");
    expect(causeNeedsReview(d)).toBe(true);
    expect(causeText(death({}))).toBe("");
  });
});

describe("việc cần làm ưu tiên", () => {
  it("tuyến xã: tử vong chuyển sang màn Tử vong A6, có mục ca cần xác minh", () => {
    const r = mockLink("XA", {}, 2, 2);
    const p = priorities(r);
    expect(p.map((x) => x.key)).toEqual(["alerts", "verify", "ambiguous", "mismatch", "identity", "unmatched"]);
    expect(p[0]!.target).toEqual({ screen: "a6", section: "a6-list", deathScope: "alerts" });
    expect(p[0]!.count).toBe(mockLinkRows("XA", { list: "deaths", filter: "alerts" }, 2, 2)!.total);
    expect(p[0]!.count).toBeGreaterThan(0);
    expect(p[1]!.count).toBe(r.deaths.kpi.discrepancies);
    expect(p.find((x) => x.key === "unmatched")!.count).toBe(r.link.unmatchedHiv + r.link.unmatchedHmed);
  });

  it("tuyến tỉnh: lệch tử vong hai nguồn trên chính màn Ghép nối", () => {
    const r = mockLink("TINH", {}, 2, 0);
    const p = priorities(r);
    expect(p.map((x) => x.key)).toEqual(["alerts", "two-source", "ambiguous", "mismatch", "identity", "unmatched"]);
    expect(p[0]!.target).toEqual({ screen: "link", section: "lk-opc-deaths" });
    expect(p[1]!.count).toBe(mockLinkRows("TINH", { list: "opcDeaths" }, 2, 0)!.total);
    expect(p[1]!.count).toBeGreaterThan(0);
    expect(p.every((x) => x.target.screen === "link")).toBe(true);
  });

  it("không có HMED thì không có mục rà soát giấy tờ OPC", () => {
    const r = mockLink("XA", {}, 0, 2);
    expect(r.opc).toBeNull();
    expect(priorities(r).some((x) => x.key === "identity")).toBe(false);
  });
});

describe("so sánh song song", () => {
  const r = mockLink("TINH", {}, 2, 0);

  const rows = (filter: string, offset = 0, limit = 500) => mockLinkRows("TINH", { list: "compare", filter, offset, limit }, 2, 0)!;
  const first = rows("").rows[0] as Comparison;

  it("lọc theo cảnh báo hoặc theo tầng", () => {
    expect(rows("").total).toBe(r.counts.pairs);
    const permanent = rows("permanent");
    expect(permanent.total).toBe(warningCount(r, "permanent"));
    expect(permanent.total).toBeGreaterThan(0);
    expect((permanent.rows as Comparison[]).every((c) => c.flags.includes(FLAG_PERMANENT))).toBe(true);
    expect((rows("tier1").rows as Comparison[]).every((c) => c.tier === 1)).toBe(true);
    expect(comparisonRows("cmnd")).toEqual({ list: "cmnd9", filter: "" });
    expect(comparisonRows("tier2")).toEqual({ list: "compare", filter: "tier2" });
    expect(warningCount(r, "cmnd")).toBe(r.counts.cmnd9);
  });

  it("trang: vị trí và số dòng", () => {
    const all = rows("").rows;
    const page = rows("", 10, 5);
    expect(page.offset).toBe(10);
    expect(page.total).toBe(all.length);
    expect(page.rows).toEqual(all.slice(10, 15));
    expect(rows("", all.length + 5, 5).rows).toEqual([]);
  });

  it("số đếm của link.run bằng tổng dòng của link.rows", () => {
    for (const [tierId, a6] of [["XA", 2], ["TINH", 0]] as const) {
      const run = mockLink(tierId, {}, 2, a6);
      const total = (list: string, filter = "") => mockLinkRows(tierId, { list, filter }, 2, a6)!.total;
      expect(total("mismatch")).toBe(run.counts.mismatch);
      expect(total("identities")).toBe(run.counts.identities);
      expect(total("cmnd9")).toBe(run.counts.cmnd9);
      expect(total("opcDeaths")).toBe(run.counts.opcDeaths.discrepancies);
      for (const f of ["", "hiv", "hmed", "ambiguous"] as const) expect(total("unmatched", f)).toBe(run.counts.unmatched[f]);
      for (const s of DEATH_SCOPES) expect(total("deaths", s.id)).toBe(run.counts.deathScopes[s.id]);
    }
    expect(mockLinkRows("XA", { list: "all" }, 2, 2)).toBeNull();
  });

  it("đề xuất theo cờ, CMND 9 số và cặp nghi trùng", () => {
    const c = { ...first, tier: 3, cmnd9: true, flags: [FLAG_PERMANENT], statusFlags: [] };
    const a = comparisonAdvice(c);
    expect(a.flags).toEqual([CMND_FLAG, FLAG_PERMANENT]);
    expect(a.actions).toBe("Xác minh lại địa bàn thường trú · Thu thập CCCD 12 số · Xác minh cặp nghi trùng");
    expect(comparisonAdvice({ ...c, tier: 1, cmnd9: false, flags: [] }).actions).toBe("–");
  });

  it("định dạng ô", () => {
    expect(demoText({ birthYear: 1980, sex: "Nam" })).toBe("1980 / Nam");
    expect(demoText({ birthYear: null, sex: "Nữ" })).toBe("Nữ");
    expect(statusDate("Tử vong", "2026-03-12")).toBe("Tử vong · 12/03/2026");
    expect(statusDate("Còn sống", "")).toBe("Còn sống");
  });
});

describe("chuỗi 95-95-95", () => {
  it("không có ước tính: không có dòng, cột 95 thứ nhất", () => {
    const v = mockCascade({}).result;
    const rows = cascadeRows(v);
    expect(rows.map((x) => x.label)).toEqual([
      "0 · Người nhiễm HIV còn sống (HIV INFO)",
      "95 thứ hai · Đang điều trị ARV",
      "Độ phủ xét nghiệm TLVR 12 tháng",
      "95 thứ ba · Ức chế TLVR < 1.000 bản sao/ml",
      "TLVR < 200 / Không phát hiện",
    ]);
    expect(cascadeBars(v)).toHaveLength(4);
  });

  it("có ước tính: thêm 95 thứ nhất; tỷ lệ trên 100% được đánh dấu", () => {
    const v = mockCascade({ estimate: "500" }).result;
    const rows = cascadeRows(v);
    expect(rows[1]!.label).toBe("95 thứ nhất · Biết tình trạng HIV");
    expect(rows[1]!.rate).toEqual({ text: "184,6%", over: true });
    expect(cascadeBars(v)[0]).toEqual({ label: "Ước tính nhiễm HIV còn sống", value: 500 });
  });
});

describe("Sổ A6 ở Nguồn dữ liệu", () => {
  const file = (a6: Dataset["a6"]): Dataset => ({
    id: 1,
    kind: "a6",
    fileName: "A6.xlsx",
    fingerprint: "",
    exportDate: null,
    importedAt: "",
    rowCount: 3,
    active: true,
    ...(a6 ? { a6 } : {}),
  });

  it("xã/phường và khoảng ngày tử vong của một tệp", () => {
    expect(a6Origin({ minDeathDate: "", maxDeathDate: "", communes: ["Phường An Lạc", "Xã Bình Minh"] })).toBe("Phường An Lạc, Xã Bình Minh");
    expect(a6Origin(undefined)).toBe("Không rõ xã, phường");
    expect(a6Range({ minDeathDate: "2026-01-04", maxDeathDate: "2026-11-21", communes: [] })).toBe("tử vong 04/01/2026 – 21/11/2026");
    expect(a6Range({ minDeathDate: "2026-05-01", maxDeathDate: "2026-05-01", communes: [] })).toBe("tử vong 01/05/2026");
    expect(a6Range({ minDeathDate: "", maxDeathDate: "", communes: [] })).toBe("không có ngày tử vong");
  });

  it("dòng nguồn của màn Tử vong A6", () => {
    expect(a6SourceLine([])).toBe("Chưa có Sổ A6");
    const files = [
      file({ minDeathDate: "2026-01-04", maxDeathDate: "2026-06-30", communes: ["Phường An Lạc"] }),
      file({ minDeathDate: "2026-07-02", maxDeathDate: "2026-11-21", communes: ["Phường An Lạc", "Phường Tân Phú"] }),
      file(undefined),
    ];
    expect(a6SourceLine(files)).toBe("HIV INFO · HMED · Sổ A6: 3 tệp, 2 xã/phường, tháng 1–11/2026");
    expect(a6SourceLine([file({ minDeathDate: "2025-12-01", maxDeathDate: "2026-02-01", communes: [] })])).toBe("HIV INFO · HMED · Sổ A6: 1 tệp, 12/2025 – 2/2026");
  });
});

describe("tệp xuất đối soát", () => {
  it("đặt tên như HEAD 1.0: tiền tố, gạch dưới, ngày yyyy-mm-dd", () => {
    const d = new Date(2026, 11, 1, 15, 30);
    expect(linkExportFileName("reconciliation", d)).toBe("HEAD_Danh_sach_doi_soat_2026-12-01.xlsx");
    expect(linkExportFileName("warnings", d)).toBe("HEAD_Ca_chua_khop_Canh_bao_2026-12-01.xlsx");
    expect(linkExportFileName("combined", d)).toBe("HEAD_Bo_du_lieu_chung_2026-12-01.xlsx");
    expect(linkExportFileName("deaths", new Date(2027, 0, 9))).toBe("HEAD_Doi_soat_tu_vong_A6_2027-01-09.xlsx");
  });
});

// Cảnh báo bịa cho máy chủ giả khi phát triển (không có trong bản dựng): số liệu, xã, tỉnh đều bịa, theo concept màn Vấn đề.
import type { Issue, IssuesResult, PhcrParams } from "../work/issues";

const PLACE = /^(xã|phường|thị trấn|đặc khu)\s/i;

export const mockIssueLabels: Record<string, string> = {
  "issue.PHCR_XA.an-lac": "Cảnh báo dịch xã/phường (PHCR): Phường An Lạc",
  "issue.PHCR_XA.binh-minh": "Cảnh báo dịch xã/phường (PHCR): Xã Bình Minh",
  "issue.CHUA_ARV": "Ca mới chưa kết nối ARV",
  "issue.XU_HUONG_TONG": "Xu hướng ca mới chung",
  "issue.TV_SOM": "Tử vong sớm sau chẩn đoán",
  "issue.LOI_LOGIC": "Lỗi logic dữ liệu",
};

const where = (n: number) =>
  `Trong ${n.toLocaleString("vi-VN")} hồ sơ liên quan: đối tượng nhiều nhất Tình dục khác giới (${Math.round(n * 0.46)}, 46%); nhóm tuổi nhiều nhất 30–39 (31%); giới nhiều nhất Nam (68%).`;
const check = "Kiểm tra trước khi kết luận: 4/9 hồ sơ nhóm Lao/nghi AIDS có ghi nhận XNNM; cờ trùng/xung đột CCCD trong nhóm: 2; 18,2% (6/33) có độ trễ chuyển GSCB >30 ngày. Các yếu tố nguồn phát hiện/ngoại tỉnh chỉ kết luận khi có trường dữ liệu phù hợp.";
const DISCLAIMER = "Đây là tín hiệu cảnh báo, chưa khẳng định chùm ca. Cần xác minh số liệu và đánh giá dịch tễ.";

const ym = (s: string) => `${s.slice(5)}/${s.slice(0, 4)}`;
const shift = (s: string, n: number) => {
  const i = Number(s.slice(0, 4)) * 12 + Number(s.slice(5)) - 1 + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
};

export function mockIssues(
  cutoff: string | null,
  tier: { id: string; area: Record<string, string | null> } | null,
  params: PhcrParams,
): IssuesResult {
  const province = tier?.area.provinceName ?? "Tỉnh An Hòa";
  const key = province.replace(/^(tỉnh|thành phố)\s+/i, "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
  const c = cutoff ?? "2026-11-30";
  const lastDay = new Date(Number(c.slice(0, 4)), Number(c.slice(5, 7)), 0).getDate() === Number(c.slice(8, 10));
  const t = params.evalMonth || (lastDay ? c.slice(0, 7) : shift(c.slice(0, 7), -1));
  const win = (a: number, b: number): [string, string] => [ym(shift(t, a)), ym(shift(t, b))];
  const windows = { a: win(-47, -36), b: win(-35, -24), c: win(-23, -12), x: win(-11, 0) };
  const k = params.minExcess;
  const pop = params.sdMode === "population";
  const minMonthly = key in params.minMonthlyByProvince ? params.minMonthlyByProvince[key]! : 3;

  const commune = (name: string, a: number, b: number, cc: number, x: number, monthT: number) => {
    const mean = (a + b + cc) / 3;
    const sd = Math.sqrt(((a - mean) ** 2 + (b - mean) ** 2 + (cc - mean) ** 2) / (pop ? 3 : 2));
    const threshold = mean + 2 * sd;
    const primary = x > threshold + 1e-9 && x > mean + k + 1e-9;
    const supplement = minMonthly !== null && monthT >= minMonthly;
    return { province, commune: name, a, b, c: cc, x, monthT, mean, sd, threshold, meanPlusK: mean + k, excess: x - mean, minMonthly, criteria: primary && supplement ? "Chính + Bổ sung" : primary ? "Chính" : supplement ? "Bổ sung" : "Không", primary, supplement };
  };
  const dec = (n: number) => n.toFixed(2).replace(".", ",");
  const phcrIssue = (id: string, p: ReturnType<typeof commune>): Issue | null => {
    if (!p.primary && !p.supplement) return null;
    const label = PLACE.test(p.commune) ? p.commune : `Xã ${p.commune}`;
    const supp = p.supplement ? `; tháng ${ym(t)}: ${p.monthT} ca ≥ ${p.minMonthly}` : "";
    return {
      id,
      code: "PHCR_XA",
      label: "Cảnh báo dịch xã/phường (PHCR)",
      area: p.commune,
      group: "Ở đâu",
      weight: 50,
      level: p.primary ? "red" : "yellow",
      problem: `${label}: 12 tháng gần nhất (${windows.x[0]}–${windows.x[1]}) ${p.x} ca; nền A/B/C = ${p.a}/${p.b}/${p.c}; TB ${dec(p.mean)}; SD ${dec(p.sd)}; ngưỡng TB+2SD ${dec(p.threshold)}; vượt TB ${dec(p.excess)} ca (X > TB + ${String(k).replace(".", ",")})${supp}. ${DISCLAIMER}`,
      count: p.primary ? p.x : p.monthT,
      where: where(p.primary ? p.x : p.monthT),
      check,
      question: "Ca tăng tập trung ở nhóm đối tượng, độ tuổi nào? Có đợt xét nghiệm chủ động, nhập dồn hồ sơ cũ, ca chuyển đến/ngoại tỉnh hay dấu hiệu lây truyền mới (nhiễm mới)?",
      source: "Trạm y tế xã/phường; sổ XNKĐ và ngày nhập liệu; kết quả xét nghiệm nhiễm mới; đánh giá dịch tễ thực địa (theo dự thảo HD PHCR 01/12/2026)",
      list: id,
      phcr: p,
    };
  };

  const issues: Issue[] = [
    phcrIssue("issue.PHCR_XA.an-lac", commune("Phường An Lạc", 5, 6, 8, 14, 2)),
    {
      id: "issue.CHUA_ARV",
      code: "CHUA_ARV",
      label: "Ca mới chưa kết nối ARV",
      area: null,
      group: "Điều trị",
      weight: 40,
      level: "red",
      problem: "52% ca mới chẩn đoán 12 tháng gần nhất chưa có bằng chứng điều trị ARV trong vòng 30 ngày (198/381 ca; trong đó 61 ca chưa có ngày điều trị ARV).",
      count: 198,
      where: where(198),
      check,
      question: "Ca chưa kết nối đang ở đâu (chưa đến OPC, điều trị nơi khác, mất liên lạc)? Dữ liệu điều trị đã đồng bộ với HIV INFO chưa?",
      source: "Danh sách chuyển gửi; dữ liệu OPC; trạng thái kết nối DLĐT",
      list: "issue.CHUA_ARV",
    },
    {
      id: "issue.XU_HUONG_TONG",
      code: "XU_HUONG_TONG",
      label: "Xu hướng ca mới chung",
      area: null,
      group: "Xu hướng",
      weight: 60,
      level: "yellow",
      problem: "Ca HIV mới phát hiện trong kỳ 2026 TĂNG 12% so với 2025 (412 so với 368 ca). So sánh cùng kỳ. Các tháng gần nhất cần được xem là số liệu có thể chưa hoàn tất.",
      count: 412,
      where: where(412),
      check,
      question: "Thay đổi do số người được xét nghiệm thay đổi hay do tỷ lệ dương tính thay đổi?",
      source: "Báo cáo xét nghiệm HTS (số XN, số dương tính) cùng kỳ; sổ A10",
      list: "issue.XU_HUONG_TONG",
    },
    phcrIssue("issue.PHCR_XA.binh-minh", commune("Xã Bình Minh", 3, 4, 3, 5, 3)),
    {
      id: "issue.TV_SOM",
      code: "TV_SOM",
      label: "Tử vong sớm sau chẩn đoán",
      area: null,
      group: "Phát hiện muộn",
      weight: 35,
      level: "yellow",
      problem: "23 người được chẩn đoán trong 24 tháng gần nhất đã tử vong trong vòng 12 tháng sau chẩn đoán.",
      count: 23,
      where: where(23),
      check,
      question: "Người tử vong sớm được phát hiện ở đâu, CD4 ban đầu bao nhiêu? Đã được kết nối ARV kịp thời chưa?",
      source: "Sổ A6, giấy báo tử; hồ sơ bệnh viện/OPC",
      list: "issue.TV_SOM",
    },
    {
      id: "issue.LOI_LOGIC",
      code: "LOI_LOGIC",
      label: "Lỗi logic dữ liệu",
      area: null,
      group: "Chất lượng",
      weight: 20,
      level: "yellow",
      problem: "211 hồ sơ dữ liệu thô còn sống có ít nhất 1 cờ logic cần xác minh (3,5%). Cờ là tín hiệu rà soát, không mặc nhiên là sai.",
      count: 211,
      where: where(211),
      check: `${where(211)} ${check}`,
      question: "Lỗi do nhập liệu hay do dữ liệu nguồn? Ưu tiên xác minh loại lỗi nào trước?",
      source: "Danh sách hồ sơ có cờ trong HIV INFO; hồ sơ gốc",
      list: "issue.LOI_LOGIC",
    },
    {
      id: "issue.TRUNG",
      code: "TRUNG",
      label: "Bản ghi trùng",
      area: null,
      group: "Chất lượng",
      weight: 15,
      level: "yellow",
      problem: "312 bản ghi đã được gộp/loại qua gộp trùng 3 bước CCCD → CMND → Ngày XNKĐ.",
      count: 312,
      where: null,
      check: "Kiểm tra hồ sơ nghi trùng bằng CCCD, mã MPI và cơ sở khẳng định; hồ sơ master ưu tiên Ngày XNKĐ cũ nhất.",
      question: "Các hồ sơ nghi trùng có phải cùng một người? Hồ sơ nào là ca chính?",
      source: "CCCD, mã MPI, cơ sở khẳng định",
      list: "dup",
    },
  ].filter((i): i is Issue => i !== null);
  issues.sort((x, y) => (x.level === y.level ? y.weight - x.weight : x.level === "red" ? -1 : 1));

  const tierLabel = tier ? { XA: "Tuyến xã", TINH: "Tuyến tỉnh", VIEN: "Tuyến Viện", TW: "Tuyến Trung ương" }[tier.id] ?? null : null;
  const red = issues.filter((i) => i.level === "red").length;
  return {
    cutoff: c,
    lifeCutoff: c,
    period: { y1: 2022, y2: 2026, m1: 1, m2: 11, full: false, label: "2022–2026", comparisonLabel: "So sánh cùng kỳ" },
    tierLabel,
    red,
    yellow: issues.length - red,
    issues,
    quiet: [{ code: "XA_HTCT", label: "Xã/phường nhiều HTCT cần rà soát", note: null }],
    thresholds: [
      { code: "XU_HUONG_TONG", label: "Xu hướng ca mới chung", method: "", yellow: "Thay đổi ≥10%", red: "Thay đổi ≥20%" },
      { code: "PHCR_XA", label: "Cảnh báo dịch xã/phường (PHCR)", method: "", yellow: "Ca tháng T ≥ ngưỡng tháng của tỉnh (nếu có)", red: `X > μ + 2σ và X > μ + ${String(k).replace(".", ",")} (đủ 48 tháng nền)` },
      { code: "CHUA_ARV", label: "Ca mới chưa kết nối ARV", method: "", yellow: "≥20% (mẫu số ≥20 ca mới)", red: "≥50% (mẫu số ≥20 ca mới)" },
      { code: "TV_SOM", label: "Tử vong sớm sau chẩn đoán", method: "", yellow: "≥10 người", red: "≥50 người" },
      { code: "XA_HTCT", label: "Xã/phường nhiều HTCT cần rà soát", method: "", yellow: "≥30% (xã ≥20 người còn sống)", red: "≥60% (xã ≥20 người còn sống)" },
      { code: "LOI_LOGIC", label: "Lỗi logic dữ liệu", method: "", yellow: "Có hồ sơ (≥1)", red: "≥10%" },
      { code: "TRUNG", label: "Bản ghi trùng", method: "", yellow: "≥1 bản ghi", red: "≥100 bản ghi" },
    ],
    phcr: {
      params,
      month: t,
      monthLabel: ym(t),
      windows,
      sdLabel: pop ? "SD tổng thể (n)" : "SD mẫu (n−1)",
      hasBaseline: true,
      baselineNote: null,
      communes: 38,
      red: issues.filter((i) => i.code === "PHCR_XA" && i.level === "red").length,
      yellow: issues.filter((i) => i.code === "PHCR_XA" && i.level === "yellow").length,
      suggestionLabel: "Gợi ý theo dự thảo HD PHCR 01/12/2026 – chưa ban hành",
      disclaimer: DISCLAIMER,
      provinces: [{ province, key, suggested: 3, minMonthly, communes: 38, red: 1, yellow: 1 }],
      byProvince: tier?.id === "VIEN" || tier?.id === "TW",
    },
  };
}

// Kết quả hmed.run bịa cho máy chủ giả khi phát triển (không có trong bản dựng). Số liệu theo concept Phân tích HMED, co giãn
// theo bộ lọc để thấy giao diện đổi; tên cơ sở, tỉnh, xã đều bịa. Bản đồ dùng hình xã giả của mockMapShapes (khóa "00").
import type { HmedFilter, HmedQuery, HmedReport, HmedResult } from "../work/hmed";

const FACILITIES = ["OPC Bệnh viện Đa khoa tỉnh An Hòa", "OPC Trung tâm Y tế An Lạc", "OPC Trung tâm Y tế Bình Minh", "OPC Bệnh viện Phổi tỉnh", "OPC Trung tâm Y tế Tân Phú", "OPC Trại giam số 4"];
const STATUS = [
  [1812, 64, 120, 131, 18, 142, 21, 0, 0],
  [1104, 52, 71, 92, 12, 78, 9, 0, 0],
  [868, 38, 54, 71, 11, 55, 8, 0, 0],
  [602, 31, 33, 49, 7, 41, 5, 0, 0],
  [391, 17, 25, 36, 6, 21, 4, 0, 0],
  [247, 10, 15, 22, 4, 12, 3, 0, 0],
];
const LABELS = ["Đang điều trị", "Chuyển đến", "Chuyển đi", "Bỏ trị / Mất dấu", "Thiếu ngày khám", "Tử vong", "Chưa có đợt điều trị", "Chưa xác định ARV tại ngày chốt", "Đã ngừng điều trị"];
const COMMUNES = ["Phường An Lạc", "Phường Tân Phú", "Xã Bình Minh", "Phường Hòa Bình", "Xã Long Thạnh", "Xã Phước Hòa", "Phường Phú Lợi", "Xã Thạnh Mỹ", "Xã Đông Hưng", "Phường Bến Gỗ", "Xã Mỹ Lộc"];
const PER_COMMUNE = [512, 448, 397, 331, 288, 252, 209, 187, 144, 98, 0];
const RISKS: [string, number][] = [["Tình dục khác giới", 2410], ["MSM", 1186], ["NCMT", 904], ["Bạn tình/vợ chồng NN HIV", 611], ["Người bán dâm", 188], ["Khác", 302], ["Không rõ", 254]];

const scale = (n: number, k: number) => Math.round(n * k);
const opts = (values: string[]) => values.map((v) => ({ value: v, label: v }));
const ratio = (a: number, b: number) => (b ? a / b : null);

function factor(f: HmedFilter): number {
  let k = 1;
  for (const key of ["facilities", "provinces", "communes", "sexes", "ages", "risks"] as const) {
    const selection = f[key];
    if (selection === false) return 0;
    if (!selection?.length) continue;
    k *= key === "facilities" ? 0.3 * selection.length : 0.5;
  }
  if (f.arvFrom || f.arvTo) k *= 0.4;
  return Math.min(1, k);
}

export function mockHmed(q: Partial<HmedQuery>, files: number): HmedResult {
  const f = q.filter ?? {};
  const cutoff = q.cutoff ?? "2026-11-28";
  const k = factor(f) * (cutoff < "2026-01-01" ? 0.85 : 1);
  const facilityRows = k === 0 ? [] : FACILITIES.map((name, i) => ({ name, values: STATUS[i]!.map((v) => scale(v, k)) })).filter((r) => !f.facilities || f.facilities.length === 0 || f.facilities.includes(r.name));
  const status6 = Object.fromEntries(LABELS.map((l, i) => [l, facilityRows.reduce((n, r) => n + r.values[i]!, 0)]));
  const total = Object.values(status6).reduce((a, b) => a + b, 0);
  const managed = status6["Đang điều trị"]! + status6["Chuyển đến"]!;
  const lost = status6["Bỏ trị / Mất dấu"]!;
  const vl12 = scale(managed, 0.846);
  const interp = scale(managed, 0.81);
  const sup = scale(interp, 0.94);
  const cohort = (y: number) => {
    const age = 2026 - y;
    const ret = (m: number, base: number) => {
      const eligible = age * 12 >= m + 11 ? scale(400, k) : 0;
      const retained = scale(eligible, base);
      const discontinued = scale(eligible, 0.9 - base);
      return { eligible, retained, discontinued, unknown: eligible - retained - discontinued, rate: ratio(retained, retained + discontinued) };
    };
    return { cohort: String(y), m6: ret(6, 0.8), m12: ret(12, 0.74), m24: ret(24, 0.68) };
  };
  const byCohort = [2021, 2022, 2023, 2024, 2025].map(cohort);
  const sum = (key: "m6" | "m12" | "m24") => {
    const eligible = byCohort.reduce((n, c) => n + c[key].eligible, 0);
    const retained = byCohort.reduce((n, c) => n + c[key].retained, 0);
    const discontinued = byCohort.reduce((n, c) => n + c[key].discontinued, 0);
    return { eligible, retained, discontinued, unknown: eligible - retained - discontinued, rate: ratio(retained, retained + discontinued) };
  };
  const quarters = Array.from({ length: 24 }, (_, i) => {
    const y = 2021 + Math.floor(i / 4);
    const qn = (i % 4) + 1;
    return { key: `${y}-Q${qn}`, label: `Quý ${qn}/${y}`, newCount: scale(80 + ((i * 37) % 41), k), allCount: scale(120 + ((i * 53) % 61), k) };
  });
  const years = [2021, 2022, 2023, 2024, 2025, 2026].map((y) => {
    const qs = quarters.filter((x) => x.key.startsWith(String(y)));
    return { label: String(y), newCount: qs.reduce((n, x) => n + x.newCount, 0), allCount: qs.reduce((n, x) => n + x.allCount, 0) };
  });
  const commune = PER_COMMUNE.map((v) => scale(v, k));
  const max = Math.max(1, ...commune);
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((n) => n >= max / 5) ?? 5000;
  const n = (x: number) => x.toLocaleString("vi-VN");
  const quality = {
    total,
    missingBirthYear: scale(41, k),
    missingPermanentAddress: scale(286, k),
    missingCurrentAddress: scale(1210, k),
    missingRisk: scale(254, k),
    appointmentBeforeVisit: scale(37, k),
    endDateNoReason: scale(12, k),
    cmnd9: scale(918, k),
    cccd12: scale(4880, k),
    cccdErrors: scale(64, k),
    invalidFormat: scale(23, k),
    cccdInvalidTotal: scale(87, k),
    missingId: scale(302, k),
    duplicateUuidRows: scale(6, k),
    missingVisitOrAppointment: scale(118, k),
    arvBeforeDiagnosis: scale(29, k),
    episodeEndBeforeStart: scale(4, k),
    idFlags: {},
  };
  const report: HmedReport = {
    cutoffDate: cutoff,
    kpi: {
      total,
      uniqueUuids: total,
      active: status6["Đang điều trị"]!,
      transferredIn: status6["Chuyển đến"]!,
      transferredInAll: scale(301, k),
      managed,
      transferredOut: status6["Chuyển đi"]!,
      lost,
      lostByReason: scale(lost, 0.39),
      lostByOverdue: lost - scale(lost, 0.39),
      missingVisit: status6["Thiếu ngày khám"]!,
      deaths: status6["Tử vong"]!,
      noEpisode: status6["Chưa có đợt điều trị"]!,
      arvUnknown: 0,
      stopped: 0,
      newInPeriod: scale(388, k),
      newPeriodLabel: `12 tháng đến ${cutoff.slice(8, 10)}/${cutoff.slice(5, 7)}/${cutoff.slice(0, 4)}`,
      vl12mCount: vl12,
      vl12mPct: ratio(vl12, managed),
      vlAnyManagedCount: scale(managed, 0.9),
      vlUndatedManagedCount: scale(14, k),
      vlSuppressedCount: sup,
      vlInterpretableCount: interp,
      vlSuppressedPct: ratio(sup, interp),
      vlUndetectedCount: scale(sup, 0.7),
      vl12mSuppressedCount: scale(sup, 0.95),
      vl12mInterpretableCount: scale(interp, 0.95),
    },
    status6,
    byFacility: facilityRows
      .map((r) => ({ facility: r.name, total: r.values.reduce((a, b) => a + b, 0), statuses: Object.fromEntries(LABELS.map((l, i) => [l, r.values[i]!])) }))
      .sort((a, b) => b.total - a.total),
    trend: { byQuarter: quarters, byYear: years },
    pyramid: {
      bands: ["<18", "18–29", "30–44", "45–59", "60–74", "75+"],
      male: [21, 412, 1388, 1102, 341, 38].map((v) => scale(v, k)),
      female: [18, 233, 702, 611, 214, 29].map((v) => scale(v, k)),
      unknownAge: scale(12, k),
      unknownSex: scale(5, k),
      totalManaged: managed,
    },
    risk: RISKS.map(([label, v]) => ({ label, count: scale(v, k), pct: total ? scale(v, k) / total : 0 })),
    retention: { overall: { m6: sum("m6"), m12: sum("m12"), m24: sum("m24") }, byCohort },
    overdue: { le30: scale(186, k), d31_90: scale(113, k), gt90: scale(117, k), onTime: scale(4810, k), noAppt: scale(46, k), totalOverdue: scale(186, k) + scale(113, k) + scale(117, k) },
    vlByYear: [2023, 2024, 2025, 2026].map((y, i) => {
      const tested = scale([310, 820, 1640, 2980][i]!, k);
      const interpretable = scale(tested, 0.96);
      const suppressed = scale(interpretable, 0.93);
      return { year: String(y), tested, suppressed, undetected: scale(suppressed, 0.7), interpretable, supPct: ratio(suppressed, interpretable) };
    }).concat([{ year: "Không rõ năm", tested: scale(14, k), suppressed: scale(12, k), undetected: scale(9, k), interpretable: scale(13, k), supPct: ratio(scale(12, k), scale(13, k)) }]),
    tb: { withEpisode: total - status6["Chưa có đợt điều trị"]!, managed, screened: scale(4302, k), treated: scale(211, k), screenedPct: ratio(scale(4302, k), total), treatedPct: ratio(scale(211, k), total) },
    ltbi: { hasData: true, eligible: managed - scale(211, k), screened: scale(1690, k), treated: scale(1540, k), completed: scale(1212, k) },
    jurisdiction: {
      localProvinceLabel: "Tỉnh An Hòa",
      inProvince: scale(managed, 0.88),
      outProvince: scale(managed, 0.1),
      unknownProvince: managed - scale(managed, 0.88) - scale(managed, 0.1),
      byProvince: [
        { normKey: "an hoa", province: "Tỉnh An Hòa", count: scale(managed, 0.88), isLocal: true },
        { normKey: "binh lam", province: "Tỉnh Bình Lâm", count: scale(managed, 0.07), isLocal: false },
        { normKey: "ha noi", province: "Hà Nội", count: scale(managed, 0.03), isLocal: false },
        { normKey: "", province: "Không rõ", count: managed - scale(managed, 0.98), isLocal: false },
      ],
      byCommune: [],
    },
    quality,
    insights: [
      {
        level: lost / Math.max(1, total) >= 0.15 ? "warn" : "info",
        title: "Cơ cấu quản lý điều trị và bỏ trị / mất dấu",
        fact: `Trong ${n(total)} bệnh nhân (ngày chốt ${cutoff.slice(8, 10)}/${cutoff.slice(5, 7)}/${cutoff.slice(0, 4)}), có ${n(managed)} BN đang quản lý.`,
        question: "Trong các hồ sơ quá hẹn >90 ngày chưa ghi lý do kết thúc, bao nhiêu trường hợp đã chuyển cơ sở hoặc chỉ chậm nhập lịch khám?",
      },
      {
        level: "high",
        title: "Quá hạn tái khám theo mốc ngày",
        fact: `Ghi nhận ${n(scale(416, k))} bệnh nhân quá hạn lịch hẹn tái khám.`,
        question: "Nhóm quá hẹn 31–90 ngày đã được phân công liên hệ nhắc tái khám trước khi vượt mốc 90 ngày chưa?",
      },
      {
        level: "info",
        title: "Bệnh nhân đang điều trị có thường trú ngoại tỉnh",
        fact: `Có ${n(scale(managed, 0.1))} BN thường trú ngoại tỉnh.`,
        question: "Thông tin địa chỉ tạm trú của nhóm thường trú ngoại tỉnh đã đầy đủ chưa?",
      },
    ],
  };
  if (total === 0) {
    report.insights = [{ level: "info", title: "Không có hồ sơ trong bộ lọc hiện tại", fact: "Số lượng bệnh nhân sau bộ lọc bằng 0.", question: "Bộ lọc cơ sở, địa bàn hoặc khoảng thời gian bắt đầu ARV có đang thu hẹp quá mức không?" }];
  }
  const local = q.mapProvince ?? "an hoa";
  return {
    source: { files, patients: 6412, summary: `Đã gộp ${files} tệp HMED: 6.412 bệnh nhân, nối 87 ca chuyển cơ sở, 12 nhóm nghi trùng.`, maxVisitDate: "2026-11-28" },
    cutoff,
    defaultCutoff: "2026-11-28",
    options: {
      facilities: opts(FACILITIES),
      provinces: opts(["Tỉnh An Hòa", "Tỉnh Bình Lâm", "Hà Nội", "Không rõ"]),
      communes: COMMUNES.map((c) => ({ value: `Tỉnh An Hòa|${c}`, label: c, hint: "An Hòa" })),
      sexes: opts(["Nam", "Nữ", "Không rõ"]),
      ages: opts(["<18", "18–29", "30–44", "45–59", "60–74", "75+", "Không rõ"]),
      risks: opts(RISKS.map(([l]) => l)),
    },
    report,
    map:
      managed === 0
        ? null
        : {
            provinces: report.jurisdiction.byProvince.filter((p) => p.normKey).map((p) => ({ key: p.normKey, label: p.province, count: p.count, local: p.isLocal })),
            province: local,
            provinceName: local === "an hoa" ? "Tỉnh An Hòa" : local === "binh lam" ? "Tỉnh Bình Lâm" : "Hà Nội",
            shapeKey: local === "an hoa" ? "00" : "",
            counts: Object.fromEntries(commune.map((v, i) => [String(10000 + i), v]).filter(([, v]) => (v as number) > 0)),
            matched: commune.reduce((a, b) => a + b, 0),
            unmatched: scale(41, k),
            communesWithPatients: commune.filter((v) => v > 0).length,
            totalCommunes: COMMUNES.length,
            step,
            legend: [`1 – ${n(step)}`, `${n(step + 1)} – ${n(step * 2)}`, `${n(step * 2 + 1)} – ${n(step * 3)}`, `${n(step * 3 + 1)} – ${n(step * 4)}`, `> ${n(step * 4)}`],
            top: COMMUNES.map((name, i) => ({ name, count: commune[i]! })).filter((x) => x.count > 0).slice(0, 10),
          },
  };
}

const CHART_KEYS = new Set(["trend", "status", "facility", "pyramid", "risk", "retention", "overdue", "vl", "tb", "ltbi", "province", "map"]);

/**
 * Như ChartPictures.Parse của C#: ảnh biểu đồ gửi kèm lệnh xuất HMED phải có khóa biết trước, là PNG (base64) và có tỷ lệ
 * hợp lệ. Bản giả lập giữ lần gửi cuối ở window.__hmedExport để xem ảnh khi thử giao diện.
 */
export function checkHmedPictures(images: unknown): void {
  if (images == null) return;
  for (const [key, pic] of Object.entries(images as Record<string, unknown>)) {
    const { png, ratio } = (pic ?? {}) as { png?: unknown; ratio?: unknown };
    if (!CHART_KEYS.has(key) || typeof png !== "string" || !png.startsWith("iVBORw0KGgo") || typeof ratio !== "number" || !(ratio > 0.05 && ratio < 20)) {
      throw new Error("Ảnh biểu đồ không hợp lệ.");
    }
  }
  (window as unknown as { __hmedExport?: unknown }).__hmedExport = images;
}

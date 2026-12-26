import communeCaptured from "./mockTt05Commune.json";
import tt05Captured from "./mockTt05View.json";
import provinceCaptured from "./mockTt05Province.json";
import regionCaptured from "./mockTt05Region.json";
import { mockRules, mockSourceReport, mockThresholds } from "./mockTt05";
import { mockReview } from "./mockReview";
// Máy chủ giả cho `npm run dev`: mô phỏng các phương thức host.*, session.*, prefs.* của C# trong bộ nhớ, đủ để xem và thử
// giao diện trong trình duyệt. Không có mã hóa hay lưu trữ thật. Chỉ được nạp khi import.meta.env.DEV.
// Thêm ?state=locked hoặc ?state=unlocked vào địa chỉ để bắt đầu ở trạng thái đó (mật khẩu thử: matkhau-thu-1).
// Thêm &data=1 để có sẵn tuyến tỉnh và một tệp HIV INFO giả (vào thẳng khung chính); &import=invalid để thử lỗi nạp tệp.
// ?data=1&tier=XA: tuyến xã có sẵn hai tệp Sổ A6. Nạp HMED giả: mỗi lần chọn hai tệp; từ lần thứ hai có thêm một tệp trùng và một tệp lỗi, để thấy thông báo bỏ qua, từ chối.
// Tỉnh, xã, tên tệp đều bịa; không có tệp thật nào được đọc.
import type { AnalysisQuery, KvpnInputs } from "../work/analysis";
import { mockAnalysis, mockMapShapes } from "./mockAnalysis";
import { createMockDedup } from "./mockDedup";
import { checkHmedPictures, mockHmed } from "./mockHmed";
import type { HmedQuery } from "../work/hmed";
import { mockIssues } from "./mockIssues";
import { MAP_STYLE_KEYS, mapStylePref, styleError, type MapStyle } from "../work/mapStyle";
import { mockCascade, mockLink, mockLinkRows } from "./mockLink";
import { LINK_EXPORTS, type LinkExportKind } from "../work/link";
import { checkMapPictures, mockExport, mockReports, mockTt07 } from "./mockReports";
import { CHART_EXPORT_ID_SET, DEFAULT_TT07_OPTIONS, type Nd30Header, type Tt07Options, type Tt07Period } from "../work/reports";
import { mockRecord, mockRecords } from "./mockRecords";
import type { PhcrParams } from "../work/issues";
import type { Transport } from "../bridge";
import { createMockUpdate } from "./mockUpdate";
import { COPYRIGHT_NOTICE } from "../ui/brand";

type Account = { name: string; password: string; recovery: string | null };

const RESET_PHRASE = "XÓA TOÀN BỘ DỮ LIỆU";

/** Danh mục giả: 8 tỉnh, mỗi tỉnh 6–20 xã, tên bịa. */
const PROVINCES = ["Tỉnh An Hòa", "Tỉnh Bình Sơn", "Thành phố Hải Đông", "Tỉnh Lam Thủy", "Tỉnh Phú Lâm", "Tỉnh Quảng Yên", "Thành phố Tân Cảng", "Tỉnh Vĩnh Hà"].map(
  (name, i) => {
    const code = String(90 + i);
    const stems = ["An Lạc", "Bình Yên", "Cẩm Phú", "Đông Hưng", "Gia Thịnh", "Hòa Bình", "Khánh Lợi", "Long Điền", "Minh Đức", "Nghĩa Hưng", "Phước Thạnh", "Quang Trung", "Sơn Thủy", "Tân Lập", "Thạch Bàn", "Trung Sơn", "Văn Lâm", "Xuân Đỉnh", "Yên Thế", "Đặc khu Hòn Mây"];
    const communes = stems.slice(0, 6 + ((i * 5) % 15)).map((stem, j) => ({
      code: `${code}${String(j + 1).padStart(3, "0")}`,
      name: stem.startsWith("Đặc khu") ? stem : `${j % 3 === 0 ? "Phường" : "Xã"} ${stem}`,
    }));
    return { code, name, communes };
  },
);
const INSTITUTES = [
  { id: "NIHE", name: "Viện Vệ sinh dịch tễ Trung ương", shortName: "Viện VSDT Trung ương", regionLabel: "Miền Bắc", provinces: 18 },
  { id: "IPNT", name: "Viện Pasteur Nha Trang", shortName: "Viện Pasteur Nha Trang", regionLabel: "Miền Trung", provinces: 5 },
  { id: "TIHE", name: "Viện Vệ sinh dịch tễ Tây Nguyên", shortName: "Viện VSDT Tây Nguyên", regionLabel: "Tây Nguyên", provinces: 3 },
  { id: "IPHCM", name: "Viện Pasteur TP. Hồ Chí Minh", shortName: "Viện Pasteur TP.HCM", regionLabel: "Miền Nam", provinces: 8 },
];
const TIER_LABELS: Record<string, [string, string]> = {
  XA: ["Tuyến Xã / Phường", "Tuyến xã"],
  TINH: ["Tuyến Tỉnh / Thành phố", "Tuyến tỉnh"],
  VIEN: ["Tuyến Viện (Khu vực)", "Tuyến Viện"],
  TW: ["Tuyến Trung ương", "Tuyến Trung ương"],
};

type MockHmed = { facilities: string[]; provinces: string[]; maxVisitDate: string };
type MockDataset = {
  id: number;
  kind: string;
  fileName: string;
  fingerprint: string;
  exportDate: string;
  importedAt: string;
  rowCount: number;
  active: boolean;
  hmed?: MockHmed;
  a6?: { minDeathDate: string; maxDeathDate: string; communes: string[] };
};
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

class SessionError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Như C#: tiêu đề mang họ tên của một hồ sơ thì chặn ("Nguyễn Văn" giả lập một họ tên có trong tệp). */
function checkEmbedTitle(embed: unknown): void {
  const title = (embed as { title?: unknown } | undefined)?.title;
  if (typeof title === "string" && /nguyễn văn/i.test(title)) {
    throw new SessionError("analysis.identified", "Đã chặn xuất: phát hiện dữ liệu định danh (họ tên).");
  }
}

export function mockTransport(): Transport {
  let handler: (message: string) => void = () => {};
  const start = new URLSearchParams(location.search).get("state");
  let account: Account | null =
    start === "locked" || start === "unlocked" ? { name: "Nguyễn Thị Mai", password: "matkhau-thu-1", recovery: "7KQ2M9XA4TRDW8HB0PZNC3VE" } : null;
  let unlocked = start === "unlocked";
  let mustChange = false;
  let failed = 0;
  let waitUntil = 0;
  let idle = 15;
  let lastLock: { reason: string; at: string } | null = start === "locked" ? { reason: "SystemSleep", at: new Date().toISOString() } : null;
  const prefs = new Map<string, unknown>();
  const dedup = createMockDedup();
  const params = new URLSearchParams(location.search);
  let tier: Record<string, unknown> | null = null;
  // Số khu vực, cả nước theo tuyến (C# lưu theo cách so sánh của tuyến).
  const kvpnStore: Record<string, KvpnInputs> = {};
  const tt07Store: Record<string, Tt07Options> = {};
  const tt07HeaderStore: Record<string, Nd30Header> = {};
  const estimates = new Map<string, number>();
  let twDedup = true;
  const popOverrides = new Map<string, number>();
  let phcr: PhcrParams = { minExcess: 2, sdMode: "sample", evalMonth: "", minMonthlyByProvince: {} };
  let tt05Rules = mockRules;
  // ?nguong=chinh: đã chỉnh hai ngưỡng; ?nguong=hong: ngưỡng đã lưu bị hỏng.
  let limits: Record<string, number> = params.get("nguong") === "chinh" ? { "B4-08": 95, "K-01": 40 } : {};
  let limitProblems = params.get("nguong") === "hong" ? ["Ngưỡng đã lưu của B4-08 không hợp lệ. HEAD đang dùng ngưỡng mặc định cho quy tắc này."] : [];
  // Tuyến xã, kết quả thật của C# trên tệp giả. ?xa=co|khong|hai|chon|donvi: đã nạp; ?xa=trung|khac: chưa nạp, tệp sắp chọn phải hỏi lại.
  type Captured = { overview: unknown; views: Record<string, unknown>; findings: Record<string, unknown>; datasets: unknown[] };
  const communeCases = communeCaptured as unknown as Record<string, Captured>;
  let communeCase = communeCases[params.get("xa") ?? ""];
  const inCommune = () => (tier as { id?: string } | null)?.id === "XA";
  const datasets: MockDataset[] = [];
  let nextDataset = 1;
  const addDataset = (fileName: string, exportDate: string, rowCount: number, importedAt = new Date().toISOString()) => {
    for (const d of datasets) if (d.kind === "hivinfo") d.active = false;
    const fingerprint = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");
    datasets.unshift({ id: nextDataset++, kind: "hivinfo", fileName, fingerprint: `${fingerprint.slice(0, 4)}·${fingerprint.slice(4)}`, exportDate, importedAt, rowCount, active: true });
  };
  let hmedRound = 0;
  const addHmed = (fileName: string, exportDate: string, rowCount: number, hmed: MockHmed, importedAt = new Date().toISOString()) => {
    const fingerprint = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");
    const d: MockDataset = { id: nextDataset++, kind: "hmed", fileName, fingerprint: `${fingerprint.slice(0, 4)}·${fingerprint.slice(4)}`, exportDate, importedAt, rowCount, active: true, hmed };
    datasets.unshift(d);
    return d;
  };
  /** Như C#: thay (mọi tệp cũ thôi dùng nếu có tệp đọc được) hoặc thêm; tệp trùng bị bỏ qua, tệp lỗi bị từ chối. */
  const importHmed = (mode: unknown) => {
    hmedRound++;
    const n = hmedRound;
    const picks = [
      { name: `HMED_AnHoa_OPC${2 * n - 1}_T11.xlsx`, rows: 2400 + n * 37, hmed: { facilities: [`PKNT Giả định ${2 * n - 1}`], provinces: ["Tỉnh An Hòa"], maxVisitDate: "2026-11-27" } },
      { name: `HMED_BinhLam_OPC${2 * n}_T11.xlsx`, rows: 1800 + n * 21, hmed: { facilities: [`PKNT Giả định ${2 * n}`, "PKNT Giả định phụ 1", "PKNT Giả định phụ 2"], provinces: ["Tỉnh Bình Lâm"], maxVisitDate: "2026-11-25" } },
    ];
    const current = datasets.filter((d) => d.kind === "hmed" && d.active);
    const skipped = n > 1 && mode === "append" && current[0] ? [{ name: current[0].fileName, reason: "Trùng tên và kích thước với tệp đã nạp" }] : [];
    const rejected = n > 1 ? [{ name: "HMED_thieu_cot.xlsx", reason: "Sheet THONG_TIN_BENH_NHAN_ thiếu cột bắt buộc: Mã bệnh án / Mã OPC." }] : [];
    if (mode !== "append") for (const d of current) d.active = false;
    const accepted = picks.map((f) => addHmed(f.name, "2026-11-28", f.rows, f.hmed));
    return { accepted: accepted.map((d) => ({ ...d })), skipped, rejected };
  };
  /** Sổ A6 giả: mỗi lần chọn hai tệp của hai trạm; từ lần thứ hai có thêm một tệp không có dòng tiêu đề bị từ chối. */
  let a6Round = 0;
  const importA6 = (mode: unknown) => {
    if ((tier as { id?: string } | null)?.id !== "XA") throw new SessionError("data.forbidden", "Sổ A6 chỉ dùng ở tuyến xã.");
    a6Round++;
    const current = datasets.filter((d) => d.kind === "a6" && d.active);
    if (mode !== "append") for (const d of current) d.active = false;
    const accepted = [`A6_TramAnLac_T${a6Round}.xlsx`, `A6_TramTanPhu_T${a6Round}.xlsx`].map((fileName, i) => {
      const fingerprint = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");
      const d: MockDataset = {
        id: nextDataset++,
        kind: "a6",
        fileName,
        fingerprint: `${fingerprint.slice(0, 4)}·${fingerprint.slice(4)}`,
        exportDate: "2026-11-30",
        importedAt: new Date().toISOString(),
        rowCount: 28 + i * 6,
        active: true,
        a6: { minDeathDate: "2026-01-04", maxDeathDate: "2026-11-21", communes: [i ? "Phường Tân Phú" : "Phường An Lạc"] },
      };
      datasets.unshift(d);
      return { ...d };
    });
    const rejected = a6Round > 1 ? [{ name: "A6_khong_tieu_de.xlsx", reason: "Không tìm thấy tiêu đề Họ tên và Ngày tử vong của Sổ A6 trong 30 dòng đầu." }] : [];
    return { accepted, skipped: [], rejected };
  };
  const tierId = () => (tier as { id?: string } | null)?.id;
  const wordMock = () => tierId() === "TW" ? regionCaptured.TW : tierId() === "VIEN" ? regionCaptured.VIEN : provinceCaptured;
  const tierJson = (id: string, area: Record<string, string | null>) => {
    const [label, shortLabel] = TIER_LABELS[id]!;
    const inst = INSTITUTES.find((i) => i.id === area.institute);
    const areaLabel =
      id === "XA" ? `${area.communeName}, ${area.provinceName}` : id === "TINH" ? String(area.provinceName) : id === "VIEN" ? (inst?.name ?? "") : "Toàn quốc (34 tỉnh/TP · 4 Viện)";
    return { id, area, label, shortLabel, areaLabel };
  };
  const identifiedExports: { id: number; at: string; tier: string; tierLabel: string; account: string; type: string; rows: number }[] = [];
  let nextExportAuditId = 1;
  const recordIdentifiedExport = (type: string, rows: number, overrideTier?: { id: string; shortLabel: string }, at = new Date().toISOString()) => {
    const t = overrideTier ?? (tier as { id?: string; shortLabel?: string } | null);
    identifiedExports.unshift({
      id: nextExportAuditId++,
      at,
      tier: t?.id ?? "",
      tierLabel: t?.shortLabel ?? "",
      account: account?.name ?? "Nguyễn Thị Mai",
      type,
      rows,
    });
  };
  const allowIdentified = (t: { id?: string } | null) => t?.id === "XA" || t?.id === "TINH" || t?.id === "TW";

  if (params.get("data") === "1") {
    tier = tierJson("TINH", { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null });
    addDataset("GSCB_AnHoa_31102026.xlsx", "2026-10-31", 9071, "2026-11-03T02:10:00.000Z");
    addDataset("GSCB_AnHoa_30112026.xlsx", "2026-11-30", 9126, "2026-12-01T01:14:00.000Z");
    addHmed("HMED_AnHoa_T11.xlsx", "2026-11-28", 6412, { facilities: ["PKNT Giả định An Hòa 1", "PKNT Giả định An Hòa 2"], provinces: ["Tỉnh An Hòa"], maxVisitDate: "2026-11-27" }, "2026-12-01T01:20:00.000Z");
    recordIdentifiedExport("dedupList", 57, { id: "TINH", shortLabel: "Tuyến tỉnh" }, "2026-12-16T03:15:00.000Z");
    recordIdentifiedExport("qualityList", 124, { id: "TW", shortLabel: "Tuyến Trung ương" }, "2026-12-17T02:40:00.000Z");
    // ?tier=TW: tuyến Trung ương (xem và xuất danh sách định danh theo LECH-22).
    // Ghép nối ở tuyến Trung ương (D02): thêm một tệp HMED của tỉnh khác để có HMED nhiều tỉnh.
    if (params.get("tier") === "TW") {
      tier = tierJson("TW", { provinceCode: null, provinceName: null, communeCode: null, communeName: null, institute: null });
      addHmed("HMED_BinhLam_T11.xlsx", "2026-11-28", 3105, { facilities: ["PKNT Giả định Bình Lâm 1"], provinces: ["Tỉnh Bình Lâm"], maxVisitDate: "2026-11-26" }, "2026-12-01T01:25:00.000Z");
    }
    // ?tier=VIEN: tuyến Viện (bị chặn danh sách định danh).
    if (params.get("tier") === "VIEN") tier = tierJson("VIEN", { provinceCode: null, provinceName: null, communeCode: null, communeName: null, institute: "IPHCM" });
    // ?tier=XA: tuyến xã, có sẵn hai tệp Sổ A6 (màn Tử vong A6).
    if (params.get("tier") === "XA") {
      tier = tierJson("XA", { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: "90001", communeName: params.has("xa") ? "Xã Giả Định" : "Phường An Lạc", institute: null });
      importA6("replace");
      if (communeCase) datasets.push(...structuredClone(communeCase.datasets) as MockDataset[]);
    }
  }

  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => ALPHABET[b % 32]).join("");
  const fmt = (c: string) => c.match(/.{4}/g)!.join("-");
  const norm = (s: string) =>
    [...s.toUpperCase()].map((c) => (c === "O" ? "0" : c === "I" || c === "L" ? "1" : c)).filter((c) => ALPHABET.includes(c)).join("");
  const emit = (event: string, payload: unknown) => setTimeout(() => handler(JSON.stringify({ event, payload })), 0);
  const updateMode = params.get("update");
  const update = createMockUpdate(updateMode, updateMode && ["available", "ready", "outdated", "rolledback"].includes(updateMode) ? "2.0.3" : "2.1.0", emit, (code, message) => new SessionError(code, message));
  const lock = (reason: string) => {
    if (!unlocked) return;
    unlocked = false;
    opened.clear();
    mustChange = false;
    lastLock = { reason, at: new Date().toISOString() };
    emit("session.locked", { reason });
  };
  const checkPassword = (pw: string, name: string) => {
    if ([...pw].length < 10) throw new SessionError("password.tooshort", "");
    if (["1234567890", "matkhau123", "password123"].includes(pw)) throw new SessionError("password.toocommon", "");
    if (name.trim().length >= 3 && pw.toLowerCase().includes(name.trim().toLowerCase())) throw new SessionError("password.containsusername", "");
  };
  const unlockWith = (secret: string, recovery: boolean) => {
    if (!account) return { outcome: "NoAccount", retryAfterSeconds: 0, failedCount: 0 };
    const now = Date.now();
    if (now < waitUntil) return { outcome: "LockedOut", retryAfterSeconds: Math.ceil((waitUntil - now) / 1000), failedCount: failed };
    if (recovery && !account.recovery) return { outcome: "NoRecovery", retryAfterSeconds: 0, failedCount: failed };
    const ok = recovery ? norm(secret) === account.recovery : secret === account.password;
    if (!ok) {
      failed++;
      if (failed % 5 === 0) {
        waitUntil = now + 30_000 * 2 ** (failed / 5 - 1);
        return { outcome: "LockedOut", retryAfterSeconds: Math.ceil((waitUntil - now) / 1000), failedCount: failed };
      }
      return { outcome: "WrongSecret", retryAfterSeconds: 0, failedCount: failed };
    }
    failed = 0;
    unlocked = true;
    mustChange = recovery;
    return { outcome: "Success", retryAfterSeconds: 0, failedCount: 0 };
  };
  let maximized = false;
  const requireOpen = () => {
    if (!unlocked) throw new SessionError("locked", "Phiên đang khóa.");
  };

  const methods: Record<string, (p: Record<string, unknown>) => unknown> = {
    "host.info": () => ({
      appVersion: "2.1.0",
      copyright: COPYRIGHT_NOTICE,
      runtime: "trình duyệt (máy chủ giả)",
      os: navigator.platform,
      webview: "dev",
      tempPath: "",
      escapeProbe: null,
      selfCheck: false,
      frame: "custom",
      clipboardImage: true,
    }),
    // Cửa sổ giả: trình duyệt không thu nhỏ, kéo được; chỉ đổi trạng thái phóng to để xem nút.
    "window.state": () => ({ frame: "custom", maximized, active: true }),
    "window.minimize": () => ({ frame: "custom", maximized, active: true }),
    "window.toggleMaximize": () => {
      maximized = !maximized;
      emit("window.state", { frame: "custom", maximized, active: true });
      return { frame: "custom", maximized, active: true };
    },
    "window.close": () => ({ frame: "custom", maximized, active: true }),
    "window.drag": () => ({ frame: "custom", maximized, active: true }),
    "window.resize": () => ({ frame: "custom", maximized, active: true }),
    "host.log": () => null,
    "session.status": () => ({
      state: unlocked ? "Unlocked" : account ? "Locked" : "NoAccount",
      userName: account?.name ?? null,
      hasRecovery: !!account?.recovery,
      passwordChangeRequired: mustChange,
      idleMinutes: idle,
      resetPhrase: RESET_PHRASE,
      lastLockReason: lastLock?.reason ?? null,
      lastLockedAt: lastLock?.at ?? null,
    }),
    "session.create": (p) => {
      const name = String(p.userName ?? "");
      if (!name.trim()) throw new SessionError("name.empty", "");
      checkPassword(String(p.password), name);
      const recovery = p.withRecovery ? newCode() : null;
      account = { name: name.trim(), password: String(p.password), recovery };
      unlocked = true;
      return { recoveryCode: recovery ? fmt(recovery) : null };
    },
    "session.unlock": (p) => {
      if (account && p.password === account.password && update.takeMigrationFailure())
        throw new SessionError("db.migration", "Bản HEAD này không chuyển được dữ liệu trên máy. Dữ liệu đã được khôi phục như trước khi mở.");
      return unlockWith(String(p.password), false);
    },
    "session.unlockRecovery": (p) => unlockWith(String(p.code), true),
    "session.setNewPassword": (p) => {
      requireOpen();
      checkPassword(String(p.password), account!.name);
      account!.password = String(p.password);
      mustChange = false;
      return null;
    },
    "session.changePassword": (p) => {
      requireOpen();
      if (p.current !== account!.password) throw new SessionError("password.wrong", "Mật khẩu hiện tại không đúng.");
      checkPassword(String(p.password), account!.name);
      account!.password = String(p.password);
      return null;
    },
    "session.regenerateRecovery": () => {
      requireOpen();
      account!.recovery = newCode();
      return { recoveryCode: fmt(account!.recovery) };
    },
    "session.removeRecovery": () => {
      requireOpen();
      account!.recovery = null;
      return null;
    },
    "session.setIdleMinutes": (p) => {
      requireOpen();
      idle = Number(p.minutes);
      return null;
    },
    "session.touch": () => null,
    "session.lock": () => {
      lock("Manual");
      return null;
    },
    "session.reset": (p) => {
      if (String(p.confirmation).trim().toUpperCase() !== RESET_PHRASE) throw new SessionError("reset.phrase", "Cụm xác nhận không đúng.");
      lock("Reset");
      account = null;
      lastLock = null;
      failed = 0;
      return null;
    },
    "session.identifiedExports": (p) => {
      requireOpen();
      const limit = typeof p.limit === "number" && Number.isFinite(p.limit) ? Math.min(Math.max(1, Math.trunc(p.limit)), 500) : 200;
      return identifiedExports.slice(0, limit);
    },
    "prefs.get": (p) => {
      requireOpen();
      return prefs.get(String(p.key)) ?? null;
    },
    "prefs.set": (p) => {
      requireOpen();
      const key = String(p.key);
      if (key === "ui.chartLabels" && p.value !== "on" && p.value !== "off") {
        throw new SessionError("invalid_params", `Giá trị không hợp lệ cho ${key}.`);
      }
      // Màu, thang của bản đồ (D11): chuỗi JSON, kiểm như C# (MapStyles.Normalize); lưu và trả về đối tượng.
      const styleKey = MAP_STYLE_KEYS.find((k) => mapStylePref(k) === key);
      if (styleKey) {
        let style: MapStyle;
        try {
          style = JSON.parse(String(p.value)) as MapStyle;
        } catch {
          throw new SessionError("invalid_params", `Giá trị không hợp lệ cho ${key}.`);
        }
        const error = style && Array.isArray(style.thresholds) ? styleError(styleKey, style) : "Giá trị không hợp lệ.";
        if (error) throw new SessionError("invalid_params", error);
        prefs.set(key, { palette: style.palette, method: style.method, levels: style.levels, thresholds: style.thresholds });
        return null;
      }
      prefs.set(key, p.value);
      return null;
    },
    "tier.catalog": () => {
      requireOpen();
      return { provinces: PROVINCES.map((p) => ({ code: p.code, name: p.name, communes: p.communes.length })), institutes: INSTITUTES };
    },
    "tier.communes": (p) => {
      requireOpen();
      const prov = PROVINCES.find((x) => x.code === p.provinceCode);
      if (!prov) throw new SessionError("tier.area", "Không có tỉnh, thành phố này trong danh mục.");
      return prov.communes;
    },
    "tier.get": () => {
      requireOpen();
      return tier;
    },
    "tier.set": (p) => {
      requireOpen();
      const id = String(p.id);
      const a = (p.area ?? {}) as Record<string, string | null>;
      const prov = PROVINCES.find((x) => x.code === a.provinceCode);
      const comm = prov?.communes.find((c) => c.code === a.communeCode);
      const inst = INSTITUTES.find((i) => i.id === a.institute);
      const missing = () => new SessionError("tier.area", "Chưa chọn đủ địa bàn cho tuyến này.");
      const none = { provinceCode: null, provinceName: null, communeCode: null, communeName: null, institute: null };
      let area: Record<string, string | null>;
      if (id === "XA") {
        if (!prov || !comm) throw missing();
        area = { ...none, provinceCode: prov.code, provinceName: prov.name, communeCode: comm.code, communeName: comm.name };
      } else if (id === "TINH") {
        if (!prov) throw missing();
        area = { ...none, provinceCode: prov.code, provinceName: prov.name };
      } else if (id === "VIEN") {
        if (!inst) throw missing();
        area = { ...none, institute: inst.id };
      } else if (id === "TW") area = none;
      else throw new SessionError("invalid_params", "Tuyến không hợp lệ.");
      tier = tierJson(id, area);
      return tier;
    },
    "data.list": () => {
      requireOpen();
      return { datasets: datasets.map((d) => ({ ...d })), storageBytes: 1_200_000 + datasets.filter((d) => d.active).reduce((n, d) => n + d.rowCount * 4400, 0) };
    },
    "analysis.twDedupSet": p => (twDedup = (p as { enabled: boolean }).enabled),
    "analysis.review": p => mockReview((tier as { id: string }).id, (p as { unit?: string }).unit),
    "analysis.exportReview": () => mockExport("Ra_soat_"),
    "analysis.run": (p) => {
      requireOpen();
      const d = datasets.find((x) => x.kind === "hivinfo" && x.active);
      if (!d) throw new SessionError("analysis.noData", "Chưa có tệp HIV INFO.");
      const t = tier as { id: string; area: Record<string, string | null> } | null;
      const missingParam = params.get("missing") ?? "";
      const missingCols = new Set(missingParam.split(",").map((s) => s.trim()).filter(Boolean));
      const r = mockAnalysis(p as Partial<AnalysisQuery>, t, d, kvpnStore[t?.id ?? ""], missingCols, popOverrides, phcr, estimates);
      r.dedupEnabled = t?.id !== "TW" || twDedup;
      return { ...r, quality: dedup.quality(r.quality, prefs.get("analysis.keepSecondary") === "on") };
    },
    "analysis.dedupGroups": (p) => {
      requireOpen();
      return dedup.groups(p, tier as { id: string } | null);
    },
    "analysis.dedupApply": (p) => {
      requireOpen();
      return dedup.apply(p);
    },
    "analysis.dedupUndo": () => {
      requireOpen();
      return dedup.undo();
    },
    "analysis.dedupImport": () => {
      requireOpen();
      if (!allowIdentified(tier as { id?: string } | null)) throw new SessionError("analysis.forbidden", "Tuyến hiện tại không cho phép nạp tệp có định danh.");
      return dedup.importFile();
    },
    "analysis.exportDedupDecisions": () => {
      requireOpen();
      if (!allowIdentified(tier as { id?: string } | null)) throw new SessionError("analysis.forbidden", "Tuyến hiện tại không cho phép xuất danh sách có định danh.");
      recordIdentifiedExport("dedupDecisions", 12);
      return mockExport("HEAD_quyet_dinh_go_trung_", "json");
    },
    "analysis.records": (p) => {
      requireOpen();
      const t = tier as { id: string; area: Record<string, string | null> } | null;
      if (!allowIdentified(t)) throw new SessionError("analysis.forbidden", "Tuyến hiện tại chỉ xem số liệu tổng hợp, không xem được danh sách hồ sơ.");
      return mockRecords(p as Parameters<typeof mockRecords>[0], t?.area.provinceName ?? "Tỉnh An Hòa");
    },
    "analysis.record": (p) => {
      requireOpen();
      const t = tier as { id: string; area: Record<string, string | null> } | null;
      if (!allowIdentified(t)) throw new SessionError("analysis.forbidden", "Tuyến hiện tại chỉ xem số liệu tổng hợp, không xem được danh sách hồ sơ.");
      return mockRecord(p as Parameters<typeof mockRecord>[0], t?.area.provinceName ?? "Tỉnh An Hòa");
    },
    "analysis.issues": (p) => {
      requireOpen();
      const d = datasets.find((x) => x.kind === "hivinfo" && x.active);
      if (!d) throw new SessionError("analysis.noData", "Chưa có tệp HIV INFO.");
      return mockIssues((p as Partial<AnalysisQuery>).cutoff ?? null, tier as { id: string; area: Record<string, string | null> } | null, phcr);
    },
    "analysis.reports": (p) => {
      requireOpen();
      if (!datasets.some((x) => x.kind === "hivinfo" && x.active)) throw new SessionError("analysis.noData", "Chưa có tệp HIV INFO.");
      return mockReports((p as Partial<AnalysisQuery>).cutoff ?? null, (tier?.id as string | undefined) ?? null);
    },
    ...update.sync,
    "app.openFeedback": () => ({ opened: true }),
    "app.copyText": (p) => {
      requireOpen();
      void navigator.clipboard?.writeText(String(p.text ?? "")).catch(() => {});
      return { copied: true };
    },
    "app.copyImage": (p) => {
      requireOpen();
      const png = typeof p.png === "string" ? p.png : "";
      if (!png.startsWith("iVBORw0KGgo")) throw new SessionError("invalid_params", "Ảnh chép không phải PNG.");
      return { copied: true };
    },
    "analysis.exportReport": () => {
      requireOpen();
      if (!datasets.some((x) => x.kind === "hivinfo" && x.active)) throw new SessionError("analysis.noData", "Chưa có tệp HIV INFO.");
      return mockExport("Bao_cao_HIV_");
    },
    "analysis.exportNd30": (p) => {
      requireOpen();
      if (!datasets.some((x) => x.kind === "hivinfo" && x.active)) throw new SessionError("analysis.noData", "Chưa có tệp HIV INFO.");
      const prefix = tier?.id === "XA" ? "Bao_cao_HIV_tuyen_xa_" : tier?.id === "TW" ? "Bao_cao_HIV_toan_quoc_" : "Bao_cao_HIV_tuyen_tinh_";
      return mockExport(prefix, p.format === "xlsx" ? "xlsx" : "docx");
    },
    "analysis.tt07": (p) => {
      requireOpen();
      if (!datasets.some((x) => x.kind === "hivinfo" && x.active)) throw new SessionError("analysis.noData", "Chưa có tệp HIV INFO.");
      const t = tier as { id?: string; area?: Record<string, string | null> } | null;
      const tKey = t?.id ?? "TINH";
      const opts = { ...DEFAULT_TT07_OPTIONS, ...(tt07Store[tKey] ?? {}), ...((p.options as Partial<Tt07Options> | undefined) ?? {}) };
      const period = (p.tt07Period as Tt07Period | undefined) ?? null;
      return mockTt07((p.cutoff as string | null | undefined) ?? null, t, period, opts, tt07HeaderStore[tKey] ?? null);
    },
    "analysis.tt07Set": (p) => {
      requireOpen();
      const t = tier as { id?: string } | null;
      const tKey = t?.id ?? "TINH";
      const next: Tt07Options = { ...DEFAULT_TT07_OPTIONS, ...(tt07Store[tKey] ?? {}), ...(p as Partial<Tt07Options>) };
      tt07Store[tKey] = next;
      return next;
    },
    "analysis.exportTt07": (p) => {
      requireOpen();
      if (!datasets.some((x) => x.kind === "hivinfo" && x.active)) throw new SessionError("analysis.noData", "Chưa có tệp HIV INFO.");
      const fmt = p.format === "xlsx" ? "xlsx" : p.format === "docx" ? "docx" : null;
      if (!fmt) throw new SessionError("invalid_params", "Định dạng tệp không hợp lệ.");
      const t = tier as { id?: string } | null;
      const tKey = t?.id ?? "TINH";
      if (p.header && typeof p.header === "object") {
        tt07HeaderStore[tKey] = p.header as Nd30Header;
      }
      const period = p.tt07Period as Tt07Period | undefined;
      const token = period?.kind === "year" ? String(period.year) : period?.kind === "quarter" ? `Q${period.quarter}_${period.year}` : "Q3_2026";
      return mockExport(`Phu_luc_4_TT07_${token}_`, fmt);
    },
    "analysis.exportCharts": (p) => {
      requireOpen();
      if (!datasets.some((x) => x.kind === "hivinfo" && x.active)) throw new SessionError("analysis.noData", "Chưa có tệp HIV INFO.");
      if (p.only !== undefined && p.only !== null) {
        if (typeof p.only !== "string" || !CHART_EXPORT_ID_SET.has(p.only)) {
          throw new SessionError("invalid_params", "Mã biểu đồ không hợp lệ.");
        }
        const maps = p.maps as { epi?: unknown; quality?: unknown } | undefined;
        if ((p.only === "mapSvg" && !maps?.epi) || (p.only === "qmapSvg" && !maps?.quality)) {
          throw new SessionError("invalid_params", "Thiếu ảnh bản đồ để xuất.");
        }
      }
      checkMapPictures(p.maps);
      return mockExport(`HEAD_BieuDo_${tier?.id ?? "TINH"}_`);
    },
    "analysis.exportSlides": (p) => {
      requireOpen();
      if (!datasets.some((x) => x.kind === "hivinfo" && x.active)) throw new SessionError("analysis.noData", "Chưa có tệp HIV INFO.");
      checkMapPictures(p.maps);
      return mockExport("Trinh_chieu_HIV_", "pptx");
    },
    "analysis.exportEmbed": (p) => {
      requireOpen();
      if (!datasets.some((x) => x.kind === "hivinfo" && x.active)) throw new SessionError("analysis.noData", "Chưa có tệp HIV INFO.");
      checkEmbedTitle(p.embed);
      return mockExport("HIV_Dashboard_Nhung_Web_", "html");
    },
    "analysis.embedCode": (p) => {
      requireOpen();
      if (!datasets.some((x) => x.kind === "hivinfo" && x.active)) throw new SessionError("analysis.noData", "Chưa có tệp HIV INFO.");
      checkEmbedTitle(p.embed);
      return { code: '<div class="hivx" data-hivx>…</div>', communes: 12, units: 348, kb: 214, fileName: "HIV_Dashboard_Nhung_Web_20261213.html" };
    },
    "analysis.exportQuality": () => {
      requireOpen();
      if (!allowIdentified(tier as { id?: string } | null)) throw new SessionError("analysis.forbidden", "Tuyến hiện tại không cho phép xuất danh sách có định danh.");
      recordIdentifiedExport("qualityList", 124);
      return mockExport("Danh_sach_chat_luong_du_lieu_");
    },
    "analysis.exportDedup": () => {
      requireOpen();
      if (!allowIdentified(tier as { id?: string } | null)) throw new SessionError("analysis.forbidden", "Tuyến hiện tại không cho phép xuất danh sách có định danh.");
      recordIdentifiedExport("dedupList", 57);
      return mockExport("HEAD_DS_gop_trung_");
    },
    "analysis.kvpnSet": (p) => {
      requireOpen();
      const t = tier as { id: string } | null;
      if (!t || t.id === "XA") throw new SessionError("invalid_params", "Tuyến xã so với toàn tỉnh tính từ tệp, không nhập số.");
      const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string).trim() : "");
      const values = { natAlive: s("natAlive"), natDead: s("natDead"), natDate: s("natDate"), regAlive: s("regAlive"), regDead: s("regDead"), regDate: s("regDate") };
      if (Object.entries(values).some(([k, v]) => v !== "" && (k.endsWith("Date") ? !/^\d{4}-\d{2}-\d{2}$/.test(v) : !/^(0|[1-9]\d{0,7})$/.test(v)))) {
        throw new SessionError("invalid_params", "Số khu vực, cả nước phải là số nguyên không âm.");
      }
      kvpnStore[t.id] = values;
      return values;
    },
    "analysis.estimateSet": (p) => {
      requireOpen();
      const key = String(p.key);
      if (p.value === null) estimates.delete(key);
      else estimates.set(key, Number(p.value));
      return { key, value: p.value };
    },
    "analysis.populationSet": (p) => {
      requireOpen();
      const key = typeof p.key === "string" ? p.key : "";
      if (!key.trim()) throw new SessionError("invalid_params", "Khóa tập tỉnh của dân số không hợp lệ.");
      if (p.value === null || p.value === "") {
        popOverrides.delete(key);
        return { key, value: null };
      }
      const raw = typeof p.value === "string" ? Number(p.value.replace(/[.\s]/g, "")) : Number(p.value);
      if (!Number.isFinite(raw) || raw <= 0 || raw > 1_000_000_000_000) {
        throw new SessionError("invalid_params", "Dân số phải là số nguyên dương.");
      }
      const value = Math.round(raw);
      popOverrides.set(key, value);
      return { key, value };
    },
    "analysis.phcrSet": (p) => {
      requireOpen();
      const k = Number(p.minExcess);
      phcr = {
        minExcess: Number.isFinite(k) && k >= 0 && k <= 1000 ? k : 2,
        sdMode: p.sdMode === "population" ? "population" : "sample",
        evalMonth: typeof p.evalMonth === "string" ? p.evalMonth : "",
        minMonthlyByProvince: (p.minMonthlyByProvince as Record<string, number | null> | undefined) ?? {},
      };
      return phcr;
    },
    "hmed.run": (p) => {
      requireOpen();
      const files = datasets.filter((d) => d.kind === "hmed" && d.active).length;
      if (files === 0) throw new SessionError("hmed.noData", "Chưa có tệp HMED.");
      return mockHmed(p as Partial<HmedQuery>, files);
    },
    "link.run": (p) => {
      requireOpen();
      const t = tier as { id: string } | null;
      if (!t || (t.id !== "XA" && t.id !== "TINH" && t.id !== "TW")) throw new SessionError("link.forbidden", "Ghép nối chỉ dùng ở tuyến xã, tuyến tỉnh và tuyến Trung ương.");
      const hmedFiles = datasets.filter((d) => d.kind === "hmed" && d.active).length;
      const a6Files = t.id === "XA" ? datasets.filter((d) => d.kind === "a6" && d.active).length : 0;
      if (hmedFiles === 0 && a6Files === 0) throw new SessionError("link.noSource", t.id === "XA" ? "Chưa có tệp HMED hoặc Sổ A6." : "Chưa có tệp HMED.");
      return mockLink(t.id, p, hmedFiles, a6Files);
    },
    "link.rows": (p) => {
      requireOpen();
      const t = tier as { id: string } | null;
      if (!t || (t.id !== "XA" && t.id !== "TINH" && t.id !== "TW")) throw new SessionError("link.forbidden", "Ghép nối chỉ dùng ở tuyến xã, tuyến tỉnh và tuyến Trung ương.");
      const hmedFiles = datasets.filter((d) => d.kind === "hmed" && d.active).length;
      const a6Files = t.id === "XA" ? datasets.filter((d) => d.kind === "a6" && d.active).length : 0;
      const page = mockLinkRows(t.id, p, hmedFiles, a6Files);
      if (!page) throw new SessionError("link.invalid", "Danh sách không hợp lệ.");
      return page;
    },
    "link.cascade": (p) => {
      requireOpen();
      const t = tier as { id: string } | null;
      if (t?.id !== "TINH" && t?.id !== "TW") throw new SessionError("link.forbidden", "Tuyến xã không tính chuỗi 95-95-95.");
      return mockCascade(p);
    },
    "link.export": (p) => {
      requireOpen();
      const t = tier as { id: string } | null;
      if (!t || (t.id !== "XA" && t.id !== "TINH" && t.id !== "TW")) throw new SessionError("link.forbidden", "Ghép nối chỉ dùng ở tuyến xã, tuyến tỉnh và tuyến Trung ương.");
      const kind = String(p.kind ?? "");
      const prefix = LINK_EXPORTS[kind as LinkExportKind]?.prefix;
      if (!prefix) throw new SessionError("link.invalid", "Loại tệp xuất không hợp lệ.");
      if (kind === "deaths" && t.id !== "XA") throw new SessionError("link.forbidden", "Tuyến hiện tại không sử dụng Sổ A6.");
      if (kind === "deaths" && !datasets.some((d) => d.kind === "a6" && d.active)) throw new SessionError("link.noA6Deaths", "Sổ A6 chưa có ca tử vong để xuất.");
      recordIdentifiedExport(`link-${kind}`, kind === "deaths" ? 18 : 210);
      return { saved: true, fileName: `${prefix}_2026-12-13.xlsx`, folder: "D:\\Bao cao" };
    },
    "hmed.exportExcel": (p) => {
      requireOpen();
      if (!datasets.some((d) => d.kind === "hmed" && d.active)) throw new SessionError("hmed.noData", "Chưa có tệp HMED.");
      checkHmedPictures(p.images);
      return mockExport("Tong_hop_HMED_");
    },
    "hmed.exportSlides": (p) => {
      requireOpen();
      if (!datasets.some((d) => d.kind === "hmed" && d.active)) throw new SessionError("hmed.noData", "Chưa có tệp HMED.");
      checkHmedPictures(p.images);
      return mockExport("Trinh_chieu_HMED_", "pptx");
    },
    "analysis.mapShapes": (p) => {
      requireOpen();
      const t = tier as { area: Record<string, string | null> } | null;
      return mockMapShapes(t?.area.provinceName ?? undefined, String(p.key ?? "00"));
    },
    // Số giả của bộ kiểm thử, chụp từ cầu nối C# (tuyến Tỉnh). Bộ lọc chỉ đổi lựa chọn, không tính lại.
    "tt05.view": p => ({ ...tt05Captured.view, query: { ...tt05Captured.view.query, ...p } }),
    "tt05.compare": () => tt05Captured.compare,
    "tt05.estimates": p => ({ province: "Hà Tĩnh", provinces: ["Hà Tĩnh"], year: Number(p?.year ?? 2025), years: [2026, 2025, 2024], scope: null, note: null, rows: [["NCMT", "Nghiện chích ma túy"], ["PNBD", "Phụ nữ bán dâm"], ["MSM", "Nam quan hệ tình dục đồng giới"], ["TG", "Người chuyển đổi giới tính"]].map(([group, name]) => ({ group, name, file: "Chưa có số", hasFile: false, value: "", source: "", status: "" })) }),
    "tt05.setEstimates": () => ({ saved: true }),
    // Kết quả thật của C# trên bộ tệp giả; lưu ở đây chỉ trả lại số mẫu.
    "tt05.provinceCheck": () => wordMock().check,
    "tt05.exportCommune": () => ({ saved: true, fileName: "Xa_Gia_Dinh_quy_3_2026.docx", folder: "Thư mục giả lập" }),
    "tt05.exportProvince": p => ({ saved: true, fileName: wordMock().check.fileName.replace(/docx$/, p?.format === "excel" ? "xlsx" : p?.format === "pptx" ? "pptx" : "docx"), folder: "Thư mục giả lập" }),
    "tt05.goals": () => wordMock().goals,
    "tt05.saveGoals": () => wordMock().goals,
    // ?tep=sai: tệp Excel có ô sai.
    "tt05.goalsImport": () => params.get("tep") === "sai" ? regionCaptured.VIEN.wrong : tierId() === "TINH" ? provinceCaptured.import : regionCaptured.VIEN.import,
    "tt05.goalsTemplate": () => ({ saved: true, fileName: "Chi_tieu_uoc_tinh_Ha_Tinh.xlsx", folder: "Thư mục giả lập" }),
    "tt05.annual": () => tt05Captured.annual,
    "tt05.exportChart": () => ({ saved: true, fileName: "TT05_Bieu_do.xlsx", folder: "Thư mục giả lập" }),
    "tt05.sources": () => mockSourceReport(),
    "tt05.sourceCases": () => Array.from({length:18},(_,i)=>"TEST-"+(1000+i)),
    "tt05.sourceFacilities": () => [
      {province:"Tỉnh An Hòa",facility:"Điểm thử B",source:"HMED",name:null,options:["Điểm thử B"],confirmed:false},
      {province:"Tỉnh An Hòa",facility:"Điểm thử C",source:"HIV INFO",name:"Điểm thử C",options:["Điểm thử C"],confirmed:true},
      {province:"Tỉnh An Hòa",facility:"Điểm thử A",source:"HMED",name:"Điểm thử A",options:["Điểm thử A","Điểm thử B"],confirmed:false}],
    "tt05.setSourceFacilities": () => [],
    "tt05.exportSourceCases": () => ({saved:true,fileName:"TT05_Ca_da_dem.xlsx",folder:"Thư mục giả lập"}),
    "tt05.commune": p => {
      if (!communeCase) throw new SessionError("data.missing", "Chưa nạp tệp Thông tư 05 của xã.");
      return communeCase.views[String(p?.period ?? "Quý 3 - Năm 2026")];
    },
    "tt05.overview": () => communeCase?.overview ?? { files: [], choices: [], review: 0, latest: null },
    "tt05.chooseFile": () => { communeCase = communeCases.chon; return { saved: true }; },
    "tt05.thresholds": () => mockThresholds(limits, limitProblems),
    "tt05.setThresholds": p => {
      limits = p.reset ? {} : { ...limits, ...(p.values as Record<string, number>) };
      limitProblems = [];
      return mockThresholds(limits);
    },
    "tt05.rules": () => inCommune() ? communeCaptured.rules : tt05Rules,
    "tt05.setVisibility": p => {
      tt05Rules = p.reset ? mockRules : tt05Rules.map(r => r.code === p.code ? { ...r, visible: !!p.visible } : r);
      return tt05Rules;
    },
    "tt05.findings": p => {
      requireOpen();
      if (inCommune()) return communeCase?.findings[String(p.id)] ?? communeCases.co!.findings["1"];
      return {
        sheets: Array.from({ length: 9 }, (_, i) => ({ name: "Bảng " + (i + 1), status: "ok", missingColumns: [] })),
        notices: [], comparedRows: null,
        missing: ["Chưa so được với quý trước vì chưa nạp Quý 1/2026", "Chưa so được với hai quý trước vì chưa nạp Quý 4/2025"],
        coverage: { "B4-08": { ran: 1, skipped: 0, reasons: {} }, "B4-03": { ran: 0, skipped: 3, reasons: { "Thiếu kỳ báo cáo Quý 1 năm 2026": 3 } },
          "B4-05": { ran: 0, skipped: 3, reasons: { "Thiếu kỳ báo cáo Quý 4 năm 2025": 3 } } },
        counts: { L: 3, R: 1, T: 1 },
        findings: [
          ["B2-01", "Bảng 2", "Tỉnh An Hòa", "C10", "Tổng 120, Nam 65 + Nữ 53 = 118, lệch 2"],
          ["B2-01", "Bảng 2", "Tỉnh Bình An", "C11", "Tổng 90, Nam 45 + Nữ 43 = 88, lệch 2"],
          ["B4-08", "Bảng 4", "Tỉnh An Hòa", "CA10", "170 / 200, tỷ lệ 85%, ngưỡng 90%"],
          ["B5-02", "Bảng 5", "Tỉnh An Hòa", "C10", "Điều trị lao tiềm ẩn 35, mới ARV 30, lệch 5"],
          ["S-04", "Bảng 2", "", "C9", "Dòng tổng 214, cộng các tỉnh 210, lệch 4"],
        ].map(([code, sheet, unit, cell, detail]) => ({
          code, sheet, unit, period: "Quý 2 - Năm 2026", level: mockRules.find(r => r.code === code)!.level,
          cells: [cell], details: [cell + " · " + detail], sources: [],
        })),
      };
    },
    "tt05.exportCheck": () => {
      requireOpen();
      return { saved: true, fileName: "Ket_qua_TT05.xlsx", folder: "Thư mục giả lập" };
    },
    "data.remove": (p) => {
      requireOpen();
      const d = datasets.find((x) => x.id === p.id);
      if (!d) throw new SessionError("data.missing", "Không có bộ dữ liệu này.");
      d.active = false;
      return null;
    },
    "data.removeAll": (p) => {
      requireOpen();
      for (const d of datasets) if (d.kind === p.kind) d.active = false;
      return null;
    },
  };

  /** Giả lập hộp thoại chọn tệp và thời gian đọc tệp: trả lời sau gần 1 giây. */
  const mappingSample = {
    needsMapping: true, pending: "mock-d13", fileName: "hivinfo_mau_ghep_cot.csv", rows: 120,
    missing: ["dx"],
    columns: [
      { name: "Tỉnh HT", filled: 120, areaShare: 1 },
      { name: "Xã HT", filled: 118, areaShare: 0.98 },
      { name: "Ngày lấy mẫu KĐ", filled: 115, dateShare: 0.98 },
      { name: "Giới tính", filled: 120 },
      { name: "Năm sinh", filled: 116 },
      { name: "Nơi sàng lọc", filled: 100 },
    ],
    fields: [
      { key: "province", label: "Tỉnh/TP hiện tại", group: "required", required: true, column: "Tỉnh HT" },
      { key: "commune", label: "Xã/Phường hiện tại", group: "required", required: true, column: "Xã HT" },
      { key: "communeCode", label: "Mã Xã/Phường hiện tại", group: "required", required: true, column: "" },
      { key: "dx", label: "Ngày XNKĐ", group: "required", required: true, column: "" },
      { key: "sex", label: "Giới", group: "recommended", required: false, column: "Giới tính" },
      { key: "birth", label: "Năm sinh", group: "recommended", required: false, column: "Năm sinh" },
      { key: "screeningFacility", label: "Nơi sàng lọc", group: "other", required: false, column: "Nơi sàng lọc" },
      { key: "screeningProvince", label: "Tỉnh sàng lọc", group: "other", required: false, column: "" },
    ],
  };
  let mappingPending = false;
  let mappingManual: { column: string; field: string }[] = [];
  let mappingSaved = false;
  const mappedImport = () => {
    addDataset(mappingSample.fileName, "2026-12-18", mappingSample.rows);
    return { dataset: { ...datasets[0]! }, cases: 120, secondary: 0, warnings: [], appliedManual: mappingManual.length };
  };
  methods["data.importMapped"] = p => {
    requireOpen();
    if (!mappingPending || p.pending !== mappingSample.pending) throw new SessionError("data.pendingGone", "Tệp đang chờ đã hết hạn.");
    const assignments = p.manual as typeof mappingManual;
    if (!p.allowMissingDx && !assignments.some(m => m.field === "dx")) throw new SessionError("invalid_params", "Chưa ghép đủ cột bắt buộc.");
    mappingPending = false;
    mappingManual = assignments;
    mappingSaved = p.save === true;
    return mappedImport();
  };
  methods["data.importConfirm"] = () => {
    communeCase = communeCases.co!;
    datasets.push(...structuredClone(communeCase.datasets) as MockDataset[]);
    return { accepted: communeCase.datasets, skipped: [], rejected: [] };
  };
  methods["data.importCancel"] = () => { mappingPending = false; return { cancelled: true }; };
  methods["data.columns"] = () => ({ ...mappingSample, pending: undefined, needsMapping: undefined, manual: mappingManual });
  methods["data.setColumns"] = p => {
    mappingManual = p.manual as typeof mappingManual;
    mappingSaved = p.save === true;
    return { appliedManual: mappingManual.length };
  };
  methods["columns.saved.list"] = () => mappingSaved ? [{
    id: "mock-d13", columns: mappingSample.columns.length, savedAt: "2026-12-18", manual: mappingManual,
    labels: Object.fromEntries(mappingSample.fields.map(f => [f.key, f.label])),
  }] : [];
  methods["columns.saved.remove"] = () => { mappingSaved = false; return { removed: true }; };

  const importAsync = (p: Record<string, unknown>): Promise<unknown> =>
    new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          requireOpen();
          if (p.kind === "tt05year") {
            if (p.mode !== "append") for (const d of datasets) if (d.kind === "tt05year") d.active = false;
            const file = { id: nextDataset++, kind: "tt05year", tt05Years: [2024, 2025], fileName: "Bao_cao_nam_gia.xlsx", rowCount: 12,
              fingerprint: "00", importedAt: new Date().toISOString(), exportDate: "2026-06-19", active: true };
            datasets.unshift(file);
            resolve({ accepted: [file], skipped: [], rejected: [] });
            return;
          }
          if (p.kind === "tt05" && inCommune()) {
            const same = params.get("xa") !== "khac";
            resolve({ accepted: [], skipped: [], rejected: [], pending: "mock-xa", questions: [{
              index: 0, name: same ? "TT05_xuat_theo_bieu.xlsx" : "TT05_xa_khac.xlsx", commune: same ? "Xã Giả Định" : "Xã Giả Đinh",
              selected: "Xã Giả Định", province: "Tỉnh An Hòa", kind: same ? "ambiguous" : "different", provinces: same ? ["Tỉnh An Hòa", "Tỉnh Bình Lâm", "Tỉnh Cửa Sông"] : [], reason: "",
            }] });
            return;
          }
          if (p.kind === "tt05") {
            if (p.mode !== "append") for (const d of datasets) if (d.kind === "tt05") d.active = false;
            const file = { id: nextDataset++, kind: "tt05", tt05Period: "Quý 2/2026", fileName: "B4-08.xlsx", rowCount: 27,
              importedAt: "2026-12-21T00:00:00Z", exportDate: "2026-12-21", active: true, fingerprint: "0000·0001" };
            datasets.unshift(file);
            resolve({ accepted: [file], skipped: [], rejected: [] });
            return;
          }
          if (p.kind === "hmed") {
            resolve(importHmed(p.mode));
            return;
          }
          if (p.kind === "a6") {
            resolve(importA6(p.mode));
            return;
          }
          if (p.kind !== "hivinfo") throw new SessionError("data.unsupported", "Bản này chưa nạp được nguồn dữ liệu này.");
          if (params.get("import") === "mapping") {
            if (mappingSaved) resolve({ ...mappedImport(), reusedMapping: true });
            else {
              mappingPending = true;
              resolve(mappingSample);
            }
            return;
          }
          if (params.get("import") === "invalid") throw new SessionError("file.invalid", "Không nhận diện được Tỉnh/TP hiện tại. Cần tệp danh sách ca xuất từ HIV INFO có cột này.");
          const today = new Date();
          const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
          const rows = 18_000 + Math.floor(Math.random() * 900);
          addDataset(`hivinfo_an-hoa_${iso}.xlsx`, iso, rows);
          resolve({
            dataset: { ...datasets[0]! },
            cases: rows - 412,
            secondary: 37,
            warnings: ["Ngày điều trị ARV (cột “Ngày ARV”): 3 ô không đọc được ngày."],
          });
        } catch (e) {
          reject(e);
        }
      }, 900);
    });

  // Lần mở đầu của analysis.run, hmed.run, link.run như C#: chờ từng bước và báo load.progress (chỉ báo đang tải, concept
  // DangTai). ?loadms=<hệ số> kéo dài hoặc rút ngắn; ?load=fail: lần mở HIV INFO đầu tiên lỗi ở bước kiểm tra, thử lại thì được.
  const LOAD_PLAN: Record<string, { job: string; steps: [string, number][] }> = {
    "analysis.run": { job: "hivinfo", steps: [["", 900], ["dedup", 1000], ["check", 1400], ["compute", 700]] },
    "hmed.run": { job: "hmed", steps: [["", 700], ["merge", 1300], ["compute", 500]] },
    "link.run": { job: "link", steps: [["", 600], ["hiv", 900], ["hmed", 700], ["link", 1200]] },
  };
  const loadScale = Number(params.get("loadms") ?? "1") || 1;
  let failFirstLoad = params.get("load") === "fail";
  const opened = new Set<string>();
  const openKey = (method: string) =>
    `${method}|${datasets.filter((d) => d.active).map((d) => d.id).join(",")}|${(tier as { id?: string } | null)?.id ?? ""}`;
  const slowOpen = (method: string, run: () => void, fail: (e: unknown) => void) => {
    const plan = LOAD_PLAN[method]!;
    const key = openKey(method);
    let at = 0;
    for (const [stage, ms] of plan.steps) {
      if (stage) {
        const s = stage;
        setTimeout(() => emit("load.progress", { job: plan.job, stage: s }), at);
      }
      if (failFirstLoad && method === "analysis.run" && stage === "check") {
        failFirstLoad = false;
        setTimeout(() => fail(new SessionError("analysis.invalid", "Không đọc được dữ liệu đã lưu.")), at + ms * loadScale);
        return;
      }
      at += ms * loadScale;
    }
    setTimeout(() => {
      opened.add(key);
      run();
    }, at);
  };

  // Phím tắt khi phát triển: Ctrl+Shift+L giả lập máy ngủ (khóa phiên như C# làm).
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "l") lock("SystemSleep");
  });

  return {
    send(raw) {
      const { id, method, params } = JSON.parse(raw) as { id: number; method: string; params: Record<string, unknown> | null };
      const fail = (e: unknown) => {
        const err = e instanceof SessionError ? { code: e.code, message: e.message } : { code: "internal", message: "Lỗi nội bộ." };
        handler(JSON.stringify({ id, error: err }));
      };
      if (method === "data.import") {
        importAsync(params ?? {}).then((result) => handler(JSON.stringify({ id, result })), fail);
        return;
      }
      const updateAsync = update.async[method];
      if (updateAsync) {
        updateAsync().then((result) => handler(JSON.stringify({ id, result })), fail);
        return;
      }
      const answer = () => {
        const fn = methods[method];
        try {
          if (!fn) throw new SessionError("unknown_method", `Phương thức không tồn tại: ${method}`);
          handler(JSON.stringify({ id, result: fn(params ?? {}) ?? null }));
        } catch (e) {
          fail(e);
        }
      };
      if (LOAD_PLAN[method] && unlocked && !opened.has(openKey(method))) {
        slowOpen(method, answer, fail);
        return;
      }
      setTimeout(answer, 120);
    },
    onMessage(h) {
      handler = h;
    },
  };
}

(() => {
  "use strict";

  const globalScope = typeof window !== "undefined" ? window : globalThis;
  const ns = globalScope.HEADHmed || (globalScope.HEADHmed = {});
  ns.variant = "__VARIANT__";
  ns.version = "__VERSION__";

  const DAY = 86400000;
  const UNKNOWN = "Không rõ";
  const STATUS_ACTIVE = "Đang điều trị";
  const STATUS_TRANS_IN = "Chuyển đến";
  const STATUS_TRANS_OUT = "Chuyển đi";
  const STATUS_LOST = "Bỏ trị / Mất dấu";
  const STATUS_MISSING_VISIT = "Thiếu ngày khám";
  const STATUS_DEAD = "Tử vong";
  const STATUS_ARV_UNKNOWN = "Chưa xác định ARV tại ngày chốt";
  const STATUS_STOPPED = "Đã ngừng điều trị";
  const STATUS_NO_EP = "Chưa có đợt điều trị";
  const STATUS6_ORDER = [
    STATUS_ACTIVE,
    STATUS_TRANS_IN,
    STATUS_TRANS_OUT,
    STATUS_LOST,
    STATUS_MISSING_VISIT,
    STATUS_DEAD,
    STATUS_NO_EP,
    STATUS_ARV_UNKNOWN,
    STATUS_STOPPED,
  ];
  const AGE_BANDS = ["<18", "18–29", "30–44", "45–59", "60–74", "75+"];
  const FONT_FAMILY = 'Aptos, "Segoe UI", Roboto, Arial, sans-serif';

  // Palette synchronized with HEAD app.js (O) via CSS custom properties
  const LIGHT_PALETTE = {
    blue: "#2a78d6",
    orange: "#eb6834",
    aqua: "#1baf7a",
    yellow: "#eda100",
    magenta: "#e87ba4",
    green: "#008300",
    violet: "#6250d6",
    red: "#e34948",
    grey: "#c3cad3",
    slate: "#8795a6",
    pale: "#b7d3f6",
    navy: "#173d66",
  };
  const PALETTE = { ...LIGHT_PALETTE };

  const STATUS_COLORS = {
    [STATUS_ACTIVE]: PALETTE.aqua,
    [STATUS_TRANS_IN]: PALETTE.blue,
    [STATUS_TRANS_OUT]: PALETTE.yellow,
    [STATUS_LOST]: PALETTE.orange,
    [STATUS_MISSING_VISIT]: PALETTE.violet,
    [STATUS_DEAD]: PALETTE.red,
    [STATUS_NO_EP]: PALETTE.slate,
  };

  const LIGHT_MAP_RAMP = ["#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"];
  const MAP_RAMP = LIGHT_MAP_RAMP.slice();

  function readCssVar(name, fallback) {
    if (typeof document === "undefined" || typeof getComputedStyle !== "function") return fallback;
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  }

  function syncHmedPalette(forceLight = false) {
    if (forceLight) {
      Object.assign(PALETTE, LIGHT_PALETTE);
      for (let i = 0; i < LIGHT_MAP_RAMP.length; i++) MAP_RAMP[i] = LIGHT_MAP_RAMP[i];
    } else {
      for (const k of Object.keys(LIGHT_PALETTE)) {
        PALETTE[k] = readCssVar("--chart-" + k, LIGHT_PALETTE[k]);
      }
      for (let i = 0; i < LIGHT_MAP_RAMP.length; i++) {
        MAP_RAMP[i] = readCssVar("--ramp-" + i, LIGHT_MAP_RAMP[i]);
      }
    }
    STATUS_COLORS[STATUS_ACTIVE] = PALETTE.aqua;
    STATUS_COLORS[STATUS_TRANS_IN] = PALETTE.blue;
    STATUS_COLORS[STATUS_TRANS_OUT] = PALETTE.yellow;
    STATUS_COLORS[STATUS_LOST] = PALETTE.orange;
    STATUS_COLORS[STATUS_MISSING_VISIT] = PALETTE.violet;
    STATUS_COLORS[STATUS_DEAD] = PALETTE.red;
    STATUS_COLORS[STATUS_NO_EP] = PALETTE.slate;
  }

  function getHmedTheme(forceLight = false) {
    if (forceLight) {
      return {
        ink: "#1b2733",
        text: "#46556a",
        grid: "#dde3ea",
        axis: "#c9d2dd",
        halo: "#ffffff",
        tooltipBg: "#0f2a4a",
        tooltipInk: "#ffffff",
        tooltipBorder: "#173d66",
        mapBg: "#ffffff",
        mapSurface: "#ffffff",
        mapEmpty: "#f1f3f5",
        mapLine: "#dde3ea",
        mapLine2: "#c9d2dd",
      };
    }
    return {
      ink: readCssVar("--chart-ink", "#1b2733"),
      text: readCssVar("--chart-text", "#46556a"),
      grid: readCssVar("--chart-grid", "#dde3ea"),
      axis: readCssVar("--chart-axis", "#c9d2dd"),
      halo: readCssVar("--chart-halo", "#ffffff"),
      tooltipBg: readCssVar("--tooltip-bg", "#0f2a4a"),
      tooltipInk: readCssVar("--tooltip-ink", "#ffffff"),
      tooltipBorder: readCssVar("--tooltip-border", "#173d66"),
      mapBg: readCssVar("--map-bg", "#ffffff"),
      mapSurface: readCssVar("--surface", "#ffffff"),
      mapEmpty: readCssVar("--map-empty", "#f1f3f5"),
      mapLine: readCssVar("--line", "#dde3ea"),
      mapLine2: readCssVar("--line2", "#c9d2dd"),
    };
  }

  // 16 standard risk groups synchronized with HEADLink / app.js
  const RISK_ALIASES = [
    ["MSM", ["msm", "dong gioi"]],
    ["NCMT", ["ncmt", "tcmt", "chich ma tuy"]],
    ["Tình dục khác giới", ["tinh duc khac gioi"]],
    ["Bạn tình/vợ chồng NN HIV", ["ban tinh/vo chong nn hiv", "ban tinh", "vo/chong", "vo, chong", "voi nguoi nhiem"]],
    ["Người bán dâm", ["ban dam", "mai dam"]],
    ["Người mua dâm", ["mua dam"]],
    ["PNMT", ["pnmt", "mang thai"]],
    ["Con của NN HIV", ["con cua nn hiv", "con cua nguoi nhiem"]],
    ["Bệnh nhân lao", ["benh nhan lao", "nguoi mac lao"]],
    ["Nghi ngờ AIDS", ["nghi ngo", "nghi aids"]],
    ["Người mắc STI", ["sti", "nhiem trung"]],
    ["Phạm nhân/trại viên", ["tu nhan", "pham nhan", "trai vien", "trai giam", "tam giam", "giao duong", "cai nghien"]],
    ["Người cho máu", ["cho mau", "hien mau"]],
    ["Khám tuyển NVQS", ["nvqs", "quan su"]],
    ["Khác", ["khac"]],
    [UNKNOWN, ["khong ro", "chua ro"]],
  ];

  // 63 pre-merger provinces -> 34 post-merger 2025 provinces (normalized keys)
  const OLD_TO_NEW_PROVINCE = {
    "ha noi": "ha noi",
    "cao bang": "cao bang",
    "tuyen quang": "tuyen quang",
    "ha giang": "tuyen quang",
    "dien bien": "dien bien",
    "lai chau": "lai chau",
    "son la": "son la",
    "lao cai": "lao cai",
    "yen bai": "lao cai",
    "thai nguyen": "thai nguyen",
    "bac kan": "thai nguyen",
    "lang son": "lang son",
    "quang ninh": "quang ninh",
    "bac ninh": "bac ninh",
    "bac giang": "bac ninh",
    "phu tho": "phu tho",
    "vinh phuc": "phu tho",
    "hoa binh": "phu tho",
    "hai phong": "hai phong",
    "hai duong": "hai phong",
    "hung yen": "hung yen",
    "thai binh": "hung yen",
    "ninh binh": "ninh binh",
    "ha nam": "ninh binh",
    "nam dinh": "ninh binh",
    "thanh hoa": "thanh hoa",
    "nghe an": "nghe an",
    "ha tinh": "ha tinh",
    "quang tri": "quang tri",
    "quang binh": "quang tri",
    "hue": "hue",
    "thua thien hue": "hue",
    "da nang": "da nang",
    "quang nam": "da nang",
    "quang ngai": "quang ngai",
    "kon tum": "quang ngai",
    "gia lai": "gia lai",
    "binh dinh": "gia lai",
    "khanh hoa": "khanh hoa",
    "ninh thuan": "khanh hoa",
    "dak lak": "dak lak",
    "phu yen": "dak lak",
    "lam dong": "lam dong",
    "binh thuan": "lam dong",
    "dak nong": "lam dong",
    "dong nai": "dong nai",
    "binh phuoc": "dong nai",
    "ho chi minh": "ho chi minh",
    "binh duong": "ho chi minh",
    "ba ria vung tau": "ho chi minh",
    "ba ria - vung tau": "ho chi minh",
    "tay ninh": "tay ninh",
    "long an": "tay ninh",
    "dong thap": "dong thap",
    "tien giang": "dong thap",
    "vinh long": "vinh long",
    "ben tre": "vinh long",
    "tra vinh": "vinh long",
    "an giang": "an giang",
    "kien giang": "an giang",
    "can tho": "can tho",
    "soc trang": "can tho",
    "hau giang": "can tho",
    "ca mau": "ca mau",
    "bac lieu": "ca mau",
  };

  const NEW_PROVINCE_LABELS = {
    "ha noi": "Hà Nội",
    "cao bang": "Cao Bằng",
    "tuyen quang": "Tuyên Quang",
    "dien bien": "Điện Biên",
    "lai chau": "Lai Châu",
    "son la": "Sơn La",
    "lao cai": "Lào Cai",
    "thai nguyen": "Thái Nguyên",
    "lang son": "Lạng Sơn",
    "quang ninh": "Quảng Ninh",
    "bac ninh": "Bắc Ninh",
    "phu tho": "Phú Thọ",
    "hai phong": "Hải Phòng",
    "hung yen": "Hưng Yên",
    "ninh binh": "Ninh Bình",
    "thanh hoa": "Thanh Hóa",
    "nghe an": "Nghệ An",
    "ha tinh": "Hà Tĩnh",
    "quang tri": "Quảng Trị",
    "hue": "Huế",
    "da nang": "Đà Nẵng",
    "quang ngai": "Quảng Ngãi",
    "gia lai": "Gia Lai",
    "khanh hoa": "Khánh Hòa",
    "dak lak": "Đắk Lắk",
    "lam dong": "Lâm Đồng",
    "dong nai": "Đồng Nai",
    "ho chi minh": "TP. Hồ Chí Minh",
    "tay ninh": "Tây Ninh",
    "dong thap": "Đồng Tháp",
    "vinh long": "Vĩnh Long",
    "an giang": "An Giang",
    "can tho": "Cần Thơ",
    "ca mau": "Cà Mau",
  };

  // ---------- basic helpers ----------
  const clean = (v) => String(v ?? "").replace(/[\uFEFF\u200B-\u200D]/g, "").trim().replace(/\s+/g, " ");
  const fold = (v) => clean(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const isUnknown = (v) => /^(?:|0+|khong ro|chua ro|chua co|khong co|khong xac dinh|na|n\/a|nan|null|none|[-–—]+)$/.test(fold(v));
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const nfInt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
  const fmtInt = (v) => (v == null || !Number.isFinite(v) ? "–" : nfInt.format(Math.round(v)));
  const fmtPct = (num, den, digits = 1) => {
    if (!den || !Number.isFinite(num) || !Number.isFinite(den)) return "–";
    return ((num / den) * 100).toFixed(digits).replace(".", ",") + "%";
  };
  const fmtRate = (rate, digits = 1) =>
    rate == null || !Number.isFinite(rate) ? "–" : (rate * 100).toFixed(digits).replace(".", ",") + "%";
  const _dateVi = () => (typeof window !== "undefined" && window.HEADDateVi ? window.HEADDateVi : null);
  const fmtIsoVi = (iso) => {
    const api = _dateVi();
    if (api && typeof api.fmtDateVi === "function") {
      return api.fmtDateVi(iso, "–");
    }
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "–";
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  };
  const fmtQuarterVi = (val) => {
    const api = _dateVi();
    if (api && typeof api.fmtQuarterVi === "function") {
      return api.fmtQuarterVi(val, String(val || "–"));
    }
    const m = /^(\d{4})-?Q?([1-4])$/i.exec(String(val || "").trim());
    return m ? `Quý ${m[2]}/${m[1]}` : String(val || "–");
  };
  const excelDateCell = (val, withTime = false) => {
    const api = _dateVi();
    if (api && typeof api.excelDateCell === "function") {
      return api.excelDateCell(val, withTime);
    }
    if (val instanceof Date && !isNaN(val.getTime())) {
      const v = withTime ? val : new Date(val.getFullYear(), val.getMonth(), val.getDate());
      return { t: "d", v, z: withTime ? "dd/mm/yyyy hh:mm" : "dd/mm/yyyy" };
    }
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(val || "").trim());
    if (m) return { t: "d", v: new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), z: "dd/mm/yyyy" };
    return "";
  };
  const aoaToSheetVi = (XLSX, aoa) => {
    const api = _dateVi();
    if (api && typeof api.aoaToSheetVi === "function") {
      return api.aoaToSheetVi(XLSX, aoa);
    }
    return XLSX.utils.aoa_to_sheet(aoa, { dateNF: "dd/mm/yyyy" });
  };
  const cmpVi = (a, b) => String(a || "").localeCompare(String(b || ""), "vi", { numeric: true, sensitivity: "base" });

  function normAdmin(v) {
    if (isUnknown(v)) return "";
    let s = fold(v).replace(/[-–—]/g, " ");
    const prefix = /^(?:thanh pho|thi tran|thi xa|khu pho|dac khu|tinh|huyen|quan|phuong|xa|ap|thon|tp|tx|tt|q|p|x)(?:[\s.:,-]+|(?=\d))/;
    while (prefix.test(s)) s = s.replace(prefix, "");
    return s.replace(/[.,:]+/g, " ").replace(/\s+/g, " ").trim();
  }

  function toNewProvinceKey(raw) {
    const k = normAdmin(raw);
    if (!k) return "";
    return OLD_TO_NEW_PROVINCE[k] || k;
  }

  function stripProvPrefix(name) {
    return clean(name).replace(/^(?:Thành phố|Tỉnh|TP\.?)\s+/i, "").trim();
  }

  function normalizeToneOrder(str) {
    return clean(str)
      .toLowerCase()
      .normalize("NFD")
      .replace(/([\u0300\u0301\u0303\u0309\u0323])([a-z\u0302\u0306\u031b]+)/gi, "$2$1")
      .normalize("NFC");
  }

  function communeLookupKeys(name) {
    const t = normalizeToneOrder(name);
    const noPref = t.replace(/^(?:xã|phường|thị trấn|đặc khu|x\.|p\.|tt\.)\s+/i, "").trim();
    const ascii = normAdmin(name);
    return [t, noPref, ascii];
  }

  function daysBetween(fromIso, toIso) {
    if (!fromIso || !toIso) return null;
    const a = Date.parse(fromIso + "T00:00:00Z");
    const b = Date.parse(toIso + "T00:00:00Z");
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return (b - a) / DAY;
  }

  function formatDateUtc(y, m, d) {
    if (y < 1900 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return "";
    const u = new Date(Date.UTC(y, m - 1, d));
    if (u.getUTCMonth() !== m - 1 || u.getUTCDate() !== d) return "";
    return `${String(y)}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  function monthAnniversary(isoDate, months) {
    const [y, m, d] = isoDate.split("-").map(Number);
    const after = new Date(Date.UTC(y, m - 1 + months, 1));
    const yy = after.getUTCFullYear();
    const mm = after.getUTCMonth() + 1;
    const maxDay = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    return formatDateUtc(yy, mm, Math.min(d, maxDay));
  }

  function shiftYear(isoDate, deltaYears) {
    return monthAnniversary(isoDate, deltaYears * 12);
  }

  function normSex(v) {
    const f = fold(v);
    if (f === "nam" || f === "male" || f === "m") return "Nam";
    if (f === "nu" || f === "female" || f === "f") return "Nữ";
    return UNKNOWN;
  }

  function ageBandOf(birthYear, cutoffIso) {
    if (!birthYear || !cutoffIso) return UNKNOWN;
    const age = Number(cutoffIso.slice(0, 4)) - Number(birthYear);
    if (!Number.isFinite(age) || age < 0) return UNKNOWN;
    if (age < 18) return "<18";
    if (age < 30) return "18–29";
    if (age < 45) return "30–44";
    if (age < 60) return "45–59";
    if (age < 75) return "60–74";
    return "75+";
  }

  function normalizeRiskList(raw) {
    if (isUnknown(raw)) return [];
    const groups = new Set(
      clean(raw)
        .split(/[;|]/)
        .filter(Boolean)
        .map((part) => {
          const term = fold(part);
          if (isUnknown(term)) return UNKNOWN;
          if (term.includes("nguoi nguy co cao")) return "Khác";
          const hit = RISK_ALIASES.find(
            ([label, aliases]) => fold(label) === term || aliases.some((a) => term.includes(a)),
          );
          return hit ? hit[0] : "Khác";
        }),
    );
    return RISK_ALIASES.map(([label]) => label).filter((label) => groups.has(label));
  }

  function isTransferredInPatient(p) {
    return /^(?:benh nhan )?chuyen (?:tuyen|den)(?: |$)/.test(fold(p.patientType));
  }

  function parseVlInfo(p, cutoff, start12m, link) {
    const usableLab = link.latestViralLoadAtCutoff(p, cutoff);
    const undetected = /^(?:khong phat hien|khong tim thay|undetectable)(?: |$)/.test(fold(usableLab?.result));
    const measurement = usableLab?.detail ?? usableLab?.result ?? "";
    const normalized = fold(measurement);
    const amount = /^(<|≤)?\s*(\d+(?:[.,]\d+)*)(?:\s*(?:copies|copy|ban sao)(?:\s*\/\s*ml)?)?$/.exec(normalized);
    const num = amount ? Number(amount[2].replace(/[.,](?=\d{3}(?:[.,]|$))/g, "").replace(",", ".")) : null;
    const hasTest = Boolean(usableLab);
    const suppressed = undetected || (num !== null && (num < 1000 || (num === 1000 && amount[1] === "<")));
    const measurable = undetected || num !== null;
    const date = usableLab?.date || "";
    const in12m = Boolean(hasTest && date && start12m && cutoff && date >= start12m && date <= cutoff);
    const year = date ? date.slice(0, 4) : hasTest ? "Không rõ năm" : "";
    return { hasTest, in12m, undetected, suppressed, measurable, date, year };
  }

  function resolveLinkApi(explicit) {
    if (explicit) return explicit;
    if (globalScope.HEADLink) return globalScope.HEADLink;
    if (typeof module !== "undefined" && typeof require === "function") {
      return require("../linkage/engine.js");
    }
    throw new Error("Không tìm thấy engine HEADLink.");
  }

  // ---------- Pure Engine: workbook merging, preparation, filtering & reporting ----------
  function extractLatentTbByUuid(workbook, xlsx) {
    const map = new Map();
    if (!workbook || !xlsx) return map;
    const yesRe = /^(?:co|yes|true|1|x|hoan thanh|dang dieu tri|da dieu tri)$/;
    const doneRe = /^(?:hoan thanh|completed|da hoan thanh)$/;
    for (const sheetName of workbook.SheetNames || []) {
      const ws = workbook.Sheets[sheetName];
      if (!ws || !ws["!ref"]) continue;
      const rows = xlsx.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" });
      const sheetFold = fold(sheetName);
      const isLtbiSheet = /lao tiem an|du phong lao|tpt|ltbi/.test(sheetFold);
      let headIdx = -1;
      for (let i = 0; i < Math.min(20, rows.length); i++) {
        const joined = rows[i].map(fold).join("|");
        if (/uuid/.test(joined) && (isLtbiSheet || /lao tiem an|du phong lao|dieu tri du phong|inh|3hp|tpt/.test(joined))) {
          headIdx = i;
          break;
        }
      }
      if (headIdx < 0) continue;
      const headers = rows[headIdx].map(fold);
      const uuidCol = headers.findIndex((h) => /uuid/.test(h));
      if (uuidCol < 0) continue;
      const treatedCols = [];
      const doneCols = [];
      headers.forEach((h, idx) => {
        if (idx === uuidCol) return;
        if (/lao tiem an|du phong lao|inh|3hp|tpt/.test(h) || (isLtbiSheet && /dieu tri|ngay bat dau|phac do/.test(h))) {
          treatedCols.push(idx);
        }
        if (/hoan thanh|ket qua du phong|ngay ket thuc/.test(h) && (isLtbiSheet || /lao tiem an|du phong|inh|3hp|tpt/.test(h))) {
          doneCols.push(idx);
        }
      });
      if (!treatedCols.length) continue;
      for (let r = headIdx + 1; r < rows.length; r++) {
        const row = rows[r];
        const uuid = clean(row[uuidCol]).toLowerCase();
        if (!uuid) continue;
        const treated = treatedCols.some((c) => {
          const v = fold(row[c]);
          return v && !isUnknown(v) && (yesRe.test(v) || /^\d{4}-\d{2}-\d{2}$/.test(v) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v) || typeof row[c] === "number" || /inh|3hp|3rh/.test(v));
        });
        const completed = doneCols.some((c) => {
          const v = fold(row[c]);
          return v && (doneRe.test(v) || typeof row[c] === "number" || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v));
        });
        if (treated || completed) {
          const prev = map.get(uuid) || { treated: false, completed: false };
          map.set(uuid, { treated: prev.treated || treated, completed: prev.completed || completed });
        }
      }
    }
    return map;
  }

  function baseFileName(name) {
    const s = clean(name);
    if (!s) return "";
    return s.split(/[\\/]/).pop() || s;
  }

  function parseHmedFiles(workbooks, { xlsx, link, fileNames = [], dedupWithinFile = false } = {}) {
    const hl = resolveLinkApi(link);
    const list = Array.isArray(workbooks) ? workbooks : [workbooks];
    const parsedSources = [];

    list.forEach((wb, wi) => {
      const srcName = baseFileName(fileNames[wi]) || `File ${wi + 1}`;
      const parsed = hl.parseHmed(wb, { xlsx, fileName: srcName });
      const ltbiMap = extractLatentTbByUuid(wb, xlsx);
      const enriched = parsed.patients.map((pt) => {
        const ltbi = pt.uuid ? ltbiMap.get(pt.uuid) : null;
        const copy = {
          ...pt,
          sourceFile: Array.isArray(pt.sourceFile) && pt.sourceFile.length ? pt.sourceFile.slice() : [srcName],
        };
        if (ltbi) {
          copy.ltbiTreated = Boolean(pt.ltbiTreated || ltbi.treated);
          copy.ltbiCompleted = Boolean(pt.ltbiCompleted || ltbi.completed);
        }
        return copy;
      });
      parsedSources.push({
        fileName: srcName,
        patients: enriched,
        meta: { ...parsed.meta, fileName: srcName, files: [srcName] },
      });
    });

    if (typeof hl.mergeHmed === "function") {
      const merged = hl.mergeHmed(parsedSources, { dedupWithinFile: Boolean(dedupWithinFile) });
      return {
        patients: merged.patients,
        meta: {
          ...merged.meta,
          facilities: [...(merged.meta.facilities || [])].sort(cmpVi),
          provinces: [...(merged.meta.provinces || [])].sort(cmpVi),
          fileCount: parsedSources.length,
          files: parsedSources.map((s) => s.fileName),
        },
      };
    }

    const patients = [];
    const facilities = new Set();
    const provinces = new Set();
    const sheetsFound = new Set();
    let maxVisitDate = "";
    for (const src of parsedSources) {
      for (const f of src.meta.facilities || []) facilities.add(f);
      for (const p of src.meta.provinces || []) provinces.add(p);
      for (const s of src.meta.sheetsFound || []) sheetsFound.add(s);
      if (src.meta.maxVisitDate && src.meta.maxVisitDate > maxVisitDate) maxVisitDate = src.meta.maxVisitDate;
      for (const pt of src.patients) {
        patients.push({ ...pt, idx: patients.length });
      }
    }
    Object.defineProperty(patients, "maxVisitDate", { value: maxVisitDate, configurable: true });
    for (const pt of patients) Object.defineProperty(pt, "maxVisitDate", { value: maxVisitDate, configurable: true });
    return {
      patients,
      meta: {
        facilities: [...facilities].sort(cmpVi),
        provinces: [...provinces].sort(cmpVi),
        maxVisitDate,
        sheetsFound: [...sheetsFound],
        fileCount: parsedSources.length,
        files: parsedSources.map((s) => s.fileName),
        mergedPatientsCount: 0,
        transferMergedCount: 0,
        transferMergedByKey: { cccd: 0, cmnd: 0, bhyt: 0, demoDx: 0 },
        suspectedDuplicates: 0,
        suspectedByReason: {},
      },
    };
  }

  function resolveCutoffDate(patients, explicitCutoff, link) {
    const hl = resolveLinkApi(link);
    if (explicitCutoff) {
      const d = hl.normalize.date(explicitCutoff);
      if (d) return d;
    }
    if (patients?.maxVisitDate) return patients.maxVisitDate;
    let maxD = "";
    for (const p of patients || []) {
      const lv = hl.normalize.date(p.lastVisitDate);
      if (lv > maxD) maxD = lv;
      if (Array.isArray(p.visitDates)) {
        for (const vd of p.visitDates) {
          if (vd && vd > maxD) maxD = vd;
        }
      }
    }
    return maxD || formatDateUtc(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate());
  }

  function prepareRecords(patients, cutoffDate, { link } = {}) {
    const hl = resolveLinkApi(link);
    const list = Array.isArray(patients) ? patients : [];
    const cutoff = resolveCutoffDate(list, cutoffDate, hl);
    const start12m = cutoff ? shiftYear(cutoff, -1) : "";
    const dataCutoff = hl.hmedDataCutoff(list) || cutoff;
    const items = [];

    const opcNewCounts = new Map();
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const episode = hl.episodeAtCutoff(p, cutoff);
      if (episode.startsAfterCutoff) continue;
      const baseStatus = hl.classifyHmed(p, cutoff, dataCutoff);
      const transIn = isTransferredInPatient(episode);
      const status6 = baseStatus === STATUS_ACTIVE && transIn ? STATUS_TRANS_IN : baseStatus;
      const isManaged = status6 === STATUS_ACTIVE || status6 === STATUS_TRANS_IN;
      const endReasonFold = episode.endDate > cutoff ? "" : fold(episode.endReason);
      const isLostReason = baseStatus === STATUS_LOST && /bo tri|mat dau/.test(endReasonFold);
      const isLostOverdue = baseStatus === STATUS_LOST && !isLostReason;

      const sex = normSex(p.sex);
      const ageBand = ageBandOf(p.birthYear, cutoff);
      const risks = normalizeRiskList(p.risk);
      const hasRisk = !isUnknown(p.risk);
      const riskList = risks.length ? risks : [UNKNOWN];

      const facility = clean(p.facility) || "Không rõ cơ sở";
      const opcProvNew = toNewProvinceKey(p.province);
      if (opcProvNew) opcNewCounts.set(opcProvNew, (opcNewCounts.get(opcProvNew) || 0) + 1);

      const permProvRaw = clean(p.permProvince);
      const permProvNorm = normAdmin(permProvRaw);
      const permProvNew = toNewProvinceKey(permProvRaw);
      const permProvDisplay = permProvRaw || UNKNOWN;

      const permCommRaw = clean(p.permCommune);
      const permCommNorm = normAdmin(permCommRaw);
      const permCommDisplay = permCommRaw || UNKNOWN;

      const startDate = hl.normalize.date(p.firstArvDate) || hl.normalize.date(p.arvDate) || "";
      const isNewType = /^benh nhan moi$/.test(fold(p.firstPatientType || p.patientType));

      // Overdue appointment bucket (among patients with episode and no terminal endReason)
      let overdueBucket = null;
      const hasTerminalReason = [STATUS_DEAD, STATUS_TRANS_OUT, STATUS_STOPPED, STATUS_ARV_UNKNOWN].includes(baseStatus) || isLostReason;
      const hasEpisode = baseStatus !== STATUS_NO_EP;
      if (hasEpisode && !hasTerminalReason) {
        const appt = hl.normalize.date(episode.nextVisitDate);
        const visit = hl.normalize.date(episode.lastVisitDate);
        if (!appt) {
          overdueBucket = "noAppt";
        } else if (visit && visit > appt) {
          overdueBucket = "onTime";
        } else {
          const diff = daysBetween(appt, cutoff);
          if (diff == null || diff <= 0) overdueBucket = "onTime";
          else if (diff <= 30) overdueBucket = "le30";
          else if (diff <= 90) overdueBucket = "d31_90";
          else overdueBucket = "gt90";
        }
      }

      const vl = parseVlInfo(p, cutoff, start12m, hl);
      const idCheck = p.idCheck || hl.validateIdOpc(p.id || p.cccd || p.cmnd, p.sex, p.birthYear);

      const ltbiTreated = Boolean(p.ltbiTreated || p.tptTreated || p.latentTbTreated);
      const ltbiCompleted = Boolean(p.ltbiCompleted || p.tptCompleted || p.latentTbCompleted);
      const ltbiScreened = Boolean(p.ltbiScreened || ltbiTreated || ltbiCompleted);

      items.push({
        raw: p,
        uuid: p.uuid || "",
        duplicateUuid: Boolean(p.duplicateUuid),
        hasEpisode,
        baseStatus,
        status6,
        transIn,
        isManaged,
        isLostReason,
        isLostOverdue,
        sex,
        ageBand,
        risks: riskList,
        hasRisk,
        facility,
        opcProvNew,
        permProvDisplay,
        permProvNorm,
        permProvNew,
        permCommDisplay,
        permCommNorm,
        communeKey: permProvDisplay + "|" + permCommDisplay,
        startDate,
        isNewType,
        overdueBucket,
        vl,
        tbScreened: Boolean(p.tbScreened),
        tbTreated: Boolean(p.tbTreated),
        ltbiScreened,
        ltbiTreated,
        ltbiCompleted,
        idCheck,
        missingBirthYear: !p.birthYear,
        missingPermanentAddress: !permProvNorm || !permCommNorm,
        missingCurrentAddress: !normAdmin(p.curProvince) || !normAdmin(p.curCommune),
        appointmentBeforeVisit: Boolean(p.lastVisitDate && p.nextVisitDate && p.nextVisitDate < p.lastVisitDate),
        endDateNoReason: Boolean(p.endDate && !clean(p.endReason)),
        missingVisitOrAppointment: Boolean(hasEpisode && (!episode.lastVisitDate || !episode.nextVisitDate)),
        arvBeforeDiagnosis: Boolean(startDate && p.dxDate && startDate < p.dxDate),
        episodeEndBeforeStart: Boolean(p.arvDate && p.endDate && p.endDate < p.arvDate),
      });
    }

    // Determine dominant OPC province (mapped to post-merger 34 provinces)
    const opcProvs = [...opcNewCounts.entries()].sort((a, b) => b[1] - a[1]);
    const localProvKey = opcProvs.length === 1 ? opcProvs[0][0] : opcProvs.length > 1 ? "" : "";
    const localProvSet = new Set(opcProvs.map(([k]) => k));

    return {
      cutoff,
      start12m,
      items,
      localProvKey,
      localProvSet,
      opcProvs,
    };
  }

  function filterRecords(prepared, filters = {}) {
    const items = prepared?.items || [];
    const {
      facilities = null,
      provinces = null,
      communes = null,
      sexes = null,
      ages = null,
      risks = null,
      arvFrom = "",
      arvTo = "",
    } = filters || {};

    const hasDateFilter = Boolean(arvFrom || arvTo);
    const out = [];
    for (let i = 0; i < items.length; i++) {
      const r = items[i];
      if (facilities && !facilities.has(r.facility)) continue;
      if (provinces && !provinces.has(r.permProvDisplay)) continue;
      if (communes && !communes.has(r.communeKey)) continue;
      if (sexes && !sexes.has(r.sex)) continue;
      if (ages && !ages.has(r.ageBand)) continue;
      if (risks && !r.risks.some((rk) => risks.has(rk))) continue;
      if (hasDateFilter) {
        if (!r.startDate) continue;
        if (arvFrom && r.startDate < arvFrom) continue;
        if (arvTo && r.startDate > arvTo) continue;
      }
      out.push(r);
    }
    return out;
  }

  function evalRetentionForMonths(records, cutoff, months) {
    const overall = { eligible: 0, retained: 0, discontinued: 0, unknown: 0, rate: null };
    const byCohort = new Map();
    const getBucket = (y) => {
      let b = byCohort.get(y);
      if (!b) {
        b = { eligible: 0, retained: 0, discontinued: 0, unknown: 0, rate: null };
        byCohort.set(y, b);
      }
      return b;
    };

    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      const p = r.raw;
      if (!r.isNewType || !p.firstArvDate || !cutoff) continue;
      const milestone = monthAnniversary(p.firstArvDate, months);
      if (!milestone || milestone > cutoff) continue;
      const cohortYear = p.firstArvDate.slice(0, 4);
      const bucket = getBucket(cohortYear);
      overall.eligible++;
      bucket.eligible++;

      const episodes = p.episodeHistory || [];
      const initial = episodes.find((e) => e.startDate === p.firstArvDate);
      if (!initial) {
        overall.unknown++;
        bucket.unknown++;
        continue;
      }
      if (initial.endDate && initial.endDate <= milestone) {
        overall.discontinued++;
        bucket.discontinued++;
        continue;
      }
      const visits = p.visitDates || [];
      let followup = false;
      const checkVisit = (vd) => {
        if (!vd || vd < milestone || vd > cutoff) return false;
        if (initial.endDate && vd > initial.endDate) return false;
        for (let k = 0; k < episodes.length; k++) {
          const ep = episodes[k];
          if (ep.startDate && ep.startDate > initial.startDate && ep.startDate <= vd) return false;
        }
        return true;
      };
      if (checkVisit(initial.lastVisitDate)) {
        followup = true;
      } else {
        for (let v = 0; v < visits.length; v++) {
          if (checkVisit(visits[v])) {
            followup = true;
            break;
          }
        }
      }
      if (followup || (initial.endDate && initial.endDate > milestone && initial.endDate <= cutoff)) {
        overall.retained++;
        bucket.retained++;
      } else {
        overall.unknown++;
        bucket.unknown++;
      }
    }

    const finalize = (o) => {
      const evalN = o.retained + o.discontinued;
      o.rate = evalN ? o.retained / evalN : null;
      return o;
    };
    finalize(overall);
    for (const b of byCohort.values()) finalize(b);
    return { overall, byCohort };
  }

  function buildInsights(report) {
    const out = [];
    const { kpi, overdue, retention, tb, quality, jurisdiction, cutoffDate } = report;
    if (!kpi.total) {
      return [
        {
          level: "info",
          title: "Không có hồ sơ trong bộ lọc hiện tại",
          fact: "Số lượng bệnh nhân sau bộ lọc bằng 0.",
          question: "Bộ lọc cơ sở, địa bàn hoặc khoảng thời gian bắt đầu ARV có đang thu hẹp quá mức không?",
        },
      ];
    }

    // 1. Treatment status & LTFU breakdown
    const managedPct = fmtPct(kpi.managed, kpi.total);
    const lostPct = fmtPct(kpi.lost, kpi.total);
    out.push({
      level: kpi.total && kpi.lost / kpi.total >= 0.15 ? "warn" : "info",
      title: "Cơ cấu quản lý điều trị và bỏ trị / mất dấu",
      fact: `Trong ${fmtInt(kpi.total)} bệnh nhân (ngày chốt ${fmtIsoVi(cutoffDate)}), có ${fmtInt(kpi.managed)} BN đang quản lý (${managedPct}: ${fmtInt(kpi.active)} đang điều trị tại chỗ, ${fmtInt(kpi.transferredIn)} chuyển đến), ${fmtInt(kpi.lost)} BN bỏ trị/mất dấu (${lostPct}, gồm ${fmtInt(kpi.lostByReason)} có lý do kết thúc và ${fmtInt(kpi.lostByOverdue)} quá hẹn >90 ngày)${kpi.missingVisit ? `, ${fmtInt(kpi.missingVisit)} hồ sơ thiếu ngày khám` : ""} và ${fmtInt(kpi.noEpisode)} hồ sơ chưa có đợt điều trị.`,
      question:
        kpi.lostByOverdue > 0
          ? `Trong ${fmtInt(kpi.lostByOverdue)} hồ sơ quá hẹn >90 ngày chưa ghi lý do kết thúc, bao nhiêu trường hợp đã chuyển cơ sở, tử vong cộng đồng hoặc chỉ chậm nhập lịch khám lên HMED?`
          : `Các hồ sơ chưa có đợt điều trị (${fmtInt(kpi.noEpisode)}) đã được rà soát kết nối ARV hay đóng hồ sơ trùng chưa?`,
    });

    // 2. Overdue 31-90 days (at risk of becoming >90d LTFU)
    if (overdue.totalOverdue > 0) {
      out.push({
        level: overdue.d31_90 >= 50 || overdue.gt90 >= 100 ? "high" : "warn",
        title: "Quá hạn tái khám theo mốc ngày",
        fact: `Ghi nhận ${fmtInt(overdue.totalOverdue)} bệnh nhân quá hạn lịch hẹn tái khám đến ngày ${fmtIsoVi(cutoffDate)}: ≤30 ngày có ${fmtInt(overdue.le30)} BN, 31–90 ngày có ${fmtInt(overdue.d31_90)} BN, và >90 ngày có ${fmtInt(overdue.gt90)} BN.`,
        question: `Nhóm quá hẹn 31–90 ngày (${fmtInt(overdue.d31_90)} BN) đã được phân công liên hệ nhắc tái khám trước khi vượt mốc 90 ngày chưa?`,
      });
    }

    // 3. Viral load coverage & suppression
    if (kpi.managed > 0) {
      const cov12 = kpi.vl12mPct;
      const sup = kpi.vlSuppressedPct;
      out.push({
        level: cov12 != null && cov12 < 0.5 ? "warn" : "info",
        title: "Bao phủ và ức chế tải lượng vi rút (TLVR)",
        fact: `Trong ${fmtInt(kpi.managed)} BN đang quản lý, có ${fmtInt(kpi.vl12mCount)} BN (${fmtRate(cov12)}) có kết quả XN TLVR ghi ngày trong 12 tháng gần nhất${kpi.vlUndatedManagedCount ? ` (ngoài ra còn ${fmtInt(kpi.vlUndatedManagedCount)} BN có ô TLVR gần nhất không ghi ngày)` : ""}. Trong ${fmtInt(kpi.vlInterpretableCount)} BN đang quản lý có kết quả TLVR đọc được, tỷ lệ ức chế <1.000 bản sao/mL đạt ${fmtRate(sup)} (${fmtInt(kpi.vlSuppressedCount)} BN, trong đó không phát hiện: ${fmtInt(kpi.vlUndetectedCount)}).`,
        question:
          cov12 != null && cov12 < 0.8
            ? `Tỷ lệ có XN TLVR có ngày trong 12 tháng đang ở mức ${fmtRate(cov12)} — dữ liệu sheet XET_NGHIEM_ đã được trích xuất và nhập đầy đủ từ phòng xét nghiệm chưa?`
            : `Các trường hợp TLVR ≥ 1.000 bản sao/mL (${fmtInt(kpi.vlInterpretableCount - kpi.vlSuppressedCount)} BN) đã được tư vấn tăng cường tuân thủ và hẹn xét nghiệm lặp lại chưa?`,
      });
    }

    // 4. Cohort retention
    const r6 = retention.overall.m6;
    const r12 = retention.overall.m12;
    const r24 = retention.overall.m24;
    if (r6.eligible > 0 || r12.eligible > 0 || r24.eligible > 0) {
      out.push({
        level: (r12.rate != null && r12.rate < 0.85) || r12.unknown > r12.eligible * 0.2 ? "warn" : "info",
        title: "Giữ chân điều trị 6 / 12 / 24 tháng",
        fact: `Trên nhóm Bệnh nhân mới đủ thời gian quan sát: tỷ lệ giữ chân 6 tháng đạt ${fmtRate(r6.rate)} (${fmtInt(r6.retained)}/${fmtInt(r6.retained + r6.discontinued)}, chưa xác định ${fmtInt(r6.unknown)}), 12 tháng đạt ${fmtRate(r12.rate)} (${fmtInt(r12.retained)}/${fmtInt(r12.retained + r12.discontinued)}, chưa xác định ${fmtInt(r12.unknown)}), 24 tháng đạt ${fmtRate(r24.rate)} (${fmtInt(r24.retained)}/${fmtInt(r24.retained + r24.discontinued)}, chưa xác định ${fmtInt(r24.unknown)}).`,
        question: `Nhóm “chưa xác định kết cục” ở mốc 12 tháng (${fmtInt(r12.unknown)} hồ sơ) có phải do thiếu lịch sử khám trong file trích xuất hay bệnh nhân đã gián đoạn chưa cập nhật ngày kết thúc?`,
      });
    }

    // 5. TB screening & treatment
    if (tb.withEpisode > 0) {
      out.push({
        level: tb.screenedPct != null && tb.screenedPct < 0.8 ? "warn" : "info",
        title: "Sàng lọc và điều trị lao",
        fact: `Có ${fmtInt(tb.screened)} BN có bằng chứng sàng lọc lao (${fmtRate(tb.screenedPct)} trên ${fmtInt(tb.withEpisode)} BN có đợt ĐT) và ${fmtInt(tb.treated)} BN có ghi nhận điều trị lao.`,
        question: `Quy trình ghi nhận kết quả sàng lọc lao tại mỗi lượt khám (sheet LICH_SU_KHAM_ và DIEU_TRI_LAO_) và quản lý lao tiềm ẩn (TPT) đã được cập nhật đồng bộ chưa?`,
      });
    }

    // 6. Data quality highlights & out-of-province share
    const qIssues = [];
    if (quality.missingRisk > 0) qIssues.push(`thiếu nhóm đối tượng: ${fmtInt(quality.missingRisk)} (${fmtPct(quality.missingRisk, quality.total)})`);
    if (quality.appointmentBeforeVisit > 0) qIssues.push(`ngày hẹn < ngày khám: ${fmtInt(quality.appointmentBeforeVisit)}`);
    if (quality.endDateNoReason > 0) qIssues.push(`có ngày kết thúc nhưng thiếu lý do: ${fmtInt(quality.endDateNoReason)}`);
    if (quality.cmnd9 > 0) qIssues.push(`CMND 9 số cần đổi CCCD: ${fmtInt(quality.cmnd9)}`);
    if (quality.cccdInvalidTotal > 0) qIssues.push(`CCCD/giấy tờ sai cấu trúc: ${fmtInt(quality.cccdInvalidTotal)}`);
    if (quality.missingCurrentAddress > 0) qIssues.push(`thiếu địa chỉ tạm trú: ${fmtInt(quality.missingCurrentAddress)}`);
    if (qIssues.length) {
      out.push({
        level: quality.appointmentBeforeVisit > 0 || quality.endDateNoReason > 0 || quality.cccdInvalidTotal > 0 ? "warn" : "info",
        title: "Tín hiệu chất lượng dữ liệu HMED",
        fact: `Các mục cần lưu ý trên ${fmtInt(quality.total)} hồ sơ: ${qIssues.join("; ")}.`,
        question: "Cơ sở điều trị có thể ưu tiên rà soát, bổ sung trường nhóm đối tượng, chuẩn hóa ngày hẹn/lý do kết thúc và cập nhật CCCD 12 số trong đợt tái khám tới không?",
      });
    }

    if (jurisdiction.outProvince > 0 && kpi.managed > 0) {
      out.push({
        level: "info",
        title: "Bệnh nhân đang điều trị có thường trú ngoại tỉnh",
        fact: `Trong ${fmtInt(kpi.managed)} BN đang quản lý, có ${fmtInt(jurisdiction.inProvince)} BN thường trú trong tỉnh (${fmtPct(jurisdiction.inProvince, kpi.managed)}) và ${fmtInt(jurisdiction.outProvince)} BN thường trú ngoại tỉnh (${fmtPct(jurisdiction.outProvince, kpi.managed)}).`,
        question: "Thông tin địa chỉ tạm trú/nơi ở hiện tại của nhóm thường trú ngoại tỉnh đã đầy đủ để phục vụ phối hợp quản lý và đối soát với HIV INFO chưa?",
      });
    }

    return out;
  }

  function computeReport(prepared, filters = {}) {
    const cutoff = prepared?.cutoff || "";
    const filtered = filterRecords(prepared, filters);
    const total = filtered.length;

    // Period for "Mới điều trị trong kỳ": filter arvFrom/arvTo if provided, else last 12 months to cutoff
    const hasCustomRange = Boolean(filters?.arvFrom || filters?.arvTo);
    const periodFrom = hasCustomRange ? (filters.arvFrom || "") : (prepared?.start12m || "");
    const periodTo = hasCustomRange ? (filters.arvTo || cutoff) : cutoff;
    const newPeriodLabel = hasCustomRange
      ? `${periodFrom ? fmtIsoVi(periodFrom) : "Đầu kỳ"} – ${periodTo ? fmtIsoVi(periodTo) : "Hiện tại"}`
      : `12 tháng đến ${fmtIsoVi(cutoff)}`;

    const status6 = Object.fromEntries(STATUS6_ORDER.map((s) => [s, 0]));
    const facilityMap = new Map();
    const quarterNew = new Map();
    const quarterAll = new Map();
    const yearNew = new Map();
    const yearAll = new Map();
    const pyrMale = AGE_BANDS.map(() => 0);
    const pyrFemale = AGE_BANDS.map(() => 0);
    let pyrUnknownAge = 0;
    let pyrUnknownSex = 0;

    const riskCounts = new Map(RISK_ALIASES.map(([label]) => [label, 0]));
    const overdue = { le30: 0, d31_90: 0, gt90: 0, onTime: 0, noAppt: 0, totalOverdue: 0 };
    const vlByYearMap = new Map();
    const provManagedMap = new Map();
    const communeManagedMap = new Map();
    const uuidSet = new Set();

    let transferredInAll = 0;
    let lostByReason = 0;
    let lostByOverdue = 0;
    let newInPeriod = 0;
    let managed = 0;
    let withEpisode = 0;

    let vl12mCount = 0;
    let vlAnyManagedCount = 0;
    let vlUndatedManagedCount = 0;
    let vlSuppressedCount = 0;
    let vlInterpretableCount = 0;
    let vlUndetectedCount = 0;
    let vl12mSuppressedCount = 0;
    let vl12mInterpretableCount = 0;

    let tbScreened = 0;
    let tbTreated = 0;
    let ltbiScreened = 0;
    let ltbiTreated = 0;
    let ltbiCompleted = 0;

    let inProvince = 0;
    let outProvince = 0;
    let unknownProvince = 0;

    const localSet = prepared?.localProvSet || new Set();
    const quality = {
      total,
      missingBirthYear: 0,
      missingPermanentAddress: 0,
      missingCurrentAddress: 0,
      missingRisk: 0,
      appointmentBeforeVisit: 0,
      endDateNoReason: 0,
      cmnd9: 0,
      cccd12: 0,
      cccdErrors: 0,
      invalidFormat: 0,
      cccdInvalidTotal: 0,
      missingId: 0,
      duplicateUuidRows: 0,
      missingVisitOrAppointment: 0,
      arvBeforeDiagnosis: 0,
      episodeEndBeforeStart: 0,
      idFlags: {},
    };

    for (let i = 0; i < filtered.length; i++) {
      const r = filtered[i];
      if (r.uuid) uuidSet.add(r.uuid);
      if (r.hasEpisode) withEpisode++;
      status6[r.status6] = (status6[r.status6] || 0) + 1;
      if (r.transIn) transferredInAll++;
      if (r.isLostReason) lostByReason++;
      if (r.isLostOverdue) lostByOverdue++;

      // Facility breakdown
      let fObj = facilityMap.get(r.facility);
      if (!fObj) {
        fObj = { facility: r.facility, total: 0, statuses: Object.fromEntries(STATUS6_ORDER.map((s) => [s, 0])) };
        facilityMap.set(r.facility, fObj);
      }
      fObj.total++;
      fObj.statuses[r.status6]++;

      // ARV start trends (<= cutoff)
      if (r.startDate && (!cutoff || r.startDate <= cutoff)) {
        const y = r.startDate.slice(0, 4);
        const q = `${y}-Q${Math.ceil(Number(r.startDate.slice(5, 7)) / 3)}`;
        yearAll.set(y, (yearAll.get(y) || 0) + 1);
        quarterAll.set(q, (quarterAll.get(q) || 0) + 1);
        if (r.isNewType) {
          yearNew.set(y, (yearNew.get(y) || 0) + 1);
          quarterNew.set(q, (quarterNew.get(q) || 0) + 1);
          if ((!periodFrom || r.startDate >= periodFrom) && (!periodTo || r.startDate <= periodTo)) {
            newInPeriod++;
          }
        }
      }

      // Risk groups (multi-valued)
      for (let k = 0; k < r.risks.length; k++) {
        const rk = r.risks[k];
        riskCounts.set(rk, (riskCounts.get(rk) || 0) + 1);
      }

      // Overdue
      if (r.overdueBucket) {
        overdue[r.overdueBucket]++;
      }

      // VL by year (all filtered with usable VL)
      if (r.vl.hasTest) {
        const vy = r.vl.year || "Không rõ năm";
        let vo = vlByYearMap.get(vy);
        if (!vo) {
          vo = { year: vy, tested: 0, suppressed: 0, undetected: 0, interpretable: 0 };
          vlByYearMap.set(vy, vo);
        }
        vo.tested++;
        if (r.vl.measurable) vo.interpretable++;
        if (r.vl.suppressed) vo.suppressed++;
        if (r.vl.undetected) vo.undetected++;
      }

      // TB & LTBI
      if (r.tbScreened) tbScreened++;
      if (r.tbTreated) tbTreated++;
      if (r.ltbiScreened) ltbiScreened++;
      if (r.ltbiTreated) ltbiTreated++;
      if (r.ltbiCompleted) ltbiCompleted++;

      // Managed patients (Active + Transferred In): pyramid, VL KPIs, geography
      if (r.isManaged) {
        managed++;
        const bandIdx = AGE_BANDS.indexOf(r.ageBand);
        if (bandIdx < 0) pyrUnknownAge++;
        else if (r.sex === "Nam") pyrMale[bandIdx]++;
        else if (r.sex === "Nữ") pyrFemale[bandIdx]++;
        else pyrUnknownSex++;

        if (r.vl.hasTest) {
          vlAnyManagedCount++;
          if (!r.vl.date) vlUndatedManagedCount++;
          if (r.vl.in12m) {
            vl12mCount++;
            if (r.vl.measurable) vl12mInterpretableCount++;
            if (r.vl.suppressed) vl12mSuppressedCount++;
          }
          if (r.vl.measurable) vlInterpretableCount++;
          if (r.vl.suppressed) vlSuppressedCount++;
          if (r.vl.undetected) vlUndetectedCount++;
        }

        // Province & Commune distribution of active managed patients
        const pNew = r.permProvNew;
        if (!pNew) {
          unknownProvince++;
        } else if (localSet.size > 0) {
          if (localSet.has(pNew)) inProvince++;
          else outProvince++;
        } else {
          unknownProvince++;
        }

        const pKey = pNew || "__unknown__";
        const pLabel = pNew ? (NEW_PROVINCE_LABELS[pNew] || stripProvPrefix(r.permProvDisplay)) : UNKNOWN;
        let po = provManagedMap.get(pKey);
        if (!po) {
          po = { normKey: pNew, province: pLabel, count: 0, isLocal: Boolean(pNew && localSet.has(pNew)) };
          provManagedMap.set(pKey, po);
        }
        po.count++;

        if (pNew && r.permCommNorm) {
          const ck = pNew + "|" + r.permCommNorm;
          let co = communeManagedMap.get(ck);
          if (!co) {
            co = {
              provinceNew: pNew,
              provinceLabel: pLabel,
              communeNorm: r.permCommNorm,
              communeLabel: r.permCommDisplay,
              count: 0,
            };
            communeManagedMap.set(ck, co);
          }
          co.count++;
        }
      }

      // Quality metrics
      if (r.missingBirthYear) quality.missingBirthYear++;
      if (r.missingPermanentAddress) quality.missingPermanentAddress++;
      if (r.missingCurrentAddress) quality.missingCurrentAddress++;
      if (!r.hasRisk) quality.missingRisk++;
      if (r.appointmentBeforeVisit) quality.appointmentBeforeVisit++;
      if (r.endDateNoReason) quality.endDateNoReason++;
      if (r.duplicateUuid) quality.duplicateUuidRows++;
      if (r.missingVisitOrAppointment) quality.missingVisitOrAppointment++;
      if (r.arvBeforeDiagnosis) quality.arvBeforeDiagnosis++;
      if (r.episodeEndBeforeStart) quality.episodeEndBeforeStart++;

      const idc = r.idCheck;
      if (idc.kind === "EMPTY") quality.missingId++;
      else if (idc.kind === "CMND9") quality.cmnd9++;
      else if (idc.kind === "CCCD12") {
        quality.cccd12++;
        if (idc.flags && idc.flags.length) quality.cccdErrors++;
      } else if (idc.kind === "INVALID") {
        quality.invalidFormat++;
      }
      if (idc.flags && idc.flags.length) {
        for (let fi = 0; fi < idc.flags.length; fi++) {
          const fl = idc.flags[fi];
          quality.idFlags[fl] = (quality.idFlags[fl] || 0) + 1;
        }
      }
    }

    quality.cccdInvalidTotal = quality.cccdErrors + quality.invalidFormat;
    overdue.totalOverdue = overdue.le30 + overdue.d31_90 + overdue.gt90;

    // Sort trend series
    const qKeys = [...new Set([...quarterNew.keys(), ...quarterAll.keys()])].sort();
    const yKeys = [...new Set([...yearNew.keys(), ...yearAll.keys()])].sort();
    const byQuarter = qKeys.map((k) => ({ key: k, label: fmtQuarterVi(k), newCount: quarterNew.get(k) || 0, allCount: quarterAll.get(k) || 0 }));
    const byYear = yKeys.map((k) => ({ label: k, newCount: yearNew.get(k) || 0, allCount: yearAll.get(k) || 0 }));

    // Sort facilities
    const byFacility = [...facilityMap.values()].sort((a, b) => b.total - a.total || cmpVi(a.facility, b.facility));

    // Sort risks (non-zero, descending, keeping Unknown at end)
    const riskList = [...riskCounts.entries()]
      .filter(([, c]) => c > 0)
      .sort((a, b) => {
        if (a[0] === UNKNOWN) return 1;
        if (b[0] === UNKNOWN) return -1;
        return b[1] - a[1] || cmpVi(a[0], b[0]);
      })
      .map(([label, count]) => ({ label, count, pct: total ? count / total : 0 }));

    // Cohort retention 6, 12, 24 months
    const ret6 = evalRetentionForMonths(filtered, cutoff, 6);
    const ret12 = evalRetentionForMonths(filtered, cutoff, 12);
    const ret24 = evalRetentionForMonths(filtered, cutoff, 24);
    const cohortYears = [
      ...new Set([...ret6.byCohort.keys(), ...ret12.byCohort.keys(), ...ret24.byCohort.keys()]),
    ].sort();
    const byCohort = cohortYears.map((cohort) => ({
      cohort,
      m6: ret6.byCohort.get(cohort) || { eligible: 0, retained: 0, discontinued: 0, unknown: 0, rate: null },
      m12: ret12.byCohort.get(cohort) || { eligible: 0, retained: 0, discontinued: 0, unknown: 0, rate: null },
      m24: ret24.byCohort.get(cohort) || { eligible: 0, retained: 0, discontinued: 0, unknown: 0, rate: null },
    }));

    // VL by year sorted ascending, "Không rõ năm" at end
    const vlByYear = [...vlByYearMap.values()]
      .sort((a, b) => {
        if (a.year === "Không rõ năm") return 1;
        if (b.year === "Không rõ năm") return -1;
        return a.year.localeCompare(b.year);
      })
      .map((v) => ({ ...v, supPct: v.interpretable ? v.suppressed / v.interpretable : null }));

    // Provinces & Communes sorted descending
    const byProvince = [...provManagedMap.values()].sort((a, b) => {
      if (!a.normKey) return 1;
      if (!b.normKey) return -1;
      return b.count - a.count || cmpVi(a.province, b.province);
    });
    const byCommune = [...communeManagedMap.values()].sort((a, b) => b.count - a.count || cmpVi(a.communeLabel, b.communeLabel));

    const localProvLabel =
      localSet.size === 1
        ? NEW_PROVINCE_LABELS[[...localSet][0]] || [...localSet][0]
        : localSet.size > 1
          ? [...localSet].map((k) => NEW_PROVINCE_LABELS[k] || k).join(", ")
          : UNKNOWN;

    const kpi = {
      total,
      uniqueUuids: uuidSet.size,
      active: status6[STATUS_ACTIVE],
      transferredIn: status6[STATUS_TRANS_IN],
      transferredInAll,
      managed,
      transferredOut: status6[STATUS_TRANS_OUT],
      lost: status6[STATUS_LOST],
      lostByReason,
      lostByOverdue,
      missingVisit: status6[STATUS_MISSING_VISIT],
      deaths: status6[STATUS_DEAD],
      noEpisode: status6[STATUS_NO_EP],
      arvUnknown: status6[STATUS_ARV_UNKNOWN],
      stopped: status6[STATUS_STOPPED],
      newInPeriod,
      newPeriodLabel,
      vl12mCount,
      vl12mPct: managed ? vl12mCount / managed : null,
      vlAnyManagedCount,
      vlUndatedManagedCount,
      vlSuppressedCount,
      vlInterpretableCount,
      vlSuppressedPct: vlInterpretableCount ? vlSuppressedCount / vlInterpretableCount : null,
      vlUndetectedCount,
      vl12mSuppressedCount,
      vl12mInterpretableCount,
    };

    const report = {
      cutoffDate: cutoff,
      kpi,
      status6,
      byFacility,
      trend: { byQuarter, byYear },
      pyramid: {
        bands: AGE_BANDS,
        male: pyrMale,
        female: pyrFemale,
        unknownAge: pyrUnknownAge,
        unknownSex: pyrUnknownSex,
        totalManaged: managed,
      },
      risk: riskList,
      retention: {
        overall: { m6: ret6.overall, m12: ret12.overall, m24: ret24.overall },
        byCohort,
      },
      overdue,
      vlByYear,
      tb: {
        withEpisode,
        managed,
        screened: tbScreened,
        treated: tbTreated,
        screenedPct: withEpisode ? tbScreened / withEpisode : null,
        treatedPct: withEpisode ? tbTreated / withEpisode : null,
      },
      ltbi: {
        hasData: ltbiScreened > 0 || ltbiTreated > 0 || ltbiCompleted > 0,
        eligible: Math.max(0, managed - tbTreated),
        screened: ltbiScreened,
        treated: ltbiTreated,
        completed: ltbiCompleted,
      },
      jurisdiction: {
        localProvinceLabel: localProvLabel,
        inProvince,
        outProvince,
        unknownProvince,
        byProvince,
        byCommune,
      },
      quality,
      insights: [],
    };
    report.insights = buildInsights(report);
    return report;
  }

  function formatTransferNotePart(dedupSummary) {
    const transferCount = Number(dedupSummary?.transferMergedCount || 0);
    if (transferCount <= 0) return "";
    const byKey = dedupSummary?.transferMergedByKey || {};
    const keyParts = [
      ["CCCD", byKey.cccd],
      ["CMND", byKey.cmnd],
      ["BHYT", byKey.bhyt],
      ["HT+NS+Giới+XNKĐ", byKey.demoDx],
    ]
      .filter(([, v]) => Number(v || 0) > 0)
      .map(([label, v]) => `${label} ${fmtInt(Number(v))}`);
    return `Nối ${fmtInt(transferCount)} ca chuyển OPC` + (keyParts.length ? ` (${keyParts.join(" · ")})` : "");
  }

  function buildPptSourceLine({ sources = [], dedupSummary = null } = {}) {
    const names = (Array.isArray(sources) ? sources : sources ? [sources] : []).map(baseFileName).filter(Boolean);
    const mergedCount = Number(dedupSummary?.mergedPatientsCount || 0);
    const suspectedCount = Number(dedupSummary?.suspectedDuplicates || 0);
    const transferPart = formatTransferNotePart(dedupSummary);
    const filePart = names.length ? `File nguồn (${names.length}): ${names.join("; ")}` : "Nguồn: HMED đã nạp";
    const dedupPart = `Gộp trùng giữa các file: ${fmtInt(mergedCount)} BN` +
      (transferPart ? ` · ${transferPart}` : "") +
      (suspectedCount > 0 ? ` · Nghi trùng: ${fmtInt(suspectedCount)}` : "");
    return `${filePart} · ${dedupPart}`;
  }

  function buildExcelSheetsData(report, { filterSummary = [], sources = [], dedupSummary = null } = {}) {
    const { kpi, status6, byFacility, trend, pyramid, risk, retention, overdue, vlByYear, tb, ltbi, jurisdiction, quality, insights } = report;
    const sourceNames = (Array.isArray(sources) ? sources : sources ? [sources] : []).map(baseFileName).filter(Boolean);
    const mergedCount = Number(dedupSummary?.mergedPatientsCount || 0);
    const suspectedCount = Number(dedupSummary?.suspectedDuplicates || 0);
    const transferPart = formatTransferNotePart(dedupSummary);
    const dedupNote = `Đã gộp ${fmtInt(mergedCount)} bệnh nhân trùng giữa các file` +
      (transferPart ? ` · ${transferPart}` : "") +
      (suspectedCount > 0 ? ` · ${fmtInt(suspectedCount)} nghi trùng` : "");

    const sOverview = [
      ["BÁO CÁO TỔNG HỢP PHÂN TÍCH ĐIỀU TRỊ HMED (KHÔNG ĐỊNH DANH)"],
      ["Phiên bản", `HEAD v${ns.version} (${ns.variant})`],
      ["Ngày chốt số liệu", excelDateCell(report.cutoffDate) || fmtIsoVi(report.cutoffDate)],
      ["Các file nguồn HMED", sourceNames.length ? sourceNames.join("; ") : "HMED đã nạp"],
      ["Khử trùng giữa các file", dedupNote],
      ["Thời điểm xuất", excelDateCell(new Date(), true)],
      [],
      ["BỘ LỌC ĐANG ÁP DỤNG"],
      ...(filterSummary.length ? filterSummary : [["Phạm vi", "Toàn bộ dữ liệu HMED"]]),
      [],
      ["CHỈ SỐ KPI TỔNG HỢP"],
      ["Chỉ số", "Giá trị", "Ghi chú / Mẫu số"],
      ["Tổng BN", kpi.total, kpi.uniqueUuids && kpi.uniqueUuids !== kpi.total ? `UUID duy nhất: ${kpi.uniqueUuids}` : ""],
      ["Đang điều trị (tại chỗ)", kpi.active, `Tổng đang quản lý (+ chuyển đến): ${kpi.managed}`],
      ["Chuyển đến (đang điều trị)", kpi.transferredIn, `Tổng hồ sơ loại chuyển tuyến/đến: ${kpi.transferredInAll}`],
      ["Chuyển đi", kpi.transferredOut, fmtPct(kpi.transferredOut, kpi.total)],
      ["Bỏ trị / Mất dấu", kpi.lost, `Lý do KT: ${kpi.lostByReason} | Quá hẹn >90 ngày: ${kpi.lostByOverdue}`],
      ["Thiếu ngày khám", kpi.missingVisit, `${fmtPct(kpi.missingVisit, kpi.total)} (không tính đang điều trị, không tính mất dấu)`],
      ["Tử vong", kpi.deaths, fmtPct(kpi.deaths, kpi.total)],
      ["Chưa có đợt điều trị", kpi.noEpisode, fmtPct(kpi.noEpisode, kpi.total)],
      [STATUS_ARV_UNKNOWN, kpi.arvUnknown, fmtPct(kpi.arvUnknown, kpi.total)],
      [STATUS_STOPPED, kpi.stopped, fmtPct(kpi.stopped, kpi.total)],
      ["Mới điều trị trong kỳ", kpi.newInPeriod, kpi.newPeriodLabel],
      ["% có XN TLVR trong 12 tháng", kpi.vl12mPct == null ? "" : Number((kpi.vl12mPct * 100).toFixed(1)), `${kpi.vl12mCount}/${kpi.managed} BN đang quản lý`],
      ["% ức chế TLVR (<1.000)", kpi.vlSuppressedPct == null ? "" : Number((kpi.vlSuppressedPct * 100).toFixed(1)), `${kpi.vlSuppressedCount}/${kpi.vlInterpretableCount} có kết quả đọc được`],
      [],
      ["NHẬN ĐỊNH TỰ ĐỘNG (DỮ KIỆN + CÂU HỎI RÀ SOÁT)"],
      ["Chủ đề", "Dữ kiện", "Câu hỏi rà soát"],
      ...insights.map((it) => [it.title, it.fact, it.question]),
    ];

    const sStatusFac = [
      ["CƠ CẤU 7 TRẠNG THÁI ĐIỀU TRỊ (LOẠI TRỪ LẪN NHAU)"],
      ["Trạng thái", "Số BN", "Tỷ lệ (%)"],
      ...STATUS6_ORDER.map((st) => [st, status6[st], kpi.total ? Number(((status6[st] / kpi.total) * 100).toFixed(1)) : 0]),
      ["Tổng cộng", kpi.total, 100],
      [],
      ["TRẠNG THÁI ĐIỀU TRỊ THEO CƠ SỞ (OPC)"],
      ["Cơ sở điều trị", ...STATUS6_ORDER, "Tổng BN"],
      ...byFacility.map((f) => [f.facility, ...STATUS6_ORDER.map((st) => f.statuses[st]), f.total]),
    ];

    const sTrend = [
      ["XU HƯỚNG BỆNH NHÂN BẮT ĐẦU ARV THEO NĂM"],
      ["Năm", "BN mới bắt đầu ARV", "Tất cả loại BN bắt đầu ARV"],
      ...trend.byYear.map((x) => [x.label, x.newCount, x.allCount]),
      [],
      ["XU HƯỚNG BỆNH NHÂN BẮT ĐẦU ARV THEO QUÝ"],
      ["Quý", "BN mới bắt đầu ARV", "Tất cả loại BN bắt đầu ARV"],
      ...trend.byQuarter.map((x) => [x.label, x.newCount, x.allCount]),
    ];

    const sDemo = [
      ["THÁP TUỔI – GIỚI BỆNH NHÂN ĐANG QUẢN LÝ (ĐANG ĐT + CHUYỂN ĐẾN)"],
      ["Nhóm tuổi", "Nam", "Nữ", "Tổng"],
      ...pyramid.bands.map((b, i) => [b, pyramid.male[i], pyramid.female[i], pyramid.male[i] + pyramid.female[i]]),
      ["Thiếu tuổi / giới", pyramid.unknownAge, pyramid.unknownSex, pyramid.unknownAge + pyramid.unknownSex],
      [],
      ["PHÂN BỐ THEO 16 NHÓM ĐỐI TƯỢNG (1 HỒ SƠ CÓ THỂ THUỘC NHIỀU NHÓM)"],
      ["Nhóm đối tượng", "Số lượt hồ sơ", "Tỷ lệ trên Tổng BN (%)"],
      ...risk.map((x) => [x.label, x.count, Number((x.pct * 100).toFixed(1))]),
    ];

    const sRetOver = [
      ["GIỮ CHÂN ĐIỀU TRỊ 6 / 12 / 24 THÁNG THEO COHORT BẮT ĐẦU ARV (BỆNH NHÂN MỚI)"],
      ["Định nghĩa: Đủ thời gian quan sát tính đến ngày chốt; Tỷ lệ = Giữ chân / (Giữ chân + Dừng); hồ sơ thiếu bằng chứng tái khám xếp Chưa xác định."],
      ["Cohort (Năm)", "Đủ ĐK 6T", "Giữ chân 6T", "Dừng 6T", "Chưa XĐ 6T", "Tỷ lệ 6T (%)", "Đủ ĐK 12T", "Giữ chân 12T", "Dừng 12T", "Chưa XĐ 12T", "Tỷ lệ 12T (%)", "Đủ ĐK 24T", "Giữ chân 24T", "Dừng 24T", "Chưa XĐ 24T", "Tỷ lệ 24T (%)"],
      ...retention.byCohort.map((c) => [
        c.cohort,
        c.m6.eligible, c.m6.retained, c.m6.discontinued, c.m6.unknown, c.m6.rate == null ? "" : Number((c.m6.rate * 100).toFixed(1)),
        c.m12.eligible, c.m12.retained, c.m12.discontinued, c.m12.unknown, c.m12.rate == null ? "" : Number((c.m12.rate * 100).toFixed(1)),
        c.m24.eligible, c.m24.retained, c.m24.discontinued, c.m24.unknown, c.m24.rate == null ? "" : Number((c.m24.rate * 100).toFixed(1)),
      ]),
      [
        "Tổng cộng",
        retention.overall.m6.eligible, retention.overall.m6.retained, retention.overall.m6.discontinued, retention.overall.m6.unknown, retention.overall.m6.rate == null ? "" : Number((retention.overall.m6.rate * 100).toFixed(1)),
        retention.overall.m12.eligible, retention.overall.m12.retained, retention.overall.m12.discontinued, retention.overall.m12.unknown, retention.overall.m12.rate == null ? "" : Number((retention.overall.m12.rate * 100).toFixed(1)),
        retention.overall.m24.eligible, retention.overall.m24.retained, retention.overall.m24.discontinued, retention.overall.m24.unknown, retention.overall.m24.rate == null ? "" : Number((retention.overall.m24.rate * 100).toFixed(1)),
      ],
      [],
      ["QUÁ HẠN TÁI KHÁM THEO KHOẢNG NGÀY (ĐẾN NGÀY CHỐT)"],
      ["Nhóm quá hạn", "Số BN"],
      ["Quá hạn ≤ 30 ngày", overdue.le30],
      ["Quá hạn 31 – 90 ngày", overdue.d31_90],
      ["Quá hạn > 90 ngày", overdue.gt90],
      ["Tổng quá hạn", overdue.totalOverdue],
      ["Đúng hẹn / chưa đến hạn", overdue.onTime],
      ["Thiếu ngày hẹn", overdue.noAppt],
    ];

    const sVlTb = [
      ["XÉT NGHIỆM TẢI LƯỢNG VI RÚT (TLVR) THEO NĂM"],
      ["Năm", "Có XN TLVR", "Đọc được kết quả", "Ức chế (<1.000)", "Không phát hiện", "Tỷ lệ ức chế (%)"],
      ...vlByYear.map((v) => [v.year, v.tested, v.interpretable, v.suppressed, v.undetected, v.supPct == null ? "" : Number((v.supPct * 100).toFixed(1))]),
      [],
      ["SÀNG LỌC VÀ ĐIỀU TRỊ LAO"],
      ["Chỉ số", "Số BN", "Tỷ lệ trên BN có đợt ĐT (%)"],
      ["BN có đợt điều trị", tb.withEpisode, 100],
      ["Được sàng lọc lao", tb.screened, tb.screenedPct == null ? "" : Number((tb.screenedPct * 100).toFixed(1))],
      ["Điều trị lao", tb.treated, tb.treatedPct == null ? "" : Number((tb.treatedPct * 100).toFixed(1))],
      ...(ltbi.hasData
        ? [
            [],
            ["ĐIỀU TRỊ LAO TIỀM ẨN (TPT)"],
            ["Chỉ số", "Số BN"],
            ["BN đang quản lý chưa mắc lao", ltbi.eligible],
            ["Được điều trị lao tiềm ẩn", ltbi.treated],
            ["Hoàn thành lao tiềm ẩn", ltbi.completed],
          ]
        : []),
    ];

    const sGeo = [
      ["PHÂN BỐ BN ĐANG QUẢN LÝ THEO ĐỊA BÀN THƯỜNG TRÚ"],
      ["Tỉnh tham chiếu (cơ sở)", jurisdiction.localProvinceLabel],
      ["Trong tỉnh", jurisdiction.inProvince, fmtPct(jurisdiction.inProvince, kpi.managed)],
      ["Ngoại tỉnh", jurisdiction.outProvince, fmtPct(jurisdiction.outProvince, kpi.managed)],
      ["Không rõ tỉnh", jurisdiction.unknownProvince, fmtPct(jurisdiction.unknownProvince, kpi.managed)],
      [],
      ["PHÂN BỐ BN ĐANG QUẢN LÝ THEO TỈNH THƯỜNG TRÚ"],
      ["Tỉnh/TP (sau quy đổi)", "Phân loại", "Số BN đang quản lý", "Tỷ lệ (%)"],
      ...jurisdiction.byProvince.map((p) => [
        p.province,
        !p.normKey ? UNKNOWN : p.isLocal ? "Trong tỉnh" : "Ngoại tỉnh",
        p.count,
        kpi.managed ? Number(((p.count / kpi.managed) * 100).toFixed(1)) : 0,
      ]),
      [],
      ["PHÂN BỐ BN ĐANG QUẢN LÝ THEO XÃ/PHƯỜNG THƯỜNG TRÚ"],
      ["Tỉnh/TP", "Xã/Phường", "Số BN đang quản lý"],
      ...jurisdiction.byCommune.map((c) => [c.provinceLabel, c.communeLabel, c.count]),
    ];

    const sQuality = [
      ["CHẤT LƯỢNG DỮ LIỆU HMED (TỔNG HỢP, KHÔNG ĐỊNH DANH)"],
      ["Tiêu chí kiểm tra", "Số hồ sơ", "Tỷ lệ (%)", "Ghi chú"],
      ["Thiếu năm sinh", quality.missingBirthYear, quality.total ? Number(((quality.missingBirthYear / quality.total) * 100).toFixed(1)) : 0, ""],
      ["Thiếu địa chỉ thường trú (Tỉnh hoặc Xã)", quality.missingPermanentAddress, quality.total ? Number(((quality.missingPermanentAddress / quality.total) * 100).toFixed(1)) : 0, ""],
      ["Thiếu địa chỉ tạm trú (Tỉnh hoặc Xã)", quality.missingCurrentAddress, quality.total ? Number(((quality.missingCurrentAddress / quality.total) * 100).toFixed(1)) : 0, ""],
      ["Thiếu nhóm đối tượng", quality.missingRisk, quality.total ? Number(((quality.missingRisk / quality.total) * 100).toFixed(1)) : 0, ""],
      ["Ngày hẹn tái khám < Ngày khám gần nhất", quality.appointmentBeforeVisit, quality.total ? Number(((quality.appointmentBeforeVisit / quality.total) * 100).toFixed(1)) : 0, ""],
      ["Có ngày kết thúc nhưng không có lý do", quality.endDateNoReason, quality.total ? Number(((quality.endDateNoReason / quality.total) * 100).toFixed(1)) : 0, ""],
      ["CMND 9 số cần đổi sang CCCD 12 số", quality.cmnd9, quality.total ? Number(((quality.cmnd9 / quality.total) * 100).toFixed(1)) : 0, "HEADLink.validateIdOpc"],
      ["CCCD 12 số sai cấu trúc / sai định dạng giấy tờ", quality.cccdInvalidTotal, quality.total ? Number(((quality.cccdInvalidTotal / quality.total) * 100).toFixed(1)) : 0, `CCCD lỗi: ${quality.cccdErrors} | Sai định dạng: ${quality.invalidFormat}`],
      ["Dòng có UUID lặp trong sheet bệnh nhân", quality.duplicateUuidRows, quality.total ? Number(((quality.duplicateUuidRows / quality.total) * 100).toFixed(1)) : 0, ""],
      ["Có đợt ĐT nhưng thiếu ngày khám hoặc ngày hẹn", quality.missingVisitOrAppointment, quality.total ? Number(((quality.missingVisitOrAppointment / quality.total) * 100).toFixed(1)) : 0, ""],
      ["Ngày bắt đầu ARV < Ngày XNKĐ HIV", quality.arvBeforeDiagnosis, quality.total ? Number(((quality.arvBeforeDiagnosis / quality.total) * 100).toFixed(1)) : 0, ""],
      ["Ngày kết thúc < Ngày bắt đầu đợt", quality.episodeEndBeforeStart, quality.total ? Number(((quality.episodeEndBeforeStart / quality.total) * 100).toFixed(1)) : 0, ""],
      ["Thiếu CMND/CCCD", quality.missingId, quality.total ? Number(((quality.missingId / quality.total) * 100).toFixed(1)) : 0, ""],
    ];

    return [
      { name: "Tong_quan", aoa: sOverview, chartKeys: [] },
      { name: "Trang_thai_Co_so", aoa: sStatusFac, chartKeys: ["status", "facility"] },
      { name: "Xu_huong_ARV", aoa: sTrend, chartKeys: ["trend"] },
      { name: "Tuoi_Gioi_Doi_tuong", aoa: sDemo, chartKeys: ["pyramid", "risk"] },
      { name: "Giu_chan_Qua_han", aoa: sRetOver, chartKeys: ["retention", "overdue"] },
      { name: "TLVR_Lao", aoa: sVlTb, chartKeys: ["vl", "tb", "ltbi"] },
      { name: "Dia_ban_Tinh_Xa", aoa: sGeo, chartKeys: ["province", "map"] },
      { name: "Chat_luong_DL", aoa: sQuality, chartKeys: [] },
    ];
  }

  ns.STATUS6_ORDER = STATUS6_ORDER;
  ns.parseHmedFiles = parseHmedFiles;
  ns.prepareRecords = prepareRecords;
  ns.filterRecords = filterRecords;
  ns.computeReport = computeReport;
  ns.buildExcelSheetsData = buildExcelSheetsData;
  ns.buildPptSourceLine = buildPptSourceLine;
  ns.toNewProvinceKey = toNewProvinceKey;

  // Export for Node unit tests
  if (typeof module !== "undefined" && module.exports) {
    module.exports = ns;
    return;
  }

  // =====================================================================
  // BROWSER UI CONTROLLER
  // =====================================================================
  if (typeof document === "undefined") return;
  const rootEl = document.getElementById("hmedRoot");
  if (!rootEl) return;

  const $ = (id) => document.getElementById(id);
  const SVG_NS = "http://www.w3.org/2000/svg";

  // ---------- Lazy payload decompressors (XLSX, Chart.js, PptxGenJS, pl_geo) ----------
  const payloadCache = {};
  function loadPayload(name, mode = "text") {
    const cacheKey = name + ":" + mode;
    if (payloadCache[cacheKey]) return payloadCache[cacheKey];
    payloadCache[cacheKey] = (async () => {
      const el = document.getElementById("pl_" + name);
      if (!el) throw new Error("Thiếu gói nhúng pl_" + name);
      if (typeof DecompressionStream === "undefined") {
        throw new Error("Trình duyệt không hỗ trợ DecompressionStream.");
      }
      const raw = atob(el.textContent.trim());
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const buf = await new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).arrayBuffer();
      return mode === "bin" ? new Uint8Array(buf) : new TextDecoder().decode(buf);
    })();
    return payloadCache[cacheKey];
  }

  const vendorLocks = {};
  function ensureVendor(name, checkFn, afterLoad) {
    if (checkFn()) return Promise.resolve();
    if (vendorLocks[name]) return vendorLocks[name];
    vendorLocks[name] = (async () => {
      if (checkFn()) return;
      const code = await loadPayload(name, "text");
      if (!checkFn()) {
        const sc = document.createElement("script");
        sc.textContent = code;
        document.head.appendChild(sc);
        sc.remove();
      }
      if (afterLoad) afterLoad();
    })();
    return vendorLocks[name];
  }

  const ensureXlsx = () =>
    window.HEADBridge?.ensureLib
      ? window.HEADBridge.ensureLib("xlsx")
      : ensureVendor("xlsx", () => typeof window.XLSX === "object" && !!window.XLSX?.utils);
  const ensureChart = async () => {
    if (window.HEADBridge?.ensureLib) {
      await window.HEADBridge.ensureLib("chart");
    } else {
      await ensureVendor("chart", () => typeof window.Chart === "function");
    }
    if (window.Chart && window.ChartDataLabels) {
      try {
        window.Chart.register(window.ChartDataLabels);
      } catch {
        // already registered
      }
    }
  };
  const ensurePptx = () =>
    window.HEADBridge?.ensureLib
      ? window.HEADBridge.ensureLib("pptx")
      : ensureVendor("pptx", () => typeof window.PptxGenJS === "function");

  // Decode pl_geo binary (same format as app.js / welcome.js)
  let geoCache = null;
  async function loadGeoData() {
    if (geoCache) return geoCache;
    const bin = await loadPayload("geo", "bin");
    const lf = bin.indexOf(10);
    if (lf < 0) throw new Error("Gói bản đồ pl_geo không hợp lệ.");
    const header = JSON.parse(new TextDecoder().decode(bin.subarray(0, lf)));
    let pos = lf + 1;
    const rd = () => {
      let c = 0;
      let mult = 1;
      let d = 0;
      do {
        d = bin[pos++];
        c += (d & 127) * mult;
        mult *= 128;
      } while (d & 128);
      return c % 2 ? -(c + 1) / 2 : c / 2;
    };
    const q = header.q;
    const byNormName = new Map();
    const byCode = new Map();
    const provinces = header.p.map(([code, name, comms]) => {
      const commList = comms.map(([cCode, cName, cShort, polys]) => {
        const rings = [];
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const poly of polys) {
          for (const count of poly) {
            const pts = new Float64Array(count * 2);
            let fx = 0;
            let fz = 0;
            for (let i = 0; i < count; i++) {
              fx += rd();
              fz += rd();
              const lon = fx / q;
              const lat = fz / q;
              pts[2 * i] = lon;
              pts[2 * i + 1] = lat;
              if (lon < minX) minX = lon;
              if (lon > maxX) maxX = lon;
              if (lat < minY) minY = lat;
              if (lat > maxY) maxY = lat;
            }
            rings.push(pts);
          }
        }
        return { code: String(cCode), name: cName, short: cShort, rings, bbox: [minX, minY, maxX, maxY] };
      });
      const prov = { code: String(code).padStart(2, "0"), name, communes: commList };
      byCode.set(prov.code, prov);
      byNormName.set(toNewProvinceKey(name), prov);
      return prov;
    });
    geoCache = { provinces, byCode, byNormName };
    return geoCache;
  }

  // ---------- File saving via HEADBridge.saveFile or Blob ----------
  async function saveBinaryFile(bytesOrBlob, fileName, mime) {
    const blob = bytesOrBlob instanceof Blob ? bytesOrBlob : new Blob([bytesOrBlob], { type: mime });
    const bridge = window.HEADBridge;
    if (bridge && typeof bridge.saveFile === "function") {
      try {
        const res = await bridge.saveFile(fileName, blob);
        return res !== false;
      } catch {
        // fallback to Blob download
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  }

  // ---------- MultiSelect Control (matching HEAD's .ms UI) ----------
  const openMenus = new Set();
  document.addEventListener("click", (ev) => {
    for (const ms of openMenus) {
      if (!ms.el.contains(ev.target)) {
        ms.el.classList.remove("open");
        openMenus.delete(ms);
      }
    }
  });

  function createMultiSelect(hostEl, label, onChange) {
    hostEl.innerHTML =
      `<button type="button" class="msBtn"><span class="t">Tất cả</span><span class="c">▼</span></button>` +
      `<div class="msMenu"><input type="search" class="msSearch" placeholder="Tìm nhanh…">` +
      `<label class="all"><input type="checkbox" checked> <span>Chọn tất cả</span></label>` +
      `<div class="msList"></div></div>`;

    const btn = hostEl.querySelector(".msBtn");
    const txt = btn.querySelector(".t");
    const search = hostEl.querySelector(".msSearch");
    const allCb = hostEl.querySelector("label.all input");
    const listEl = hostEl.querySelector(".msList");

    const ctrl = {
      el: hostEl,
      label,
      opts: [],
      sel: new Set(),
      setOptions(options, preserveSelection = true) {
        const prevAll = this.opts.length === 0 || this.sel.size === this.opts.length;
        const prevSel = new Set(this.sel);
        this.opts = options.map((o) =>
          typeof o === "string" ? { v: o, t: o, k: fold(o) } : { v: o.v, t: o.t, s: o.s || "", k: fold(o.t + " " + (o.s || "")) },
        );
        this.sel = new Set();
        for (const o of this.opts) {
          if (!preserveSelection || prevAll || prevSel.has(o.v)) this.sel.add(o.v);
        }
        this.renderList();
        this.syncHeader();
      },
      reset() {
        this.sel = new Set(this.opts.map((o) => o.v));
        search.value = "";
        this.renderList();
        this.syncHeader();
      },
      active() {
        if (!this.opts.length || this.sel.size === this.opts.length) return null;
        return this.sel;
      },
      renderList() {
        const q = fold(search.value);
        const frag = document.createDocumentFragment();
        let shown = 0;
        for (const o of this.opts) {
          if (q && !o.k.includes(q)) continue;
          shown++;
          if (shown > 300) break;
          const lbl = document.createElement("label");
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = this.sel.has(o.v);
          cb.onchange = () => {
            if (cb.checked) this.sel.add(o.v);
            else this.sel.delete(o.v);
            this.syncHeader();
            onChange();
          };
          const sp = document.createElement("span");
          sp.textContent = o.t;
          lbl.append(cb, sp);
          if (o.s) {
            const sub = document.createElement("span");
            sub.className = "sub";
            sub.textContent = " (" + o.s + ")";
            lbl.append(sub);
          }
          frag.append(lbl);
        }
        listEl.replaceChildren(frag);
      },
      syncHeader() {
        const n = this.sel.size;
        const tot = this.opts.length;
        allCb.checked = tot > 0 && n === tot;
        allCb.indeterminate = n > 0 && n < tot;
        hostEl.classList.toggle("part", n < tot);
        if (!tot || n === tot) txt.textContent = "Tất cả (" + tot + ")";
        else if (n === 0) txt.textContent = "Chưa chọn mục nào";
        else if (n === 1) {
          const only = this.opts.find((o) => this.sel.has(o.v));
          txt.textContent = only ? only.t : "1 mục";
        } else {
          txt.textContent = `Đã chọn ${n}/${tot}`;
        }
      },
    };

    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const willOpen = !hostEl.classList.contains("open");
      for (const other of openMenus) {
        other.el.classList.remove("open");
        openMenus.delete(other);
      }
      if (willOpen) {
        hostEl.classList.add("open");
        openMenus.add(ctrl);
        search.focus();
      }
    });
    allCb.addEventListener("change", () => {
      if (allCb.checked) ctrl.sel = new Set(ctrl.opts.map((o) => o.v));
      else ctrl.sel = new Set();
      ctrl.renderList();
      ctrl.syncHeader();
      onChange();
    });
    search.addEventListener("input", () => ctrl.renderList());
    return ctrl;
  }

  // ---------- UI State ----------
  let rawPatients = [];
  let rawMeta = { facilities: [], provinces: [], maxVisitDate: "", files: [] };
  let preparedData = null;
  let lastReport = null;
  let currentCutoff = "";
  let trendMode = "quarter"; // "quarter" | "year"
  let selectedMapProv = "";
  let isActive = false;
  let dirty = true;
  let filterTimer = 0;
  let lastSourceSig = "";
  let dataRevision = 0;
  let exportTail = Promise.resolve();
  let exportActive = 0;

  const charts = {};
  const filtersUi = {};

  function setMessage(html, isEmpty = false) {
    const el = isEmpty ? $("hmedEmptyMsg") : $("hmedMsg");
    if (el) el.innerHTML = html || "";
  }

  // ---------- Extract HMED data from window.HEADData ----------
  function readFromHeadData() {
    const hd = (window.HEADBridge && typeof window.HEADBridge.getData === "function" ? window.HEADBridge.getData() : null) || window.HEADData;
    if (!hd || !hd.hmed) return null;
    let patients = [];
    let meta = {};
    let files = [];
    if (Array.isArray(hd.hmed)) {
      patients = hd.hmed;
      meta = hd.hmedMeta || {};
      files = hd.hmedFiles || (hd.sources && hd.sources.hmed) || meta.files || [];
    } else if (Array.isArray(hd.hmed.patients)) {
      patients = hd.hmed.patients;
      meta = hd.hmed.meta || hd.hmedMeta || {};
      files = hd.hmed.files || hd.hmed.sources || (hd.sources && hd.sources.hmed) || meta.files || [];
    }
    if (!patients.length) return null;
    const cutoff = hd.cutoff || hd.cutoffDate || hd.hmed.cutoff || hd.hmed.cutoffDate || meta.maxVisitDate || patients.maxVisitDate || "";
    const fileEntries = Array.isArray(meta.fileEntries)
      ? meta.fileEntries
      : (window.HEADLinkUI?.getHmedFiles?.() || []);
    const fileNames = fileEntries.length
      ? fileEntries.map((f) => f.name)
      : (Array.isArray(files) ? files : files ? [files] : []);
    return {
      patients,
      meta: {
        ...meta,
        facilities: meta.facilities || [],
        provinces: meta.provinces || [],
        maxVisitDate: meta.maxVisitDate || patients.maxVisitDate || "",
        files: fileNames,
        fileEntries,
        mergedPatientsCount: Number(meta.mergedPatientsCount || 0),
        transferMergedCount: Number(meta.transferMergedCount || 0),
        transferMergedByKey: meta.transferMergedByKey || { cccd: 0, cmnd: 0, bhyt: 0, demoDx: 0 },
        suspectedDuplicates: Number(meta.suspectedDuplicates || 0),
        suspectedByReason: meta.suspectedByReason || {},
        lastNotice: meta.lastNotice || window.HEADLinkUI?.getLastHmedNotice?.() || null,
      },
      cutoff,
    };
  }

  function formatMultiSummary(meta, totalPatients) {
    const entries = Array.isArray(meta?.fileEntries) ? meta.fileEntries : [];
    const fileCount = entries.length || (meta?.files || []).length || (totalPatients ? 1 : 0);
    if (typeof window !== "undefined" && typeof window.HEADLink?.formatHmedSummary === "function") {
      return window.HEADLink.formatHmedSummary(meta, totalPatients, fileCount);
    }
    const mergedCount = Number(meta?.mergedPatientsCount || 0);
    const suspectedCount = Number(meta?.suspectedDuplicates || 0);
    return `Đã nạp ${fmtInt(fileCount)} file · ${fmtInt(totalPatients)} bệnh nhân · gộp ${fmtInt(mergedCount)} bệnh nhân trùng giữa các file · ${fmtInt(suspectedCount)} nghi trùng`;
  }

  function renderNoticeInto(host, notice) {
    if (!host) return;
    const skipped = notice?.skipped || [];
    const rejected = notice?.rejected || [];
    if (!skipped.length && !rejected.length) {
      host.innerHTML = "";
      host.hidden = true;
      return;
    }
    const parts = [];
    if (skipped.length) {
      parts.push(`<p>Đã bỏ qua ${fmtInt(skipped.length)} file trùng: ${esc(skipped.map((s) => s.name).join(", "))}.</p>`);
    }
    for (const r of rejected) {
      parts.push(`<p class="hmed-notice-err">Từ chối ${esc(r.name)}: ${esc(r.reason)}</p>`);
    }
    host.innerHTML = parts.join("");
    host.hidden = false;
  }

  function renderFilesPanel() {
    const panel = $("hmedFilesPanel");
    const notice = rawMeta?.lastNotice || window.HEADLinkUI?.getLastHmedNotice?.() || null;
    if (!rawPatients.length) {
      if (panel) panel.hidden = true;
      renderNoticeInto($("hmedEmptyNotices"), notice);
      return;
    }
    renderNoticeInto($("hmedEmptyNotices"), null);
    const entries = Array.isArray(rawMeta?.fileEntries) && rawMeta.fileEntries.length
      ? rawMeta.fileEntries
      : (window.HEADLinkUI?.getHmedFiles?.() || []);
    if (panel) panel.hidden = entries.length === 0;
    const summaryEl = $("hmedFilesSummary");
    if (summaryEl) summaryEl.textContent = formatMultiSummary(rawMeta, rawPatients.length);
    const warnEl = $("hmedDateWarn");
    if (warnEl) {
      if (rawMeta?.dateSpreadWarning) {
        warnEl.textContent = `Cảnh báo: ngày khám mới nhất giữa các file lệch ${fmtInt(rawMeta.maxDateSpreadDays)} ngày (${fmtIsoVi(rawMeta.minMaxVisitDate)} – ${fmtIsoVi(rawMeta.maxVisitDate)}), có thể có file xuất cũ.`;
        warnEl.hidden = false;
      } else {
        warnEl.textContent = "";
        warnEl.hidden = true;
      }
    }
    renderNoticeInto($("hmedFileNotices"), notice);
    const listHost = $("hmedFilesList");
    if (listHost) {
      if (!entries.length) {
        listHost.innerHTML = "";
      } else {
        const rowsHtml = entries.map((entry) => {
          const provs = entry.provinces?.length ? entry.provinces.join(", ") : "";
          const facs = entry.facilities?.length
            ? (entry.facilities.length <= 2 ? entry.facilities.join("; ") : `${entry.facilities.slice(0, 2).join("; ")} (+${entry.facilities.length - 2})`)
            : "";
          const orgText = [provs, facs].filter(Boolean).join(" · ") || "Không rõ";
          return `<tr>` +
            `<td class="hmed-file-name">${esc(entry.name)}</td>` +
            `<td class="hmed-num">${fmtInt(entry.patientCount)}</td>` +
            `<td>${esc(orgText)}</td>` +
            `<td class="hmed-num">${fmtIsoVi(entry.maxVisitDate)}</td>` +
            `<td class="hmed-file-act"><button type="button" class="btn ghost sm hmed-file-remove" data-remove-hmed-file="${esc(entry.id)}" aria-label="Gỡ tệp ${esc(entry.name)}">Gỡ</button></td>` +
            `</tr>`;
        }).join("");
        listHost.innerHTML = `<table class="hmed-files-table"><thead><tr><th>Tên file</th><th>Số BN</th><th>Tỉnh / Cơ sở</th><th>Ngày khám mới nhất</th><th></th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
      }
    }
  }

  function ingestData(patients, meta, cutoff) {
    const hl = window.HEADLink;
    if (!hl) {
      setMessage('<span class="bad">Thiếu lõi xử lý HEADLink (src/modules/linkage/engine.js).</span>', !patients.length);
      return;
    }
    const normCutoff = resolveCutoffDate(patients, cutoff, hl);
    const entrySig = (meta.fileEntries || []).map((e) => `${e.id}:${e.name}:${e.patientCount}`).join("|");
    const sig = `${patients.length}|${normCutoff}|${entrySig || (meta.files || []).join(",")}|${meta.mergedPatientsCount || 0}|${meta.transferMergedCount || 0}|${meta.suspectedDuplicates || 0}|${patients[0]?.uuid || ""}|${patients[patients.length - 1]?.uuid || ""}`;
    const dataChanged = patients !== rawPatients || normCutoff !== currentCutoff || sig !== lastSourceSig;
    if (dataChanged) dataRevision++;

    rawPatients = patients;
    rawMeta = meta || {};
    currentCutoff = normCutoff;
    lastSourceSig = sig;

    if (!rawPatients.length) {
      preparedData = null;
      lastReport = null;
      renderFilesPanel();
      syncVisibility();
      return;
    }

    if (dataChanged || !preparedData) {
      preparedData = prepareRecords(rawPatients, currentCutoff, { link: hl });
      initFilterControls();
    }
    dirty = true;
    syncCutoffUi();
    renderFilesPanel();
    syncVisibility();
    if (isActive) renderAll();
  }

  function syncCutoffUi() {
    const hasCodexSource = Boolean(
      (window.HEADLinkUI && typeof window.HEADLinkUI.pickHmed === "function") ||
        document.getElementById("lk-cutoff"),
    );
    $("hmedCutoffVal").textContent = fmtIsoVi(currentCutoff);
    $("hmedCutoffHint").hidden = !hasCodexSource;
    const localWrap = $("hmedCutoffLocalWrap");
    const localIn = $("hmedCutoffLocalInput");
    localWrap.hidden = hasCodexSource;
    if (!hasCodexSource && localIn) {
      localIn.value = currentCutoff || "";
    }
    $("hmedSourceInfo").textContent = rawPatients.length
      ? formatMultiSummary(rawMeta, rawPatients.length)
      : "Chưa có nguồn";
  }

  function syncVisibility() {
    const hasData = rawPatients.length > 0;
    $("hmedEmptyState").hidden = hasData;
    $("hmedWorkspace").hidden = !hasData;
  }

  // ---------- Filters ----------
  function initFilterControls() {
    if (!filtersUi.facility) {
      filtersUi.facility = createMultiSelect($("hmed_fFacility"), "Cơ sở", scheduleFilterRender);
      filtersUi.province = createMultiSelect($("hmed_fProvince"), "Tỉnh thường trú", () => {
        cascadeCommunes();
        scheduleFilterRender();
      });
      filtersUi.commune = createMultiSelect($("hmed_fCommune"), "Xã thường trú", scheduleFilterRender);
      filtersUi.sex = createMultiSelect($("hmed_fSex"), "Giới tính", scheduleFilterRender);
      filtersUi.age = createMultiSelect($("hmed_fAge"), "Nhóm tuổi", scheduleFilterRender);
      filtersUi.risk = createMultiSelect($("hmed_fRisk"), "Đối tượng", scheduleFilterRender);
    }

    const items = preparedData?.items || [];
    const facilities = [...new Set(items.map((r) => r.facility))].sort(cmpVi);
    const provinces = [...new Set(items.map((r) => r.permProvDisplay))].sort((a, b) =>
      a === UNKNOWN ? 1 : b === UNKNOWN ? -1 : cmpVi(a, b),
    );
    const sexes = ["Nam", "Nữ", UNKNOWN].filter((s) => items.some((r) => r.sex === s));
    const ages = [...AGE_BANDS, UNKNOWN].filter((a) => items.some((r) => r.ageBand === a));
    const riskSet = new Set();
    for (const r of items) for (const rk of r.risks) riskSet.add(rk);
    const risks = RISK_ALIASES.map(([l]) => l).filter((l) => riskSet.has(l));

    filtersUi.facility.setOptions(facilities, false);
    filtersUi.province.setOptions(provinces, false);
    filtersUi.sex.setOptions(sexes, false);
    filtersUi.age.setOptions(ages, false);
    filtersUi.risk.setOptions(risks, false);
    cascadeCommunes(false);
    $("hmed_fArvFrom").value = "";
    $("hmed_fArvTo").value = "";
    selectedMapProv = "";
  }

  function cascadeCommunes(preserve = true) {
    const items = preparedData?.items || [];
    const activeProvs = filtersUi.province.active();
    const map = new Map();
    for (let i = 0; i < items.length; i++) {
      const r = items[i];
      if (activeProvs && !activeProvs.has(r.permProvDisplay)) continue;
      if (!map.has(r.communeKey)) {
        map.set(r.communeKey, {
          v: r.communeKey,
          t: r.permCommDisplay,
          s: activeProvs && activeProvs.size === 1 ? "" : stripProvPrefix(r.permProvDisplay),
        });
      }
    }
    const opts = [...map.values()].sort((a, b) =>
      a.t === UNKNOWN ? 1 : b.t === UNKNOWN ? -1 : cmpVi(a.t, b.t) || cmpVi(a.s, b.s),
    );
    filtersUi.commune.setOptions(opts, preserve);
  }

  function getActiveFilters() {
    return {
      facilities: filtersUi.facility?.active() || null,
      provinces: filtersUi.province?.active() || null,
      communes: filtersUi.commune?.active() || null,
      sexes: filtersUi.sex?.active() || null,
      ages: filtersUi.age?.active() || null,
      risks: filtersUi.risk?.active() || null,
      arvFrom: $("hmed_fArvFrom")?.value || "",
      arvTo: $("hmed_fArvTo")?.value || "",
    };
  }

  function getFilterSummaryRows() {
    const rows = [];
    const pairs = [
      ["Cơ sở", filtersUi.facility],
      ["Tỉnh thường trú", filtersUi.province],
      ["Xã thường trú", filtersUi.commune],
      ["Giới tính", filtersUi.sex],
      ["Nhóm tuổi", filtersUi.age],
      ["Đối tượng", filtersUi.risk],
    ];
    for (const [label, ctrl] of pairs) {
      if (!ctrl) continue;
      const act = ctrl.active();
      if (!act) continue;
      const names = ctrl.opts.filter((o) => act.has(o.v)).map((o) => o.t);
      const val = names.length <= 3 ? names.join(", ") : `${names.slice(0, 2).join(", ")} (+${names.length - 2})`;
      rows.push([label, val]);
    }
    const from = $("hmed_fArvFrom")?.value || "";
    const to = $("hmed_fArvTo")?.value || "";
    if (from || to) {
      rows.push(["Bắt đầu ARV", `${from ? fmtIsoVi(from) : "…"} – ${to ? fmtIsoVi(to) : "…"}`]);
    }
    return rows;
  }

  function renderFilterChips() {
    const rows = getFilterSummaryRows();
    const host = $("hmedFilterChips");
    if (!host) return;
    if (!rows.length) {
      host.innerHTML = '<span class="chip muted">Đang xem toàn bộ dữ liệu HMED</span>';
      return;
    }
    host.innerHTML = rows
      .map(([k, v]) => `<span class="chip" title="${esc(k + ": " + v)}">${esc(k)}: ${esc(v)}</span>`)
      .join("");
  }

  function scheduleFilterRender() {
    dirty = true;
    renderFilterChips();
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => {
      if (isActive && preparedData) renderAll();
    }, 80);
  }

  // ---------- Chart.js Helpers ----------
  let lightCaptureTarget = null;
  let currentForceLight = false;

  function upsertChart(key, canvasId, config) {
    if (typeof window.Chart !== "function") return null;
    if (lightCaptureTarget) {
      const live = charts[key];
      const w = live?.canvas?.width || 960;
      const h = live?.canvas?.height || 480;
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const cfg = {
        ...config,
        options: { ...(config.options || {}), responsive: false, animation: false, devicePixelRatio: 1 },
      };
      const ch = new window.Chart(cv, cfg);
      const out = document.createElement("canvas");
      out.width = w;
      out.height = h;
      const ctx = out.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(cv, 0, 0);
      const dataUrl = out.toDataURL("image/png");
      const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
      ch.destroy();
      lightCaptureTarget[key] = {
        dataUrl,
        bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
        width: w,
        height: h,
        ratio: h / w,
      };
      return null;
    }
    const canvas = $(canvasId);
    if (!canvas) return null;
    if (charts[key]) {
      charts[key].destroy();
      delete charts[key];
    }
    charts[key] = new window.Chart(canvas, config);
    return charts[key];
  }

  function applyScaleTheme(scales, tc) {
    if (!scales) return scales;
    const out = {};
    for (const [k, ax] of Object.entries(scales)) {
      out[k] = {
        ...ax,
        grid: ax.grid?.display === false ? ax.grid : { color: tc.grid, ...(ax.grid || {}) },
        border: { color: tc.axis, ...(ax.border || {}) },
        ticks: { color: tc.text, ...(ax.ticks || {}) },
      };
    }
    return out;
  }

  function baseChartOptions(extra = {}) {
    const tc = getHmedTheme(currentForceLight);
    const exPlugins = extra.plugins || {};
    const mergedPlugins = {
      legend: {
        position: "bottom",
        labels: { boxWidth: 12, boxHeight: 12, padding: 10, color: tc.text, font: { family: FONT_FAMILY, size: 11.5 } },
      },
      tooltip: {
        backgroundColor: tc.tooltipBg,
        titleColor: tc.tooltipInk,
        bodyColor: tc.tooltipInk,
        borderColor: tc.tooltipBorder,
        borderWidth: 1,
        padding: 9,
        cornerRadius: 6,
        titleFont: { family: FONT_FAMILY, size: 12 },
        bodyFont: { family: FONT_FAMILY, size: 12 },
      },
      datalabels: {
        display: true,
        color: tc.ink,
        font: { family: FONT_FAMILY, size: 11, weight: "600" },
        clamp: true,
        clip: false,
      },
    };
    for (const [pk, pv] of Object.entries(exPlugins)) {
      if (mergedPlugins[pk] && pv && typeof pv === "object") {
        mergedPlugins[pk] = {
          ...mergedPlugins[pk],
          ...pv,
          ...(mergedPlugins[pk].labels && pv.labels ? { labels: { ...mergedPlugins[pk].labels, ...pv.labels } } : {}),
        };
      } else {
        mergedPlugins[pk] = pv;
      }
    }
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      ...extra,
      scales: extra.scales ? applyScaleTheme(extra.scales, tc) : extra.scales,
      plugins: mergedPlugins,
    };
  }

  // ---------- Render All Sections ----------
  async function renderAll() {
    if (!preparedData || !isActive) return;
    dirty = false;

    const filters = getActiveFilters();
    const report = computeReport(preparedData, filters);
    lastReport = report;
    renderFilterChips();
    renderKpis(report);
    renderQuality(report);
    renderInsights(report);

    try {
      await ensureChart();
    } catch (err) {
      setMessage(`<span class="bad">Không nạp được Chart.js: ${esc(err.message)}</span>`);
      return;
    }
    if (!isActive) return;

    renderCharts(report);
    renderMapSection(report);
  }

  function renderKpis(report) {
    const { kpi } = report;
    $("hmedKpiTotal").textContent = fmtInt(kpi.total);
    $("hmedKpiTotalSub").textContent =
      kpi.uniqueUuids && kpi.uniqueUuids !== kpi.total
        ? `${fmtInt(kpi.uniqueUuids)} UUID duy nhất (${fmtInt(kpi.total - kpi.uniqueUuids)} dòng lặp)`
        : "Tổng số hồ sơ trong bộ lọc";

    $("hmedKpiActive").textContent = fmtInt(kpi.active);
    $("hmedKpiActiveSub").textContent = `${fmtPct(kpi.active, kpi.total)} · Đang quản lý (+CĐ): ${fmtInt(kpi.managed)}`;

    $("hmedKpiTransIn").textContent = fmtInt(kpi.transferredIn);
    $("hmedKpiTransInSub").textContent = `${fmtPct(kpi.transferredIn, kpi.total)} · Tổng chuyển tuyến: ${fmtInt(kpi.transferredInAll)}`;

    $("hmedKpiTransOut").textContent = fmtInt(kpi.transferredOut);
    $("hmedKpiTransOutSub").textContent = fmtPct(kpi.transferredOut, kpi.total);

    $("hmedKpiLost").textContent = fmtInt(kpi.lost);
    $("hmedKpiLostSub").textContent = `Lý do KT: ${fmtInt(kpi.lostByReason)} · Quá hẹn >90n: ${fmtInt(kpi.lostByOverdue)}`;

    if ($("hmedKpiMissingVisit")) {
      $("hmedKpiMissingVisit").textContent = fmtInt(kpi.missingVisit);
      $("hmedKpiMissingVisitSub").textContent = fmtPct(kpi.missingVisit, kpi.total);
    }

    $("hmedKpiDead").textContent = fmtInt(kpi.deaths);
    $("hmedKpiDeadSub").textContent = fmtPct(kpi.deaths, kpi.total);

    $("hmedKpiNoEp").textContent = fmtInt(kpi.noEpisode);
    $("hmedKpiNoEpSub").textContent = fmtPct(kpi.noEpisode, kpi.total);

    $("hmedKpiNewPeriod").textContent = fmtInt(kpi.newInPeriod);
    $("hmedKpiNewPeriodSub").textContent = kpi.newPeriodLabel;

    $("hmedKpiVl12m").textContent = fmtRate(kpi.vl12mPct);
    $("hmedKpiVl12mSub").textContent = `${fmtInt(kpi.vl12mCount)}/${fmtInt(kpi.managed)} BN ĐQL` +
      (kpi.vlUndatedManagedCount ? ` (+${fmtInt(kpi.vlUndatedManagedCount)} không ghi ngày)` : "");

    $("hmedKpiVlSup").textContent = fmtRate(kpi.vlSuppressedPct);
    $("hmedKpiVlSupSub").textContent = kpi.vlInterpretableCount
      ? `${fmtInt(kpi.vlSuppressedCount)}/${fmtInt(kpi.vlInterpretableCount)} · KPH: ${fmtInt(kpi.vlUndetectedCount)}`
      : "Chưa có kết quả TLVR đọc được";
  }

  function renderCharts(report, forceLight = false) {
    currentForceLight = !!forceLight;
    syncHmedPalette(currentForceLight);
    const tc = getHmedTheme(currentForceLight);
    const { kpi, status6, byFacility, trend, pyramid, risk, retention, overdue, vlByYear, tb, ltbi, jurisdiction } = report;

    // 1. Trend of new ART initiations (quarter / year)
    const series = trendMode === "year" ? trend.byYear : trend.byQuarter.slice(-20);
    $("hmedTrendSub").textContent =
      trendMode === "year"
        ? `Số BN bắt đầu ARV theo năm (≤ ${fmtIsoVi(report.cutoffDate)}).`
        : `Số BN bắt đầu ARV theo quý${trend.byQuarter.length > 20 ? " (20 quý gần nhất)" : ""} (≤ ${fmtIsoVi(report.cutoffDate)}).`;
    upsertChart("trend", "hmedChartTrend", {
      type: "bar",
      data: {
        labels: series.map((s) => s.label),
        datasets: [
          {
            label: "BN mới bắt đầu ARV",
            data: series.map((s) => s.newCount),
            backgroundColor: PALETTE.blue,
            borderRadius: 4,
            datalabels: {
              anchor: "end",
              align: "top",
              offset: 2,
              formatter: (v) => (v > 0 ? fmtInt(v) : ""),
            },
          },
          {
            label: "Tất cả loại BN (gồm chuyển tuyến/quay lại)",
            data: series.map((s) => s.allCount),
            type: "line",
            borderColor: PALETTE.navy,
            backgroundColor: PALETTE.navy,
            borderWidth: 2,
            pointRadius: 3,
            tension: 0.2,
            datalabels: { display: false },
          },
        ],
      },
      options: baseChartOptions({
        scales: {
          x: { grid: { display: false }, ticks: { maxRotation: 45, font: { size: 11 } } },
          y: { beginAtZero: true, grace: "14%", ticks: { callback: (v) => fmtInt(v) } },
        },
      }),
    });

    // 2. Doughnut of 6 statuses
    const stValues = STATUS6_ORDER.map((s) => status6[s]);
    upsertChart("status", "hmedChartStatus", {
      type: "doughnut",
      data: {
        labels: STATUS6_ORDER,
        datasets: [
          {
            data: stValues,
            backgroundColor: STATUS6_ORDER.map((s) => STATUS_COLORS[s] || STATUS_COLORS[STATUS_NO_EP]),
            borderColor: tc.halo,
            borderWidth: 2,
          },
        ],
      },
      options: baseChartOptions({
        cutout: "54%",
        plugins: {
          legend: {
            position: "right",
            labels: {
              boxWidth: 12,
              padding: 10,
              color: tc.text,
              font: { family: FONT_FAMILY, size: 11.5 },
              generateLabels: (chart) => {
                const ds = chart.data.datasets[0];
                return chart.data.labels.map((lbl, idx) => ({
                  text: `${lbl}: ${fmtInt(ds.data[idx])} (${fmtPct(ds.data[idx], kpi.total)})`,
                  fillStyle: ds.backgroundColor[idx],
                  strokeStyle: tc.halo,
                  fontColor: tc.text,
                  lineWidth: 1,
                  hidden: !chart.getDataVisibility(idx),
                  index: idx,
                }));
              },
            },
          },
          datalabels: {
            color: "#ffffff",
            font: { family: FONT_FAMILY, size: 11, weight: "700" },
            formatter: (v) => (kpi.total && v / kpi.total >= 0.04 ? `${((v / kpi.total) * 100).toFixed(1).replace(".", ",")}%` : ""),
          },
        },
      }),
    });

    // 3. Status by facility (stacked horizontal bar)
    const maxFac = 15;
    let facRows = byFacility.slice(0, maxFac);
    if (byFacility.length > maxFac) {
      const rest = {
        facility: `Cơ sở khác (${byFacility.length - maxFac})`,
        total: 0,
        statuses: Object.fromEntries(STATUS6_ORDER.map((s) => [s, 0])),
      };
      for (let i = maxFac; i < byFacility.length; i++) {
        rest.total += byFacility[i].total;
        for (const s of STATUS6_ORDER) rest.statuses[s] += byFacility[i].statuses[s];
      }
      facRows = [...facRows, rest];
    }
    const facBox = $("hmedFacilityBox");
    if (facBox) facBox.style.height = Math.max(220, Math.min(540, facRows.length * 46 + 90)) + "px";
    $("hmedFacilitySub").textContent = `Hiển thị ${facRows.length} nhóm trên tổng ${byFacility.length} cơ sở điều trị.`;
    upsertChart("facility", "hmedChartFacility", {
      type: "bar",
      data: {
        labels: facRows.map((f) => (f.facility.length > 52 ? f.facility.slice(0, 50) + "…" : f.facility)),
        datasets: STATUS6_ORDER.map((st) => ({
          label: st,
          data: facRows.map((f) => f.statuses[st]),
          backgroundColor: STATUS_COLORS[st] || STATUS_COLORS[STATUS_NO_EP],
          datalabels: {
            color: "#ffffff",
            font: { size: 10.5, weight: "700" },
            formatter: (v, ctx) => {
              const rowTotal = facRows[ctx.dataIndex]?.total || 0;
              return rowTotal && v / rowTotal >= 0.06 ? fmtInt(v) : "";
            },
          },
        })),
      },
      options: baseChartOptions({
        indexAxis: "y",
        scales: {
          x: { stacked: true, beginAtZero: true, ticks: { callback: (v) => fmtInt(v) } },
          y: { stacked: true, grid: { display: false } },
        },
      }),
    });

    // 4. Age-sex pyramid of active managed patients (oldest at top)
    const revBands = [...pyramid.bands].reverse();
    const revMale = [...pyramid.male].reverse().map((v) => -v);
    const revFemale = [...pyramid.female].reverse();
    const maxPyr = Math.max(10, ...pyramid.male, ...pyramid.female);
    const pyrLimit = Math.ceil((maxPyr * 1.18) / 10) * 10;
    $("hmedPyramidSub").textContent =
      `BN đang quản lý: ${fmtInt(pyramid.totalManaged)} (Nam: ${fmtInt(pyramid.male.reduce((a, b) => a + b, 0))} · Nữ: ${fmtInt(pyramid.female.reduce((a, b) => a + b, 0))}` +
      (pyramid.unknownAge || pyramid.unknownSex ? ` · Thiếu tuổi/giới: ${fmtInt(pyramid.unknownAge + pyramid.unknownSex)}` : "") +
      ").";
    upsertChart("pyramid", "hmedChartPyramid", {
      type: "bar",
      data: {
        labels: revBands,
        datasets: [
          {
            label: "Nam",
            data: revMale,
            backgroundColor: PALETTE.blue,
            borderRadius: 3,
            datalabels: {
              anchor: "start",
              align: "start",
              offset: 4,
              formatter: (v) => (v < 0 ? fmtInt(-v) : ""),
            },
          },
          {
            label: "Nữ",
            data: revFemale,
            backgroundColor: PALETTE.magenta,
            borderRadius: 3,
            datalabels: {
              anchor: "end",
              align: "end",
              offset: 4,
              formatter: (v) => (v > 0 ? fmtInt(v) : ""),
            },
          },
        ],
      },
      options: baseChartOptions({
        indexAxis: "y",
        scales: {
          x: {
            stacked: true,
            min: -pyrLimit,
            max: pyrLimit,
            ticks: { callback: (v) => fmtInt(Math.abs(v)) },
          },
          y: { stacked: true, grid: { display: false } },
        },
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${fmtInt(Math.abs(ctx.raw))} BN`,
            },
          },
        },
      }),
    });

    // 5. Risk groups horizontal bar
    const riskTop = risk.slice(0, 16);
    upsertChart("risk", "hmedChartRisk", {
      type: "bar",
      data: {
        labels: riskTop.map((r) => r.label),
        datasets: [
          {
            label: "Số hồ sơ",
            data: riskTop.map((r) => r.count),
            backgroundColor: riskTop.map((r) => (r.label === UNKNOWN ? PALETTE.slate : PALETTE.blue)),
            borderRadius: 4,
            datalabels: {
              anchor: "end",
              align: "end",
              offset: 4,
              formatter: (v) => `${fmtInt(v)} (${fmtPct(v, kpi.total)})`,
            },
          },
        ],
      },
      options: baseChartOptions({
        indexAxis: "y",
        layout: { padding: { right: 56 } },
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, grace: "15%", ticks: { callback: (v) => fmtInt(v) } },
          y: { grid: { display: false } },
        },
      }),
    });

    // 6. Retention 6/12/24m by cohort year
    const retOverall = retention.overall;
    $("hmedRetentionSummary").innerHTML = [
      ["Giữ chân 6 tháng", retOverall.m6],
      ["Giữ chân 12 tháng", retOverall.m12],
      ["Giữ chân 24 tháng", retOverall.m24],
    ]
      .map(
        ([lbl, obj]) =>
          `<span class="hmed-pill">${esc(lbl)}: <b>${fmtRate(obj.rate)}</b> <span>(${fmtInt(obj.retained)}/${fmtInt(obj.retained + obj.discontinued)}; chưa XĐ: ${fmtInt(obj.unknown)})</span></span>`,
      )
      .join("");
    const cohorts = retention.byCohort.slice(-8);
    upsertChart("retention", "hmedChartRetention", {
      type: "bar",
      data: {
        labels: cohorts.map((c) => c.cohort),
        datasets: [
          {
            label: "6 tháng (%)",
            data: cohorts.map((c) => (c.m6.rate == null ? null : Number((c.m6.rate * 100).toFixed(1)))),
            backgroundColor: PALETTE.aqua,
            borderRadius: 3,
          },
          {
            label: "12 tháng (%)",
            data: cohorts.map((c) => (c.m12.rate == null ? null : Number((c.m12.rate * 100).toFixed(1)))),
            backgroundColor: PALETTE.blue,
            borderRadius: 3,
          },
          {
            label: "24 tháng (%)",
            data: cohorts.map((c) => (c.m24.rate == null ? null : Number((c.m24.rate * 100).toFixed(1)))),
            backgroundColor: PALETTE.violet,
            borderRadius: 3,
          },
        ],
      },
      options: baseChartOptions({
        plugins: {
          datalabels: {
            anchor: "end",
            align: "top",
            offset: 2,
            font: { size: 10, weight: "600" },
            formatter: (v) => (v == null ? "" : String(v).replace(".", ",") + "%"),
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const c = cohorts[ctx.dataIndex];
                const key = ctx.datasetIndex === 0 ? "m6" : ctx.datasetIndex === 1 ? "m12" : "m24";
                const o = c[key];
                return `${ctx.dataset.label}: ${fmtRate(o.rate)} (Giữ: ${fmtInt(o.retained)}, Dừng: ${fmtInt(o.discontinued)}, Chưa XĐ: ${fmtInt(o.unknown)})`;
              },
            },
          },
        },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, max: 112, ticks: { callback: (v) => (v <= 100 ? v + "%" : "") } },
        },
      }),
    });

    // 7. Overdue appointments by bucket
    $("hmedOverdueSub").textContent =
      `Tổng quá hạn: ${fmtInt(overdue.totalOverdue)} BN (Đúng hẹn/chưa đến hạn: ${fmtInt(overdue.onTime)} · Thiếu ngày hẹn: ${fmtInt(overdue.noAppt)}).`;
    upsertChart("overdue", "hmedChartOverdue", {
      type: "bar",
      data: {
        labels: ["Quá hạn ≤ 30 ngày", "Quá hạn 31 – 90 ngày", "Quá hạn > 90 ngày"],
        datasets: [
          {
            label: "Số bệnh nhân",
            data: [overdue.le30, overdue.d31_90, overdue.gt90],
            backgroundColor: [PALETTE.yellow, PALETTE.orange, PALETTE.red],
            borderRadius: 5,
            maxBarThickness: 68,
            datalabels: {
              anchor: "end",
              align: "top",
              offset: 4,
              formatter: (v) => `${fmtInt(v)}${overdue.totalOverdue ? " (" + fmtPct(v, overdue.totalOverdue) + ")" : ""}`,
            },
          },
        ],
      },
      options: baseChartOptions({
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, grace: "16%", ticks: { callback: (v) => fmtInt(v) } },
        },
      }),
    });

    // 8. Viral Load by year
    upsertChart("vl", "hmedChartVl", {
      type: "bar",
      data: {
        labels: vlByYear.length ? vlByYear.map((v) => v.year) : ["Chưa có dữ liệu"],
        datasets: [
          {
            label: "Có XN TLVR",
            data: vlByYear.length ? vlByYear.map((v) => v.tested) : [0],
            backgroundColor: PALETTE.blue,
            borderRadius: 4,
          },
          {
            label: "Ức chế (< 1.000)",
            data: vlByYear.length ? vlByYear.map((v) => v.suppressed) : [0],
            backgroundColor: PALETTE.aqua,
            borderRadius: 4,
          },
          {
            label: "Không phát hiện",
            data: vlByYear.length ? vlByYear.map((v) => v.undetected) : [0],
            backgroundColor: PALETTE.green,
            borderRadius: 4,
          },
        ],
      },
      options: baseChartOptions({
        plugins: {
          datalabels: {
            anchor: "end",
            align: "top",
            offset: 2,
            formatter: (v) => (v > 0 ? fmtInt(v) : ""),
          },
        },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, grace: "16%", ticks: { callback: (v) => fmtInt(v) } },
        },
      }),
    });

    // 9. TB screening & treatment
    upsertChart("tb", "hmedChartTb", {
      type: "bar",
      data: {
        labels: ["BN có đợt ĐT", "Được sàng lọc lao", "Điều trị lao"],
        datasets: [
          {
            label: "Số bệnh nhân",
            data: [tb.withEpisode, tb.screened, tb.treated],
            backgroundColor: [PALETTE.navy, PALETTE.blue, PALETTE.orange],
            borderRadius: 5,
            maxBarThickness: 70,
            datalabels: {
              anchor: "end",
              align: "top",
              offset: 4,
              formatter: (v, ctx) =>
                ctx.dataIndex === 0 ? fmtInt(v) : `${fmtInt(v)} (${fmtPct(v, tb.withEpisode)})`,
            },
          },
        ],
      },
      options: baseChartOptions({
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, grace: "16%", ticks: { callback: (v) => fmtInt(v) } },
        },
      }),
    });

    // 10. Latent TB (only if data exists)
    const ltbiEmpty = $("hmedLtbiEmpty");
    const ltbiBox = $("hmedLtbiBox");
    if (ltbi.hasData) {
      ltbiEmpty.hidden = true;
      ltbiBox.hidden = false;
      upsertChart("ltbi", "hmedChartLtbi", {
        type: "bar",
        data: {
          labels: ["Đang QL chưa mắc lao", "Điều trị lao tiềm ẩn", "Hoàn thành TPT"],
          datasets: [
            {
              label: "Số bệnh nhân",
              data: [ltbi.eligible, ltbi.treated, ltbi.completed],
              backgroundColor: [PALETTE.slate, PALETTE.aqua, PALETTE.green],
              borderRadius: 5,
              maxBarThickness: 70,
              datalabels: {
                anchor: "end",
                align: "top",
                offset: 4,
                formatter: (v, ctx) =>
                  ctx.dataIndex === 0 ? fmtInt(v) : `${fmtInt(v)} (${fmtPct(v, ltbi.eligible)})`,
              },
            },
          ],
        },
        options: baseChartOptions({
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false } },
            y: { beginAtZero: true, grace: "16%", ticks: { callback: (v) => fmtInt(v) } },
          },
        }),
      });
    } else {
      if (charts.ltbi) {
        charts.ltbi.destroy();
        delete charts.ltbi;
      }
      ltbiEmpty.hidden = false;
      ltbiBox.hidden = true;
    }

    // 11. Active managed patients by permanent province (In-province / Out-of-province)
    $("hmedJurisdictionSummary").innerHTML = [
      `<span class="hmed-pill">Tỉnh cơ sở: <b>${esc(jurisdiction.localProvinceLabel)}</b></span>`,
      `<span class="hmed-pill inprov">Trong tỉnh: <b>${fmtInt(jurisdiction.inProvince)}</b> (${fmtPct(jurisdiction.inProvince, kpi.managed)})</span>`,
      `<span class="hmed-pill outprov">Ngoại tỉnh: <b>${fmtInt(jurisdiction.outProvince)}</b> (${fmtPct(jurisdiction.outProvince, kpi.managed)})</span>`,
      jurisdiction.unknownProvince
        ? `<span class="hmed-pill unkprov">Không rõ tỉnh: <b>${fmtInt(jurisdiction.unknownProvince)}</b> (${fmtPct(jurisdiction.unknownProvince, kpi.managed)})</span>`
        : "",
    ].join("");
    const topProvs = jurisdiction.byProvince.slice(0, 12);
    upsertChart("province", "hmedChartProvince", {
      type: "bar",
      data: {
        labels: topProvs.map((p) => p.province),
        datasets: [
          {
            label: "BN đang quản lý",
            data: topProvs.map((p) => p.count),
            backgroundColor: topProvs.map((p) => (!p.normKey ? PALETTE.slate : p.isLocal ? PALETTE.aqua : PALETTE.blue)),
            borderRadius: 4,
            datalabels: {
              anchor: "end",
              align: "end",
              offset: 4,
              formatter: (v) => `${fmtInt(v)} (${fmtPct(v, kpi.managed)})`,
            },
          },
        ],
      },
      options: baseChartOptions({
        indexAxis: "y",
        layout: { padding: { right: 64 } },
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, grace: "16%", ticks: { callback: (v) => fmtInt(v) } },
          y: { grid: { display: false } },
        },
      }),
    });
  }

  // ---------- Commune Choropleth Map (reusing pl_geo) ----------
  function buildCountLegendScale(maxVal) {
    const m = Math.max(1, maxVal);
    const steps = [];
    const nice = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
    const rawStep = m / 5;
    const step = nice.find((n) => n >= rawStep) || Math.ceil(rawStep / 1000) * 1000;
    for (let i = 1; i <= 4; i++) steps.push(step * i);
    const cols = MAP_RAMP.slice(0, 5);
    return {
      cols,
      color(v) {
        if (v <= steps[0]) return cols[0];
        if (v <= steps[1]) return cols[1];
        if (v <= steps[2]) return cols[2];
        if (v <= steps[3]) return cols[3];
        return cols[4];
      },
      label(idx) {
        if (idx === 0) return `1 – ${fmtInt(steps[0])}`;
        if (idx < 4) return `${fmtInt(steps[idx - 1] + 1)} – ${fmtInt(steps[idx])}`;
        return `> ${fmtInt(steps[3])}`;
      },
    };
  }

  function svgEl(tag, attrs = {}, text) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    if (text != null) el.textContent = String(text);
    return el;
  }

  async function renderMapSection(report, opts = {}) {
    const forceLight = !!opts.forceLight;
    const svg = opts.targetSvg || $("hmedMapSvg");
    const statusEl = $("hmedMapStatus");
    const selEl = $("hmedMapProvinceSel");
    if (!svg || !statusEl || !selEl) return;

    syncHmedPalette(forceLight);
    const tc = getHmedTheme(forceLight);
    const { jurisdiction, kpi } = report;
    const provCounts = jurisdiction.byProvince.filter((p) => p.normKey && p.count > 0);
    if (!provCounts.length) {
      svg.replaceChildren();
      selEl.innerHTML = '<option value="">Không có dữ liệu tỉnh</option>';
      statusEl.textContent = "Không có bệnh nhân đang quản lý có địa chỉ thường trú để vẽ bản đồ.";
      return;
    }

    // Populate province selector
    const options = provCounts.map((p) => ({
      v: p.normKey,
      t: `${p.province} (${fmtInt(p.count)} BN)${p.isLocal ? " ★" : ""}`,
    }));
    const validKeys = new Set(options.map((o) => o.v));
    if (!selectedMapProv || !validKeys.has(selectedMapProv)) {
      const localItem = provCounts.find((p) => p.isLocal) || provCounts[0];
      selectedMapProv = localItem.normKey;
    }
    selEl.innerHTML = options.map((o) => `<option value="${esc(o.v)}">${esc(o.t)}</option>`).join("");
    selEl.value = selectedMapProv;

    statusEl.textContent = "Đang giải mã địa giới xã/phường…";
    let geo;
    try {
      geo = await loadGeoData();
    } catch (err) {
      svg.replaceChildren();
      statusEl.textContent = "Không giải mã được gói bản đồ pl_geo: " + err.message;
      return;
    }
    if (!isActive) return;

    const provGeo = geo.byNormName.get(selectedMapProv);
    if (!provGeo) {
      svg.replaceChildren();
      statusEl.textContent = "Không tìm thấy ranh giới bản đồ cho tỉnh đã chọn.";
      return;
    }

    // Build 3-tier commune lookup index for this province
    const mapExact = new Map();
    const mapNoPref = new Map();
    const mapAscii = new Map();
    const AMB = Symbol("amb");
    const put = (m, k, u) => {
      if (!k) return;
      if (!m.has(k)) m.set(k, u);
      else if (m.get(k) !== u) m.set(k, AMB);
    };

    const units = provGeo.communes.map((c) => {
      const u = { p: provGeo, c, count: 0, d: "" };
      const [k0, k1, k2] = communeLookupKeys(c.name);
      put(mapExact, k0, u);
      put(mapNoPref, k1, u);
      put(mapAscii, k2, u);
      return u;
    });

    const lookupUnit = (communeLabel) => {
      const [k0, k1, k2] = communeLookupKeys(communeLabel);
      const a = mapExact.get(k0);
      if (a && a !== AMB) return a;
      const b = mapNoPref.get(k1);
      if (b && b !== AMB) return b;
      const c = mapAscii.get(k2);
      if (c && c !== AMB) return c;
      return null;
    };

    let matched = 0;
    let unmatched = 0;
    for (const item of jurisdiction.byCommune) {
      if (item.provinceNew !== selectedMapProv) continue;
      const u = lookupUnit(item.communeLabel);
      if (u) {
        u.count += item.count;
        matched += item.count;
      } else {
        unmatched += item.count;
      }
    }

    // Project coordinates (with Con Dao inset if code 26732)
    const isIsland = (u) => u.c.code === "26732";
    const mainUnits = units.filter((u) => !isIsland(u));
    const islandUnits = units.filter(isIsland);
    const calcBbox = (arr) => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const u of arr) {
        const [a, b, c, d] = u.c.bbox;
        if (a < minX) minX = a;
        if (b < minY) minY = b;
        if (c > maxX) maxX = c;
        if (d > maxY) maxY = d;
      }
      return [minX, minY, maxX, maxY];
    };
    const [o, l, cMax, h] = calcBbox(mainUnits.length ? mainUnits : units);
    const box = { x: 28, y: 70, w: 730, h: 610 };
    const pad = 12;
    const cosLat = Math.cos((((l + h) / 2) * Math.PI) / 180);
    const scale = Math.min((box.w - 2 * pad) / ((cMax - o) * cosLat || 1), (box.h - 2 * pad) / (h - l || 1));
    const ox = box.x + (box.w - (cMax - o) * cosLat * scale) / 2;
    const oy = box.y + (box.h - (h - l) * scale) / 2;
    const projMain = (lon, lat) => [ox + (lon - o) * cosLat * scale, oy + (h - lat) * scale];
    let projIsland = null;
    if (islandUnits.length) {
      const [ix0, iy0, ix1, iy1] = calcBbox(islandUnits);
      const iscale = Math.min(135 / ((ix1 - ix0) * cosLat || 1), 110 / (iy1 - iy0 || 1));
      projIsland = (lon, lat) => [600 + (lon - ix0) * cosLat * iscale, 660 - (lat - iy0) * iscale];
    }

    for (const u of units) {
      const proj = isIsland(u) && projIsland ? projIsland : projMain;
      let pathD = "";
      for (const ring of u.c.rings) {
        for (let i = 0; i < ring.length; i += 2) {
          const [px, py] = proj(ring[i], ring[i + 1]);
          pathD += (i ? "L" : "M") + px.toFixed(1) + "," + py.toFixed(1);
        }
        pathD += "Z";
      }
      u.d = pathD;
    }

    let maxVal = 0;
    for (const u of units) if (u.count > maxVal) maxVal = u.count;
    const leg = buildCountLegendScale(maxVal);

    const frag = document.createDocumentFragment();
    frag.append(
      svgEl("rect", { x: 0, y: 0, width: 1040, height: 720, fill: tc.mapBg }),
      svgEl("text", { x: 28, y: 31, class: "mT" }, `Số BN đang điều trị (HMED) theo xã/phường — ${stripProvPrefix(provGeo.name)}`),
      svgEl(
        "text",
        { x: 28, y: 52, class: "mL" },
        `BN đang quản lý (Đang ĐT + Chuyển đến) • Ngày chốt ${fmtIsoVi(report.cutoffDate)} • Đã ghép ${fmtInt(matched)} BN vào ${fmtInt(units.filter((u) => u.count > 0).length)}/${fmtInt(units.length)} xã/phường`,
      ),
    );

    if (islandUnits.length) {
      frag.append(
        svgEl("rect", { x: 590, y: 535, width: 160, height: 140, fill: tc.mapSurface, stroke: tc.mapLine2, rx: 4 }),
        svgEl("text", { x: 600, y: 552, class: "mL" }, "Côn Đảo*"),
      );
    }

    for (const u of units) {
      const fill = u.count === 0 ? tc.mapEmpty : leg.color(u.count);
      const path = svgEl("path", { d: u.d, fill, class: "mapUnit", "fill-rule": "evenodd" });
      path.append(svgEl("title", {}, `${provGeo.name} • ${u.c.name}: ${fmtInt(u.count)} BN đang quản lý`));
      frag.append(path);
    }

    // Sidebar: Top 10 communes + Legend
    const top10 = units
      .filter((u) => u.count > 0)
      .sort((a, b) => b.count - a.count || cmpVi(a.c.name, b.c.name))
      .slice(0, 10);
    const sx = 800;
    frag.append(
      svgEl("line", { x1: 780, y1: 65, x2: 780, y2: 685, stroke: tc.mapLine }),
      svgEl("text", { x: sx, y: 92, class: "mT" }, "10 xã/phường cao nhất"),
    );
    if (top10.length) {
      top10.forEach((u, idx) => {
        frag.append(
          svgEl("text", { x: sx, y: 122 + idx * 33, class: "mS" }, `${idx + 1}. ${u.c.short || u.c.name}`),
          svgEl("text", { x: 1010, y: 122 + idx * 33, class: "mS", "text-anchor": "end", "font-weight": "700" }, fmtInt(u.count)),
        );
      });
    } else {
      frag.append(svgEl("text", { x: sx, y: 122, class: "mL" }, "Chưa có xã/phường nào có BN."));
    }

    const ly = 486;
    frag.append(svgEl("text", { x: sx, y: ly, class: "mT" }, "Chú giải (số BN)"));
    leg.cols.forEach((col, idx) => {
      frag.append(
        svgEl("rect", { x: sx, y: ly + 16 + idx * 24, width: 18, height: 16, rx: 2, fill: col, stroke: tc.mapLine2 }),
        svgEl("text", { x: sx + 28, y: ly + 29 + idx * 24, class: "mL" }, leg.label(idx)),
      );
    });
    frag.append(
      svgEl("rect", { x: sx, y: ly + 16 + 5 * 24, width: 18, height: 16, rx: 2, fill: tc.mapEmpty, stroke: tc.mapLine2 }),
      svgEl("text", { x: sx + 28, y: ly + 29 + 5 * 24, class: "mL" }, "0 BN"),
    );

    svg.replaceChildren(frag);
    if (!opts.targetSvg) {
      statusEl.textContent =
        `Đang hiển thị ${provGeo.name}: đã ghép ${fmtInt(matched)} BN đang quản lý vào ${fmtInt(units.filter((u) => u.count > 0).length)}/${fmtInt(units.length)} xã/phường` +
        (unmatched ? ` (${fmtInt(unmatched)} BN chưa khớp tên xã trên bản đồ)` : "") +
        ` · Tổng đang quản lý toàn bộ lọc: ${fmtInt(kpi.managed)} BN.`;
    }
    if (forceLight) syncHmedPalette(false);
  }

  // ---------- Render Data Quality & Auto-Insights ----------
  function renderQuality(report) {
    const q = report.quality;
    const tone = (count, total, badPct = 10) => {
      if (!count) return "ok";
      const pct = total ? (count / total) * 100 : 0;
      return pct >= badPct ? "bad" : "warn";
    };
    const cards = [
      {
        label: "Thiếu năm sinh",
        count: q.missingBirthYear,
        sub: `${fmtPct(q.missingBirthYear, q.total)} tổng hồ sơ`,
        cls: tone(q.missingBirthYear, q.total, 2),
      },
      {
        label: "Thiếu địa chỉ thường trú",
        count: q.missingPermanentAddress,
        sub: `${fmtPct(q.missingPermanentAddress, q.total)} thiếu Tỉnh hoặc Xã thường trú`,
        cls: tone(q.missingPermanentAddress, q.total, 5),
      },
      {
        label: "Thiếu địa chỉ tạm trú",
        count: q.missingCurrentAddress,
        sub: `${fmtPct(q.missingCurrentAddress, q.total)} thiếu Tỉnh hoặc Xã tạm trú`,
        cls: tone(q.missingCurrentAddress, q.total, 15),
      },
      {
        label: "Thiếu nhóm đối tượng",
        count: q.missingRisk,
        sub: `${fmtPct(q.missingRisk, q.total)} trống hoặc không rõ`,
        cls: tone(q.missingRisk, q.total, 15),
      },
      {
        label: "Ngày hẹn < Ngày khám",
        count: q.appointmentBeforeVisit,
        sub: `${fmtPct(q.appointmentBeforeVisit, q.total)} lỗi logic lịch tái khám`,
        cls: tone(q.appointmentBeforeVisit, q.total, 5),
      },
      {
        label: "Có ngày KT nhưng thiếu lý do",
        count: q.endDateNoReason,
        sub: `${fmtPct(q.endDateNoReason, q.total)} đợt đã ghi ngày kết thúc`,
        cls: tone(q.endDateNoReason, q.total, 2),
      },
      {
        label: "CMND 9 số cần đổi CCCD",
        count: q.cmnd9,
        sub: `${fmtPct(q.cmnd9, q.total)} (HEADLink.validateIdOpc)`,
        cls: tone(q.cmnd9, q.total, 5),
      },
      {
        label: "CCCD sai cấu trúc / sai định dạng",
        count: q.cccdInvalidTotal,
        sub: `CCCD lỗi: ${fmtInt(q.cccdErrors)} · Sai định dạng: ${fmtInt(q.invalidFormat)}`,
        cls: tone(q.cccdInvalidTotal, q.total, 2),
      },
    ];

    $("hmedQualityGrid").innerHTML = cards
      .map(
        (c) =>
          `<div class="hmed-qcard ${c.cls}"><div class="qk">${esc(c.label)}</div><div class="qv">${fmtInt(c.count)}</div><div class="qsub">${esc(c.sub)}</div></div>`,
      )
      .join("");

    const extras = [
      `UUID lặp trong sheet BN: ${fmtInt(q.duplicateUuidRows)} dòng`,
      `Thiếu ngày khám/hẹn (có đợt ĐT): ${fmtInt(q.missingVisitOrAppointment)}`,
      `ARV trước ngày XNKĐ: ${fmtInt(q.arvBeforeDiagnosis)}`,
      `Ngày KT < Ngày BĐ đợt: ${fmtInt(q.episodeEndBeforeStart)}`,
      `Thiếu CMND/CCCD: ${fmtInt(q.missingId)} (${fmtPct(q.missingId, q.total)})`,
    ];
    $("hmedQualityExtra").innerHTML = extras.map((t) => `<span class="chip muted">${esc(t)}</span>`).join("");
  }

  function renderInsights(report) {
    $("hmedInsightsList").innerHTML = report.insights
      .map(
        (it) =>
          `<div class="hmed-insight ${esc(it.level)}">` +
          `<div class="hmed-insight-title">${esc(it.title)}</div>` +
          `<p class="hmed-insight-fact"><span class="hmed-tag fact">Dữ kiện</span>${esc(it.fact)}</p>` +
          `<p class="hmed-insight-q"><span class="hmed-tag q">Câu hỏi</span>${esc(it.question)}</p>` +
          `</div>`,
      )
      .join("");
  }

  // ---------- Image Rasterizers (for Excel PNG embedding & PPTX slides — always light mode) ----------
  function captureLightCharts() {
    if (!lastReport || typeof window.Chart !== "function") return null;
    if (document.documentElement.getAttribute("data-theme") !== "dark") return null;
    const bag = {};
    lightCaptureTarget = bag;
    try {
      renderCharts(lastReport, true);
    } finally {
      lightCaptureTarget = null;
      currentForceLight = false;
      syncHmedPalette(false);
    }
    return bag;
  }

  function captureChartPng(key, lightBag = null) {
    if (lightBag && lightBag[key]) return lightBag[key];
    const ch = charts[key];
    if (!ch || !ch.canvas) return null;
    const src = ch.canvas;
    if (!src.width || !src.height) return null;
    const out = document.createElement("canvas");
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(src, 0, 0);
    const dataUrl = out.toDataURL("image/png");
    const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    return {
      dataUrl,
      bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
      width: out.width,
      height: out.height,
      ratio: out.height / out.width,
    };
  }

  async function captureMapPng() {
    const liveSvg = $("hmedMapSvg");
    if (!liveSvg || !liveSvg.childElementCount) return null;
    let clone;
    if (document.documentElement.getAttribute("data-theme") === "dark" && lastReport) {
      clone = document.createElementNS(SVG_NS, "svg");
      clone.setAttribute("viewBox", "0 0 1040 720");
      await renderMapSection(lastReport, { forceLight: true, targetSvg: clone });
    } else {
      clone = liveSvg.cloneNode(true);
    }
    clone.setAttribute("xmlns", SVG_NS);
    clone.insertAdjacentHTML(
      "afterbegin",
      `<style>.mapUnit{stroke:#fff;stroke-width:.7}.mT{font:700 15px ${FONT_FAMILY};fill:#0f2a4a}.mS{font:500 12.5px ${FONT_FAMILY};fill:#1b2733}.mL{font:500 11.5px ${FONT_FAMILY};fill:#46556a}</style>`,
    );
    const blob = new Blob([clone.outerHTML], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const W = 1560;
        const H = 1080;
        const cv = document.createElement("canvas");
        cv.width = W;
        cv.height = H;
        const ctx = cv.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, W, H);
        ctx.drawImage(img, 0, 0, W, H);
        URL.revokeObjectURL(url);
        const dataUrl = cv.toDataURL("image/png");
        const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
        resolve({
          dataUrl,
          bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
          width: W,
          height: H,
          ratio: H / W,
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  }

  // ---------- Excel Export (with embedded PNG charts via OOXML + JSZip) ----------
  function autoCols(aoa) {
    const widths = [];
    for (const row of aoa) {
      if (!Array.isArray(row)) continue;
      row.forEach((cell, ci) => {
        const len =
          cell && typeof cell === "object" && cell.t === "d"
            ? (cell.z && cell.z.includes("hh") ? 18 : 12) + 2
            : String(cell ?? "").length + 2;
        widths[ci] = Math.min(48, Math.max(widths[ci] || 10, len));
      });
    }
    return widths.map((wch) => ({ wch }));
  }

  async function embedPngsIntoXlsx(xlsxBytes, sheetDrawings) {
    const JSZip = window.JSZip;
    if (!JSZip || !sheetDrawings.length) return xlsxBytes;

    const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const officeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const packageRel = "http://schemas.openxmlformats.org/package/2006/relationships";
    const drawingNs = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
    const mainNs = "http://schemas.openxmlformats.org/drawingml/2006/main";
    const drawingType = "application/vnd.openxmlformats-officedocument.drawing+xml";

    const zip = await JSZip.loadAsync(xlsxBytes);
    const overrides = [];
    let imgCounter = 0;

    for (let dIdx = 0; dIdx < sheetDrawings.length; dIdx++) {
      const { sheetNumber, startCol, images } = sheetDrawings[dIdx];
      if (!images.length) continue;
      const drawingId = dIdx + 1;
      const sheetFile = `sheet${sheetNumber}.xml`;
      const sheetPath = `xl/worksheets/${sheetFile}`;
      const drawingFile = `drawing${drawingId}.xml`;

      const sheetSource = await zip.file(sheetPath)?.async("string");
      if (!sheetSource) continue;
      zip.file(sheetPath, sheetSource.replace("</worksheet>", `<drawing xmlns:r="${officeRel}" r:id="rId1"/></worksheet>`));
      zip.file(
        `xl/worksheets/_rels/${sheetFile}.rels`,
        xmlHeader + `<Relationships xmlns="${packageRel}"><Relationship Id="rId1" Type="${officeRel}/drawing" Target="../drawings/${drawingFile}"/></Relationships>`,
      );

      const rels = [];
      const anchors = [];
      let rowOffset = 1;
      for (let i = 0; i < images.length; i++) {
        imgCounter++;
        const rId = `rId${i + 1}`;
        const mediaName = `image${imgCounter}.png`;
        const img = images[i];
        const pxW = 760;
        const pxH = Math.round(pxW * img.ratio);
        zip.file(`xl/media/${mediaName}`, img.bytes);
        rels.push(`<Relationship Id="${rId}" Type="${officeRel}/image" Target="../media/${mediaName}"/>`);
        anchors.push(
          `<xdr:oneCellAnchor><xdr:from><xdr:col>${startCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${rowOffset}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
            `<xdr:ext cx="${pxW * 9525}" cy="${pxH * 9525}"/>` +
            `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="Chart ${imgCounter}"/><xdr:cNvPicPr/></xdr:nvPicPr>` +
            `<xdr:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>` +
            `<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>` +
            `<xdr:clientData/></xdr:oneCellAnchor>`,
        );
        rowOffset += Math.ceil(pxH / 20) + 3;
      }

      zip.file(
        `xl/drawings/${drawingFile}`,
        xmlHeader + `<xdr:wsDr xmlns:xdr="${drawingNs}" xmlns:a="${mainNs}" xmlns:r="${officeRel}">${anchors.join("")}</xdr:wsDr>`,
      );
      zip.file(
        `xl/drawings/_rels/${drawingFile}.rels`,
        xmlHeader + `<Relationships xmlns="${packageRel}">${rels.join("")}</Relationships>`,
      );
      overrides.push(`<Override PartName="/xl/drawings/${drawingFile}" ContentType="${drawingType}"/>`);
    }

    if (imgCounter > 0) {
      const typesPath = "[Content_Types].xml";
      const typesXml = await zip.file(typesPath).async("string");
      const pngDefault = typesXml.includes('Extension="png"') ? "" : '<Default Extension="png" ContentType="image/png"/>';
      zip.file(typesPath, typesXml.replace("</Types>", pngDefault + overrides.join("") + "</Types>"));
    }

    return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  }

  function enqueueHmedExport(btnId, busyLabel, action) {
    const btn = $(btnId);
    const requestedRevision = dataRevision;
    if (btn) {
      if (!btn.dataset.origLabel) btn.dataset.origLabel = btn.textContent;
      btn.disabled = true;
      btn.textContent = exportActive > 0 ? "Đang chờ xuất…" : busyLabel;
    }
    if (exportActive > 0) {
      setMessage("Đang xử lý lệnh xuất trước đó, đã xếp hàng…");
    }
    exportActive++;
    const run = async () => {
      if (btn) btn.textContent = busyLabel;
      try {
        if (window.HEADLinkUI?.isBusy?.() && typeof window.HEADLinkUI.whenIdle === "function") {
          await window.HEADLinkUI.whenIdle();
        }
        if (requestedRevision !== dataRevision) {
          setMessage('<span class="bad">Dữ liệu đã thay đổi trong lúc xuất. Hãy kiểm tra lại rồi xuất lại.</span>');
          return;
        }
        if (!preparedData) {
          setMessage('<span class="bad">Chưa có dữ liệu HMED để xuất.</span>', !rawPatients.length);
          return;
        }
        if (!lastReport || dirty) {
          lastReport = computeReport(preparedData, getActiveFilters());
        }
        await action(lastReport, requestedRevision);
      } finally {
        exportActive--;
        if (btn) {
          btn.disabled = false;
          btn.textContent = btn.dataset.origLabel || btn.textContent;
        }
      }
    };
    const next = exportTail.then(run, run);
    exportTail = next.catch(() => {});
    return next;
  }

  function exportExcel() {
    return enqueueHmedExport("hmedExportExcelBtn", "Đang xuất Excel…", async (report, requestedRevision) => {
      try {
        await Promise.all([ensureXlsx(), ensurePptx()]);
        if (requestedRevision !== dataRevision) {
          setMessage('<span class="bad">Dữ liệu đã thay đổi trong lúc xuất. Hãy kiểm tra lại rồi xuất lại.</span>');
          return;
        }
        const XLSX = window.XLSX;
        const wb = XLSX.utils.book_new();
        const sheets = buildExcelSheetsData(report, {
          filterSummary: getFilterSummaryRows(),
          sources: rawMeta.files || [],
          dedupSummary: {
            mergedPatientsCount: rawMeta.mergedPatientsCount || 0,
            transferMergedCount: rawMeta.transferMergedCount || 0,
            transferMergedByKey: rawMeta.transferMergedByKey || null,
            suspectedDuplicates: rawMeta.suspectedDuplicates || 0,
            suspectedByReason: rawMeta.suspectedByReason || null,
          },
        });

        const mapPng = await captureMapPng();
        if (requestedRevision !== dataRevision) {
          setMessage('<span class="bad">Dữ liệu đã thay đổi trong lúc xuất. Hãy kiểm tra lại rồi xuất lại.</span>');
          return;
        }
        const lightBag = captureLightCharts();
        const sheetDrawings = [];

        sheets.forEach((s, idx) => {
          const ws = aoaToSheetVi(XLSX, s.aoa);
          ws["!cols"] = autoCols(s.aoa.slice(1));
          XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));

          const imgs = [];
          for (const ck of s.chartKeys || []) {
            const im = ck === "map" ? mapPng : captureChartPng(ck, lightBag);
            if (im) imgs.push(im);
          }
          if (imgs.length) {
            const maxCols = s.aoa.reduce((m, r) => Math.max(m, Array.isArray(r) ? r.length : 0), 3);
            sheetDrawings.push({ sheetNumber: idx + 1, startCol: maxCols + 1, images: imgs });
          }
        });

        const rawBytes = new Uint8Array(XLSX.write(wb, { bookType: "xlsx", type: "array", compression: true }));
        const finalBytes = await embedPngsIntoXlsx(rawBytes, sheetDrawings);
        if (requestedRevision !== dataRevision) {
          setMessage('<span class="bad">Dữ liệu đã thay đổi trong lúc xuất. Hãy kiểm tra lại rồi xuất lại.</span>');
          return;
        }
        const day = (report.cutoffDate || "").replace(/-/g, "") || "HMED";
        const fileName = `Tong_hop_HMED_${day}.xlsx`;
        const saved = await saveBinaryFile(
          finalBytes,
          fileName,
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        );
        if (saved === false) setMessage("Đã hủy lưu tệp.");
        else setMessage(`<span class="good">✓ Đã xuất file Excel tổng hợp kèm ảnh biểu đồ PNG (${esc(fileName)}).</span>`);
      } catch (err) {
        setMessage(`<span class="bad">Lỗi khi xuất Excel HMED: ${esc(err.message)}</span>`);
      }
    });
  }

  // ---------- PowerPoint Export (PptxGenJS) ----------
  function exportPpt() {
    return enqueueHmedExport("hmedExportPptBtn", "Đang tạo slide…", async (report, requestedRevision) => {
      try {
        await ensurePptx();
        if (requestedRevision !== dataRevision) {
          setMessage('<span class="bad">Dữ liệu đã thay đổi trong lúc xuất. Hãy kiểm tra lại rồi xuất lại.</span>');
          return;
        }
        const pptx = new window.PptxGenJS();
        pptx.layout = "LAYOUT_WIDE";
        pptx.title = "Phân tích điều trị HMED";
        const { kpi, cutoffDate, quality, insights } = report;
        const tierMeta = window.HEADBridge?.getTierMeta?.();
        const tierLabel = tierMeta?.fullLabel || ns.variant;
        const filterTxt = getFilterSummaryRows().map(([k, v]) => `${k}: ${v}`).join(" · ") || "Toàn bộ dữ liệu HMED";
        const footer = `Nguồn: HMED · HEAD v${ns.version} (${tierLabel}) · Ngày chốt ${fmtIsoVi(cutoffDate)}`;

        // Slide 1: Cover
        const sCover = pptx.addSlide();
        sCover.background = { color: "0F2A4A" };
        sCover.addText("PHÂN TÍCH ĐIỀU TRỊ ARV — HMED", {
          x: 0.7, y: 1.8, w: 11.9, h: 1.0, fontFace: "Arial", fontSize: 32, bold: true, color: "FFFFFF",
        });
        sCover.addText(`Ngày chốt số liệu: ${fmtIsoVi(cutoffDate)} · Tổng số hồ sơ: ${fmtInt(kpi.total)} BN`, {
          x: 0.7, y: 3.0, w: 11.9, h: 0.6, fontFace: "Arial", fontSize: 18, color: "B7D3F6",
        });
        sCover.addText(`Phạm vi lọc: ${filterTxt}`, {
          x: 0.7, y: 3.8, w: 11.9, h: 0.9, fontFace: "Arial", fontSize: 13, color: "DDE6F0",
        });
        sCover.addText(
          buildPptSourceLine({
            sources: rawMeta.files || [],
            dedupSummary: {
              mergedPatientsCount: rawMeta.mergedPatientsCount || 0,
              transferMergedCount: rawMeta.transferMergedCount || 0,
              transferMergedByKey: rawMeta.transferMergedByKey || null,
              suspectedDuplicates: rawMeta.suspectedDuplicates || 0,
              suspectedByReason: rawMeta.suspectedByReason || null,
            },
          }),
          { x: 0.7, y: 4.85, w: 11.9, h: 1.1, fontFace: "Arial", fontSize: 11.5, color: "B7D3F6" },
        );
        sCover.addText(`HEAD v${ns.version} (${tierLabel}) · Chỉ số tổng hợp, không định danh`, {
          x: 0.7, y: 6.6, w: 11.9, h: 0.4, fontFace: "Arial", fontSize: 11, color: "9BB3CC",
        });

        // Slide 2: 10 KPIs
        const sKpi = pptx.addSlide();
        sKpi.background = { color: "FFFFFF" };
        sKpi.addText("Tổng quan chỉ số điều trị HMED", {
          x: 0.5, y: 0.3, w: 12.3, h: 0.5, fontFace: "Arial", fontSize: 22, bold: true, color: "0F2A4A",
        });
        sKpi.addText(`Ngày chốt ${fmtIsoVi(cutoffDate)} · ${filterTxt}`, {
          x: 0.5, y: 0.8, w: 12.3, h: 0.35, fontFace: "Arial", fontSize: 11, color: "46556A",
        });
        const kpiItems = [
          ["Tổng BN", fmtInt(kpi.total), "173D66"],
          ["Đang điều trị (tại chỗ)", fmtInt(kpi.active), "1BAF7A"],
          ["Chuyển đến (đang ĐT)", fmtInt(kpi.transferredIn), "2A78D6"],
          ["Chuyển đi", fmtInt(kpi.transferredOut), "EDA100"],
          ["Bỏ trị / Mất dấu", fmtInt(kpi.lost), "EB6834"],
          ["Thiếu ngày khám", fmtInt(kpi.missingVisit), "6250D6"],
          ["Tử vong", fmtInt(kpi.deaths), "E34948"],
          ["Chưa có đợt ĐT", fmtInt(kpi.noEpisode), "8795A6"],
          ["Mới điều trị trong kỳ", fmtInt(kpi.newInPeriod), "2A78D6"],
          ["% XN TLVR (12 tháng)", fmtRate(kpi.vl12mPct), "2A78D6"],
          ["% ức chế TLVR", fmtRate(kpi.vlSuppressedPct), "008300"],
        ];
        kpiItems.forEach(([lbl, val, col], idx) => {
          const colIdx = idx % 6;
          const rowIdx = Math.floor(idx / 6);
          const x = 0.5 + colIdx * 2.08;
          const y = 1.5 + rowIdx * 2.4;
          sKpi.addShape(pptx.ShapeType.rect, { x, y, w: 1.94, h: 2.05, fill: { color: "F6F8FB" }, line: { color: "DDE3EA" } });
          sKpi.addShape(pptx.ShapeType.rect, { x, y, w: 1.94, h: 0.08, fill: { color: col } });
          sKpi.addText(lbl, { x: x + 0.1, y: y + 0.22, w: 1.74, h: 0.55, fontFace: "Arial", fontSize: 10.5, bold: true, color: "46556A" });
          sKpi.addText(val, { x: x + 0.1, y: y + 0.9, w: 1.74, h: 0.7, fontFace: "Arial", fontSize: 22, bold: true, color: "0F2A4A" });
        });
        sKpi.addText(footer, { x: 0.5, y: 7.1, w: 12.3, h: 0.3, fontFace: "Arial", fontSize: 9, color: "6B7889" });

        // Chart slides
        const mapPng = await captureMapPng();
        if (requestedRevision !== dataRevision) {
          setMessage('<span class="bad">Dữ liệu đã thay đổi trong lúc xuất. Hãy kiểm tra lại rồi xuất lại.</span>');
          return;
        }
        const lightBag = captureLightCharts();
        const chartDefs = [
          ["trend", "Xu hướng bệnh nhân mới bắt đầu ARV", $("hmedTrendSub")?.textContent || ""],
          ["status", "Cơ cấu 7 trạng thái điều trị", "Phân nhóm loại trừ lẫn nhau (tổng 7 nhóm = Tổng BN)"],
          ["facility", "Trạng thái điều trị theo cơ sở (OPC)", $("hmedFacilitySub")?.textContent || ""],
          ["pyramid", "Tháp tuổi – giới BN đang quản lý", $("hmedPyramidSub")?.textContent || ""],
          ["risk", "Phân bố theo nhóm đối tượng", "Chuẩn hóa theo 16 nhóm đối tượng"],
          ["retention", "Giữ chân điều trị 6 / 12 / 24 tháng theo cohort", "Nhóm Bệnh nhân mới đủ thời gian quan sát tính đến ngày chốt"],
          ["overdue", "Quá hạn tái khám theo khoảng ngày", $("hmedOverdueSub")?.textContent || ""],
          ["vl", "Xét nghiệm tải lượng vi rút (TLVR) theo năm", "Số có XN, ức chế (<1.000) và không phát hiện"],
          ["tb", "Sàng lọc và điều trị lao", "Bằng chứng sàng lọc lao và điều trị lao"],
          ...(report.ltbi.hasData ? [["ltbi", "Điều trị lao tiềm ẩn (TPT)", "Số BN điều trị và hoàn thành lao tiềm ẩn"]] : []),
          ["province", "Phân bố BN đang điều trị theo tỉnh thường trú", `Trong tỉnh: ${fmtInt(report.jurisdiction.inProvince)} · Ngoại tỉnh: ${fmtInt(report.jurisdiction.outProvince)}`],
          ["map", "Bản đồ xã/phường BN đang điều trị (HMED)", $("hmedMapStatus")?.textContent || ""],
        ];

        let slideCount = 2;
        for (const [key, title, sub] of chartDefs) {
          const img = key === "map" ? mapPng : captureChartPng(key, lightBag);
          if (!img) continue;
          slideCount++;
          const s = pptx.addSlide();
          s.background = { color: "FFFFFF" };
          s.addText(title, { x: 0.45, y: 0.25, w: 12.4, h: 0.48, fontFace: "Arial", fontSize: 20, bold: true, color: "0F2A4A" });
          s.addText(sub, { x: 0.45, y: 0.74, w: 12.4, h: 0.35, fontFace: "Arial", fontSize: 11.5, color: "46556A" });
          const maxW = 12.3;
          const maxH = 5.65;
          let w = maxW;
          let h = w * img.ratio;
          if (h > maxH) {
            h = maxH;
            w = h / img.ratio;
          }
          s.addImage({ data: img.dataUrl, x: 0.5 + (maxW - w) / 2, y: 1.22, w, h });
          s.addText(`${footer} · Trang ${slideCount}`, { x: 0.45, y: 7.1, w: 12.4, h: 0.3, fontFace: "Arial", fontSize: 9, color: "6B7889" });
        }

        // Final slide: Quality & Key Insights
        slideCount++;
        const sEnd = pptx.addSlide();
        sEnd.background = { color: "FFFFFF" };
        sEnd.addText("Chất lượng dữ liệu & Nhận định rà soát HMED", {
          x: 0.45, y: 0.25, w: 12.4, h: 0.48, fontFace: "Arial", fontSize: 20, bold: true, color: "0F2A4A",
        });
        const qRows = [
          ["Tiêu chí chất lượng", "Số HS", "Tỷ lệ"],
          ["Thiếu năm sinh", fmtInt(quality.missingBirthYear), fmtPct(quality.missingBirthYear, quality.total)],
          ["Thiếu ĐC thường trú", fmtInt(quality.missingPermanentAddress), fmtPct(quality.missingPermanentAddress, quality.total)],
          ["Thiếu ĐC tạm trú", fmtInt(quality.missingCurrentAddress), fmtPct(quality.missingCurrentAddress, quality.total)],
          ["Thiếu nhóm đối tượng", fmtInt(quality.missingRisk), fmtPct(quality.missingRisk, quality.total)],
          ["Ngày hẹn < Ngày khám", fmtInt(quality.appointmentBeforeVisit), fmtPct(quality.appointmentBeforeVisit, quality.total)],
          ["Ngày KT thiếu lý do", fmtInt(quality.endDateNoReason), fmtPct(quality.endDateNoReason, quality.total)],
          ["CMND 9 số cần đổi CCCD", fmtInt(quality.cmnd9), fmtPct(quality.cmnd9, quality.total)],
          ["CCCD sai cấu trúc", fmtInt(quality.cccdInvalidTotal), fmtPct(quality.cccdInvalidTotal, quality.total)],
        ];
        sEnd.addTable(qRows, {
          x: 0.45, y: 0.95, w: 5.5, fontSize: 10.5, fontFace: "Arial",
          border: { pt: 0.5, color: "DDE3EA" },
          fill: { color: "FFFFFF" },
          color: "1B2733",
        });
        const insText = insights
          .slice(0, 4)
          .map((it) => `• ${it.title}\n  Dữ kiện: ${it.fact}\n  Câu hỏi: ${it.question}`)
          .join("\n\n");
        sEnd.addText(insText, {
          x: 6.2, y: 0.95, w: 6.65, h: 5.85, fontFace: "Arial", fontSize: 10, color: "1B2733", valign: "top",
        });
        sEnd.addText(`${footer} · Trang ${slideCount}`, { x: 0.45, y: 7.1, w: 12.4, h: 0.3, fontFace: "Arial", fontSize: 9, color: "6B7889" });

        const day = (cutoffDate || "").replace(/-/g, "") || "HMED";
        const fileName = `Trinh_chieu_HMED_${day}.pptx`;
        const blob = await pptx.write({ outputType: "blob" });
        if (requestedRevision !== dataRevision) {
          setMessage('<span class="bad">Dữ liệu đã thay đổi trong lúc xuất. Hãy kiểm tra lại rồi xuất lại.</span>');
          return;
        }
        const saved = await saveBinaryFile(
          blob,
          fileName,
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        );
        if (saved === false) setMessage("Đã hủy lưu tệp.");
        else setMessage(`<span class="good">✓ Đã xuất ${slideCount} slide trình chiếu (${esc(fileName)}).</span>`);
      } catch (err) {
        setMessage(`<span class="bad">Lỗi khi xuất slide HMED: ${esc(err.message)}</span>`);
      }
    });
  }

  // ---------- Unified File Picker & Dropzone (delegates to HEADLinkUI) ----------
  function triggerPickHmed(mode = "replace") {
    if (window.HEADLinkUI) {
      if (window.HEADLinkUI.isBusy?.()) {
        setMessage("Đang xử lý, vui lòng đợi…", !rawPatients.length);
        return;
      }
      if (mode === "append" && typeof window.HEADLinkUI.addHmed === "function") {
        window.HEADLinkUI.addHmed();
        return;
      }
      if (typeof window.HEADLinkUI.pickHmed === "function") {
        window.HEADLinkUI.pickHmed();
        return;
      }
    }
    const targetId = mode === "append" ? "lk-hmed-add" : "lk-hmed";
    const lkHmed = document.getElementById(targetId) || document.getElementById("lk-hmed");
    if (lkHmed) {
      lkHmed.value = "";
      lkHmed.click();
      return;
    }
    const input = $("hmedFileInput");
    if (input) {
      input.dataset.mode = mode;
      input.value = "";
      input.click();
    }
  }

  async function handleLocalFiles(fileList, mode = "append") {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (window.HEADLinkUI && typeof window.HEADLinkUI.loadHmedFiles === "function") {
      await window.HEADLinkUI.loadHmedFiles(files, { mode });
      return;
    }
    const isEmpty = !rawPatients.length;
    setMessage("Đang đọc và phân tích file HMED…", isEmpty);
    try {
      await ensureXlsx();
      const XLSX = window.XLSX;
      const workbooks = [];
      const names = [];
      for (const f of files) {
        const ab = await f.arrayBuffer();
        const wb = XLSX.read(new Uint8Array(ab), { type: "array" });
        workbooks.push(wb);
        names.push(f.name);
      }
      const parsed = parseHmedFiles(workbooks, { xlsx: XLSX, link: window.HEADLink, fileNames: names, dedupWithinFile: true });
      let nextCutoff = parsed.meta.maxVisitDate;
      try {
        const hd = (window.HEADData = window.HEADData || {});
        if (!Object.isFrozen(hd)) {
          hd.hmed = { patients: parsed.patients, meta: parsed.meta };
          hd.hmedMeta = parsed.meta;
          hd.hmedFiles = names;
          if (!hd.cutoff) hd.cutoff = parsed.meta.maxVisitDate;
          nextCutoff = hd.cutoff;
        }
      } catch {
        // window.HEADData may be frozen by linkage module
      }

      document.dispatchEvent(
        new CustomEvent("head:data-changed", {
          detail: { source: "hmed", hmed: parsed.patients, cutoff: nextCutoff },
        }),
      );
      ingestData(parsed.patients, parsed.meta, nextCutoff);
      setMessage(
        `<span class="good">✓ ${esc(formatMultiSummary(parsed.meta, parsed.patients.length))} (ngày chốt ${fmtIsoVi(currentCutoff)}).</span>`,
        false,
      );
    } catch (err) {
      setMessage(`<span class="bad">Không đọc được file HMED: ${esc(err.message)}</span>`, isEmpty);
    }
  }

  function bindDropzone(el) {
    if (!el) return;
    el.addEventListener("dragover", (ev) => {
      ev.preventDefault();
      el.classList.add("hmed-dragover");
    });
    el.addEventListener("dragleave", (ev) => {
      if (!el.contains(ev.relatedTarget)) el.classList.remove("hmed-dragover");
    });
    el.addEventListener("drop", (ev) => {
      ev.preventDefault();
      el.classList.remove("hmed-dragover");
      const files = ev.dataTransfer?.files;
      if (files && files.length) handleLocalFiles(files, "append");
    });
  }

  // ---------- DOM Event Bindings ----------
  $("hmedPickBtn").addEventListener("click", () => triggerPickHmed("replace"));
  $("hmedLoadBtn").addEventListener("click", () => triggerPickHmed("replace"));
  if ($("hmedAddBtn")) $("hmedAddBtn").addEventListener("click", () => triggerPickHmed("append"));
  if ($("hmedAddBtnInline")) $("hmedAddBtnInline").addEventListener("click", () => triggerPickHmed("append"));
  if ($("hmedClearFilesBtn")) {
    $("hmedClearFilesBtn").addEventListener("click", () => {
      if (window.HEADLinkUI?.clearHmedFiles) window.HEADLinkUI.clearHmedFiles();
    });
  }
  if ($("hmedFilesList")) {
    $("hmedFilesList").addEventListener("click", (ev) => {
      const btn = ev.target.closest("button[data-remove-hmed-file]");
      if (btn && !btn.disabled && window.HEADLinkUI?.removeHmedFile) {
        window.HEADLinkUI.removeHmedFile(btn.dataset.removeHmedFile);
      }
    });
  }
  bindDropzone($("hmedEmptyState"));
  bindDropzone($("hmedFilesPanel"));
  $("hmedFileInput").addEventListener("change", (ev) => {
    const mode = ev.target.dataset.mode === "replace" ? "replace" : "append";
    handleLocalFiles(ev.target.files, mode);
    ev.target.value = "";
  });
  $("hmedExportExcelBtn").addEventListener("click", exportExcel);
  $("hmedExportPptBtn").addEventListener("click", exportPpt);

  $("hmedResetBtn").addEventListener("click", () => {
    if (!preparedData) return;
    filtersUi.facility?.reset();
    filtersUi.province?.reset();
    cascadeCommunes(false);
    filtersUi.sex?.reset();
    filtersUi.age?.reset();
    filtersUi.risk?.reset();
    $("hmed_fArvFrom").value = "";
    $("hmed_fArvTo").value = "";
    selectedMapProv = "";
    scheduleFilterRender();
  });

  $("hmedFilterToggleBtn").addEventListener("click", () => {
    const collapsed = $("hmedFilterPanel").classList.toggle("collapsed");
    $("hmedFilterToggleBtn").textContent = collapsed ? "Mở rộng" : "Thu gọn";
  });

  $("hmed_fArvFrom").addEventListener("change", scheduleFilterRender);
  $("hmed_fArvTo").addEventListener("change", scheduleFilterRender);

  $("hmedTrendMode").addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-mode]");
    if (!btn) return;
    trendMode = btn.dataset.mode;
    $("hmedTrendMode")
      .querySelectorAll("button[data-mode]")
      .forEach((b) => b.classList.toggle("on", b.dataset.mode === trendMode));
    if (isActive && lastReport) renderCharts(lastReport);
  });

  $("hmedMapProvinceSel").addEventListener("change", (ev) => {
    selectedMapProv = ev.target.value;
    if (isActive && lastReport) renderMapSection(lastReport);
  });

  $("hmedCutoffLocalInput").addEventListener("change", (ev) => {
    const val = ev.target.value;
    if (!val || !rawPatients.length) return;
    try {
      const hd = (window.HEADData = window.HEADData || {});
      if (!Object.isFrozen(hd)) hd.cutoff = val;
    } catch {
      // ignore if frozen
    }
    document.dispatchEvent(new CustomEvent("head:data-changed", { detail: { source: "hmed-cutoff", cutoff: val } }));
    ingestData(rawPatients, rawMeta, val);
  });

  document.addEventListener("head:theme-changed", () => {
    if (!preparedData) return;
    if (isActive && lastReport) {
      if (typeof window.Chart === "function") renderCharts(lastReport, false);
      renderMapSection(lastReport);
    } else {
      dirty = true;
    }
  });

  // Listen to global head:data-changed (Codex source panel & other modules)
  document.addEventListener("head:data-changed", () => {
    const extracted = readFromHeadData();
    if (extracted) {
      ingestData(extracted.patients, extracted.meta, extracted.cutoff);
    } else {
      if (rawPatients.length || lastSourceSig) dataRevision++;
      rawPatients = [];
      rawMeta = { lastNotice: window.HEADLinkUI?.getLastHmedNotice?.() || null };
      preparedData = null;
      lastReport = null;
      lastSourceSig = "";
      renderFilesPanel();
      syncCutoffUi();
      syncVisibility();
    }
  });

  // ---------- Tab Integration (without touching src/app.js) ----------
  const tabBtn = document.getElementById("tabHmed");
  const tabsBar = document.getElementById("tabs");
  const CORE_TABS = new Set(["dash", "quality", "problem", "report"]);
  const coreElementsToHide = ["emptyState", "filterPanel", "fSummary"];

  function syncActiveState() {
    if (!tabBtn) return;
    const active = tabBtn.classList.contains("active");
    if (active === isActive) return;
    isActive = active;

    if (active) {
      const hideCoreChrome = () => {
        if (!isActive) return;
        for (const id of coreElementsToHide) {
          const el = document.getElementById(id);
          if (el) el.style.display = "none";
        }
      };
      hideCoreChrome();
      queueMicrotask(hideCoreChrome);
      rootEl.hidden = false;
      const extracted = readFromHeadData();
      if (extracted) {
        ingestData(extracted.patients, extracted.meta, extracted.cutoff);
      } else {
        syncCutoffUi();
        syncVisibility();
      }
      if (preparedData && dirty) {
        renderAll();
      } else if (preparedData) {
        Object.values(charts).forEach((c) => c && c.resize && c.resize());
      }
    } else {
      rootEl.hidden = true;
      // Only restore core HIV INFO chrome when switching to one of the 4 core tabs,
      // so sibling modules (TT05, linkage, A6) keep their hidden state intact.
      queueMicrotask(() => {
        const curTab = document.querySelector("#tabs .tab.active")?.dataset?.tab;
        if (CORE_TABS.has(curTab)) {
          for (const id of coreElementsToHide) {
            const el = document.getElementById(id);
            if (el) el.style.display = "";
          }
        }
      });
    }
  }

  if (tabsBar) {
    tabsBar.addEventListener("click", () => {
      queueMicrotask(syncActiveState);
    });
  }
  if (tabBtn && typeof MutationObserver !== "undefined") {
    const obs = new MutationObserver(() => {
      syncActiveState();
    });
    obs.observe(tabBtn, { attributes: true, attributeFilter: ["class"] });
  }

  // Initial passive check in case window.HEADData already exists at load
  const initial = readFromHeadData();
  if (initial) {
    ingestData(initial.patients, initial.meta, initial.cutoff);
  }

  ns.open = () => tabBtn && tabBtn.click();
  ns.refresh = () => {
    const extracted = readFromHeadData();
    if (extracted) ingestData(extracted.patients, extracted.meta, extracted.cutoff);
    else if (preparedData && isActive) renderAll();
  };
  ns.getReport = () => lastReport;
  ns.exportExcel = exportExcel;
  ns.exportPpt = exportPpt;
})();

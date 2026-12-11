(() => {
  "use strict";

  const globalScope = typeof window !== "undefined" ? window : globalThis;
  const ns = globalScope.HEADTT05 || (globalScope.HEADTT05 = {});
  ns.variant = "__VARIANT__";
  ns.version = "__VERSION__";

  const FONT_FAMILY = 'Aptos, "Segoe UI", Roboto, Arial, sans-serif';
  const NEWDISP = { "Hồ Chí Minh": "TP. Hồ Chí Minh", "Cần Thơ": "TP. Cần Thơ" };
  const disp = (n) => NEWDISP[n] || n;
  const slugVi = (s) =>
    String(s ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
  const GROUPS = [
    ["ma_tuy", "Người sử dụng ma túy"],
    ["ban_dam", "Người bán dâm"],
    ["msm", "MSM"],
    ["tg", "TG"],
    ["ban_tinh", "Bạn tình/vợ chồng NN HIV"],
    ["khac", "Đối tượng khác"],
  ];
  const SVC = {
    bkt: "Nhận bơm kim tiêm",
    bcs: "Nhận bao cao su",
    cbt: "Nhận chất bôi trơn",
  };
  const MERGE_FROM = [2025, 3];
  const RULETXT = {
    SUM: "tổng 4 quý",
    Q4: "lấy quý IV",
    Q1: "lấy quý I (số đầu năm)",
    UNDEF: "chưa xác định quy tắc tổng hợp",
  };
  const RULEVN = {
    SUM: "Tổng 4 quý",
    Q4: "Quý IV",
    Q1: "Quý I (số đầu năm)",
    UNDEF: "Chưa xác định quy tắc tổng hợp",
  };
  const STX = {
    undef: "Chưa xác định quy tắc tổng hợp",
    noQ4: "Chưa có số liệu quý IV",
    noQ1: "Chưa có số liệu quý I",
    nodata: "–",
  };

  const pk = (y, q) => `${y}-${q}`;
  const isY = (p) => typeof p === "string" && p[0] === "Y";
  const pY = (p) => (isY(p) ? +p.slice(1) : +p.split("-")[0]);
  const pQ = (p) => (isY(p) ? 1 : +p.split("-")[1]);
  const pOrd = (p) => pY(p) * 10 + pQ(p);
  const preMerger = (p) => pOrd(p) < MERGE_FROM[0] * 10 + MERGE_FROM[1];
  const prevP = (p) => (pQ(p) === 1 ? pk(pY(p) - 1, 4) : pk(pY(p), pQ(p) - 1));
  const yearLabel = (y, qs) =>
    qs.length === 4
      ? String(y)
      : `${y} (${qs.length === 1 ? "Q" + qs[0] : "Q" + qs[0] + "–Q" + qs[qs.length - 1]})*`;

  const nf = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
  const fmt = (v) => (v == null || Number.isNaN(v) ? "–" : nf.format(Math.round(v)));
  const pct = (a, b) => (a == null || b == null || !b ? null : (a / b) * 100);
  const fp = (v) => (v == null || !Number.isFinite(v) ? "Không tính được" : v.toFixed(1).replace(".", ",") + "%");
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const OLD2NEW_ALL = Object.freeze({
    "An Giang": "An Giang",
    "Bà Rịa - Vũng Tàu": "Hồ Chí Minh",
    "Bạc Liêu": "Cà Mau",
    "Bắc Giang": "Bắc Ninh",
    "Bắc Kạn": "Thái Nguyên",
    "Bắc Ninh": "Bắc Ninh",
    "Bến Tre": "Vĩnh Long",
    "Bình Dương": "Hồ Chí Minh",
    "Bình Định": "Gia Lai",
    "Bình Phước": "Đồng Nai",
    "Bình Thuận": "Lâm Đồng",
    "Cà Mau": "Cà Mau",
    "Cao Bằng": "Cao Bằng",
    "Cần Thơ": "Cần Thơ",
    "Đà Nẵng": "Đà Nẵng",
    "Đắk Lắk": "Đắk Lắk",
    "Đắk Nông": "Lâm Đồng",
    "Điện Biên": "Điện Biên",
    "Đồng Nai": "Đồng Nai",
    "Đồng Tháp": "Đồng Tháp",
    "Gia Lai": "Gia Lai",
    "Hà Giang": "Tuyên Quang",
    "Hà Nam": "Ninh Bình",
    "Hà Nội": "Hà Nội",
    "Hà Tĩnh": "Hà Tĩnh",
    "Hải Dương": "Hải Phòng",
    "Hải Phòng": "Hải Phòng",
    "Hậu Giang": "Cần Thơ",
    "Hoà Bình": "Phú Thọ",
    "Hồ Chí Minh": "Hồ Chí Minh",
    "Huế": "Huế",
    "Hưng Yên": "Hưng Yên",
    "Khánh Hòa": "Khánh Hòa",
    "Kiên Giang": "An Giang",
    "Kon Tum": "Quảng Ngãi",
    "Lai Châu": "Lai Châu",
    "Lạng Sơn": "Lạng Sơn",
    "Lào Cai": "Lào Cai",
    "Lâm Đồng": "Lâm Đồng",
    "Long An": "Tây Ninh",
    "Nam Định": "Ninh Bình",
    "Nghệ An": "Nghệ An",
    "Ninh Bình": "Ninh Bình",
    "Ninh Thuận": "Khánh Hòa",
    "Phú Thọ": "Phú Thọ",
    "Phú Yên": "Đắk Lắk",
    "Quảng Bình": "Quảng Trị",
    "Quảng Nam": "Đà Nẵng",
    "Quảng Ngãi": "Quảng Ngãi",
    "Quảng Ninh": "Quảng Ninh",
    "Quảng Trị": "Quảng Trị",
    "Sóc Trăng": "Cần Thơ",
    "Sơn La": "Sơn La",
    "Tây Ninh": "Tây Ninh",
    "Thái Bình": "Hưng Yên",
    "Thái Nguyên": "Thái Nguyên",
    "Thanh Hóa": "Thanh Hóa",
    "Tiền Giang": "Đồng Tháp",
    "Trà Vinh": "Vĩnh Long",
    "Tuyên Quang": "Tuyên Quang",
    "Vĩnh Long": "Vĩnh Long",
    "Vĩnh Phúc": "Phú Thọ",
    "Yên Bái": "Lào Cai",
  });
  const OLD_ALIASES = Object.freeze({
    "Thừa Thiên Huế": "Huế",
    "Thừa Thiên - Huế": "Huế",
    "Bắc Cạn": "Bắc Kạn",
  });
  const NEW_ALIASES = Object.freeze({
    "Thừa Thiên Huế": "Huế",
    "Thừa Thiên - Huế": "Huế",
  });

  const normS = (s) => String(s ?? "").normalize("NFC").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  const cleanName = (s) =>
    normS(s)
      .replace(/^(?:(?:thành\s+phố|tỉnh)\s+|tp\.\s*|tp\s+)/i, "")
      .replace(/\s*[-–—]\s*/g, " - ")
      .trim();
  const normTone = (s) =>
    s
      .replace(/oà/g, "òa")
      .replace(/oá/g, "óa")
      .replace(/oả/g, "ỏa")
      .replace(/oã/g, "õa")
      .replace(/oạ/g, "ọa")
      .replace(/uỳ/g, "ùy")
      .replace(/uý/g, "úy")
      .replace(/uỷ/g, "ủy")
      .replace(/uỹ/g, "ũy")
      .replace(/uỵ/g, "ụy");
  const provKey = (s) =>
    normTone(cleanName(s).toLowerCase())
      .replace(/đăk/g, "đắk")
      .replace(/lăk/g, "lắk")
      .replace(/đắc/g, "đắk")
      .replace(/lắc/g, "lắk")
      .replace(/[-–—.,;:]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const toNum = (v) => {
    if (v == null || v === "") return null;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    const x = parseFloat(String(v).replace(/,/g, ""));
    return Number.isNaN(x) ? null : x;
  };
  const G = (r, k) => (r && r[k] != null ? r[k] : null);
  const sum = (a, ...ks) => {
    let s = null;
    for (const k of ks) {
      const v = G(a, k);
      if (v != null) s = (s || 0) + v;
    }
    return s;
  };

  function mix(a, b, t) {
    const h = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
    const A = h(a);
    const B = h(b);
    return (
      "#" +
      A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("")
    );
  }

  function niceCeil(v) {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const m = v / p;
    return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10].find((x) => m <= x + 1e-9) * p;
  }

  const ALL_NEW_34 = Object.freeze(
    [...new Set(Object.values(OLD2NEW_ALL))].sort((a, b) => a.localeCompare(b, "vi")),
  );

  // ---------- pure calculation engine (also testable in Node) ----------
  function createEngine(DATA, META) {
    const KEYS = DATA.keys;
    const INFO = META.info;
    const OLD2NEW = META.old2new || OLD2NEW_ALL;
    const COLS = META.cols;
    const B6H = META.b6h;
    const RULE = (k) => (INFO[k] && INFO[k][4]) || "UNDEF";

    const oldLookup = new Map();
    const newLookup = new Map();
    const registerOld = (oldName, newName) => {
      const k = provKey(oldName);
      if (k) oldLookup.set(k, { nw: newName, old: oldName });
    };
    for (const [o, n] of Object.entries(OLD2NEW_ALL)) {
      registerOld(o, n);
      const nk = provKey(n);
      if (nk && !newLookup.has(nk)) newLookup.set(nk, n);
    }
    for (const [o, n] of Object.entries(OLD2NEW || {})) {
      registerOld(o, n);
      const nk = provKey(n);
      if (nk) newLookup.set(nk, n);
    }
    for (const [alias, canonicalOld] of Object.entries(OLD_ALIASES)) {
      const entry = oldLookup.get(provKey(canonicalOld));
      if (entry) oldLookup.set(provKey(alias), entry);
    }
    for (const [alias, canonicalNew] of Object.entries(NEW_ALIASES)) {
      const target = newLookup.get(provKey(canonicalNew));
      if (target) newLookup.set(provKey(alias), target);
    }

    const canonicalNew = (name) => {
      if (!name) return "";
      return newLookup.get(provKey(name)) || cleanName(name);
    };

    function getInstitutes() {
      const fromWindow = globalScope.__HEAD_TIERS_DATA__?.institutes?.list;
      const list = Array.isArray(fromWindow) && fromWindow.length ? fromWindow : META.institutes || [];
      return list.map((inst) => ({
        id: inst.id,
        name: inst.name,
        shortName: inst.shortName || inst.name,
        regionLabel: inst.regionLabel || "",
        provinces: (inst.provinces || []).map((p) => ({
          code: String(p.code || "").padStart(2, "0"),
          name: p.name,
          canonical: canonicalNew(p.name),
        })),
      }));
    }

    function findInstituteForProvince(provName, provCode) {
      const code = provCode ? String(provCode).padStart(2, "0") : "";
      const pkTarget = provName ? provKey(provName) : "";
      for (const inst of getInstitutes()) {
        if (
          inst.provinces.some(
            (p) => (code && p.code === code) || (pkTarget && (provKey(p.name) === pkTarget || provKey(p.canonical) === pkTarget)),
          )
        ) {
          return inst;
        }
      }
      return null;
    }

    let currentTier = null;

    function resolveScope(tierOverride) {
      const tier = tierOverride !== undefined ? tierOverride : currentTier;
      const insts = getInstitutes();
      if (!tier || !tier.id) {
        const legacyNews = Array.isArray(DATA.news) && DATA.news.length ? [...DATA.news] : [...ALL_NEW_34];
        const isLegacySubset = Array.isArray(DATA.news) && DATA.news.length > 0;
        return {
          mode: isLegacySubset ? "LEGACY" : "TW",
          tierId: null,
          primaryProvince: null,
          provinces: legacyNews,
          institute: null,
          regionLabel: "",
          regionProvinces: legacyNews,
          areaLabel: isLegacySubset ? `Tổng hợp ${legacyNews.length} tỉnh` : "Toàn quốc (34 tỉnh/TP · 4 Viện)",
          shortAreaLabel: isLegacySubset ? `${legacyNews.length} tỉnh` : "Toàn quốc",
          fileSlug: "Toan_quoc",
          totalLabel: isLegacySubset ? `Tổng ${legacyNews.length} tỉnh` : "Tổng cả nước",
        };
      }
      if (tier.id === "TINH") {
        const a = tier.area || {};
        const code = a.provinceCode ? String(a.provinceCode).padStart(2, "0") : "";
        let matchedProv = null;
        let inst = null;
        for (const it of insts) {
          const hit = it.provinces.find(
            (p) => (code && p.code === code) || (a.provinceName && provKey(p.name) === provKey(a.provinceName)),
          );
          if (hit) {
            matchedProv = hit;
            inst = it;
            break;
          }
        }
        const primaryProv = matchedProv ? matchedProv.canonical : canonicalNew(a.provinceName || "");
        const areaLabel = a.provinceName || (matchedProv ? matchedProv.name : disp(primaryProv));
        const regionLabel = inst ? `Vùng ${inst.shortName || inst.name}` : "";
        const regionProvinces = inst ? inst.provinces.map((p) => p.canonical) : primaryProv ? [primaryProv] : [];
        return {
          mode: "TINH",
          tierId: "TINH",
          primaryProvince: primaryProv,
          provinces: primaryProv ? [primaryProv] : [],
          institute: inst,
          regionLabel,
          regionProvinces,
          areaLabel,
          shortAreaLabel: areaLabel,
          fileSlug: slugVi(areaLabel) || "Tinh",
          totalLabel: areaLabel,
        };
      }
      if (tier.id === "VIEN") {
        const a = tier.area || {};
        const inst =
          insts.find((x) => x.id === a.institute) ||
          (tier.config?.selectedInstitute
            ? {
                ...tier.config.selectedInstitute,
                shortName: tier.config.selectedInstitute.shortName || tier.config.selectedInstitute.name,
                provinces: (tier.config.selectedInstitute.provinces || []).map((p) => ({
                  code: String(p.code || "").padStart(2, "0"),
                  name: p.name,
                  canonical: canonicalNew(p.name),
                })),
              }
            : null);
        const provs = inst ? inst.provinces.map((p) => p.canonical) : [];
        const areaLabel = inst ? inst.name : a.institute || "Viện khu vực";
        const shortName = inst ? inst.shortName || inst.name : areaLabel;
        const regionLabel = `Vùng ${shortName}`;
        return {
          mode: "VIEN",
          tierId: "VIEN",
          primaryProvince: null,
          provinces: provs,
          institute: inst,
          regionLabel,
          regionProvinces: provs,
          areaLabel,
          shortAreaLabel: shortName,
          fileSlug: slugVi(shortName) || "Vien",
          totalLabel: `Tổng ${regionLabel}`,
        };
      }
      return {
        mode: "TW",
        tierId: tier.id,
        primaryProvince: null,
        provinces: [...ALL_NEW_34],
        institute: null,
        regionLabel: "Cả nước",
        regionProvinces: [...ALL_NEW_34],
        areaLabel: "Toàn quốc (34 tỉnh/TP · 4 Viện)",
        shortAreaLabel: "Toàn quốc",
        fileSlug: "Toan_quoc",
        totalLabel: "Tổng cả nước",
      };
    }

    function setTier(tier) {
      currentTier = tier || null;
      return resolveScope();
    }

    let UNITS = [];
    let ROWS = new Map();
    let PERIODS = [];
    let uploadedRows = new Map();

    function refreshPeriods() {
      PERIODS = [...new Set([...ROWS.keys()].map((k) => k.split("|")[1]))].sort((a, b) => pOrd(a) - pOrd(b));
      return PERIODS;
    }

    function resetData() {
      UNITS = (DATA.units || []).map((u) => ({ ...u }));
      ROWS = new Map();
      for (const [u, p, v] of DATA.rows || []) ROWS.set(`${u}|${p}`, v);
      uploadedRows = new Map();
      refreshPeriods();
    }

    function unitIdx(nw, old) {
      let i = UNITS.findIndex((u) => u.new === nw && u.old === old);
      if (i < 0) {
        UNITS.push({ new: nw, old });
        i = UNITS.length - 1;
      }
      return i;
    }

    function addUploadedRows(list) {
      for (const r of list) {
        const u = unitIdx(r[0], r[1]);
        ROWS.set(`${u}|${r[2]}`, r[3]);
        uploadedRows.set(`${r[0]}|${r[1]}|${r[2]}`, r);
      }
      refreshPeriods();
      return uploadedRows.size;
    }

    function unitSetForProvinces(provList) {
      const allowed = new Set(provList || []);
      return new Set(UNITS.map((u, i) => (allowed.has(u.new) ? i : -1)).filter((i) => i >= 0));
    }

    function scopeUnits(state, tierOverride) {
      const sc = resolveScope(tierOverride);
      const allowed = new Set(sc.provinces);
      if (state && state.old) {
        const [n, o] = state.old.split("|");
        if (sc.tierId && !allowed.has(n)) return new Set();
        return new Set(UNITS.map((u, i) => (u.new === n && u.old === o ? i : -1)).filter((i) => i >= 0));
      }
      if (state && state.nw) {
        if (sc.tierId && !allowed.has(state.nw)) return new Set();
        return new Set(UNITS.map((u, i) => (u.new === state.nw ? i : -1)).filter((i) => i >= 0));
      }
      return unitSetForProvinces(sc.provinces);
    }

    function getScopeDataStatus(tierOverride) {
      const sc = resolveScope(tierOverride);
      const hasAnyData = ROWS.size > 0;
      const allProvsSet = new Set();
      for (const key of ROWS.keys()) {
        const ui = +key.slice(0, key.indexOf("|"));
        const u = UNITS[ui];
        if (u && u.new) allProvsSet.add(u.new);
      }
      const allowed = new Set(sc.provinces);
      const scopeProvs = sc.provinces.filter((p) => allProvsSet.has(p));
      const hasScopeData = scopeProvs.length > 0;
      return {
        scope: sc,
        hasAnyData,
        hasScopeData,
        scopeProvincesWithData: scopeProvs,
        allProvincesWithData: [...allProvsSet],
        allowed,
      };
    }

    function getPrimaryUnitOptions(tierOverride) {
      const sc = resolveScope(tierOverride);
      if (sc.mode === "TINH") {
        return {
          mode: "TINH",
          hasAllOption: false,
          allLabel: "",
          groups: [],
          provinces: sc.primaryProvince ? [sc.primaryProvince] : [],
        };
      }
      if (sc.mode === "VIEN") {
        return {
          mode: "VIEN",
          hasAllOption: true,
          allLabel: `Tất cả ${sc.provinces.length} tỉnh — ${sc.shortAreaLabel}`,
          groups: [],
          provinces: [...sc.provinces],
        };
      }
      if (sc.mode === "TW") {
        const insts = getInstitutes();
        return {
          mode: "TW",
          hasAllOption: true,
          allLabel: "Cả nước (34 tỉnh/TP)",
          groups: insts.map((inst) => ({
            id: inst.id,
            label: `${inst.shortName || inst.name} (${inst.provinces.length} tỉnh)`,
            provinces: inst.provinces.map((p) => p.canonical),
          })),
          provinces: [...ALL_NEW_34],
        };
      }
      return {
        mode: sc.mode,
        hasAllOption: true,
        allLabel: `Tất cả ${sc.provinces.length} tỉnh`,
        groups: [],
        provinces: [...sc.provinces],
      };
    }

    function aggUnits(us, p) {
      const out = {};
      let any = false;
      for (const u of us) {
        const v = ROWS.get(`${u}|${p}`);
        if (!v) continue;
        any = true;
        for (let i = 0; i < KEYS.length; i++) {
          const x = v[i];
          if (x == null) continue;
          out[KEYS[i]] = (out[KEYS[i]] || 0) + x;
        }
      }
      return any ? out : null;
    }

    function aggYear(us, y, onlyQs = [1, 2, 3, 4]) {
      const Q = {};
      const have = [];
      for (const q of onlyQs) {
        const a = aggUnits(us, pk(y, q));
        if (a) {
          Q[q] = a;
          have.push(q);
        }
      }
      if (!have.length) return null;
      const out = { __st: {}, __qs: have, __req: onlyQs };
      for (const k of KEYS) {
        const r = RULE(k);
        if (r === "UNDEF") {
          out.__st[k] = "undef";
          continue;
        }
        if (r === "Q4" || r === "Q1") {
          const q = r === "Q4" ? 4 : 1;
          const v = Q[q] ? G(Q[q], k) : null;
          if (v != null) out[k] = v;
          else out.__st[k] = Q[q] ? "nodata" : r === "Q4" ? "noQ4" : "noQ1";
          continue;
        }
        let sm = null;
        let n = 0;
        for (const q of have) {
          const v = G(Q[q], k);
          if (v != null) {
            sm = (sm || 0) + v;
            n++;
          }
        }
        if (sm == null) {
          out.__st[k] = "nodata";
          continue;
        }
        out[k] = sm;
        if (!(n === 4 && onlyQs.length === 4)) out.__st[k] = "partial";
      }
      return out;
    }

    function estFor(us, maxYear) {
      const byY = {};
      for (const [u, y, e] of DATA.est || []) {
        if (!us.has(u) || y > maxYear) continue;
        const o = byY[y] || (byY[y] = {});
        for (const [k, v] of Object.entries(e)) o[k] = (o[k] || 0) + v;
      }
      const ys = Object.keys(byY)
        .map(Number)
        .sort((a, b) => b - a);
      return ys.length ? { year: ys[0], v: byY[ys[0]] } : null;
    }

    function selQuarters(us, state) {
      const has = (p) => !!aggUnits(us, p);
      if (state.view !== "y" && state.rng !== "yq") {
        if (state.rng === "custom") {
          return {
            sel: PERIODS.filter((p) => pOrd(p) >= pOrd(state.from) && pOrd(p) <= pOrd(state.to) && has(p)),
            missing: [],
          };
        }
        const n = +state.rng || 5;
        const av = PERIODS.filter(has);
        return { sel: av.slice(-n), missing: [] };
      }
      const all = PERIODS.filter((p) => state.years.has(pY(p)) && state.qs.has(pQ(p)));
      return { sel: all.filter(has), missing: all.filter((p) => !has(p)) };
    }

    function provAgg(n, p, YV) {
      const set = new Set(UNITS.map((u, i) => (u.new === n ? i : -1)).filter((i) => i >= 0));
      return YV ? aggYear(set, pY(p)) : aggUnits(set, p);
    }

    function provPrev(n, p, YV, cur) {
      const set = new Set(UNITS.map((u, i) => (u.new === n ? i : -1)).filter((i) => i >= 0));
      if (!YV) return aggUnits(set, prevP(p));
      return cur ? aggYear(set, pY(p) - 1, cur.__qs.length === 4 ? [1, 2, 3, 4] : cur.__qs) : null;
    }

    function arvBalance(a) {
      const ks = [
        "b4_cuoi_ky_truoc",
        "b4_moi",
        "b4_dt_lai",
        "b4_chuyen_den",
        "b4_chuyen_di",
        "b4_bo_tri",
        "b4_tu_vong",
        "b4_dang_dt",
      ];
      if (ks.some((k) => G(a, k) == null)) return null;
      return (
        G(a, "b4_dang_dt") -
        (G(a, "b4_cuoi_ky_truoc") +
          G(a, "b4_moi") +
          G(a, "b4_dt_lai") +
          G(a, "b4_chuyen_den") -
          G(a, "b4_chuyen_di") -
          G(a, "b4_bo_tri") -
          G(a, "b4_tu_vong"))
      );
    }

    function computeComparison(p, YV, tierOverride) {
      const sc = resolveScope(tierOverride);
      if (!p) {
        return { scope: sc, show: false, items: [], primary: null, region: null, national: null, institutes: [] };
      }
      const aggForList = (list) => {
        const uniq = [...new Set(list || [])];
        let count = 0;
        for (const n of uniq) {
          if (provAgg(n, p, YV)) count++;
        }
        const set = unitSetForProvinces(uniq);
        const data = set.size ? (YV ? aggYear(set, pY(p)) : aggUnits(set, p)) : null;
        return { data, count, total: uniq.length };
      };

      const natRaw = aggForList(ALL_NEW_34);
      const isFull34 = natRaw.count === 34;
      const natLabel = isFull34 ? "Cả nước" : `${natRaw.count}/34 tỉnh có số liệu`;
      const national = {
        ...natRaw,
        isFull34,
        label: natLabel,
        kind: "national",
      };

      if (sc.mode === "TINH") {
        const primary = {
          ...aggForList(sc.primaryProvince ? [sc.primaryProvince] : []),
          label: sc.areaLabel || disp(sc.primaryProvince),
          canonical: sc.primaryProvince,
          kind: "primary",
        };
        const regionRaw = sc.institute ? aggForList(sc.regionProvinces) : null;
        const region = regionRaw
          ? {
              ...regionRaw,
              instituteId: sc.institute.id,
              label:
                regionRaw.count < regionRaw.total
                  ? `${sc.regionLabel} (${regionRaw.count}/${regionRaw.total} tỉnh)`
                  : sc.regionLabel,
              baseLabel: sc.regionLabel,
              kind: "region",
            }
          : null;
        const hasOtherInFile = national.count > (primary.count > 0 ? 1 : 0);
        const hasOtherInRegion = Boolean(region && region.count > (primary.count > 0 ? 1 : 0));
        const items = [];
        if (primary.data) items.push(primary);
        if (hasOtherInRegion && region?.data) items.push(region);
        if (hasOtherInFile && national.data) items.push(national);
        return {
          scope: sc,
          show: Boolean(primary.data && hasOtherInFile),
          items,
          primary,
          region,
          national,
          institutes: [],
        };
      }

      if (sc.mode === "VIEN") {
        const regionRaw = aggForList(sc.provinces);
        const region = {
          ...regionRaw,
          instituteId: sc.institute?.id || "",
          label:
            regionRaw.count < regionRaw.total
              ? `${sc.regionLabel} (${regionRaw.count}/${regionRaw.total} tỉnh)`
              : sc.regionLabel,
          baseLabel: sc.regionLabel,
          kind: "region",
        };
        const hasOtherProvinces = national.count > region.count;
        const items = [];
        if (region.data) items.push(region);
        if (hasOtherProvinces && national.data) items.push(national);
        return {
          scope: sc,
          show: Boolean(region.data && items.length >= 1),
          items,
          primary: null,
          region,
          national,
          institutes: [],
        };
      }

      if (sc.mode === "TW") {
        const insts = getInstitutes().map((inst) => {
          const provs = inst.provinces.map((x) => x.canonical);
          const raw = aggForList(provs);
          return {
            id: inst.id,
            name: inst.name,
            shortName: inst.shortName || inst.name,
            regionLabel: inst.regionLabel || "",
            label: raw.count < raw.total ? `${inst.shortName || inst.name} (${raw.count}/${raw.total} tỉnh)` : inst.shortName || inst.name,
            baseLabel: inst.shortName || inst.name,
            kind: "institute",
            ...raw,
          };
        });
        const items = [...insts.filter((x) => x.data), ...(national.data ? [national] : [])];
        return {
          scope: sc,
          show: Boolean(national.data),
          items,
          primary: null,
          region: null,
          national,
          institutes: insts,
        };
      }

      return { scope: sc, show: false, items: [], primary: null, region: null, national, institutes: [] };
    }

    function subUnits(p, state, tierOverride) {
      const sc = resolveScope(tierOverride);
      const out = [];
      if (state.old) {
        const [, o] = state.old.split("|");
        out.push([o, scopeUnits(state, tierOverride)]);
        return out;
      }
      if (state.nw) {
        if (preMerger(p)) {
          for (const [i, u] of UNITS.entries()) {
            if (u.new === state.nw && u.old) out.push([u.old, new Set([i])]);
          }
        }
        out.unshift([`Toàn tỉnh ${disp(state.nw)}`, scopeUnits(state, tierOverride)]);
        if (sc.mode === "TINH") {
          const cmp = computeComparison(p, false, tierOverride);
          if (cmp.region && cmp.region.count > 1) {
            out.push([cmp.region.label, unitSetForProvinces(sc.regionProvinces)]);
          }
          if (cmp.national && cmp.national.count > 1) {
            out.push([cmp.national.label, unitSetForProvinces(ALL_NEW_34)]);
          }
        }
        return out;
      }
      if (sc.mode === "TW") {
        const cmp = computeComparison(p, false, tierOverride);
        for (const inst of getInstitutes()) {
          const provs = inst.provinces.map((x) => x.canonical);
          const set = unitSetForProvinces(provs);
          if (set.size) out.push([inst.shortName || inst.name, set]);
        }
        if (cmp.national?.data) {
          out.push([cmp.national.label, unitSetForProvinces(ALL_NEW_34)]);
        }
        for (const nme of ALL_NEW_34) {
          const set = unitSetForProvinces([nme]);
          if (set.size && aggUnits(set, p)) out.push([disp(nme), set]);
        }
        return out;
      }
      if (sc.mode === "VIEN") {
        for (const nme of sc.provinces) {
          const set = unitSetForProvinces([nme]);
          out.push([disp(nme), set]);
        }
        out.push([sc.totalLabel, scopeUnits(state, tierOverride)]);
        const cmp = computeComparison(p, false, tierOverride);
        if (cmp.national && cmp.national.count > (cmp.region?.count || 0)) {
          out.push([cmp.national.label, unitSetForProvinces(ALL_NEW_34)]);
        }
        return out;
      }
      for (const nme of sc.provinces) {
        out.push([disp(nme), unitSetForProvinces([nme])]);
      }
      out.push([sc.totalLabel, scopeUnits(state, tierOverride)]);
      return out;
    }

    function computeKpis(state) {
      const us = scopeUnits(state);
      const YV = state.view === "y";
      let sel;
      let missing;
      let R;
      const YLABEL = {};
      if (YV) {
        R = {};
        sel = [...state.years]
          .sort((a, b) => a - b)
          .map((y) => {
            const a = aggYear(us, y);
            if (a) {
              R["Y" + y] = a;
              YLABEL["Y" + y] = yearLabel(y, a.__qs);
            }
            return "Y" + y;
          });
        missing = sel.filter((p) => !R[p]);
        sel = sel.filter((p) => R[p]);
      } else {
        ({ sel, missing } = selQuarters(us, state));
        R = Object.fromEntries(sel.map((p) => [p, aggUnits(us, p)]));
      }
      const lp = sel[sel.length - 1] || null;
      const KP = [
        ["b2_xn", "Người được XN HIV"],
        ["b2_duong", "Người XN HIV (+)"],
        ["b4_dang_dt", "BN đang điều trị ARV"],
        ["b3_dang_dt", "BN đang điều trị Methadone"],
        ["b8_dang_dt", "KH đang điều trị PrEP"],
        ["b9_nguoi_tt", "Lượt người được truyền thông"],
      ];
      const prevR = !lp
        ? null
        : YV
          ? aggYear(us, pY(lp) - 1, R[lp].__qs.length === 4 ? [1, 2, 3, 4] : R[lp].__qs)
          : aggUnits(us, prevP(lp));
      const QL = (p) => (isY(p) ? YLABEL[p] || String(pY(p)) : `Quý ${pQ(p)}/${pY(p)}`);
      const prevLbl = !lp
        ? ""
        : YV
          ? R[lp].__qs.length === 4
            ? String(pY(lp) - 1)
            : `cùng kỳ ${pY(lp) - 1}`
          : QL(prevP(lp));
      const kpis = lp
        ? KP.map(([k, label]) => {
            const v = G(R[lp], k);
            const pv = G(prevR, k);
            const deltaPct = v != null && pv ? ((v - pv) / pv) * 100 : null;
            const st = YV ? R[lp].__st[k] : null;
            return { key: k, label, value: v, prevValue: pv, deltaPct, status: st, period: lp, periodLabel: QL(lp), prevLabel: prevLbl };
          })
        : [];
      return { us, YV, sel, missing, R, YLABEL, lp, prevR, prevLbl, kpis };
    }

    function runChecks(r, q, est, pp, qlFn) {
      const QL = qlFn || ((p) => `Quý ${pQ(p)}/${pY(p)}`);
      const o = [];
      const add = (b, t, v, s, sl, n) => o.push({ b, t, v, s, sl, n });
      const grp = (t) => o.push({ group: t });
      const ch = (a, b) => (a == null || b == null || !b ? null : ((a - b) / b) * 100);
      const chs = (d, lim) =>
        d == null
          ? [null, ""]
          : Math.abs(d) > lim
            ? ["warn", `Biến động ${d > 0 ? "+" : ""}${fp(d)}`]
            : ["ok", `${d > 0 ? "+" : ""}${fp(d)}`];
      const E = (k) => (est ? est.v[k] : null);

      grp("1. Hoạt động can thiệp giảm tác hại");
      for (const [k, l, s] of [
        ["ma_tuy", "NSDMT nhận bơm kim tiêm", "bkt"],
        ["ban_dam", "Người bán dâm nhận bao cao su", "bcs"],
        ["msm", "MSM nhận bao cao su", "bcs"],
        ["tg", "TG nhận bao cao su", "bcs"],
      ]) {
        const v = pct(G(r, `b1_${k}_${s}`), E(k));
        add(
          "Bảng 1",
          `Độ bao phủ: ${l} / ước tính NCC`,
          `${fmt(G(r, `b1_${k}_${s}`))} / ${fmt(E(k))} = ${fp(v)}`,
          v == null ? "info" : v > 100 ? "warn" : v < 30 ? "bad" : v < 50 ? "warn" : "ok",
          v == null
            ? "Thiếu ước tính"
            : v > 100
              ? "Vượt ước tính – kiểm tra số người/số lượt"
              : v < 30
                ? "Bao phủ thấp"
                : v < 50
                  ? "Bao phủ chưa cao"
                  : "Đạt",
          `Số người nhận dịch vụ ÷ số ước tính NCC${est ? ` năm ${est.year}` : ""}. >100% nghi nhầm số lượt với số người hoặc ước tính chưa cập nhật.`,
        );
      }
      {
        const tot = sum(r, ...GROUPS.map(([k]) => `b1_${k}_bcs`));
        const v = pct(G(r, "b1_khac_bcs"), tot);
        add(
          "Bảng 1",
          'Tỷ lệ nhóm "Đối tượng khác" trong tổng số người nhận bao cao su',
          fp(v),
          v == null ? "info" : v > 30 ? "warn" : "ok",
          v == null ? "Không có số liệu" : v > 30 ? "Cao – rà soát phân loại" : "Bình thường",
          "Nhóm Khác ÷ tổng các nhóm (BCS). Ngưỡng tham khảo 30%.",
        );
      }

      grp("2. Tư vấn xét nghiệm HIV");
      {
        const v = pct(G(r, "b2_duong"), G(r, "b2_xn"));
        add("Bảng 2", "Tỷ lệ xét nghiệm HIV dương tính chung", fp(v), "info", "Theo dõi", "Số người XN (+) ÷ số người được XN. Xem theo nhóm ở bảng đối chiếu bên dưới.");
      }
      {
        const d = ch(G(r, "b2_xn"), G(q, "b2_xn"));
        const [s, sl] = chs(d, 30);
        add("Bảng 2", `Biến động số người được XN so với ${QL(pp)}`, `${fmt(G(r, "b2_xn"))} / ${fmt(G(q, "b2_xn"))}`, s, sl || "Không có quý trước", "Ngưỡng tham khảo ±30%.");
      }
      {
        const v = G(r, "b2_luot_xn");
        const x = G(r, "b2_xn");
        add(
          "Bảng 2",
          "Số lượt XN so với số người XN",
          `${fmt(v)} lượt / ${fmt(x)} người`,
          v == null || x == null ? "info" : v < x ? "bad" : "ok",
          v == null || x == null ? "Không có số liệu" : v < x ? "Số lượt nhỏ hơn số người" : "Hợp lệ",
          "Số lượt phải ≥ số người.",
        );
      }

      grp("3. Điều trị Methadone");
      {
        const d = ch(G(r, "b3_dang_dt"), G(q, "b3_dang_dt"));
        const [s, sl] = chs(d, 10);
        add("Bảng 3", `BN đang điều trị so với ${QL(pp)}`, `${fmt(G(r, "b3_dang_dt"))} / ${fmt(G(q, "b3_dang_dt"))}`, s, sl || "Không có quý trước", "Ngưỡng tham khảo ±10%.");
      }
      {
        const v = pct(G(r, "b3_hiv"), G(r, "b3_dang_dt"));
        add("Bảng 3", "Tỷ lệ BN HIV (+) trong số đang điều trị", fp(v), "info", "Theo dõi", "Số BN HIV (+) ÷ số BN đang điều trị.");
      }
      {
        const v = pct(G(r, "b3_bo_tri"), G(r, "b3_dang_dt"));
        const w = pct(G(q, "b3_bo_tri"), G(q, "b3_dang_dt"));
        add(
          "Bảng 3",
          "Tỷ lệ bỏ trị trong kỳ",
          `${fp(v)} (kỳ trước ${fp(w)})`,
          v == null ? "info" : w != null && v > w * 1.2 ? "warn" : "ok",
          v == null ? "Không có số liệu" : w != null && v > w * 1.2 ? "Tăng so với kỳ trước" : "Ổn định",
          "Số bỏ trị ÷ số đang điều trị.",
        );
      }

      grp("4. Quản lý điều trị ARV");
      {
        const v = pct(G(r, "b4_moi"), G(r, "b2_duong"));
        add(
          "Bảng 4",
          "Tỷ lệ kết nối điều trị ARV (mục tiêu 90 thứ hai)",
          `${fmt(G(r, "b4_moi"))} / ${fmt(G(r, "b2_duong"))} = ${fp(v)}`,
          v == null ? "info" : v >= 90 ? "ok" : "bad",
          v == null ? "Không có số liệu" : v >= 90 ? "Đạt ≥ 90%" : "Chưa đạt 90%",
          "BN bắt đầu ARV lần đầu (Bảng 4) ÷ số HIV (+) mới phát hiện cùng kỳ (Bảng 2). Đối chiếu HIV INFO.",
        );
      }
      {
        const a = G(r, "b4_cuoi_ky_truoc");
        const b = G(q, "b4_dang_dt");
        const d = a == null || b == null ? null : a - b;
        add(
          "Bảng 4",
          `‘Cuối kỳ báo cáo trước’ khớp với ‘đang điều trị’ cuối ${QL(pp)}`,
          `${fmt(a)} / ${fmt(b)}`,
          d == null ? "info" : d === 0 ? "ok" : "bad",
          d == null ? "Không có quý trước" : d === 0 ? "Khớp" : `Lệch ${d > 0 ? "+" : ""}${fmt(d)}`,
          "Bảng 4 cột ‘cuối kỳ báo cáo trước’ kỳ này = ‘hiện đang điều trị’ kỳ trước.",
        );
      }
      {
        const d = arvBalance(r);
        add(
          "Bảng 4",
          "Cân đối số BN trong kỳ",
          d == null ? "–" : `${d > 0 ? "+" : ""}${fmt(d)}`,
          d == null ? "info" : d === 0 ? "ok" : "bad",
          d == null ? "Thiếu số liệu" : d === 0 ? "Cân đối" : "Không cân đối",
          "Đang điều trị = cuối kỳ trước + bắt đầu + điều trị lại + chuyển đến − chuyển đi − bỏ trị − tử vong.",
        );
      }
      {
        const d = ch(G(r, "b4_bo_tri"), G(q, "b4_bo_tri"));
        const [s, sl] = chs(d, 25);
        add("Bảng 4", `Số BN bỏ trị so với ${QL(pp)}`, `${fmt(G(r, "b4_bo_tri"))} / ${fmt(G(q, "b4_bo_tri"))}`, s, sl || "Không có quý trước", "Ngưỡng tham khảo ±25%. Rà soát danh sách bỏ trị tại OPC.");
      }
      {
        const d = ch(G(r, "b4_tu_vong"), G(q, "b4_tu_vong"));
        const [s, sl] = chs(d, 25);
        add("Bảng 4", `Số BN tử vong so với ${QL(pp)}`, `${fmt(G(r, "b4_tu_vong"))} / ${fmt(G(q, "b4_tu_vong"))}`, s, sl || "Không có quý trước", "Đối chiếu số tử vong trên HIV INFO cùng kỳ.");
      }
      {
        const x = sum(r, "b4_tlvr6_xn", "b4_tlvr12_xn");
        const u = sum(r, "b4_tlvr6_ucche", "b4_tlvr12_ucche");
        const v = pct(u, x);
        add(
          "Bảng 4",
          "Tỷ lệ đạt ngưỡng ức chế TLVR",
          `${fmt(u)} / ${fmt(x)} = ${fp(v)}`,
          v == null ? "info" : v >= 95 ? "ok" : "bad",
          v == null ? "Không có số liệu" : v >= 95 ? "Đạt ≥ 95%" : "Chưa đạt 95%",
          "Số BN có TLVR < 1.000 bản sao/ml ÷ số BN được XN TLVR (mốc 6 tháng + định kỳ hàng năm).",
        );
      }
      {
        const v = pct(G(r, "b4_tlvr12_xn"), G(r, "b4_dang_dt"));
        add("Bảng 4", "Độ bao phủ XN TLVR định kỳ hàng năm trong quý", fp(v), "info", "Theo dõi", "Số BN XN TLVR hàng năm ÷ BN đang điều trị (cộng 4 quý để có bao phủ năm).");
      }

      grp("5. Đồng nhiễm HIV và lao");
      {
        const v = pct(G(r, "b5_ltta"), G(r, "b4_moi"));
        add(
          "Bảng 5",
          "BN mới bắt đầu ARV được điều trị lao tiềm ẩn",
          `${fmt(G(r, "b5_ltta"))} / ${fmt(G(r, "b4_moi"))} = ${fp(v)}`,
          v == null ? "info" : v >= 90 ? "ok" : "warn",
          v == null ? "Không có số liệu" : v >= 90 ? "Đạt ≥ 90%" : "Dưới 90%",
          "Chỉ số 1 Mục 1 Bảng 5 ÷ BN bắt đầu ARV (Bảng 4). Mục tiêu 90% (QĐ 141/QĐ-BYT/2021).",
        );
      }
      {
        const v = pct(G(r, "b5_ltta_dang"), G(r, "b4_dang_dt"));
        add(
          "Bảng 5",
          "Độ bao phủ lao tiềm ẩn ở BN đang điều trị ARV",
          fp(v),
          v == null ? "info" : v >= 90 ? "ok" : "bad",
          v == null ? "Không có số liệu" : v >= 90 ? "Đạt ≥ 90%" : "Chưa đạt 90%",
          "Chỉ số 3 Mục 1 (lũy tích) ÷ BN đang điều trị ARV. Mục tiêu 90%.",
        );
      }
      {
        const v = pct(G(r, "b5_ltta_ht"), G(r, "b5_ltta"));
        add("Bảng 5", "Tỷ lệ hoàn thành điều trị lao tiềm ẩn (BN mới)", fp(v), "info", "Theo dõi", "Chỉ số 2 Mục 1 ÷ chỉ số 1 Mục 1 (khác nhóm thời gian, chỉ để theo dõi xu hướng).");
      }
      {
        const a = G(r, "b5_dt_lao");
        const b = G(r, "b2_lao_duong");
        add(
          "Bảng 5",
          "Chỉ số 3 Mục 2 (BN lao HIV (+) bắt đầu ARV) so với BN lao HIV (+) tại Bảng 2",
          `${fmt(a)} / ${fmt(b)}`,
          a == null || b == null ? "info" : a > b ? "warn" : "ok",
          a == null || b == null ? "Không có số liệu" : a > b ? "Lớn hơn Bảng 2 – kiểm tra" : fp(pct(a, b)),
          "Số BN lao HIV (+) được ARV không vượt số BN lao có KQ HIV (+) cùng kỳ (trừ BN phát hiện kỳ trước).",
        );
      }

      grp("6–7. Dự phòng lây truyền mẹ con");
      {
        const a = sum(r, "b6_arv_mang_thai", "b6_arv_chuyen_da");
        const b = G(r, "b2_pnmt_duong");
        const v = pct(a, b);
        add(
          "Bảng 6",
          "PNMT HIV (+) được bắt đầu ARV so với Bảng 2",
          `${fmt(a)} / ${fmt(b)} = ${fp(v)}`,
          v == null ? "info" : v >= 95 ? "ok" : "warn",
          v == null ? "Không có số liệu" : v >= 95 ? "Đạt" : "Dưới 95% – rà soát",
          "ARV bắt đầu trong thời kỳ mang thai + chuyển dạ (Bảng 6) ÷ PNMT có KQ HIV (+) (Bảng 2).",
        );
      }
      {
        const a = G(r, "b7_pcr_duong");
        const b = G(r, "b2_tre_duong");
        add(
          "Bảng 7",
          "Trẻ PCR (+) so với trẻ < 15 tuổi HIV (+) tại Bảng 2",
          `${fmt(a)} / ${fmt(b)}`,
          a == null || b == null ? "info" : a > b ? "bad" : "ok",
          a == null || b == null ? "Không có số liệu" : a > b ? "PCR (+) lớn hơn Bảng 2" : "Hợp lệ",
          "Trẻ PCR (+) phải được tính trong số trẻ < 15 tuổi HIV (+) cùng kỳ; kiểm tra nhóm tuổi, kỳ báo cáo, phương pháp XN.",
        );
      }

      grp("8. PrEP");
      {
        const d = ch(G(r, "b8_dang_dt"), G(q, "b8_dang_dt"));
        const [s, sl] = chs(d, 20);
        add("Bảng 8", `KH đang sử dụng PrEP so với ${QL(pp)}`, `${fmt(G(r, "b8_dang_dt"))} / ${fmt(G(q, "b8_dang_dt"))}`, s, sl || "Không có quý trước", "Ngưỡng tham khảo ±20%.");
      }
      {
        const a = G(r, "b8_it_nhat_1");
        const b = G(q, "b8_dang_dt");
        const c = G(r, "b8_moi");
        const ok = a == null || b == null || c == null ? null : a >= b + c;
        add(
          "Bảng 8",
          "Số KH ít nhất 1 lần ≥ đang điều trị kỳ trước + mới",
          `${fmt(a)} / ${fmt(b == null || c == null ? null : b + c)}`,
          ok == null ? "info" : ok ? "ok" : "bad",
          ok == null ? "Không có số liệu" : ok ? "Hợp lệ" : "Thiếu – kiểm tra cách tổng hợp",
          "Ít nhất 1 lần = đang điều trị kỳ trước + mới + quay lại.",
        );
      }
      {
        const a = G(r, "b8_it_nhat_1");
        const b = G(r, "b8_dang_dt");
        const v = pct(a == null || b == null ? null : a - b, a);
        add("Bảng 8", "Tỷ lệ ngừng/bỏ sử dụng PrEP trong kỳ", fp(v), "info", "Theo dõi", "(Ít nhất 1 lần − đang điều trị cuối kỳ) ÷ ít nhất 1 lần.");
      }
      {
        const v = pct(G(r, "b8_msm_dang"), E("msm"));
        add(
          "Bảng 8",
          "Độ bao phủ PrEP ở nhóm MSM",
          `${fmt(G(r, "b8_msm_dang"))} / ${fmt(E("msm"))} = ${fp(v)}`,
          v == null ? "info" : v >= 30 ? "ok" : "bad",
          v == null ? "Thiếu số liệu" : v >= 30 ? "Đạt ≥ 30%" : "Chưa đạt 30%",
          "MSM đang dùng PrEP ÷ ước tính MSM. Mục tiêu 30% (2025), 40% (2030) – QĐ 1246/QĐ-TTg/2020.",
        );
      }

      grp("9. Truyền thông");
      {
        const a = G(r, "b9_nguoi_tt");
        const b = G(r, "b9_luot_tt");
        const v = a && b ? a / b : null;
        add(
          "Bảng 9",
          "Bình quân số lượt người được tiếp cận / 1 lượt truyền thông",
          fmt(v),
          v == null ? "info" : v > 2000 ? "warn" : "ok",
          v == null ? "Không có số liệu" : v > 2000 ? "Cao – kiểm tra cách ước tính (loa, đài)" : "Bình thường",
          "Số lượt người ÷ số lượt truyền thông. Ngưỡng tham khảo 2.000; đối chiếu Sổ A11 và dân số địa bàn.",
        );
      }
      return o;
    }

    function parseWorkbook(wb, XLSXLib) {
      const sheets = {};
      for (const n of wb.SheetNames) {
        const ws = wb.Sheets[n];
        if (ws["!ref"]) {
          const rg = XLSXLib.utils.decode_range(ws["!ref"]);
          rg.s.r = 0;
          rg.s.c = 0;
          ws["!ref"] = XLSXLib.utils.encode_range(rg);
        }
        sheets[normS(n).toLowerCase()] = XLSXLib.utils.sheet_to_json(ws, {
          header: 1,
          raw: true,
          defval: null,
          blankrows: true,
        });
      }
      const s1 = sheets["bảng 1"];
      if (!s1) {
        throw new Error(
          "Không thấy sheet ‘Bảng 1’ – file phải theo mẫu xuất từ phần mềm TT05 (như BaoCaoBieuQuyI.2026.xlsx).",
        );
      }
      const stt = {};
      for (const r of s1) {
        const a = toNum(r[0]);
        const b = normS(r[1]);
        if (a != null && b && toNum(b) == null) stt[a] = b;
      }
      const bySheet = {};
      for (const [k, [sh, ci]] of Object.entries(COLS)) {
        (bySheet[sh.toLowerCase()] || (bySheet[sh.toLowerCase()] = [])).push([k, ci]);
      }
      const out = {};
      const cumMonthRe = /\b(\d{1,2}\s*tháng(?:\s*đầu)?(?:\s*[-–—]?\s*năm|\s*[-–—])?\s*\d{4})\b/i;
      const cumYearRe = /\b(năm\s*\d{4})\b/i;
      let foundQuarter = false;
      let cumMonthB = null;
      let cumYearB = null;
      let cumMonthAny = null;
      let cumYearAny = null;
      for (const [sh, items] of Object.entries(bySheet)) {
        const rows = sheets[sh];
        if (!rows) continue;
        const cmap = Object.fromEntries(items);
        if (sh === "bảng 6") {
          const W = Math.max(...rows.slice(0, 8).map((r) => (r ? r.length : 0)));
          for (const [k, txt] of Object.entries(B6H)) {
            for (let c = 2; c < W; c++) {
              const h = rows
                .slice(2, 7)
                .map((r) => normS(r ? r[c] : "").toLowerCase())
                .join(" ");
              if (h.includes(txt)) {
                cmap[k] = c;
                break;
              }
            }
          }
        }
        let period = null;
        for (const r of rows) {
          if (!r) continue;
          const b = normS(r[1]);
          const m = b.match(/Quý\s*([1-4])\s*[-–—]\s*Năm\s*(\d{4})/i);
          if (m) {
            foundQuarter = true;
            period = pk(+m[2], +m[1]);
            continue;
          }
          const a = toNum(r[0]);
          if (a == null) {
            if (b) {
              if (!cumMonthB) {
                const cm = b.match(cumMonthRe);
                if (cm) cumMonthB = cm[1];
              }
              if (!cumYearB) {
                const cy = b.match(cumYearRe);
                if (cy) cumYearB = cy[1];
              }
            }
            if (!cumMonthAny || !cumYearAny) {
              for (let ci = 0; ci < r.length; ci++) {
                if (ci === 1 || r[ci] == null) continue;
                const cell = normS(r[ci]);
                if (!cell) continue;
                if (!cumMonthAny) {
                  const cm = cell.match(cumMonthRe);
                  if (cm) cumMonthAny = cm[1];
                }
                if (!cumYearAny) {
                  const cy = cell.match(cumYearRe);
                  if (cy) cumYearAny = cy[1];
                }
              }
            }
          }
          if (!b || a == null || !period) continue;
          const rawName = toNum(b) != null ? stt[a] || b : b;
          const name = cleanName(rawName);
          let key;
          let meta;
          if (preMerger(period)) {
            const hit = oldLookup.get(provKey(rawName));
            if (hit) {
              key = `${period}|${hit.nw}|${hit.old}`;
              meta = { p: period, nw: hit.nw, old: hit.old };
            } else {
              key = `${period}|ERR|${name}`;
              meta = { p: period, err: `Không nhận ra tỉnh cũ ‘${name}’ (Quý ${pQ(period)}/${pY(period)})` };
            }
          } else {
            const nw = newLookup.get(provKey(rawName)) || name;
            key = `${period}|${nw}|`;
            meta = { p: period, nw, old: "" };
          }
          const entry = out[key] || (out[key] = { ...meta, v: {} });
          for (const [k, c] of Object.entries(cmap)) entry.v[k] = toNum(r[c]);
        }
      }
      const detectedCum = cumMonthB || cumYearB || cumMonthAny || cumYearAny;
      if (!foundQuarter && detectedCum) {
        throw new Error(
          `File này là báo cáo lũy kế ${detectedCum} – app chỉ nhận báo cáo theo QUÝ (nhãn ‘Quý q - Năm yyyy’). Vui lòng xuất từng quý từ phần mềm TT05.`,
        );
      }
      const res = [];
      for (const entry of Object.values(out)) {
        if (entry.err) {
          res.push({ err: entry.err });
          continue;
        }
        res.push([entry.nw, entry.old, entry.p, KEYS.map((k) => entry.v[k] ?? null)]);
      }
      if (!res.length) {
        throw new Error(
          foundQuarter
            ? "Không đọc được dòng số liệu hợp lệ nào trong file TT05 – vui lòng kiểm tra lại cấu trúc bảng dữ liệu."
            : "Không tìm thấy nhãn kỳ báo cáo theo quý (dạng ‘Quý q - Năm yyyy’) trong file TT05 – không đọc được dòng số liệu hợp lệ nào.",
        );
      }
      return res;
    }

    function getTreatmentTotals({ provinces, period } = {}) {
      const foldProv = (s) => {
        const f = normS(s)
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[đĐ]/g, "d")
          .toLowerCase()
          .replace(/^(?:(?:thanh\s+pho|tinh)\s+|tp\.\s*|tp\s+)/i, "")
          .replace(/[^a-z0-9]+/g, " ")
          .trim();
        return f === "thua thien hue" ? "hue" : f;
      };
      const rawPeriod = period == null || period === "" ? PERIODS[PERIODS.length - 1] || "" : String(period).trim();
      const qMatch = /^Q([1-4])[/-](\d{4})$/i.exec(rawPeriod);
      const p = qMatch ? pk(+qMatch[2], +qMatch[1]) : rawPeriod;
      const rawList =
        provinces == null
          ? [...new Set([...DATA.news, ...UNITS.map((u) => u.new)].filter(Boolean))]
          : typeof provinces === "string"
            ? [provinces]
            : Array.isArray(provinces)
              ? provinces
              : [];
      const requested = [];
      const seenKeys = new Set();
      for (const item of rawList) {
        const key = foldProv(item);
        if (!key || seenKeys.has(key)) continue;
        seenKeys.add(key);
        requested.push({ key, label: normS(item) });
      }
      const idxTreated = KEYS.indexOf("b4_dang_dt");
      const idxViralTested = KEYS.indexOf("b4_tlvr12_xn");
      const idxSuppressed = KEYS.indexOf("b4_tlvr12_ucche");
      let treated = null;
      let viralTested = null;
      let suppressed = null;
      const matchedProvinces = [];
      const missingProvinces = [];
      const units = [];
      for (const req of requested) {
        let provHasData = false;
        let provDisplay = null;
        for (let i = 0; i < UNITS.length; i++) {
          const unit = UNITS[i];
          if (foldProv(unit.new) !== req.key) continue;
          const v = ROWS.get(`${i}|${p}`);
          if (!v) continue;
          const d = idxTreated >= 0 ? v[idxTreated] : null;
          const x = idxViralTested >= 0 ? v[idxViralTested] : null;
          const u = idxSuppressed >= 0 ? v[idxSuppressed] : null;
          if (d == null && x == null && u == null) continue;
          if (d != null) {
            treated = (treated ?? 0) + d;
            provHasData = true;
          }
          if (x != null) viralTested = (viralTested ?? 0) + x;
          if (u != null) suppressed = (suppressed ?? 0) + u;
          provDisplay = disp(unit.new);
          units.push({
            new: unit.new,
            old: unit.old,
            display: unit.old ? `${unit.old} (${disp(unit.new)})` : disp(unit.new),
            treated: d,
            viralTested: x,
            suppressed: u,
          });
        }
        const fallbackLabel = disp(cleanName(req.label)) || req.label;
        if (provHasData) matchedProvinces.push(provDisplay || fallbackLabel);
        else missingProvinces.push(fallbackLabel);
      }
      return {
        period: p,
        periodLabel: /^\d{4}-[1-4]$/.test(p) ? `Quý ${pQ(p)}/${pY(p)}` : p,
        treated,
        viralTested,
        suppressed,
        hasData: matchedProvinces.length > 0 && treated != null,
        provinces: matchedProvinces,
        missingProvinces,
        requestedProvinces: requested.map((r) => disp(cleanName(r.label)) || r.label),
        units,
        periods: [...PERIODS],
      };
    }

    resetData();

    return {
      DATA,
      META,
      KEYS,
      INFO,
      RULE,
      ALL_NEW_34,
      getUnits: () => UNITS,
      getRows: () => ROWS,
      getPeriods: () => PERIODS,
      getUploadedCount: () => uploadedRows.size,
      getInstitutes,
      findInstituteForProvince,
      resolveScope,
      getScope: resolveScope,
      setTier,
      getScopeDataStatus,
      getPrimaryUnitOptions,
      unitSetForProvinces,
      computeComparison,
      resetData,
      refreshPeriods,
      unitIdx,
      addUploadedRows,
      scopeUnits,
      aggUnits,
      aggYear,
      estFor,
      selQuarters,
      provAgg,
      provPrev,
      arvBalance,
      subUnits,
      computeKpis,
      runChecks,
      parseWorkbook,
      getTreatmentTotals,
    };
  }

  ns.createEngine = createEngine;
  ns.OLD2NEW_ALL = OLD2NEW_ALL;
  ns.ALL_NEW_34 = ALL_NEW_34;
  ns.helpers = { fmt, pct, fp, pk, isY, pY, pQ, pOrd, preMerger, prevP, yearLabel, disp, G, sum, niceCeil };

  if (!ns._raw || !ns._raw.DATA || !ns._raw.META) return;

  const engine = createEngine(ns._raw.DATA, ns._raw.META);
  ns.engine = engine;
  ns.getTreatmentTotals = (opts) => engine.getTreatmentTotals(opts);
  ns.getAvailablePeriods = () => [...engine.getPeriods()];

  if (typeof document === "undefined") return;

  const rootEl = document.getElementById("tt05Root");
  if (!rootEl) return;

  const DATA = engine.DATA;
  const META = engine.META;
  const KEYS = engine.KEYS;
  const INFO = engine.INFO;
  const RULE = engine.RULE;

  const $ = (id) => document.getElementById("tt05_" + id);
  const LIGHT_CSS = {
    page: "#ffffff",
    surface: "#ffffff",
    ink: "#1b2733",
    ink2: "#46556a",
    muted: "#576577",
    line: "#dde3ea",
    axis: "#c9d2dd",
    border: "#dde3ea",
    accent: "#226bc4",
    "accent-ink": "#ffffff",
    s1: "#2a78d6",
    s2: "#eb6834",
    s3: "#1baf7a",
    s4: "#eda100",
    s5: "#e87ba4",
    s6: "#008300",
    s7: "#6250d6",
    s8: "#e34948",
    est: "#a7aab1",
    rate: "#6250d6",
    "ramp-a": "#9ec5f4",
    "ramp-b": "#0d366b",
    "geo-ramp-a": "#b9d6fa",
    "geo-ramp-b": "#0b2f5e",
    "map-bg": "#f3f7fc",
    "map-empty": "#dfe5ee",
    "ctx-lbl": "#576577",
    "mark-line": "#8c96a4",
    "tooltip-bg": "#0f2a4a",
    "tooltip-ink": "#ffffff",
    "tooltip-border": "#173d66",
  };
  const css = (n, forceLight = false) => {
    const key = String(n || "").replace(/^--(?:tt05-)?/, "");
    if (forceLight) return LIGHT_CSS[key] || "";
    return getComputedStyle(rootEl).getPropertyValue("--tt05-" + key).trim() || LIGHT_CSS[key] || "";
  };

  // ---------- lazy vendor loader (reuses app globals or decompresses from embedded payloads) ----------
  const vendorPromises = {};
  function loadVendor(id, isLoaded) {
    if (isLoaded()) return Promise.resolve();
    if (vendorPromises[id]) return vendorPromises[id];
    vendorPromises[id] = (async () => {
      if (isLoaded()) return;
      const el = document.getElementById("pl_" + id);
      if (!el) throw new Error("Thiếu gói thư viện nhúng " + id);
      if (typeof DecompressionStream === "undefined") {
        throw new Error("Trình duyệt không hỗ trợ DecompressionStream.");
      }
      const raw = atob(el.textContent.trim());
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const buf = await new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).arrayBuffer();
      const code = new TextDecoder().decode(buf);
      if (isLoaded()) return;
      const sc = document.createElement("script");
      sc.textContent = code;
      document.head.appendChild(sc);
      sc.remove();
    })();
    return vendorPromises[id];
  }

  const ensureChart = () => loadVendor("chart", () => typeof window.Chart === "function");
  const ensureXlsx = () => loadVendor("xlsx", () => typeof window.XLSX === "object" && !!window.XLSX?.utils);
  const ensurePptx = () => loadVendor("pptx", () => typeof window.PptxGenJS === "function");

  // ---------- inline Chart.js datalabels plugin (replaces external chartjs-plugin-datalabels) ----------
  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  const tt05DatalabelsPlugin = {
    id: "tt05Datalabels",
    afterDatasetsDraw(chart) {
      const ctx = chart.ctx;
      const placed = [];
      const overlaps = (b) =>
        placed.some((p) => !(b.x2 + 1 < p.x1 || b.x1 - 1 > p.x2 || b.y2 + 1 < p.y1 || b.y1 - 1 > p.y2));

      // Draw rate labels (order 0) before bar labels (order 2)
      const order = chart.data.datasets
        .map((ds, idx) => ({ ds, idx, prio: ds.type === "line" ? 0 : 1 }))
        .sort((a, b) => a.prio - b.prio || a.idx - b.idx);

      ctx.save();
      for (const { ds, idx } of order) {
        const dl = ds.$dl;
        if (!dl) continue;
        const meta = chart.getDatasetMeta(idx);
        if (!meta || meta.hidden) continue;

        const fontSize = dl.fontSize || 10;
        const fontWeight = dl.fontWeight || "400";
        ctx.font = `${fontWeight} ${fontSize}px ${FONT_FAMILY}`;

        const data = ds.data || [];
        for (let i = 0; i < meta.data.length; i++) {
          const val = data[i];
          if (val == null || !Number.isFinite(val)) continue;
          if (dl.hideZero && val === 0) continue;
          const text = dl.formatter ? dl.formatter(val) : String(val);
          if (!text) continue;

          const el = meta.data[i];
          if (!el || !Number.isFinite(el.x) || !Number.isFinite(el.y)) continue;

          const tw = ctx.measureText(text).width;
          const th = fontSize * 1.15;

          if (ds.type === "line") {
            const padX = dl.padX ?? 3;
            const padY = dl.padY ?? 1;
            const bw = tw + padX * 2;
            const bh = th + padY * 2;
            const r = ds.pointRadius || 6;
            const offset = dl.offset ?? 6;
            let cx = el.x;
            let by = el.y - r - offset - bh;
            if (by < 2) by = Math.min(chart.height - bh - 2, el.y + r + 4);
            if (cx - bw / 2 < 2) cx = bw / 2 + 2;
            if (cx + bw / 2 > chart.width - 2) cx = chart.width - bw / 2 - 2;
            const box = { x1: cx - bw / 2, y1: by, x2: cx + bw / 2, y2: by + bh };
            if (overlaps(box)) continue;
            placed.push(box);

            if (dl.bg) {
              ctx.fillStyle = dl.bg;
              roundRectPath(ctx, box.x1, box.y1, bw, bh, dl.radius ?? 3);
              ctx.fill();
            }
            ctx.fillStyle = dl.color || "#1b2733";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(text, cx, by + bh / 2);
          } else {
            const isNeg = val < 0;
            const offset = dl.offset ?? 2;
            if (dl.rotate) {
              const bw = th;
              const bh = tw;
              const x = Math.max(bw / 2 + 2, Math.min(chart.width - bw / 2 - 2, el.x));
              let y1;
              let y2;
              let anchorY;
              if (isNeg) {
                anchorY = el.y + offset;
                y1 = anchorY;
                y2 = anchorY + bh;
                if (y2 > chart.height - 2) {
                  y2 = chart.height - 2;
                  y1 = y2 - bh;
                  anchorY = y1;
                }
              } else {
                anchorY = el.y - offset;
                y2 = anchorY;
                y1 = anchorY - bh;
                if (y1 < 2) {
                  y1 = 2;
                  y2 = y1 + bh;
                  anchorY = y2;
                }
              }
              const box = { x1: x - bw / 2, y1, x2: x + bw / 2, y2 };
              if (overlaps(box)) continue;
              placed.push(box);

              ctx.save();
              ctx.translate(x, anchorY);
              ctx.rotate(-Math.PI / 2);
              ctx.fillStyle = dl.color || "#46556a";
              ctx.textAlign = isNeg ? "right" : "left";
              ctx.textBaseline = "middle";
              ctx.fillText(text, 0, 0);
              ctx.restore();
            } else {
              let cx = el.x;
              if (cx - tw / 2 < 2) cx = tw / 2 + 2;
              if (cx + tw / 2 > chart.width - 2) cx = chart.width - tw / 2 - 2;
              let y1;
              let y2;
              if (isNeg) {
                y1 = el.y + offset;
                y2 = y1 + th;
                if (y2 > chart.height - 2) {
                  y2 = chart.height - 2;
                  y1 = y2 - th;
                }
              } else {
                y2 = el.y - offset;
                y1 = y2 - th;
                if (y1 < 2) {
                  y1 = 2;
                  y2 = y1 + th;
                }
              }
              const box = { x1: cx - tw / 2, y1, x2: cx + tw / 2, y2 };
              if (overlaps(box)) continue;
              placed.push(box);

              ctx.fillStyle = dl.color || "#46556a";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(text, cx, (y1 + y2) / 2);
            }
          }
        }
      }
      ctx.restore();
    },
  };

  // ---------- state (in-memory only, no localStorage) ----------
  const state = {
    nw: "",
    old: "",
    years: new Set(),
    qs: new Set([1, 2, 3, 4]),
    svc: "bkt",
    view: "q",
    rng: "5",
    from: "",
    to: "",
  };
  let YLABEL = {};
  const QL = (p) => (isY(p) ? YLABEL[p] || String(pY(p)) : `Quý ${pQ(p)}/${pY(p)}`);
  let geoSel = null;
  let geoMetric = "arv";
  let subTab = "dash";
  const manualState = {};
  let initialized = false;
  let mapDone = false;
  let lastSnapshot = null;

  // ---------- filters UI ----------
  const fNew = $("fNew");
  const fOld = $("fOld");
  const fY = $("fY");
  const fQ = $("fQ");

  function buildNew() {
    const opts = engine.getPrimaryUnitOptions();
    if (opts.mode === "TINH") {
      const p = opts.provinces[0] || "";
      fNew.innerHTML = p ? `<option value="${esc(p)}">${esc(disp(p))}</option>` : "";
      state.nw = p;
      fNew.value = p;
      fNew.disabled = true;
      return;
    }
    fNew.disabled = false;
    let h = opts.hasAllOption ? `<option value="">${esc(opts.allLabel)}</option>` : "";
    if (opts.groups && opts.groups.length) {
      for (const grp of opts.groups) {
        h +=
          `<optgroup label="${esc(grp.label)}">` +
          grp.provinces.map((n) => `<option value="${esc(n)}">${esc(disp(n))}</option>`).join("") +
          `</optgroup>`;
      }
    } else {
      h += opts.provinces.map((n) => `<option value="${esc(n)}">${esc(disp(n))}</option>`).join("");
    }
    fNew.innerHTML = h;
    if (![...fNew.options].some((o) => o.value === state.nw)) state.nw = "";
    fNew.value = state.nw;
  }

  function buildOld() {
    const UNITS = engine.getUnits();
    const sc = engine.getScope();
    const allowed = new Set(sc.provinces);
    const groups = {};
    for (const u of UNITS) {
      if (!u.old) continue;
      if (!allowed.has(u.new)) continue;
      if (state.nw && u.new !== state.nw) continue;
      (groups[u.new] || (groups[u.new] = new Set())).add(u.old);
    }
    const order = sc.provinces.filter((n) => groups[n]);
    let h = `<option value="">${state.nw ? `Toàn tỉnh ${esc(disp(state.nw))}` : "Tất cả khu vực"}</option>`;
    for (const n of order) {
      const olds = [...groups[n]].sort((a, b) => (a === n ? -1 : b === n ? 1 : a.localeCompare(b, "vi")));
      const opts = olds.map((o) => `<option value="${esc(n)}|${esc(o)}">${esc(o)}</option>`).join("");
      h += state.nw ? opts : `<optgroup label="${esc(disp(n))}">${opts}</optgroup>`;
    }
    fOld.innerHTML = h;
    fOld.value = [...fOld.options].some((o) => o.value === state.old) ? state.old : "";
    state.old = fOld.value;
  }

  function buildYQ() {
    const PERIODS = engine.getPeriods();
    const years = [...new Set(PERIODS.map(pY))].sort((a, b) => a - b);
    if (!years.length) {
      state.years = new Set();
      fY.innerHTML = "";
    } else {
      if (!state.years.size || ![...state.years].some((y) => years.includes(y))) {
        state.years = new Set(years.slice(-2));
      }
      fY.innerHTML = years
        .map((y) => `<label class="tt05-chip"><input type="checkbox" value="${y}" ${state.years.has(y) ? "checked" : ""}>${y}</label>`)
        .join("");
      fY.querySelectorAll("input").forEach((i) =>
        i.addEventListener("change", () => {
          const y = +i.value;
          i.checked ? state.years.add(y) : state.years.delete(y);
          if (!state.years.size) {
            state.years.add(y);
            i.checked = true;
          }
          update();
        }),
      );
    }
    fQ.innerHTML = [1, 2, 3, 4]
      .map((q) => `<label class="tt05-chip"><input type="checkbox" value="${q}" ${state.qs.has(q) ? "checked" : ""}>Quý ${q}</label>`)
      .join("");
    fQ.querySelectorAll("input").forEach((i) =>
      i.addEventListener("change", () => {
        const q = +i.value;
        i.checked ? state.qs.add(q) : state.qs.delete(q);
        if (!state.qs.size) {
          state.qs.add(q);
          i.checked = true;
        }
        update();
      }),
    );
  }

  function syncView() {
    const YV = state.view === "y";
    const useRng = !YV && state.rng !== "yq";
    rootEl.querySelectorAll("#tt05_fView button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.view));
    const fr = $("fRng");
    fr.value = state.rng;
    fr.disabled = YV;
    $("fRngC").hidden = !(useRng && state.rng === "custom");
    fQ.classList.toggle("off", YV || useRng);
    fY.classList.toggle("off", useRng);
    fQ.title = YV ? "Xem theo năm: mỗi năm gồm 4 quý" : useRng ? "Đang chọn theo khoảng thời gian" : "";
  }

  function buildRange() {
    const PERIODS = engine.getPeriods();
    const ff = $("fFrom");
    const ft = $("fTo");
    const opts = PERIODS.map((p) => `<option value="${p}">${QL(p)}</option>`).join("");
    ff.innerHTML = opts;
    ft.innerHTML = opts;
    if (!PERIODS.length) {
      state.from = "";
      state.to = "";
      return;
    }
    if (!PERIODS.includes(state.to)) state.to = PERIODS[PERIODS.length - 1] || "";
    if (!PERIODS.includes(state.from)) state.from = PERIODS[Math.max(0, PERIODS.length - 5)] || "";
    ff.value = state.from;
    ft.value = state.to;
  }

  function syncSvc() {
    rootEl.querySelectorAll("#tt05_b1svc button").forEach((x) => x.classList.toggle("on", x.dataset.s === state.svc));
  }

  // ---------- chart engine ----------
  const charts = {};
  let CUR = { L: null, marks: [] };

  const marksPlugin = {
    id: "tt05Marks",
    afterDatasetsDraw(c) {
      const m = c.$marks;
      if (!m || !m.length) return;
      const x = c.scales.x;
      const ctx = c.ctx;
      const a = c.chartArea;
      ctx.save();
      ctx.strokeStyle = css("--mark-line", !!c.$lightExport) || "#8c96a4";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.fillStyle = css("--ink2", !!c.$lightExport) || "#46556a";
      ctx.font = `${c.$markFont || 10}px ${FONT_FAMILY}`;
      ctx.textBaseline = "top";
      for (const { i, t } of m) {
        const px =
          i > 0
            ? (x.getPixelForValue(i - 1) + x.getPixelForValue(i)) / 2
            : x.getPixelForValue(i) - (x.getPixelForValue(1) - x.getPixelForValue(0) || 60) / 2;
        ctx.beginPath();
        ctx.moveTo(px, a.top);
        ctx.lineTo(px, a.bottom);
        ctx.stroke();
        ctx.fillText(t, px + 4, a.top + 2);
      }
      ctx.restore();
    },
  };

  const zeroLine = {
    id: "tt05ZeroLine",
    afterDatasetsDraw(c) {
      const y = c.scales.y;
      if (!y || y.min >= 0) return;
      const px = y.getPixelForValue(0);
      const ctx = c.ctx;
      ctx.save();
      ctx.strokeStyle = css("--axis", !!c.$lightExport) || "#c9d2dd";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(c.chartArea.left, px);
      ctx.lineTo(c.chartArea.right, px);
      ctx.stroke();
      ctx.restore();
    },
  };

  function legend(id, items) {
    const el = $(id);
    if (!el) return;
    el.innerHTML = items
      .map(
        (s) =>
          `<span><i class="${s.rate ? "dot" : ""}" style="background:${s.hex || css(s.color)}"></i>${esc(s.label)}</span>`,
      )
      .join("");
  }

  function mkCfg(labels, bars, rates = [], opt = {}, forceLight = false) {
    const nb = labels.length * bars.length;
    const dense = nb > 30;
    const ink2 = css("--ink2", forceLight) || "#46556a";
    const ink = css("--ink", forceLight) || "#1b2733";
    const axis = css("--axis", forceLight) || "#c9d2dd";
    const surface = css("--surface", forceLight) || "#ffffff";
    const ds = bars.map((b) => ({
      type: "bar",
      label:
        state.view === "y" && b.k && RULE(b.k) === "UNDEF"
          ? b.label + " – chưa xác định quy tắc tổng hợp năm"
          : b.label,
      yAxisID: "y",
      order: 2,
      $k: b.k,
      data: b.data.map((v) => (v == null ? null : b.neg ? -v : v)),
      backgroundColor: (forceLight ? b.lightHex || b.hex : b.hex) || css(b.color, forceLight),
      borderRadius: 3,
      borderSkipped: false,
      maxBarThickness: 36,
      categoryPercentage: 0.8,
      barPercentage: 0.92,
      $dl: {
        offset: 2,
        rotate: dense,
        color: ink2,
        fontSize: dense ? 9 : 10,
        hideZero: dense,
        formatter: (v) => (v == null ? "" : fmt(Math.abs(v))),
      },
    }));
    for (const r of rates) {
      ds.push({
        type: "line",
        label: r.label,
        yAxisID: "y1",
        order: 0,
        showLine: false,
        data: r.data,
        pointStyle: "circle",
        pointRadius: 6,
        pointHoverRadius: 8,
        backgroundColor: css(r.color || "--rate", forceLight) || "#6250d6",
        borderColor: surface,
        borderWidth: 1.5,
        $dl: {
          offset: 6,
          color: ink,
          fontSize: 10,
          fontWeight: "600",
          bg: surface,
          radius: 3,
          padX: 3,
          padY: 1,
          formatter: (v) => fp(v),
        },
      });
    }
    const scales = {
      x: { grid: { display: false }, border: { color: axis }, ticks: { color: ink2, font: { size: 11, family: FONT_FAMILY } } },
      y: {
        beginAtZero: true,
        grid: { display: false },
        border: { color: axis },
        ticks: { color: ink2, font: { size: 11, family: FONT_FAMILY }, callback: (v) => nf.format(Math.abs(v)) },
        title: opt.yTitle ? { display: true, text: opt.yTitle, color: ink2, font: { size: 11, family: FONT_FAMILY } } : undefined,
      },
    };
    const posV = bars.flatMap((b) => (b.neg ? [] : b.data)).filter((v) => v != null);
    const negV = bars.flatMap((b) => (b.neg ? b.data : [])).filter((v) => v != null);
    const pmax = posV.length ? Math.max(0, ...posV) : 0;
    const nmax = negV.length ? Math.max(0, ...negV) : 0;
    const room = dense ? 1.32 : 1.18;
    if (pmax > 0) scales.y.max = niceCeil(pmax * (rates.length ? 1 / 0.55 : room));
    if (nmax > 0) scales.y.min = -niceCeil(nmax * (dense ? 1.6 : 1.35));
    if (rates.length) {
      const rv = rates.flatMap((r) => r.data).filter((v) => v != null && Number.isFinite(v));
      const hi = rv.length ? Math.max(...rv) : 100;
      const y1max = niceCeil(Math.max(hi, 0.1) * 1.15);
      scales.y1 = {
        position: "right",
        grid: { display: false },
        border: { color: axis },
        min: 0,
        max: y1max,
        ticks: {
          color: ink2,
          font: { size: 11, family: FONT_FAMILY },
          maxTicksLimit: 6,
          callback: (v) => (y1max < 5 ? v.toFixed(1).replace(".", ",") : Math.round(v)) + "%",
        },
        title: { display: true, text: "Tỷ lệ (%)", color: ink2, font: { size: 11, family: FONT_FAMILY } },
      };
    }
    return {
      data: { labels, datasets: ds },
      plugins: [zeroLine, marksPlugin, tt05DatalabelsPlugin],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 150 },
        layout: { padding: { top: 16, right: 4 } },
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          datalabels: { display: false },
          tooltip: {
            backgroundColor: surface,
            titleColor: ink,
            bodyColor: ink2,
            borderColor: axis,
            borderWidth: 1,
            padding: 10,
            boxPadding: 4,
            usePointStyle: true,
            callbacks: {
              label: (c) =>
                ` ${c.dataset.label}: ${c.dataset.yAxisID === "y1" ? fp(c.raw) : fmt(Math.abs(c.raw))}${
                  state.view === "y" && c.dataset.$k
                    ? " (" + RULETXT[RULE(c.dataset.$k)] + ")"
                    : state.view === "y" && c.dataset.yAxisID === "y1"
                      ? " (tính từ tử số, mẫu số đã tổng hợp)"
                      : ""
                }`,
            },
          },
        },
        scales,
      },
    };
  }

  function draw(id, labels, bars, rates = [], opt = {}) {
    const legItems = [
      ...bars.map((b) => ({
        ...b,
        label:
          state.view === "y" && b.k && RULE(b.k) === "UNDEF"
            ? b.label + " – chưa xác định quy tắc tổng hợp năm"
            : b.label,
      })),
      ...rates.map((r) => ({ ...r, rate: true, color: r.color || "--rate" })),
    ];
    if (opt.legend) legend(opt.legend, legItems);
    if (typeof window.Chart !== "function") return;
    const canvas = $(id);
    if (!canvas) return;
    if (charts[id]) charts[id].destroy();
    charts[id] = new window.Chart(canvas, mkCfg(labels, bars, rates, opt));
    if (labels === CUR.L) {
      charts[id].$marks = CUR.marks.slice();
      charts[id].update("none");
    }
    charts[id].$args = [labels, bars, rates, opt];
  }

  function table(id, head, rows, opts = {}) {
    const el = typeof id === "string" ? $(id) : id;
    if (!el) return;
    el.innerHTML = `<table><thead><tr>${head
      .map((h, i) => `<th class="${(opts.wrapCols || []).includes(i) ? "wrap" : ""}">${h}</th>`)
      .join("")}</tr></thead><tbody>${rows
      .map((r) =>
        r.group
          ? `<tr class="tt05-grp"><td colspan="${head.length}">${r.group}</td></tr>`
          : `<tr>${r
              .map((c, i) => `<td class="${(opts.wrapCols || []).includes(i) ? "wrap" : ""}">${c}</td>`)
              .join("")}</tr>`,
      )
      .join("")}</tbody></table>`;
  }

  const chip = (s, text) => `<span class="tt05-st ${s}">${{ ok: "✓", warn: "!", bad: "✕", info: "•" }[s]} ${text}</span>`;

  // ---------- dynamic province map from embedded pl_geo (zero network) ----------
  let geoCache = null;
  let geoLoadPromise = null;

  function loadGeoData() {
    if (geoCache) return Promise.resolve(geoCache);
    if (geoLoadPromise) return geoLoadPromise;
    geoLoadPromise = (async () => {
      const el = document.getElementById("pl_geo");
      if (!el || typeof DecompressionStream === "undefined") return null;
      const raw = atob(el.textContent.trim());
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const buf = await new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).arrayBuffer();
      const data = new Uint8Array(buf);
      const lf = data.indexOf(10);
      if (lf < 0) return null;
      const header = JSON.parse(new TextDecoder().decode(data.subarray(0, lf)));
      const q = header.q;
      let pos = lf + 1;
      const rd = () => {
        let c = 0;
        let m = 1;
        let d = 0;
        do {
          d = data[pos++];
          c += (d & 127) * m;
          m *= 128;
        } while (d & 128);
        return c % 2 ? -(c + 1) / 2 : c / 2;
      };
      const updBox = (bb, lo, la) => {
        if (lo < bb[0]) bb[0] = lo;
        if (la < bb[1]) bb[1] = la;
        if (lo > bb[2]) bb[2] = lo;
        if (la > bb[3]) bb[3] = la;
      };

      const provList = [];
      const byCanonical = new Map();
      const canonicalOf = (nm) => {
        const k = provKey(nm);
        for (const p of ALL_NEW_34) {
          if (provKey(p) === k) return p;
        }
        return cleanName(nm);
      };

      for (const pEntry of header.p || []) {
        const code = String(pEntry[0]).padStart(2, "0");
        const name = String(pEntry[1]);
        const canonical = canonicalOf(name);
        const commsRaw = pEntry[2] || [];
        const rings = [];
        const commBoxes = [];
        const bbox = [Infinity, Infinity, -Infinity, -Infinity];
        for (const cEntry of commsRaw) {
          const polys = cEntry[3] || [];
          const cbb = [Infinity, Infinity, -Infinity, -Infinity];
          for (const poly of polys) {
            for (const count of poly) {
              const pts = new Float32Array(count * 2);
              let fx = 0;
              let fz = 0;
              for (let vi = 0; vi < count; vi++) {
                fx += rd();
                fz += rd();
                const lon = fx / q;
                const lat = fz / q;
                pts[vi * 2] = lon;
                pts[vi * 2 + 1] = lat;
                updBox(cbb, lon, lat);
                updBox(bbox, lon, lat);
              }
              if (count >= 3) rings.push(pts);
            }
          }
          if (Number.isFinite(cbb[0])) commBoxes.push(cbb);
        }
        const cLons = commBoxes.map((b) => (b[0] + b[2]) / 2).sort((a, b) => a - b);
        const cLats = commBoxes.map((b) => (b[1] + b[3]) / 2).sort((a, b) => a - b);
        const mid = Math.floor(cLons.length / 2);
        const anchor = cLons.length
          ? [cLons[mid], cLats[mid]]
          : [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];

        const mainlandBbox = [Infinity, Infinity, -Infinity, -Infinity];
        for (const b of commBoxes) {
          const cx = (b[0] + b[2]) / 2;
          const cy = (b[1] + b[3]) / 2;
          if (Math.abs(cx - anchor[0]) <= 2.2 && Math.abs(cy - anchor[1]) <= 2.2) {
            updBox(mainlandBbox, b[0], b[1]);
            updBox(mainlandBbox, b[2], b[3]);
          }
        }
        const finalMainland = Number.isFinite(mainlandBbox[0]) ? mainlandBbox : bbox;
        const pObj = { code, name, canonical, rings, bbox, mainlandBbox: finalMainland, anchor };
        provList.push(pObj);
        byCanonical.set(canonical, pObj);
      }
      geoCache = { provList, byCanonical };
      return geoCache;
    })();
    return geoLoadPromise;
  }

  const GMET = [
    ["arv", "BN đang điều trị ARV", (a) => G(a, "b4_dang_dt"), "người"],
    ["xn", "Người được XN HIV", (a) => G(a, "b2_xn"), "người"],
    ["duong", "Người XN HIV (+)", (a) => G(a, "b2_duong"), "người"],
    ["tyle", "Tỷ lệ XN dương tính (%)", (a) => pct(G(a, "b2_duong"), G(a, "b2_xn")), "%"],
    ["mmt", "BN đang điều trị Methadone", (a) => G(a, "b3_dang_dt"), "người"],
    ["prep", "KH đang điều trị PrEP", (a) => G(a, "b8_dang_dt"), "khách hàng"],
    ["tlvr", "Tỷ lệ ức chế TLVR (%)", (a) => pct(sum(a, "b4_tlvr6_ucche", "b4_tlvr12_ucche"), sum(a, "b4_tlvr6_xn", "b4_tlvr12_xn")), "%"],
  ];

  function buildSimplifiedSvgPath(rings, projX, projY, minDistSq) {
    const parts = [];
    for (let r = 0; r < rings.length; r++) {
      const pts = rings[r];
      const len = pts.length;
      if (len < 6) continue;
      let lx = projX(pts[0]);
      let ly = projY(pts[1]);
      let seg = `M${lx.toFixed(1)},${ly.toFixed(1)}`;
      let kept = 1;
      for (let i = 2; i < len; i += 2) {
        const x = projX(pts[i]);
        const y = projY(pts[i + 1]);
        const dx = x - lx;
        const dy = y - ly;
        if (dx * dx + dy * dy >= minDistSq || i >= len - 2) {
          seg += `L${x.toFixed(1)},${y.toFixed(1)}`;
          lx = x;
          ly = y;
          kept++;
        }
      }
      if (kept >= 3) parts.push(seg + "Z");
    }
    return parts.join("");
  }

  function boxesOverlap(a, b) {
    return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
  }

  function renderGeo(sel, YV) {
    const fm = $("fMapM");
    if (!fm.options.length) {
      fm.innerHTML = GMET.map((m) => `<option value="${m[0]}">${m[1]}</option>`).join("");
      fm.addEventListener("change", () => {
        geoMetric = fm.value;
        update();
      });
    }
    fm.value = geoMetric;
    const sc = engine.getScope();
    const lp = sel[sel.length - 1];
    const svg = $("geoSvg");
    const m = GMET.find((x) => x[0] === geoMetric) || GMET[0];
    const scopeProvs = sc.provinces || [];
    const scopeSet = new Set(scopeProvs);

    const geoTitle = $("geoTitle");
    if (geoTitle) {
      geoTitle.textContent =
        sc.mode === "TINH"
          ? `Bản đồ ${sc.areaLabel}`
          : sc.mode === "VIEN"
            ? `Bản đồ ${sc.areaLabel} (${scopeProvs.length} tỉnh/TP)`
            : "Bản đồ cả nước (34 tỉnh/TP)";
    }

    const vals = {};
    for (const n of scopeProvs) {
      const a = lp ? engine.provAgg(n, lp, YV) : null;
      vals[n] = a ? m[2](a, YV) : null;
    }
    const nums = Object.values(vals).filter((v) => v != null);
    const lo = nums.length ? Math.min(...nums) : 0;
    const hi = nums.length ? Math.max(...nums) : 0;
    const mapBg = css("--map-bg") || "#f3f7fc";
    const mapEmpty = css("--map-empty") || "#dfe5ee";
    const rampA = css("--geo-ramp-a") || "#b9d6fa";
    const rampB = css("--geo-ramp-b") || "#0b2f5e";
    const mutedInk = css("--muted") || "#576577";
    const ink2Col = css("--ink2") || "#46556a";
    const ctxLblCol = css("--ctx-lbl") || "#576577";
    const col = (v) => (v == null ? mapEmpty : mix(rampA, rampB, hi > lo ? (v - lo) / (hi - lo) : 0.68));
    const ink = (v) => {
      if (v == null) return ink2Col;
      const t = hi > lo ? (v - lo) / (hi - lo) : 0.68;
      return t > 0.45 ? "#ffffff" : "#111418";
    };
    const fv = (v) => (v == null ? "–" : m[3] === "%" ? fp(v) : fmt(v));

    if (sc.mode === "TINH") {
      geoSel = sc.primaryProvince;
    } else if (state.nw && scopeSet.has(state.nw)) {
      geoSel = state.nw;
    } else if (geoSel && !scopeSet.has(geoSel)) {
      geoSel = null;
    }

    $("geoLeg").innerHTML = nums.length
      ? `<span>${esc(m[1])} – ${lp ? esc(QL(lp)) : ""}</span><span>${esc(fv(lo))}</span><span class="bar"></span><span>${esc(fv(hi))}</span>`
      : "";

    if (!geoCache) {
      svg.innerHTML = `<rect x="0" y="0" width="520" height="440" fill="${mapBg}" rx="10"/><text x="260" y="220" text-anchor="middle" fill="${mutedInk}">Đang tải bản đồ hành chính…</text>`;
      loadGeoData().then((loaded) => {
        if (loaded && isActive) renderGeo(sel, YV);
      });
    } else {
      const isTw = sc.mode === "TW";
      const W = 520;
      const H = isTw ? 580 : 440;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

      let lon0;
      let lat0;
      let lon1;
      let lat1;
      if (isTw) {
        lon0 = 101.9;
        lon1 = 117.7;
        lat0 = 6.7;
        lat1 = 23.6;
      } else {
        lon0 = Infinity;
        lat0 = Infinity;
        lon1 = -Infinity;
        lat1 = -Infinity;
        for (const n of scopeProvs) {
          const pObj = geoCache.byCanonical.get(n);
          if (!pObj) continue;
          const bb = pObj.mainlandBbox;
          if (bb[0] < lon0) lon0 = bb[0];
          if (bb[1] < lat0) lat0 = bb[1];
          if (bb[2] > lon1) lon1 = bb[2];
          if (bb[3] > lat1) lat1 = bb[3];
        }
        if (!Number.isFinite(lon0)) {
          lon0 = 101.9;
          lon1 = 117.7;
          lat0 = 6.7;
          lat1 = 23.6;
        } else {
          const padFactor = sc.mode === "TINH" ? 0.55 : 0.14;
          const spanX = Math.max(lon1 - lon0, sc.mode === "TINH" ? 1.1 : 1.5);
          const spanY = Math.max(lat1 - lat0, sc.mode === "TINH" ? 0.9 : 1.2);
          lon0 -= spanX * padFactor;
          lon1 += spanX * padFactor;
          lat0 -= spanY * padFactor;
          lat1 += spanY * padFactor;
        }
      }

      const midLat = (lat0 + lat1) / 2;
      const cosLat = Math.cos((midLat * Math.PI) / 180);
      const padPx = 18;
      const sx = (W - padPx * 2) / ((lon1 - lon0) * cosLat || 1);
      const sy = (H - padPx * 2) / (lat1 - lat0 || 1);
      const S = Math.min(sx, sy);
      const mw = (lon1 - lon0) * cosLat * S;
      const mh = (lat1 - lat0) * S;
      const ox = (W - mw) / 2;
      const oy = (H - mh) / 2;
      const projX = (lon) => ox + (lon - lon0) * cosLat * S;
      const projY = (lat) => oy + (lat1 - lat) * S;
      const minDistSq = isTw ? 2.2 : 1.5;

      const viewBoxGeo = [lon0, lat0, lon1, lat1];
      const ctxProvs = [];
      if (!isTw) {
        for (const pObj of geoCache.provList) {
          if (scopeSet.has(pObj.canonical)) continue;
          if (boxesOverlap(pObj.mainlandBbox, viewBoxGeo)) ctxProvs.push(pObj);
        }
      }

      let h = `<defs><clipPath id="tt05_mapClip"><rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="8"/></clipPath></defs>`;
      h += `<rect x="0" y="0" width="${W}" height="${H}" fill="${mapBg}" rx="10"/><g clip-path="url(#tt05_mapClip)">`;

      // Context neighboring provinces (soft neutral silhouette)
      for (const pObj of ctxProvs) {
        const d = buildSimplifiedSvgPath(pObj.rings, projX, projY, minDistSq * 1.4);
        if (d) h += `<path class="prov-ctx" d="${d}"/>`;
      }

      // In-scope provinces colored by selected metric (same-color stroke fuses internal commune seams)
      const provStrokeW = isTw ? 0.55 : 0.75;
      for (const n of scopeProvs) {
        const pObj = geoCache.byCanonical.get(n);
        if (!pObj) continue;
        const d = buildSimplifiedSvgPath(pObj.rings, projX, projY, minDistSq);
        if (!d) continue;
        const v = vals[n];
        const fillCol = col(v);
        h += `<g class="prov${geoSel === n ? " sel" : ""}" data-p="${esc(n)}" tabindex="0" role="button" aria-label="${esc(disp(n))}: ${esc(fv(v))}"><title>${esc(disp(n))}: ${esc(fv(v))}</title><path d="${d}" fill="${fillCol}" stroke="${fillCol}" stroke-width="${provStrokeW}" stroke-linejoin="round"/></g>`;
      }

      // Labels with collision avoidance
      const placed = [];
      const tryPlace = (x, y, text, sub, fillColor, isCtx = false) => {
        if (x < 24 || x > W - 24 || y < 18 || y > H - 18) return false;
        const tw = Math.max(text.length * (isCtx ? 5.6 : 6.4), (sub || "").length * 5.8) + 8;
        const th = sub ? 26 : 14;
        const box = [x - tw / 2, y - 10, x + tw / 2, y - 10 + th];
        if (placed.some((p) => boxesOverlap(box, p))) return false;
        placed.push(box);
        if (isCtx) {
          h += `<text class="ctx-lbl" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle">${esc(text)}</text>`;
        } else {
          const halo =
            fillColor === "#ffffff"
              ? "rgba(13,54,107,0.78)"
              : fillColor === "#111418"
                ? "rgba(255,255,255,0.88)"
                : mapBg;
          h += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" fill="${fillColor}" stroke="${halo}" stroke-width="2.6" paint-order="stroke">${esc(text)}</text>`;
          if (sub) {
            h += `<text class="val" x="${x.toFixed(1)}" y="${(y + 13).toFixed(1)}" text-anchor="middle" fill="${fillColor}" stroke="${halo}" stroke-width="2.4" paint-order="stroke">${esc(sub)}</text>`;
          }
        }
        return true;
      };

      const labelOrder = scopeProvs.slice().sort((a, b) => {
        if (a === geoSel) return -1;
        if (b === geoSel) return 1;
        return (vals[b] ?? -1) - (vals[a] ?? -1);
      });
      for (const n of labelOrder) {
        const pObj = geoCache.byCanonical.get(n);
        if (!pObj) continue;
        const x = projX(pObj.anchor[0]);
        const y = projY(pObj.anchor[1]);
        const v = vals[n];
        tryPlace(x, y, disp(n), fv(v), ink(v), false);
      }
      if (sc.mode === "TINH") {
        for (const pObj of ctxProvs) {
          const x = projX(pObj.anchor[0]);
          const y = projY(pObj.anchor[1]);
          tryPlace(x, y, disp(pObj.canonical), "", ctxLblCol, true);
        }
      }
      if (isTw) {
        const hsX = projX(112.1);
        const hsY = projY(16.6) + 18;
        const tsX = projX(114.2);
        const tsY = projY(9.8) + 22;
        h += `<text class="ctx-lbl" x="${hsX.toFixed(1)}" y="${hsY.toFixed(1)}" text-anchor="middle" style="font-style:italic">QĐ. Hoàng Sa (Đà Nẵng)</text>`;
        h += `<text class="ctx-lbl" x="${tsX.toFixed(1)}" y="${tsY.toFixed(1)}" text-anchor="middle" style="font-style:italic">QĐ. Trường Sa (Khánh Hòa)</text>`;
      }
      h += `</g>`;
      svg.innerHTML = h;

      svg.querySelectorAll(".prov").forEach((g) => {
        const go = () => {
          geoSel = g.dataset.p;
          renderComparison(lp, YV);
    renderGeo(sel, YV);
        };
        g.addEventListener("click", go);
        g.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            go();
          }
        });
      });
    }

    const info = $("geoInfo");
    if (!geoSel || !lp) {
      info.innerHTML = `<h3>Chọn một tỉnh trên bản đồ</h3><p class="olds">Bấm vào tỉnh để xem các chỉ số chính của ${lp ? esc(QL(lp)) : "kỳ đang chọn"}.</p>`;
      return;
    }
    const a = engine.provAgg(geoSel, lp, YV);
    const pa = engine.provPrev(geoSel, lp, YV, a);
    const UNITS = engine.getUnits();
    const olds = [...new Set(UNITS.filter((u) => u.new === geoSel && u.old).map((u) => u.old))];
    const rows = [
      ["Người được XN HIV", (x) => G(x, "b2_xn")],
      ["Người XN HIV (+)", (x) => G(x, "b2_duong")],
      ["Tỷ lệ dương tính", (x) => pct(G(x, "b2_duong"), G(x, "b2_xn")), true],
      ["BN đang điều trị ARV", (x) => G(x, "b4_dang_dt")],
      ["BN bắt đầu ARV", (x) => G(x, "b4_moi")],
      ["Tỷ lệ kết nối điều trị", (x) => pct(G(x, "b4_moi"), G(x, "b2_duong")), true],
      ["Tỷ lệ ức chế TLVR", (x) => pct(sum(x, "b4_tlvr6_ucche", "b4_tlvr12_ucche"), sum(x, "b4_tlvr6_xn", "b4_tlvr12_xn")), true],
      ["BN đang điều trị Methadone", (x) => G(x, "b3_dang_dt")],
      ["KH đang điều trị PrEP", (x) => G(x, "b8_dang_dt")],
      ["NSDMT nhận bơm kim tiêm", (x) => G(x, "b1_ma_tuy_bkt")],
      ["Lượt người được truyền thông", (x) => G(x, "b9_nguoi_tt")],
    ];
    const pl = YV ? (a && a.__qs.length < 4 ? `cùng kỳ ${pY(lp) - 1}` : String(pY(lp) - 1)) : QL(prevP(lp));
    const tr = rows
      .map(([l, f, isP]) => {
        const v = a ? f(a) : null;
        const w = pa ? f(pa) : null;
        let d = "";
        if (v != null && w != null) {
          if (isP) {
            const dd = v - w;
            d = `<span class="${dd >= 0 ? "tt05-up" : "tt05-down"}">${dd >= 0 ? "▲" : "▼"} ${Math.abs(dd).toFixed(1).replace(".", ",")} điểm %</span>`;
          } else if (w) {
            const dd = ((v - w) / w) * 100;
            d = `<span class="${dd >= 0 ? "tt05-up" : "tt05-down"}">${dd >= 0 ? "▲" : "▼"} ${fp(Math.abs(dd))}</span>`;
          }
        }
        return `<tr><td>${l}</td><td>${isP ? fp(v) : v == null && YV && a ? "Chưa có số liệu quý IV" : fmt(v)}</td><td>${d}</td></tr>`;
      })
      .join("");
    const actionsHtml =
      sc.mode === "TINH"
        ? ""
        : `<div class="tt05-geo-actions"><button class="tt05-btn primary" type="button" id="tt05_geoFilter">Lọc dashboard theo ${esc(disp(geoSel))}</button>${state.nw ? `<button class="tt05-btn ghost" type="button" id="tt05_geoAll">Xem toàn phạm vi (${esc(sc.shortAreaLabel)})</button>` : ""}</div>`;
    info.innerHTML = `<h3>${esc(disp(geoSel))}</h3><p class="olds">${olds.length ? `Gồm tỉnh cũ: ${esc(olds.join(", "))} · ` : ""}Kỳ: ${esc(QL(lp))}</p>
      <div class="tt05-tbl"><table><thead><tr><th>Chỉ số</th><th>Giá trị</th><th>So với ${esc(pl)}</th></tr></thead><tbody>${tr}</tbody></table></div>
      ${actionsHtml}`;
    const gf = $("geoFilter");
    if (gf) {
      gf.addEventListener("click", () => {
        state.nw = geoSel;
        state.old = "";
        fNew.value = geoSel;
        buildOld();
        update();
      });
    }
    const ga = $("geoAll");
    if (ga) {
      ga.addEventListener("click", () => {
        state.nw = "";
        state.old = "";
        fNew.value = "";
        buildOld();
        update();
      });
    }
  }

  // ---------- comparison section (TINH vs Region/National; VIEN vs National; TW 4 Institutes + National) ----------
  function renderComparison(lp, YV) {
    const sec = $("secCmp");
    if (!sec) return null;
    const cmp = engine.computeComparison(lp, YV);
    if (!cmp.show || !cmp.items.length) {
      sec.hidden = true;
      return cmp;
    }
    sec.hidden = false;
    const sc = cmp.scope;
    const titleEl = $("cmpTitle");
    const descEl = $("cmpDesc");
    const c1Title = $("cmpChart1Title");
    const c2Title = $("cmpChart2Title");

    if (sc.mode === "TINH") {
      if (titleEl) titleEl.textContent = `So sánh ${sc.areaLabel} với vùng và cả nước (${QL(lp)})`;
      const parts = [];
      if (cmp.region && cmp.region.count > 1) {
        parts.push(`${cmp.region.label}: tổng ${cmp.region.count}/${cmp.region.total} tỉnh thuộc Viện phụ trách có trong file`);
      }
      if (cmp.national) {
        parts.push(
          cmp.national.isFull34
            ? "Cả nước: đủ 34/34 tỉnh/TP"
            : `Chưa đủ 34 tỉnh cho tổng Cả nước (${cmp.national.count}/34 tỉnh có số liệu)`,
        );
      }
      if (descEl) descEl.textContent = parts.join(" · ") + ".";
      if (c1Title) c1Title.textContent = "Quy mô chỉ số chính (cột so sánh)";
      if (c2Title) c2Title.textContent = "Tỷ lệ chỉ tiêu chất lượng (%)";
    } else if (sc.mode === "VIEN") {
      if (titleEl) titleEl.textContent = `Tổng hợp ${sc.areaLabel} so với cả nước (${QL(lp)})`;
      if (descEl) {
        descEl.textContent = cmp.national.isFull34
          ? `${cmp.region.label} (${cmp.region.count}/${cmp.region.total} tỉnh có số liệu) đối chiếu với Cả nước (đủ 34/34 tỉnh/TP).`
          : `${cmp.region.label} (${cmp.region.count}/${cmp.region.total} tỉnh có số liệu) · Tổng file hiện có ${cmp.national.count}/34 tỉnh có số liệu.`;
      }
      if (c1Title) c1Title.textContent = "Quy mô vùng so với cả nước";
      if (c2Title) c2Title.textContent = "Tỷ lệ chỉ tiêu chất lượng (%)";
    } else {
      if (titleEl) titleEl.textContent = `Tổng hợp theo 4 Viện khu vực và cả nước (${QL(lp)})`;
      if (descEl) {
        descEl.textContent = cmp.national.isFull34
          ? "Phân nhóm 34 tỉnh/TP theo 4 Viện khu vực (QĐ 1108/QĐ-BYT) và tổng Cả nước (đủ 34/34 tỉnh)."
          : `Phân nhóm theo 4 Viện khu vực (QĐ 1108/QĐ-BYT) · hiện có ${cmp.national.count}/34 tỉnh có số liệu.`;
      }
      if (c1Title) c1Title.textContent = "Quy mô dịch vụ chính theo 4 Viện";
      if (c2Title) c2Title.textContent = "Tỷ lệ chỉ tiêu chất lượng theo 4 Viện (%)";
    }

    const chartItems = sc.mode === "TW" ? cmp.institutes.filter((x) => x.data) : cmp.items;
    const palette = ["--s1", "--s3", "--s7", "--s4", "--s2"];
    const volLabels = ["Người XN HIV", "BN đang ĐT ARV", "BN Methadone", "KH PrEP"];
    const volBars = chartItems.map((it, idx) => ({
      label: it.label,
      color: palette[idx % palette.length],
      data: [
        G(it.data, "b2_xn"),
        G(it.data, "b4_dang_dt"),
        G(it.data, "b3_dang_dt"),
        G(it.data, "b8_dang_dt"),
      ],
    }));
    draw("cCmp1", volLabels, volBars, [], { legend: "lgCmp1" });

    const rateLabels = ["Kết nối ARV", "Ức chế TLVR", "LTA ở BN ARV", "PNMT (+) ARV"];
    const rateOf = (a) => [
      pct(G(a, "b4_moi"), G(a, "b2_duong")),
      pct(sum(a, "b4_tlvr6_ucche", "b4_tlvr12_ucche"), sum(a, "b4_tlvr6_xn", "b4_tlvr12_xn")),
      pct(G(a, "b5_ltta_dang"), G(a, "b4_dang_dt")),
      pct(sum(a, "b6_arv_mang_thai", "b6_arv_chuyen_da"), G(a, "b2_pnmt_duong")),
    ];
    const rateBars = cmp.items.map((it, idx) => ({
      label: it.label,
      color: palette[idx % palette.length],
      data: rateOf(it.data),
    }));
    draw("cCmp2", rateLabels, rateBars, [], { legend: "lgCmp2", yTitle: "Tỷ lệ (%)" });

    const tHead = [
      "Đơn vị",
      "Số tỉnh có SL",
      "Người XN HIV",
      "HIV (+)",
      "Tỷ lệ (+)",
      "BN đang ĐT ARV",
      "Kết nối ARV",
      "Ức chế TLVR",
      "Methadone",
      "PrEP",
    ];
    const tRows = cmp.items.map((it) => [
      esc(it.label),
      `${it.count}/${it.total}`,
      fmt(G(it.data, "b2_xn")),
      fmt(G(it.data, "b2_duong")),
      fp(pct(G(it.data, "b2_duong"), G(it.data, "b2_xn"))),
      fmt(G(it.data, "b4_dang_dt")),
      fp(pct(G(it.data, "b4_moi"), G(it.data, "b2_duong"))),
      fp(pct(sum(it.data, "b4_tlvr6_ucche", "b4_tlvr12_ucche"), sum(it.data, "b4_tlvr6_xn", "b4_tlvr12_xn"))),
      fmt(G(it.data, "b3_dang_dt")),
      fmt(G(it.data, "b8_dang_dt")),
    ]);
    table("tCmp", tHead, tRows);
    return cmp;
  }

  // ---------- mapping table & verification points ----------
  const VERIFY = [
    "Bảng 2 – số người được XN và có KQ (+): tổng hợp năm = tổng 4 quý. Tỷ lệ kết nối điều trị ARV = BN bắt đầu điều trị lần đầu (Bảng 4) ÷ số người HIV (+) phát hiện (Bảng 2); tỷ lệ BN lao HIV (+) được ARV và PNMT HIV (+) được ARV tính tương tự từ các tổng.",
    "Số trước Quý 3/2025 được quy đổi từ 63 tỉnh cũ về 34 tỉnh mới theo Nghị quyết sắp xếp đơn vị hành chính.",
    "Mốc sáp nhập đơn vị hành chính (Quý 3/2025) và mốc đổi mẫu báo cáo TT05 (Quý 2/2023) được đánh dấu bằng đường đứt nét trên biểu đồ khi chuỗi thời gian đi qua các mốc này.",
    "Mẫu cũ (trước Quý 2/2023): cùng định nghĩa, các chỉ số tính theo số người; Bảng 1 lấy số lũy tích cho mọi năm.",
    "App chỉ nhận file báo cáo theo QUÝ (nhãn ‘Quý q - Năm yyyy’); file báo cáo lũy kế (6 tháng, 9 tháng, 12 tháng, cả năm) được từ chối để tránh cộng trùng.",
  ];

  function buildVerify() {
    $("verify").innerHTML = VERIFY.map((v) => `<li>${esc(v)}</li>`).join("");
  }

  function renderMapping(us, sel, R, YV) {
    if (!mapDone) {
      const order = ["Bảng 1", "Bảng 2", "Bảng 3", "Bảng 4", "Bảng 5", "Bảng 6", "Bảng 7", "Bảng 8", "Bảng 9"];
      const rows = KEYS.map((k) => [k, INFO[k]]).sort((a, b) => order.indexOf(a[1][5]) - order.indexOf(b[1][5]));
      table(
        "tMap",
        ["Bảng", "Mục", "Chỉ số", "Cột nguồn", "Đơn vị", "Quy tắc năm", "Mã"],
        rows.map(([k, i]) => [
          esc(i[0]),
          esc(i[1]),
          esc(i[2]),
          esc(`${i[5]} – cột ${i[6]}${i[5] === "Bảng 6" ? " (dò theo tiêu đề)" : ""}`),
          esc(i[3]),
          RULE(k) === "UNDEF" ? chip("warn", RULEVN.UNDEF) : RULEVN[RULE(k)],
          esc(k),
        ]),
        { wrapCols: [0, 2] },
      );
      mapDone = true;
    }
    const lp = sel[sel.length - 1];
    const el = $("tMapMissing");
    if (!lp) {
      el.innerHTML = "";
      return;
    }
    const rec = R[lp];
    const miss = {};
    const undef = [];
    for (const k of KEYS) {
      const v = G(rec, k);
      if (v != null) continue;
      const st = YV ? rec.__st[k] : "nodata";
      if (st === "undef") {
        undef.push(k);
        continue;
      }
      const t = INFO[k][5];
      (miss[t] || (miss[t] = [])).push(
        `${INFO[k][1]} ${INFO[k][2]}${YV && st === "noQ4" ? " (chưa có quý IV)" : YV && st === "noQ1" ? " (chưa có quý I)" : ""}`,
      );
    }
    const rows = Object.entries(miss).map(([t, l]) => [
      esc(t),
      `${l.length} chỉ số`,
      esc(l.slice(0, 6).join("; ") + (l.length > 6 ? `; … (+${l.length - 6})` : "")),
    ]);
    if (YV && undef.length) {
      rows.push(["Bảng 2", `${undef.length} chỉ số`, "Số người được XN / số người có KQ (+) theo nhóm và tổng: chưa xác định quy tắc tổng hợp năm"]);
    }
    el.innerHTML = `<p class="tt05-meta"><b>Chỉ số thiếu số liệu trong ${esc(QL(lp))}</b> (phạm vi đang lọc):</p>`;
    const div = document.createElement("div");
    el.appendChild(div);
    table(div, ["Bảng", "Số chỉ số", "Chỉ số (mục – tên)"], rows.length ? rows : [["–", "0", "Không có chỉ số thiếu số liệu"]], { wrapCols: [2] });
  }

  // ---------- checks ----------
  function renderChecks(us, sel, lp) {
    const desc = $("kDesc");
    if (!lp) {
      desc.textContent = "Chưa có số liệu cho lựa chọn hiện tại.";
      ["tK", "tK2", "tK3", "tK4"].forEach((i) => {
        $(i).innerHTML = "";
      });
      return [];
    }
    const pp = prevP(lp);
    const r = engine.aggUnits(us, lp);
    const q = engine.aggUnits(us, pp);
    desc.innerHTML = `Kỳ kiểm tra: <b>${esc(QL(lp))}</b> (quý cuối cùng đang chọn), so với ${esc(QL(pp))}. Ngưỡng đánh giá là ngưỡng tham khảo; mục tiêu quốc gia ghi rõ ở cột căn cứ.`;
    const est = engine.estFor(us, pY(lp));
    const checkRows = engine.runChecks(r, q, est, pp, QL);
    table(
      "tK",
      ["Bảng", "Nội dung kiểm tra", "Kết quả", "Đánh giá", "Cách tính / căn cứ"],
      checkRows.map((x) => (x.group ? x : [esc(x.b), esc(x.t), esc(x.v), x.s ? chip(x.s, esc(x.sl)) : "", esc(x.n)])),
      { wrapCols: [1, 4] },
    );

    const gr = [
      ["ma_tuy", "Người sử dụng ma túy", "bkt"],
      ["ban_dam", "Người bán dâm", "bcs"],
      ["msm", "MSM", "bcs"],
      ["tg", "TG", "bcs"],
      ["ban_tinh", "Bạn tình/vợ chồng NN HIV", "bcs"],
      ["khac", "Đối tượng khác", "bcs"],
    ];
    table(
      "tK2",
      ["Nhóm", est ? `Ước tính NCC (${est.year})` : "Ước tính NCC", "Nhận dịch vụ (Bảng 1)", "Bao phủ dịch vụ", "Được XN HIV (Bảng 2)", "XN / ước tính", "HIV (+)", "Tỷ lệ (+)"],
      gr.map(([k, l, s]) => {
        const e = est ? est.v[k] : null;
        const d = G(r, `b1_${k}_${s}`);
        const x = G(r, `b2_${k}_xn`);
        const y = G(r, `b2_${k}_duong`);
        return [l + (s === "bkt" ? " (BKT)" : " (BCS)"), fmt(e), fmt(d), fp(pct(d, e)), fmt(x), fp(pct(x, e)), fmt(y), fp(pct(y, x))];
      }),
    );

    const subs = engine.subUnits(lp, state);
    $("kUnitTitle").textContent = `So sánh giữa các đơn vị – ${QL(lp)}`;
    const UC = [
      ["Kết nối ARV", (a) => pct(G(a, "b4_moi"), G(a, "b2_duong")), (v) => (v == null ? null : v >= 90 ? "ok" : v >= 70 ? "warn" : "bad"), fp],
      ["Lệch cân đối ARV", (a) => engine.arvBalance(a), (v) => (v == null ? null : v === 0 ? "ok" : Math.abs(v) <= 5 ? "warn" : "bad"), (v) => (v == null ? "–" : (v > 0 ? "+" : "") + fmt(v))],
      ["Ức chế TLVR", (a) => pct(sum(a, "b4_tlvr6_ucche", "b4_tlvr12_ucche"), sum(a, "b4_tlvr6_xn", "b4_tlvr12_xn")), (v) => (v == null ? null : v >= 95 ? "ok" : v >= 90 ? "warn" : "bad"), fp],
      ["LTA ở BN đang ARV", (a) => pct(G(a, "b5_ltta_dang"), G(a, "b4_dang_dt")), (v) => (v == null ? null : v >= 90 ? "ok" : v >= 70 ? "warn" : "bad"), fp],
      ["PNMT (+) được ARV", (a) => pct(sum(a, "b6_arv_mang_thai", "b6_arv_chuyen_da"), G(a, "b2_pnmt_duong")), (v) => (v == null ? null : v >= 95 ? "ok" : v >= 80 ? "warn" : "bad"), fp],
      ["Bỏ trị ARV / đang ĐT", (a) => pct(G(a, "b4_bo_tri"), G(a, "b4_dang_dt")), (v) => (v == null ? null : v <= 1 ? "ok" : v <= 2 ? "warn" : "bad"), fp],
      ["Tỷ lệ XN (+)", (a) => pct(G(a, "b2_duong"), G(a, "b2_xn")), () => null, fp],
    ];
    table(
      "tK3",
      ["Đơn vị", ...UC.map((c) => c[0])],
      subs.map(([name, set]) => {
        const a = engine.aggUnits(set, lp);
        return [
          esc(name),
          ...UC.map(([, f, s, fm]) => {
            const v = a ? f(a) : null;
            const st = s(v);
            return st ? `<span class="tt05-st ${st}">${fm(v)}</span>` : fm(v);
          }),
        ];
      }),
    );

    const PERIODS = engine.getPeriods();
    const AK = [
      ["b2_xn", "Số người được XN HIV"],
      ["b2_duong", "Số người XN HIV (+)"],
      ["b3_dang_dt", "BN đang điều trị Methadone"],
      ["b4_dang_dt", "BN đang điều trị ARV"],
      ["b4_bo_tri", "BN bỏ trị ARV"],
      ["b4_tu_vong", "BN tử vong"],
      ["b8_dang_dt", "KH đang điều trị PrEP"],
      ["b1_ma_tuy_bkt", "NSDMT nhận bơm kim tiêm"],
      ["b9_nguoi_tt", "Lượt người được truyền thông"],
    ];
    const STOCK = new Set(["b3_dang_dt", "b4_dang_dt", "b8_dang_dt"]);
    const an = [];
    for (const [name, set] of subs) {
      for (const p of sel) {
        const i = PERIODS.indexOf(p);
        const near = PERIODS.slice(Math.max(0, i - 4), i).concat(PERIODS.slice(i + 1, i + 5));
        const a = engine.aggUnits(set, p);
        if (!a) continue;
        for (const [k, l] of AK) {
          const v = G(a, k);
          if (v == null) continue;
          const ref = /^b1_/.test(k)
            ? PERIODS.filter((x) => x !== p && pQ(x) === pQ(p) && Math.abs(pY(x) - pY(p)) <= 3)
            : near;
          const vals = ref.map((x) => G(engine.aggUnits(set, x), k)).filter((x) => x != null).sort((x, y) => x - y);
          if (vals.length < 3) continue;
          const med = vals[Math.floor(vals.length / 2)];
          if (med < 50) continue;
          const [lo, hi] = STOCK.has(k) ? [0.7, 1.4] : [0.25, 4];
          if (v > hi * med || v < lo * med) {
            an.push([
              esc(name),
              QL(p),
              l,
              fmt(v),
              fmt(med),
              chip("warn", v > med ? `gấp ${(v / med).toFixed(1).replace(".", ",")} lần` : `bằng ${fp((v / med) * 100)}`),
            ]);
          }
        }
      }
    }
    table(
      "tK4",
      ["Đơn vị", "Quý", "Chỉ tiêu", "Giá trị", "Trung vị các quý so sánh", "Đánh giá"],
      an.length ? an : [["Không phát hiện biến động bất thường trong các quý đang chọn", "", "", "", "", ""]],
    );
    return checkRows;
  }

  // ---------- manual checklist (in-memory only) ----------
  const MANUAL = [
    [
      "I. Thực hiện chế độ báo cáo theo Thông tư 05",
      [
        "Các đơn vị chưa sử dụng tài khoản báo cáo trên phần mềm C05 Online",
        "Các đơn vị chưa gửi đầy đủ biểu mẫu báo cáo theo quy định",
        "Các đơn vị gửi báo cáo không đúng thời hạn",
        "Triển khai báo cáo trực tuyến tại tuyến xã/phường",
        "Xuất dữ liệu báo cáo quý/năm tuyến huyện, tỉnh để rà soát và phản hồi tuyến dưới",
        "Đối chiếu số liệu báo cáo với sổ sách, hồ sơ quản lý tại tuyến huyện, tỉnh",
        "Lưu trữ báo cáo giấy tại các đơn vị theo quy định",
      ],
    ],
    [
      "Đối chiếu nguồn số liệu gốc",
      [
        "Bảng 1: sổ ghi chép tuyên truyền của đồng đẳng viên (UIC), phiếu ghi chép hoạt động tiếp cận cộng đồng",
        "Bảng 1: phân biệt số người và số lượt tiếp cận; khai thác, phân loại nhóm đối tượng",
        "Bảng 2: số XN (+) với cấu phần xét nghiệm khẳng định trên HIV INFO cùng kỳ",
        "Bảng 2: số HIV mới phát hiện theo nhóm đối tượng trên HIV INFO theo quý",
        "Bảng 2: sổ quản lý tư vấn xét nghiệm HIV",
        "Bảng 3: sổ theo dõi điều trị Methadone",
        "Bảng 4: số tử vong trên HIV INFO; Sổ A10 theo dõi, quản lý bệnh nhân HIV tại cộng đồng",
        "Bảng 8: sổ theo dõi khách hàng PrEP",
        "Bảng 9: Sổ A11 theo dõi công tác truyền thông giáo dục sức khỏe",
      ],
    ],
    [
      "Rà soát bệnh nhân bỏ trị ARV và tải lượng vi rút",
      [
        "Xác định nhóm đối tượng và nguyên nhân bỏ trị của từng bệnh nhân",
        "Lập danh sách bệnh nhân bỏ trị tại các OPC",
        "Liên hệ, tư vấn và mời bệnh nhân quay lại điều trị",
        "Nguyên nhân không quay lại, khó khăn, rào cản duy trì điều trị",
        "Lập danh sách BN chưa đạt ngưỡng ức chế TLVR để theo dõi",
        "Chỉ định XN TLVR sau 3 tháng và đánh giá lại kết quả",
        "Tư vấn tuân thủ điều trị, XN theo dõi TLVR, giảm hành vi nguy cơ",
        "Hội chẩn, đánh giá thất bại điều trị và chuyển phác đồ",
      ],
    ],
    [
      "Lao/HIV, PrEP, viêm gan C",
      [
        "Bảng 5: cách tổng hợp chỉ số 3 Mục 1 (lũy tích) và chỉ số 4 Mục 1 (phát sinh trong kỳ)",
        "Bảng 8: nguyên nhân ngừng PrEP, kể cả ngừng do được chẩn đoán nhiễm HIV",
        "Báo cáo năm: tỷ lệ đồng nhiễm HIV/viêm gan C và tỷ lệ được điều trị viêm gan C",
        "Báo cáo năm được xác định là báo cáo quý IV – tránh nhầm lẫn số liệu quý IV và cả năm",
      ],
    ],
  ];

  function buildManual() {
    const el = $("manual");
    let h = "";
    let n = 0;
    for (const [title, items] of MANUAL) {
      h += `<h3>${esc(title)}</h3>`;
      for (const it of items) {
        const id = "tt05_chk_" + n++;
        h += `<label for="${id}"><input type="checkbox" id="${id}" ${manualState[id] ? "checked" : ""}><span>${esc(it)}</span></label>`;
      }
    }
    el.innerHTML = h;
    el.querySelectorAll("input").forEach((i) =>
      i.addEventListener("change", () => {
        manualState[i.id] = i.checked;
      }),
    );
  }

  // ---------- main render ----------
  function destroyAllCharts() {
    for (const key of Object.keys(charts)) {
      if (charts[key]) {
        try {
          charts[key].destroy();
        } catch (_err) {
          // ignore
        }
        delete charts[key];
      }
    }
  }

  function update() {
    const dataStatus = engine.getScopeDataStatus();
    const sc = dataStatus.scope;
    const tierMeta = window.HEADBridge?.getTierMeta?.();
    const areaLabel = tierMeta?.areaLabel || sc.areaLabel;
    const [oNew, oOld] = state.old ? state.old.split("|") : ["", ""];
    const scopeTxt = oOld
      ? `Khu vực tỉnh cũ ${oOld} (thuộc ${disp(oNew)})`
      : state.nw
        ? disp(state.nw)
        : areaLabel;
    $("scopeLabel").textContent = scopeTxt;

    const emptyCard = $("emptyState");
    const emptyTitle = $("emptyTitle");
    const emptyMsg = $("emptyMsg");
    const tabsNav = $("tabsNav");
    const btnPpt = $("btnPpt");
    const btnExcel = $("btnExcel");

    if (!dataStatus.hasAnyData || !dataStatus.hasScopeData) {
      destroyAllCharts();
      lastSnapshot = null;
      $("note").textContent = "";
      $("alerts").innerHTML = "";
      if (tabsNav) tabsNav.hidden = true;
      $("paneDash").hidden = true;
      $("paneCheck").hidden = true;
      if (btnPpt) btnPpt.disabled = true;
      if (btnExcel) btnExcel.disabled = true;
      if (emptyCard) emptyCard.hidden = false;
      if (!dataStatus.hasAnyData) {
        if (emptyTitle) emptyTitle.textContent = "Chưa có số liệu TT05";
        if (emptyMsg) {
          emptyMsg.textContent =
            "Chưa có số liệu TT05. Bấm ‘Tải file TT05’ để nạp các file báo cáo QUÝ xuất từ phần mềm TT05 (có thể chọn nhiều file, nhiều quý).";
        }
      } else {
        if (emptyTitle) emptyTitle.textContent = "Không có số liệu thuộc phạm vi địa bàn";
        if (emptyMsg) emptyMsg.textContent = `File không có số liệu của ${areaLabel}.`;
      }
      return;
    }

    if (emptyCard) emptyCard.hidden = true;
    if (tabsNav) tabsNav.hidden = false;
    $("paneDash").hidden = subTab === "check";
    $("paneCheck").hidden = subTab !== "check";
    if (btnPpt) btnPpt.disabled = false;
    if (btnExcel) btnExcel.disabled = false;

    const bundle = engine.computeKpis(state);
    const { us, YV, sel, missing, R, lp, kpis } = bundle;
    YLABEL = bundle.YLABEL;
    const L = sel.map(QL);
    const g = (p, k) => G(R[p], k);

    const notes = [];
    if (YV) {
      notes.push(
        "Xem theo năm: mỗi chỉ số tổng hợp theo quy tắc riêng (tổng 4 quý, lấy quý IV hoặc lấy quý I) – xem dòng mô tả dưới từng biểu đồ và bảng ánh xạ ở tab Kiểm tra, đối chiếu. Nhiều năm hiển thị riêng từng năm.",
      );
      if (sel.some((p) => R[p].__qs.length < 4)) {
        notes.push(
          "* Chưa đủ dữ liệu năm: chỉ số “tổng 4 quý” chỉ cộng các quý ghi trong ngoặc; chỉ số “lấy quý IV” để trống (Chưa có số liệu quý IV).",
        );
      }
    }
    if (oOld && (YV ? sel.some((p) => pY(p) >= 2025) : missing.some((p) => !preMerger(p)))) {
      notes.push(`Từ Quý 3/2025 báo cáo gộp theo tỉnh hiện tại nên không tách được số liệu riêng cho ${oOld}.`);
    }
    if (missing.length && !oOld) notes.push(`Chưa có số liệu: ${missing.map(QL).join(", ")}.`);
    if (sel.some((p) => pOrd(p) < 20232)) {
      notes.push(
        "Số liệu trước Quý 2/2023 lấy theo mẫu báo cáo cũ (Biểu số 04), cùng định nghĩa, các chỉ số tính theo số người; mẫu cũ không có số lượt XN, nhóm TG, đối tượng khác, PrEP, tải lượng vi rút, chi tiết lao/HIV. Bảng 1 là số lũy tích từ đầu năm.",
      );
    }
    if (sel.some((p) => preMerger(p))) {
      notes.push("Số trước Quý 3/2025 được quy đổi từ 63 tỉnh cũ về 34 tỉnh mới theo Nghị quyết sắp xếp đơn vị hành chính.");
    }
    $("note").textContent = notes.join(" ");

    const inScope = (n) => (state.old ? false : !state.nw || state.nw === n);
    const shown = (META.alerts || []).filter(
      (a) => inScope(a.new) && sel.some((p) => (YV ? pY(p) === pY(a.p) : p === a.p)),
    );
    $("alerts").innerHTML = shown.length
      ? `<b>⚠ Cảnh báo số liệu cần đơn vị kiểm tra</b> (giữ nguyên số báo cáo):<ul>${shown.map((a) => `<li>${esc(a.text)}</li>`).join("")}</ul>`
      : "";

    const fk = (p, k) => {
      const v = g(p, k);
      if (!YV) return fmt(v);
      const st = R[p].__st[k];
      if (st === "partial") return fmt(v) + "*";
      if (v == null) return STX[st] || "–";
      return fmt(v);
    };
    const H0 = YV ? "Năm" : "Quý";
    const rangeTxt = sel.length ? (sel.length > 1 ? `${QL(sel[0])} – ${QL(sel[sel.length - 1])}` : QL(sel[0])) : "–";
    const cap = (id, unit, q, y) => {
      const el = $(id);
      if (el) {
        el.innerHTML = `<b>Địa bàn:</b> ${esc(scopeTxt)} · <b>Kỳ:</b> ${esc(rangeTxt)} · <b>Đơn vị:</b> ${esc(unit)} · <b>${YV ? "Tổng hợp năm" : "Giá trị"}:</b> ${esc(YV ? y : q)}`;
      }
    };

    CUR.L = L;
    CUR.marks = [];
    sel.forEach((p, i) => {
      if (YV) {
        if (pY(p) === 2023) CUR.marks.push({ i, t: "2023: đổi mẫu báo cáo (Quý 2)" });
        if (pY(p) === 2025) CUR.marks.push({ i, t: "2025: sáp nhập tỉnh (từ Quý 3)" });
      } else if (i > 0) {
        if (pOrd(sel[i - 1]) < 20232 && pOrd(p) >= 20232) CUR.marks.push({ i, t: "Đổi mẫu báo cáo TT05" });
        if (pOrd(sel[i - 1]) < 20253 && pOrd(p) >= 20253) CUR.marks.push({ i, t: "Sáp nhập tỉnh T7/2025" });
      }
    });

    // KPIs
    $("kpis").innerHTML = kpis.length
      ? kpis
          .map((item) => {
            const d = item.deltaPct;
            const arrow =
              d == null
                ? ""
                : ` · <span class="${d >= 0 ? "tt05-up" : "tt05-down"}">${d >= 0 ? "▲" : "▼"} ${fp(Math.abs(d))}</span> so với ${esc(item.prevLabel)}`;
            const sub = YV
              ? `${esc(item.periodLabel)} · ${RULETXT[RULE(item.key)]}${item.status === "partial" ? " (chưa đủ năm)" : ""}`
              : esc(item.periodLabel);
            const val =
              item.value == null
                ? `<span style="font-size:15px;font-weight:600;color:var(--tt05-ink2)">${STX[item.status] || "–"}</span>`
                : fmt(item.value);
            return `<div class="tt05-kpi"><div class="k">${esc(item.label)}</div><div class="v">${val}</div><div class="d">${sub}${arrow}</div></div>`;
          })
          .join("")
      : "";

    // 1. Giảm tác hại
    const est = lp ? engine.estFor(us, Math.max(...sel.map(pY))) : null;
    const n = sel.length;
    const ra = css("--ramp-a") || "#9ec5f4";
    const rb = css("--ramp-b") || "#0d366b";
    const b1 = [];
    if (est) b1.push({ label: `Ước tính NCC (${est.year})`, color: "--est", data: GROUPS.map(([gk]) => est.v[gk] ?? null) });
    sel.forEach((p, i) =>
      b1.push({
        label: YV ? `${QL(p)} (quý IV)` : `${QL(p)} (lũy tích từ đầu năm)`,
        hex: mix(ra, rb, n > 1 ? i / (n - 1) : 1),
        lightHex: mix(LIGHT_CSS["ramp-a"], LIGHT_CSS["ramp-b"], n > 1 ? i / (n - 1) : 1),
        k: `b1_ma_tuy_${state.svc}`,
        data: GROUPS.map(([gk]) => g(p, `b1_${gk}_${state.svc}`)),
      }),
    );
    draw("c1", GROUPS.map(([, l]) => l), b1, [], { legend: "lg1" });
    const t1Head = ["Nhóm đối tượng", ...(est ? [`Ước tính NCC (${est.year})`] : []), ...sel.flatMap((p) => Object.values(SVC).map((s) => `${QL(p)}<br>${s}`))];
    const t1Rows = GROUPS.map(([gk, l]) => [l, ...(est ? [fmt(est.v[gk])] : []), ...sel.flatMap((p) => Object.keys(SVC).map((s) => fk(p, `b1_${gk}_${s}`)))]);
    table("t1", t1Head, t1Rows);
    cap("m1", "người", "lũy tích từ đầu năm đến cuối quý (không phải số phát sinh riêng trong quý)", "lấy quý IV (lũy tích cả năm); thiếu quý IV thì để trống");

    // 2. Xét nghiệm
    const XK = "b2_xn";
    const XP = "b2_duong";
    draw(
      "c2",
      L,
      [
        { label: "Số người được xét nghiệm HIV", color: "--s1", k: XK, data: sel.map((p) => g(p, XK)) },
        { label: "Số người có kết quả XN HIV (+)", color: "--s2", k: XP, data: sel.map((p) => g(p, XP)) },
      ],
      [{ label: "Tỷ lệ dương tính (%)", data: sel.map((p) => pct(g(p, XP), g(p, XK))) }],
      { legend: "lg2" },
    );
    const t2Head = [H0, "Lượt người XN", "Lượt XN (+)", "Tỷ lệ lượt (+)", "Số người XN", "Số người XN (+)", "Tỷ lệ (+) theo người", "PNMT HIV (+)", "BN lao HIV (+)", "Trẻ <15 HIV (+)"];
    const t2Rows = sel.map((p) => [
      QL(p),
      fk(p, "b2_luot_xn"),
      fk(p, "b2_luot_duong"),
      fp(pct(g(p, "b2_luot_duong"), g(p, "b2_luot_xn"))),
      fk(p, "b2_xn"),
      fk(p, "b2_duong"),
      fp(pct(g(p, "b2_duong"), g(p, "b2_xn"))),
      fk(p, "b2_pnmt_duong"),
      fk(p, "b2_lao_duong"),
      fk(p, "b2_tre_duong"),
    ]);
    table("t2", t2Head, t2Rows);
    cap("m2", "người", "số người được XN và số người có KQ (+) trong quý; tỷ lệ = (+) ÷ XN", "số người được XN và số người có KQ (+): tổng 4 quý; tỷ lệ = tổng (+) ÷ tổng XN (bảng số liệu có thêm số lượt người)");

    // 3. Methadone
    draw(
      "c3",
      L,
      [
        { label: "BN đang điều trị Methadone", color: "--s1", k: "b3_dang_dt", data: sel.map((p) => g(p, "b3_dang_dt")) },
        { label: "Số BN HIV (+)", color: "--s3", k: "b3_hiv", data: sel.map((p) => g(p, "b3_hiv")) },
        { label: "Số BN bỏ trị trong kỳ", color: "--s8", neg: true, k: "b3_bo_tri", data: sel.map((p) => g(p, "b3_bo_tri")) },
      ],
      [],
      { legend: "lg3" },
    );
    const t3Head = [H0, "Đang điều trị", "Điều trị trên 6 tháng", "Điều trị trên 12 tháng", "HIV (+)", "Bỏ trị"];
    const t3Rows = sel.map((p) => [QL(p), fk(p, "b3_dang_dt"), fk(p, "b3_tren6"), fk(p, "b3_tren12"), fk(p, "b3_hiv"), fk(p, "b3_bo_tri")]);
    table("t3", t3Head, t3Rows);
    cap("m3", "người", "đang điều trị, HIV (+) tại thời điểm cuối quý; bỏ trị trong quý", "đang điều trị, trên 6/12 tháng, HIV (+): quý IV; bỏ trị: tổng 4 quý");

    // 4. ARV
    draw(
      "c4",
      L,
      [
        { label: YV ? "Cuối kỳ báo cáo trước (đầu năm)" : "Cuối kỳ báo cáo trước", color: "--s1", k: "b4_cuoi_ky_truoc", data: sel.map((p) => g(p, "b4_cuoi_ky_truoc")) },
        { label: "Hiện đang điều trị cuối kỳ", color: "--s7", k: "b4_dang_dt", data: sel.map((p) => g(p, "b4_dang_dt")) },
        { label: "Bắt đầu điều trị lần đầu", color: "--s3", k: "b4_moi", data: sel.map((p) => g(p, "b4_moi")) },
        { label: "Chuyển đến", color: "--s6", k: "b4_chuyen_den", data: sel.map((p) => g(p, "b4_chuyen_den")) },
        { label: "Điều trị lại", color: "--s5", k: "b4_dt_lai", data: sel.map((p) => g(p, "b4_dt_lai")) },
        { label: "Chuyển đi", color: "--s4", neg: true, k: "b4_chuyen_di", data: sel.map((p) => g(p, "b4_chuyen_di")) },
        { label: "Bỏ trị", color: "--s2", neg: true, k: "b4_bo_tri", data: sel.map((p) => g(p, "b4_bo_tri")) },
        { label: "Tử vong", color: "--s8", neg: true, k: "b4_tu_vong", data: sel.map((p) => g(p, "b4_tu_vong")) },
      ],
      [],
      { legend: "lg4" },
    );
    draw(
      "c4c",
      L,
      [
        { label: YV ? "Số người HIV (+) phát hiện" : "Số HIV (+) phát hiện trong quý", color: "--s1", k: "b2_duong", data: sel.map((p) => g(p, "b2_duong")) },
        { label: "Số BN bắt đầu điều trị ARV", color: "--s3", k: "b4_moi", data: sel.map((p) => g(p, "b4_moi")) },
      ],
      [{ label: "Tỷ lệ kết nối điều trị (%)", data: sel.map((p) => pct(g(p, "b4_moi"), g(p, "b2_duong"))) }],
      { legend: "lg4c" },
    );
    const tv = (p) => {
      const a = g(p, "b4_tlvr6_xn");
      const b = g(p, "b4_tlvr12_xn");
      return a == null && b == null ? null : (a || 0) + (b || 0);
    };
    const tu = (p) => {
      const a = g(p, "b4_tlvr6_ucche");
      const b = g(p, "b4_tlvr12_ucche");
      return a == null && b == null ? null : (a || 0) + (b || 0);
    };
    draw(
      "c4v",
      L,
      [
        { label: "Được XN TLVR (6 tháng + hằng năm)", color: "--s1", k: "b4_tlvr6_xn", data: sel.map(tv) },
        { label: "TLVR < 1.000 cp/ml", color: "--s3", k: "b4_tlvr6_ucche", data: sel.map(tu) },
      ],
      [{ label: "Tỷ lệ ức chế TLVR (%)", data: sel.map((p) => pct(tu(p), tv(p))) }],
      { legend: "lg4v" },
    );
    const t4Head = [H0, YV ? "Cuối kỳ trước (I.1 quý I)" : "Cuối kỳ trước", "Bắt đầu", "Điều trị lại", "Chuyển đến", "Chuyển đi", "Bỏ trị", "Tử vong", "Đang điều trị", "HIV (+) phát hiện (người)", "Tỷ lệ kết nối", "XN TLVR", "TLVR <1.000", "Tỷ lệ ức chế"];
    const t4Rows = sel.map((p) => [
      QL(p),
      ...["b4_cuoi_ky_truoc", "b4_moi", "b4_dt_lai", "b4_chuyen_den", "b4_chuyen_di", "b4_bo_tri", "b4_tu_vong", "b4_dang_dt", "b2_duong"].map((k) => fk(p, k)),
      fp(pct(g(p, "b4_moi"), g(p, "b2_duong"))),
      fmt(tv(p)),
      fmt(tu(p)),
      fp(pct(tu(p), tv(p))),
    ]);
    table("t4", t4Head, t4Rows);
    cap("m4", "người", "giá trị trong quý; tỷ lệ kết nối = BN bắt đầu ARV ÷ số người HIV (+) phát hiện (Bảng 2)", "I.2.1–I.2.6 và XN TLVR: tổng 4 quý; I.2.7 đang điều trị: quý IV; I.1 cuối kỳ trước: lấy quý I (số đầu năm); tỷ lệ kết nối = tổng BN bắt đầu ARV ÷ tổng số người HIV (+) phát hiện của 4 quý");

    // 5. Lao/HIV
    draw(
      "c5a",
      L,
      [
        { label: "BN bắt đầu điều trị ARV", color: "--s1", k: "b4_moi", data: sel.map((p) => g(p, "b4_moi")) },
        { label: "BN được điều trị lao tiềm ẩn", color: "--s3", k: "b5_ltta", data: sel.map((p) => g(p, "b5_ltta")) },
      ],
      [{ label: "Tỷ lệ (%)", data: sel.map((p) => pct(g(p, "b5_ltta"), g(p, "b4_moi"))) }],
      { legend: "lg5a" },
    );
    draw(
      "c5b",
      L,
      [
        { label: "BN lao có KQ XN HIV (+)", color: "--s1", k: "b2_lao_duong", data: sel.map((p) => g(p, "b2_lao_duong")) },
        { label: "Số được điều trị ARV", color: "--s3", k: "b5_dt_lao", data: sel.map((p) => g(p, "b5_dt_lao")) },
      ],
      [{ label: "Tỷ lệ (%)", data: sel.map((p) => pct(g(p, "b5_dt_lao"), g(p, "b2_lao_duong"))) }],
      { legend: "lg5b" },
    );
    draw(
      "c5c",
      L,
      [
        { label: "BN ARV chẩn đoán mắc lao", color: "--s1", k: "b5_arv_mac_lao", data: sel.map((p) => g(p, "b5_arv_mac_lao")) },
        { label: "BN ARV bắt đầu điều trị lao", color: "--s3", k: "b5_arv_dt_lao", data: sel.map((p) => g(p, "b5_arv_dt_lao")) },
      ],
      [{ label: "Tỷ lệ (%)", data: sel.map((p) => pct(g(p, "b5_arv_dt_lao"), g(p, "b5_arv_mac_lao"))) }],
      { legend: "lg5c" },
    );
    const t5Head = [H0, "BN bắt đầu ARV", "I.1 Điều trị LTA (BN mới)", "I.2 Hoàn thành LTA (BN mới)", "I.3 LTA ở BN đang ARV", "I.4 Hoàn thành LTA (BN đang ARV)", "BN lao HIV (+) (Bảng 2, người)", "II.3 Lao HIV (+) được ARV", "II.1 BN ARV mắc lao", "II.2 BN ARV được điều trị lao"];
    const t5Rows = sel.map((p) => [
      QL(p),
      ...["b4_moi", "b5_ltta", "b5_ltta_ht", "b5_ltta_dang", "b5_ltta_dang_ht", "b2_lao_duong", "b5_dt_lao", "b5_arv_mac_lao", "b5_arv_dt_lao"].map((k) => fk(p, k)),
    ]);
    table("t5", t5Head, t5Rows);
    cap("m5", "người", "giá trị trong quý", "I.1, I.2, I.4, II.1–II.3: tổng 4 quý; I.3: quý IV; tỷ lệ lao HIV (+) được ARV = tổng II.3 ÷ tổng BN lao HIV (+) (Bảng 2) của 4 quý");

    // 6-7. Mẹ con
    const arvPN = (p) => {
      const a = g(p, "b6_arv_mang_thai");
      const b = g(p, "b6_arv_chuyen_da");
      return a == null && b == null ? null : (a || 0) + (b || 0);
    };
    draw(
      "c6a",
      L,
      [
        { label: "PNMT HIV (+) (mang thai + chuyển dạ)", color: "--s1", k: "b2_pnmt_duong", data: sel.map((p) => g(p, "b2_pnmt_duong")) },
        { label: "Được ARV (mang thai + chuyển dạ)", color: "--s3", k: "b6_arv_mang_thai", data: sel.map(arvPN) },
        { label: "ARV trong thời kỳ mang thai", color: "--s4", k: "b6_arv_mang_thai", data: sel.map((p) => g(p, "b6_arv_mang_thai")) },
        { label: "ARV khi chuyển dạ, đẻ", color: "--s5", k: "b6_arv_chuyen_da", data: sel.map((p) => g(p, "b6_arv_chuyen_da")) },
      ],
      [{ label: "Tỷ lệ PNMT HIV (+) được ARV (%)", data: sel.map((p) => pct(arvPN(p), g(p, "b2_pnmt_duong"))) }],
      { legend: "lg6a" },
    );
    draw(
      "c6b",
      L,
      [
        { label: "Trẻ đẻ sống từ mẹ nhiễm HIV", color: "--s1", k: "b6_tre_de_song", data: sel.map((p) => g(p, "b6_tre_de_song")) },
        { label: "Được làm PCR", color: "--s3", k: "b7_pcr", data: sel.map((p) => g(p, "b7_pcr")) },
        { label: "PCR (+)", color: "--s2", k: "b7_pcr_duong", data: sel.map((p) => g(p, "b7_pcr_duong")) },
        { label: "Trẻ được điều trị ARV", color: "--s4", k: "b6_tre_arv", data: sel.map((p) => g(p, "b6_tre_arv")) },
      ],
      [{ label: "Tỷ lệ trẻ được làm PCR (%)", data: sel.map((p) => pct(g(p, "b7_pcr"), g(p, "b6_tre_de_song"))) }],
      { legend: "lg6b" },
    );
    const t6Head = [H0, "PNMT HIV (+) (người)", "PNMT được ARV (tổng)", "ARV mang thai", "ARV chuyển dạ", "Tỷ lệ PNMT (+) được ARV", "Trẻ đẻ sống", "Làm PCR", "Tỷ lệ làm PCR", "PCR (+)", "Trẻ được ARV", "Tỷ lệ PCR (+)"];
    const t6Rows = sel.map((p) => {
      const t = g(p, "b6_tre_de_song");
      const c = g(p, "b7_pcr");
      const pp = g(p, "b7_pcr_duong");
      return [
        QL(p),
        fk(p, "b2_pnmt_duong"),
        fk(p, "b6_pnmt_arv"),
        fk(p, "b6_arv_mang_thai"),
        fk(p, "b6_arv_chuyen_da"),
        fp(pct(arvPN(p), g(p, "b2_pnmt_duong"))),
        fk(p, "b6_tre_de_song"),
        fk(p, "b7_pcr"),
        fp(pct(c, t)),
        fk(p, "b7_pcr_duong"),
        fk(p, "b6_tre_arv"),
        fp(pct(pp, c)),
      ];
    });
    table("t6", t6Head, t6Rows);
    cap("m6", "người (PNMT), trẻ", "giá trị trong quý", "Bảng 6, Bảng 7 và PNMT HIV (+) của Bảng 2: tổng 4 quý; tỷ lệ tính từ các tổng");

    // 8. PrEP
    const prepOut = (p) => {
      if (YV) return null;
      const a = g(p, "b8_it_nhat_1");
      const b = g(p, "b8_dang_dt");
      return a == null || b == null ? null : Math.max(0, a - b);
    };
    const b8 = [
      { label: "Đang điều trị cuối kỳ", color: "--s1", k: "b8_dang_dt", data: sel.map((p) => g(p, "b8_dang_dt")) },
      { label: "Điều trị ít nhất 1 lần trong kỳ", color: "--s7", k: "b8_it_nhat_1", data: sel.map((p) => g(p, "b8_it_nhat_1")) },
      { label: "Điều trị mới", color: "--s3", k: "b8_moi", data: sel.map((p) => g(p, "b8_moi")) },
    ];
    if (!YV) b8.push({ label: "Bỏ trị, chuyển đi", color: "--s2", neg: true, data: sel.map(prepOut) });
    draw("c8", L, b8, [], { legend: "lg8" });
    const t8Head = [H0, "Đang điều trị", "Trong đó MSM", "Ít nhất 1 lần", "Mới", ...(YV ? [] : ["Bỏ trị, chuyển đi"])];
    const t8Rows = sel.map((p) => [
      QL(p),
      fk(p, "b8_dang_dt"),
      fk(p, "b8_msm_dang"),
      fk(p, "b8_it_nhat_1"),
      fk(p, "b8_moi"),
      ...(YV ? [] : [fmt(prepOut(p))]),
    ]);
    table("t8", t8Head, t8Rows);
    cap("m8", "khách hàng", "giá trị trong quý; bỏ trị, chuyển đi = ít nhất 1 lần − đang điều trị cuối quý", "mục 1 (mới): tổng 4 quý; mục 2 (ít nhất 1 lần) và mục 3 (đang điều trị): quý IV – mục 2 không phải số KH duy nhất cả năm; không tính bỏ trị cả năm");

    // 9. Truyền thông
    draw("c9a", L, [{ label: "Số lượt truyền thông", color: "--s1", k: "b9_luot_tt", data: sel.map((p) => g(p, "b9_luot_tt")) }]);
    draw("c9b", L, [{ label: "Số lượt người được truyền thông", color: "--s3", k: "b9_nguoi_tt", data: sel.map((p) => g(p, "b9_nguoi_tt")) }]);
    const t9Head = [H0, "Số lượt truyền thông", "Số lượt người được truyền thông", "Bình quân người/lượt"];
    const t9Rows = sel.map((p) => [
      QL(p),
      fk(p, "b9_luot_tt"),
      fk(p, "b9_nguoi_tt"),
      fmt(g(p, "b9_nguoi_tt") && g(p, "b9_luot_tt") ? g(p, "b9_nguoi_tt") / g(p, "b9_luot_tt") : null),
    ]);
    table("t9", t9Head, t9Rows);
    cap("m9", "lượt, lượt người", "giá trị trong quý", "tổng 4 quý");

    renderComparison(lp, YV);
    renderGeo(sel, YV);
    renderMapping(us, sel, R, YV);
    const PERIODS = engine.getPeriods();
    let checkRows;
    if (YV) {
      const qsel = PERIODS.filter((p) => state.years.has(pY(p)) && engine.aggUnits(us, p));
      checkRows = renderChecks(us, qsel, qsel[qsel.length - 1]);
    } else {
      checkRows = renderChecks(us, sel, lp);
    }

    lastSnapshot = {
      scopeTxt,
      rangeTxt,
      YV,
      kpis,
      tables: [
        { name: "Bang_1_Giam_tac_hai", head: t1Head.map((h) => h.replace(/<br\s*\/?>/gi, " - ")), rows: t1Rows },
        { name: "Bang_2_Xet_nghiem", head: t2Head, rows: t2Rows },
        { name: "Bang_3_Methadone", head: t3Head, rows: t3Rows },
        { name: "Bang_4_ARV", head: t4Head, rows: t4Rows },
        { name: "Bang_5_Lao_HIV", head: t5Head, rows: t5Rows },
        { name: "Bang_6_7_Me_con", head: t6Head, rows: t6Rows },
        { name: "Bang_8_PrEP", head: t8Head, rows: t8Rows },
        { name: "Bang_9_Truyen_thong", head: t9Head, rows: t9Rows },
      ],
      checkRows,
    };
  }

  // ---------- Excel upload & reset uploaded data (in-memory, no localStorage, no page reload) ----------
  let selfDispatching = false;
  function notifyTt05Updated() {
    if (typeof document !== "undefined" && typeof CustomEvent === "function") {
      selfDispatching = true;
      try {
        document.dispatchEvent(new CustomEvent("head:tt05-updated"));
      } finally {
        selfDispatching = false;
      }
    }
  }

  function bindClear() {
    const b = $("btnClear");
    if (!b) return;
    b.addEventListener("click", () => {
      engine.resetData();
      $("upMsg").textContent = "Đã xóa dữ liệu TT05 đã tải lên.";
      buildNew();
      buildOld();
      buildYQ();
      buildRange();
      syncView();
      update();
      notifyTt05Updated();
    });
  }

  $("btnUpload").addEventListener("click", () => $("fileUp").click());
  const btnUploadEmpty = $("btnUploadEmpty");
  if (btnUploadEmpty) btnUploadEmpty.addEventListener("click", () => $("fileUp").click());
  $("fileUp").addEventListener("change", async (e) => {
    const msg = $("upMsg");
    const files = [...e.target.files];
    if (!files.length) return;
    msg.textContent = "Đang đọc file Excel TT05…";
    try {
      await ensureXlsx();
      const added = [];
      const errs = [];
      for (const f of files) {
        try {
          const wb = window.XLSX.read(await f.arrayBuffer(), { type: "array" });
          const rs = engine.parseWorkbook(wb, window.XLSX);
          for (const r of rs) {
            if (r.err) {
              errs.push(r.err);
              continue;
            }
            added.push(r);
          }
        } catch (err) {
          errs.push(`${f.name}: ${err.message}`);
        }
      }
      e.target.value = "";
      if (!added.length && !errs.length) {
        errs.push("Không đọc được dòng số liệu hợp lệ nào từ file đã chọn.");
      }
      const totalUp = added.length ? engine.addUploadedRows(added) : engine.getUploadedCount();
      const ps = [...new Set(added.map((r) => r[2]))].sort((a, b) => pOrd(a) - pOrd(b));
      if (ps.length) ps.forEach((p) => state.years.add(pY(p)));
      syncTierFromBridge(false);
      buildNew();
      buildOld();
      buildYQ();
      buildRange();
      syncView();
      if (initialized) update();
      if (added.length) notifyTt05Updated();
      msg.innerHTML =
        (ps.length
          ? `Đã nạp ${added.length} dòng số liệu (${ps.map(QL).join(", ")}), tổng ${totalUp} dòng trong phiên này. <button class="tt05-btn ghost" id="tt05_btnClear" type="button">Xóa dữ liệu đã tải lên</button>`
          : totalUp
            ? `Đang dùng ${totalUp} dòng số liệu đã tải lên. <button class="tt05-btn ghost" id="tt05_btnClear" type="button">Xóa dữ liệu đã tải lên</button>`
            : "") + (errs.length ? ` <span class="tt05-down">${esc(errs.join("; "))}</span>` : "");
      bindClear();
    } catch (err) {
      e.target.value = "";
      msg.innerHTML = `<span class="tt05-down">Lỗi khi nạp file Excel: ${esc(err.message)}</span>`;
    }
  });

  // ---------- sub-tabs (Dashboard | Kiểm tra, đối chiếu) ----------
  function setSubTab(t) {
    subTab = t === "check" ? "check" : "dash";
    const chk = subTab === "check";
    $("paneDash").hidden = chk;
    $("paneCheck").hidden = !chk;
    $("tabD").classList.toggle("on", !chk);
    $("tabK").classList.toggle("on", chk);
    $("tabD").setAttribute("aria-selected", String(!chk));
    $("tabK").setAttribute("aria-selected", String(chk));
    if (!chk) {
      Object.values(charts).forEach((c) => c.resize());
    }
  }

  rootEl.querySelectorAll(".tt05-tab").forEach((b) =>
    b.addEventListener("click", () => setSubTab(b.dataset.tt05Tab)),
  );

  // ---------- filter event bindings ----------
  $("fRng").addEventListener("change", (e) => {
    state.rng = e.target.value;
    syncView();
    update();
  });
  $("fFrom").addEventListener("change", (e) => {
    state.from = e.target.value;
    if (pOrd(state.from) > pOrd(state.to)) {
      state.to = state.from;
      $("fTo").value = state.to;
    }
    update();
  });
  $("fTo").addEventListener("change", (e) => {
    state.to = e.target.value;
    if (pOrd(state.from) > pOrd(state.to)) {
      state.from = state.to;
      $("fFrom").value = state.from;
    }
    update();
  });
  rootEl.querySelectorAll("#tt05_fView button").forEach((b) =>
    b.addEventListener("click", () => {
      state.view = b.dataset.v;
      syncView();
      update();
    }),
  );
  fNew.addEventListener("change", () => {
    state.nw = fNew.value;
    state.old = "";
    buildOld();
    update();
  });
  fOld.addEventListener("change", () => {
    state.old = fOld.value;
    update();
  });
  $("btnReset").addEventListener("click", () => {
    const sc = engine.getScope();
    state.nw = sc.mode === "TINH" ? sc.primaryProvince || "" : "";
    state.old = "";
    state.years = new Set();
    state.qs = new Set([1, 2, 3, 4]);
    state.rng = "5";
    state.view = "q";
    buildNew();
    buildOld();
    buildYQ();
    buildRange();
    syncView();
    update();
  });
  rootEl.querySelectorAll("#tt05_b1svc button").forEach((b) =>
    b.addEventListener("click", () => {
      state.svc = b.dataset.s;
      syncSvc();
      update();
    }),
  );

  // ---------- PowerPoint export (PptxGenJS 4.0.1 embedded payload) ----------
  const EXPORT = [
    ["c1", "1. Hoạt động can thiệp giảm thiểu tác hại", () => `Số người ${SVC[state.svc].toLowerCase()} theo nhóm đối tượng (cột xám: ước tính NCC)`],
    ["c2", "2. Tư vấn, xét nghiệm HIV", () => "Số người được xét nghiệm, số người HIV (+) và tỷ lệ dương tính"],
    ["c3", "3. Điều trị nghiện các chất dạng thuốc phiện bằng Methadone", () => "Bệnh nhân đang điều trị, HIV (+) và bỏ trị (cột quay xuống)"],
    ["c4", "4. Quản lý điều trị ARV", () => "Quản lý điều trị ARV (cột quay xuống: chuyển đi, bỏ trị, tử vong)"],
    ["c4c", "4. Quản lý điều trị ARV", () => "Tỷ lệ kết nối điều trị trong quý"],
    ["c4v", "4. Quản lý điều trị ARV", () => "Xét nghiệm tải lượng vi rút (TLVR)"],
    ["c5a", "5. Quản lý điều trị đồng nhiễm HIV và lao", () => "Tỷ lệ điều trị lao tiềm ẩn trong quý"],
    ["c5b", "5. Quản lý điều trị đồng nhiễm HIV và lao", () => "Bệnh nhân lao HIV (+) được điều trị ARV"],
    ["c5c", "5. Quản lý điều trị đồng nhiễm HIV và lao", () => "Bệnh nhân ARV mắc lao được điều trị lao"],
    ["c6a", "6–7. Dự phòng lây truyền HIV từ mẹ sang con", () => "Phụ nữ mang thai"],
    ["c6b", "6–7. Dự phòng lây truyền HIV từ mẹ sang con", () => "Trẻ sinh ra từ mẹ nhiễm HIV"],
    ["c8", "8. Dự phòng trước phơi nhiễm HIV (PrEP)", () => "Khách hàng PrEP (bỏ trị, chuyển đi = ít nhất 1 lần − đang điều trị)"],
    ["c9a", "9. Truyền thông phòng, chống HIV/AIDS", () => "Số lượt truyền thông (các hình thức)"],
    ["c9b", "9. Truyền thông phòng, chống HIV/AIDS", () => "Số lượt người được truyền thông"],
  ];

  async function renderChartImage(id) {
    const ch = charts[id];
    if (!ch || !ch.$args) return null;
    const [labels, bars, rates, opt] = ch.$args;
    const W = 1500;
    const H = 760;
    const host = document.createElement("div");
    host.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;height:${H}px`;
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    host.appendChild(cv);
    document.body.appendChild(host);
    const cfg = mkCfg(labels, bars, rates, opt, true);
    cfg.options.responsive = false;
    cfg.options.animation = false;
    cfg.options.devicePixelRatio = 1;
    for (const ax of Object.values(cfg.options.scales)) {
      if (ax.ticks) ax.ticks.font = { size: 16, family: FONT_FAMILY };
      if (ax.title) ax.title.font = { size: 16, family: FONT_FAMILY };
    }
    for (const d of cfg.data.datasets) {
      if (d.$dl) d.$dl.fontSize = d.yAxisID === "y1" ? 15 : d.$dl.rotate ? 13 : 15;
      if (d.pointRadius) d.pointRadius = 9;
    }
    const c = new window.Chart(cv, cfg);
    c.$lightExport = true;
    if (ch.$marks) {
      c.$marks = ch.$marks;
      c.$markFont = 15;
    }
    c.update("none");
    const items = [
      ...bars,
      ...rates.map((r) => ({ ...r, rate: true, color: r.color || "--rate" })),
    ].map((s) => ({ label: s.label, color: s.lightHex || s.hex || css(s.color, true), rate: !!s.rate }));
    const out = document.createElement("canvas");
    const ctx = out.getContext("2d");
    ctx.font = `17px ${FONT_FAMILY}`;
    const rows = [[]];
    let x = 0;
    for (const it of items) {
      const w = 26 + ctx.measureText(it.label).width + 28;
      if (x + w > W && rows[rows.length - 1].length) {
        rows.push([]);
        x = 0;
      }
      rows[rows.length - 1].push(it);
      x += w;
    }
    const legH = items.length > 1 ? rows.length * 30 + 10 : 0;
    out.width = W;
    out.height = H + legH;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    if (legH) {
      ctx.font = `17px ${FONT_FAMILY}`;
      ctx.textBaseline = "middle";
      rows.forEach((r, ri) => {
        let xx = 10;
        const y = 18 + ri * 30;
        for (const it of r) {
          ctx.fillStyle = it.color;
          if (it.rate) {
            ctx.beginPath();
            ctx.arc(xx + 8, y, 8, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(xx, y - 8, 16, 16);
          }
          ctx.fillStyle = "#46556a";
          ctx.fillText(it.label, xx + 24, y);
          xx += 26 + ctx.measureText(it.label).width + 28;
        }
      });
    }
    ctx.drawImage(cv, 0, legH);
    const url = out.toDataURL("image/png");
    c.destroy();
    host.remove();
    return { url, w: out.width, h: out.height };
  }

  async function exportPpt() {
    const btn = $("btnPpt");
    const msg = $("upMsg");
    btn.disabled = true;
    const oldText = btn.textContent;
    btn.textContent = "Đang tạo file…";
    try {
      await ensureChart();
      await ensurePptx();
      if (!initialized) bootUi();
      const sc = engine.getScope();
      const tierMeta = window.HEADBridge?.getTierMeta?.();
      const areaLabel = tierMeta?.areaLabel || sc.areaLabel;
      const tierLabel = tierMeta?.fullLabel || ns.variant;
      const pptx = new window.PptxGenJS();
      pptx.layout = "LAYOUT_WIDE";
      pptx.title = `Dashboard HIV TT05 — ${areaLabel}`;
      const scope = $("scopeLabel").textContent || areaLabel;
      const us = engine.scopeUnits(state);
      const sel =
        state.view === "y"
          ? [...state.years].sort((a, b) => a - b).filter((y) => engine.aggYear(us, y)).map((y) => "Y" + y)
          : engine.selQuarters(us, state).sel;
      const period = sel.length ? (sel.length > 1 ? `${QL(sel[0])} – ${QL(sel[sel.length - 1])}` : QL(sel[0])) : "";
      let n = 0;
      for (const [id, sec, sub] of EXPORT) {
        const img = await renderChartImage(id);
        if (!img) continue;
        n++;
        const s = pptx.addSlide();
        s.background = { color: "FFFFFF" };
        s.addText(sec, { x: 0.4, y: 0.25, w: 12.5, h: 0.5, fontFace: "Arial", fontSize: 22, bold: true, color: "111418" });
        s.addText(sub(), { x: 0.4, y: 0.75, w: 12.5, h: 0.4, fontFace: "Arial", fontSize: 15, color: "1F6FD1", bold: true });
        s.addText(`${scope} · ${period}`, { x: 0.4, y: 1.12, w: 12.5, h: 0.3, fontFace: "Arial", fontSize: 11, color: "4B5260" });
        const maxW = 12.5;
        const maxH = 5.75;
        let w = maxW;
        let h = (w * img.h) / img.w;
        if (h > maxH) {
          h = maxH;
          w = (h * img.w) / img.h;
        }
        s.addImage({ data: img.url, x: 0.4 + (maxW - w) / 2, y: 1.5, w, h });
        s.addText(`Nguồn: báo cáo TT05 – ${scope} · HEAD v__VERSION__ (${tierLabel}) · ${n}`, {
          x: 0.4,
          y: 7.1,
          w: 12.5,
          h: 0.3,
          fontFace: "Arial",
          fontSize: 9,
          color: "7C8494",
        });
      }
      const slug = slugVi(state.nw ? disp(state.nw) : sc.fileSlug || areaLabel).slice(0, 40) || "TT05";
      const fname = `Dashboard_HIV_TT05_${slug}_${period.replace(/[^0-9Q]+/g, "-")}.pptx`;
      if (window.HEADBridge && typeof window.HEADBridge.saveFile === "function") {
        const blob = await pptx.write({ outputType: "blob" });
        const saved = await window.HEADBridge.saveFile(fname, blob);
        msg.textContent = saved ? `Đã xuất ${n} slide (${fname}).` : "Đã hủy lưu file trình chiếu.";
      } else {
        await pptx.writeFile({ fileName: fname });
        msg.textContent = `Đã xuất ${n} slide (${fname}).`;
      }
    } catch (err) {
      msg.innerHTML = `<span class="tt05-down">Lỗi khi tạo file trình chiếu: ${esc(err.message)}</span>`;
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  }

  $("btnPpt").addEventListener("click", exportPpt);

  // ---------- Excel export (replaces standalone HTML save) ----------
  function autoWidth(aoa) {
    const w = [];
    for (const row of aoa) {
      if (!Array.isArray(row)) continue;
      row.forEach((cell, ci) => {
        const len =
          cell && typeof cell === "object" && cell.t === "d"
            ? (cell.z && cell.z.includes("hh") ? 18 : 12) + 2
            : String(cell ?? "").length + 2;
        w[ci] = Math.min(46, Math.max(w[ci] || 10, len));
      });
    }
    return w.map((wch) => ({ wch }));
  }

  async function exportExcel() {
    const btn = $("btnExcel");
    const msg = $("upMsg");
    btn.disabled = true;
    const oldText = btn.textContent;
    btn.textContent = "Đang xuất Excel…";
    try {
      await ensureXlsx();
      if (!initialized) bootUi();
      const XLSX = window.XLSX;
      const wb = XLSX.utils.book_new();
      const snap = lastSnapshot;

      const sc = engine.getScope();
      const tierMeta = window.HEADBridge?.getTierMeta?.();
      const areaLabel = tierMeta?.areaLabel || sc.areaLabel;
      const tierLabel = tierMeta?.fullLabel || ns.variant;
      const summaryAoa = [
        [`BÁO CÁO TỔNG HỢP SỐ LIỆU HIV/AIDS THEO THÔNG TƯ 05 — ${areaLabel.toUpperCase()}`],
        ["Phiên bản", `HEAD v__VERSION__ (${tierLabel})`],
        ["Phạm vi địa bàn", snap ? snap.scopeTxt : areaLabel],
        ["Chế độ xem", snap && snap.YV ? "Theo năm" : "Theo quý"],
        ["Khoảng kỳ", snap ? snap.rangeTxt : ""],
        ["Số dòng số liệu đã nạp trong phiên", engine.getUploadedCount()],
        ["Ngày xuất", window.HEADDateVi ? window.HEADDateVi.excelDateCell(new Date(), true) : { t: "d", v: new Date(), z: "dd/mm/yyyy hh:mm" }],
        [],
        ["CHỈ SỐ KPI CHÍNH (KỲ CUỐI ĐANG CHỌN)"],
        ["Chỉ tiêu", "Kỳ", "Giá trị", "Kỳ so sánh", "Giá trị kỳ trước", "Thay đổi (%)"],
        ...((snap && snap.kpis) || []).map((k) => [
          k.label,
          k.periodLabel,
          k.value == null ? "" : k.value,
          k.prevLabel,
          k.prevValue == null ? "" : k.prevValue,
          k.deltaPct == null ? "" : Number(k.deltaPct.toFixed(1)),
        ]),
      ];
      const wsSum = window.HEADDateVi ? window.HEADDateVi.aoaToSheetVi(XLSX, summaryAoa) : XLSX.utils.aoa_to_sheet(summaryAoa, { dateNF: "dd/mm/yyyy" });
      wsSum["!cols"] = autoWidth(summaryAoa.slice(1));
      XLSX.utils.book_append_sheet(wb, wsSum, "Tong_quan");

      if (snap && snap.tables) {
        for (const t of snap.tables) {
          const aoa = [t.head, ...t.rows];
          const ws = XLSX.utils.aoa_to_sheet(aoa);
          ws["!cols"] = autoWidth(aoa);
          XLSX.utils.book_append_sheet(wb, ws, t.name.slice(0, 31));
        }
      }

      if (snap && snap.checkRows && snap.checkRows.length) {
        const chkAoa = [
          ["Bảng", "Nội dung kiểm tra", "Kết quả", "Đánh giá", "Cách tính / căn cứ"],
          ...snap.checkRows.map((r) => (r.group ? [r.group, "", "", "", ""] : [r.b, r.t, r.v, r.sl || "", r.n])),
        ];
        const wsChk = XLSX.utils.aoa_to_sheet(chkAoa);
        wsChk["!cols"] = autoWidth(chkAoa);
        XLSX.utils.book_append_sheet(wb, wsChk, "Kiem_tra_doi_chieu");
      }

      // Full merged dataset (built-in + uploaded) so users can keep/share all current data
      const UNITS = engine.getUnits();
      const ROWS = engine.getRows();
      const fullHead = [
        "Tỉnh hiện tại",
        "Khu vực tỉnh cũ",
        "Kỳ",
        ...KEYS.map((k) => (INFO[k] ? `${INFO[k][5]} - ${INFO[k][1]} ${INFO[k][2]}` : k)),
      ];
      const fullRows = [...ROWS.entries()]
        .map(([key, v]) => {
          const idx = key.indexOf("|");
          const ui = +key.slice(0, idx);
          const p = key.slice(idx + 1);
          const u = UNITS[ui] || { new: "", old: "" };
          return { p, ui, row: [u.new, u.old, QL(p), ...KEYS.map((_, i) => (v[i] == null ? "" : v[i]))] };
        })
        .sort((a, b) => pOrd(a.p) - pOrd(b.p) || a.ui - b.ui)
        .map((x) => x.row);
      const fullAoa = [fullHead, ...fullRows];
      const wsFull = XLSX.utils.aoa_to_sheet(fullAoa);
      wsFull["!cols"] = [{ wch: 18 }, { wch: 18 }, { wch: 10 }, ...KEYS.map(() => ({ wch: 14 }))];
      XLSX.utils.book_append_sheet(wb, wsFull, "Du_lieu_day_du");

      const PERIODS = engine.getPeriods();
      const last = PERIODS[PERIODS.length - 1] || "";
      const areaSlug = slugVi(state.nw ? disp(state.nw) : sc.fileSlug || areaLabel).slice(0, 40) || "Toan_quoc";
      const lastFileTag = last && /^\d{4}-[1-4]$/.test(last) ? `Q${pQ(last)}-${pY(last)}` : String(last || "").replace("/", "-");
      const fname = `So_lieu_HIV_TT05_${areaSlug}_den_${lastFileTag}.xlsx`;
      if (window.HEADBridge && typeof window.HEADBridge.saveFile === "function") {
        const bytes = XLSX.write(wb, { bookType: "xlsx", type: "array", compression: true });
        const saved = await window.HEADBridge.saveFile(fname, bytes);
        msg.textContent = saved ? `Đã xuất file Excel tổng hợp (${fname}).` : "Đã hủy lưu file Excel.";
      } else {
        XLSX.writeFile(wb, fname, { compression: true });
        msg.textContent = `Đã xuất file Excel tổng hợp (${fname}).`;
      }
    } catch (err) {
      msg.innerHTML = `<span class="tt05-down">Lỗi khi xuất Excel: ${esc(err.message)}</span>`;
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  }

  $("btnExcel").addEventListener("click", exportExcel);

  // ---------- UI boot & tab integration with HEAD ----------
  function syncTierFromBridge(resetSelection = true) {
    const tier = window.HEADBridge?.getTier?.() || window.HEADTier || null;
    const sc = engine.setTier(tier);
    if (resetSelection) {
      state.nw = sc.mode === "TINH" ? sc.primaryProvince || "" : "";
      state.old = "";
      geoSel = sc.mode === "TINH" ? sc.primaryProvince || null : null;
    } else if (sc.mode === "TINH") {
      state.nw = sc.primaryProvince || "";
      geoSel = sc.primaryProvince || null;
    }
    return sc;
  }

  function bootUi() {
    if (initialized) return;
    initialized = true;
    syncTierFromBridge(true);
    buildNew();
    buildOld();
    buildYQ();
    buildRange();
    syncSvc();
    syncView();
    buildManual();
    buildVerify();
    $("foot").textContent = META.note || "";
    setSubTab("dash");
    update();
  }

  document.addEventListener("head:tier-selected", () => {
    syncTierFromBridge(true);
    if (initialized) {
      buildNew();
      buildOld();
      buildYQ();
      buildRange();
      syncView();
      update();
    }
  });
  document.addEventListener("head:tt05-updated", () => {
    if (selfDispatching) return;
    syncTierFromBridge(false);
    if (initialized) {
      buildNew();
      buildOld();
      buildYQ();
      buildRange();
      syncView();
      update();
    }
  });

  const tabBtn = document.getElementById("tabTt05");
  const tabsBar = document.getElementById("tabs");
  const appElementsToHide = ["emptyState", "filterPanel", "fSummary"];
  let isActive = false;
  let themeDirty = false;

  document.addEventListener("head:theme-changed", () => {
    if (!initialized) return;
    if (isActive) {
      themeDirty = false;
      update();
    } else {
      themeDirty = true;
    }
  });

  async function syncActiveState() {
    if (!tabBtn) return;
    const active = tabBtn.classList.contains("active");
    if (active === isActive) return;
    isActive = active;

    if (active) {
      for (const id of appElementsToHide) {
        const el = document.getElementById(id);
        if (el) el.style.display = "none";
      }
      rootEl.hidden = false;
      try {
        await ensureChart();
      } catch (err) {
        $("upMsg").innerHTML = `<span class="tt05-down">Không nạp được Chart.js: ${esc(err.message)}</span>`;
      }
      if (!isActive) return;
      if (!initialized) {
        bootUi();
      } else if (themeDirty || (engine.getScopeDataStatus().hasScopeData && !Object.keys(charts).length)) {
        themeDirty = false;
        update();
      } else {
        Object.values(charts).forEach((c) => c.resize());
      }
    } else {
      rootEl.hidden = true;
      for (const id of appElementsToHide) {
        const el = document.getElementById(id);
        if (el) el.style.display = "";
      }
    }
  }

  if (tabsBar) {
    tabsBar.addEventListener("click", () => {
      syncActiveState();
    });
  }
  if (tabBtn && typeof MutationObserver !== "undefined") {
    const obs = new MutationObserver(() => {
      syncActiveState();
    });
    obs.observe(tabBtn, { attributes: true, attributeFilter: ["class"] });
  }

  ns.open = () => {
    if (tabBtn) tabBtn.click();
  };
  ns.update = update;
  ns.exportPpt = exportPpt;
  ns.exportExcel = exportExcel;
  ns.state = state;
})();

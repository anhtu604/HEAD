(() => {
  "use strict";
  const X = "Không xác định",
    M = (t) =>
      String(t ?? "").replace(
        /[&<>"']/g,
        (e) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[e],
      ),
    w = (t) => Number(t || 0).toLocaleString("vi-VN"),
    R = (t) => Number(t).toFixed(1).replace(".", ","),
    ut = (t, e, n = 1) => (e ? ((100 * t) / e).toFixed(n).replace(".", ",") + "%" : "—"),
    rt = (t, e) => String(t).localeCompare(String(e), "vi", { numeric: !0 });
  /* @date-vi:start */
  const _toLocalDateVi = (input) => {
    if (input instanceof Date || Object.prototype.toString.call(input) === "[object Date]") {
      return isNaN(input.getTime())
        ? null
        : new Date(
            input.getFullYear(),
            input.getMonth(),
            input.getDate(),
            input.getHours(),
            input.getMinutes(),
            input.getSeconds(),
          );
    }
    if (typeof input === "string") {
      const s = input.trim();
      if (!s) return null;
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
        const dt = new Date(s);
        return isNaN(dt.getTime()) ? null : dt;
      }
      let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(s);
      if (m) {
        const y = Number(m[1]),
          mo = Number(m[2]),
          d = Number(m[3]),
          h = m[4] != null ? Number(m[4]) : 0,
          mi = m[5] != null ? Number(m[5]) : 0,
          se = m[6] != null ? Number(m[6]) : 0;
        const dt = new Date(y, mo - 1, d, h, mi, se);
        return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? dt : null;
      }
      m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(s);
      if (m) {
        const d = Number(m[1]),
          mo = Number(m[2]),
          y = Number(m[3]),
          h = m[4] != null ? Number(m[4]) : 0,
          mi = m[5] != null ? Number(m[5]) : 0,
          se = m[6] != null ? Number(m[6]) : 0;
        const dt = new Date(y, mo - 1, d, h, mi, se);
        return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? dt : null;
      }
    }
    return null;
  };
  const fmtDateVi = (input, fallback = "–") => {
    const dt = _toLocalDateVi(input);
    if (!dt) return fallback;
    return `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}/${dt.getFullYear()}`;
  };
  const fmtDateTimeVi = (input, fallback = "–") => {
    const dt = _toLocalDateVi(input);
    if (!dt) return fallback;
    return `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}/${dt.getFullYear()} ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
  };
  const fmtMonthVi = (input, opts = {}) => {
    const short = opts === !0 || opts === "short" || Boolean(opts && opts.short);
    const fallback = opts && typeof opts === "object" && "fallback" in opts ? opts.fallback : "–";
    let y = null,
      mo = null;
    if (input instanceof Date || Object.prototype.toString.call(input) === "[object Date]") {
      if (!isNaN(input.getTime())) {
        y = input.getFullYear();
        mo = input.getMonth() + 1;
      }
    } else if (input && typeof input === "object" && input.year && input.month) {
      y = Number(input.year);
      mo = Number(input.month);
    } else if (typeof input === "string") {
      const s = input.trim();
      let m = /^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/.exec(s);
      if (m) {
        y = Number(m[1]);
        mo = Number(m[2]);
      } else if ((m = /^(\d{1,2})\/(\d{4})$/.exec(s))) {
        mo = Number(m[1]);
        y = Number(m[2]);
      } else if ((m = /^(?:T|Tháng\s*)(\d{1,2})\/(\d{4})$/i.exec(s))) {
        mo = Number(m[1]);
        y = Number(m[2]);
      }
    }
    if (!Number.isInteger(y) || !Number.isInteger(mo) || mo < 1 || mo > 12) return fallback;
    return short ? `T${mo}/${y}` : `Tháng ${mo}/${y}`;
  };
  const fmtQuarterVi = (input, fallback = "–") => {
    let y = null,
      q = null;
    if (input instanceof Date || Object.prototype.toString.call(input) === "[object Date]") {
      if (!isNaN(input.getTime())) {
        y = input.getFullYear();
        q = Math.floor(input.getMonth() / 3) + 1;
      }
    } else if (input && typeof input === "object" && input.year && input.quarter) {
      y = Number(input.year);
      q = Number(input.quarter);
    } else if (typeof input === "string") {
      const s = input.trim();
      let m = /^(\d{4})-?Q?([1-4])$/i.exec(s);
      if (m) {
        y = Number(m[1]);
        q = Number(m[2]);
      } else if ((m = /^(?:Q|Quý\s*)([1-4])[\/-](\d{4})$/i.exec(s))) {
        q = Number(m[1]);
        y = Number(m[2]);
      } else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) {
        const dt = _toLocalDateVi(s);
        if (dt) {
          y = dt.getFullYear();
          q = Math.floor(dt.getMonth() / 3) + 1;
        }
      }
    }
    if (!Number.isInteger(y) || !Number.isInteger(q) || q < 1 || q > 4) return fallback;
    return `Quý ${q}/${y}`;
  };
  const excelDateCell = (input, withTime = !1) => {
    const dt = _toLocalDateVi(input);
    if (!dt) return "";
    const v = withTime ? dt : new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
    return { t: "d", v, z: withTime ? "dd/mm/yyyy hh:mm" : "dd/mm/yyyy" };
  };
  const aoaToSheetVi = (XLSXApi, aoa, opts = {}) => {
    const ws = XLSXApi.utils.aoa_to_sheet(aoa, { dateNF: "dd/mm/yyyy", ...opts });
    for (const key of Object.keys(ws)) {
      if (key[0] === "!") continue;
      const cell = ws[key];
      if (!cell) continue;
      if (cell.t === "d" && (!cell.z || /m\/d\/yy/i.test(cell.z))) {
        cell.z = "dd/mm/yyyy";
      }
    }
    return ws;
  };
  if (typeof window !== "undefined") {
    window.HEADDateVi = Object.freeze({
      toLocalDateVi: _toLocalDateVi,
      fmtDateVi,
      fmtDateTimeVi,
      fmtMonthVi,
      fmtQuarterVi,
      excelDateCell,
      aoaToSheetVi,
    });
  }
  /* @date-vi:end */
  function H(t) {
    return String(t ?? "")
      .replace(/[﻿​-‍]/g, "")
      .replace(/ /g, " ")
      .trim();
  }
  function G(t) {
    return H(t)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/đ/g, "d")
      .replace(/^thanh pho\s+/, "")
      .replace(/^tp\.?\s*/, "")
      .replace(/^tinh\s+/, "")
      .replace(/\s+/g, " ");
  }
  function at(t) {
    return H(t)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/đ/g, "d")
      .replace(/[^a-z0-9]/g, "");
  }
  const Kt = ["<15", "15–19", "20–24", "25–49", "50+"],
    Nt = ["<18", "18–29", "30–44", "45–59", "60–74", "75+"],
    fn = ["Tình dục", "Đường máu", "Mẹ truyền sang con", "Không rõ"],
    vn = [
      "MSM",
      "NCMT",
      "Tình dục khác giới",
      "Bạn tình/vợ chồng NN HIV",
      "Người bán dâm",
      "Người mua dâm",
      "PNMT",
      "Con của NN HIV",
      "Bệnh nhân lao",
      "Nghi ngờ AIDS",
      "Người mắc STI",
      "Phạm nhân/trại viên",
      "Người cho máu",
      "Khám tuyển NVQS",
      "Khác",
      "Không rõ",
    ],
    Ye = [
      ["không rõ", "Không rõ"],
      ["chưa rõ", "Không rõ"],
      ["mang thai", "PNMT"],
      ["pnmt", "PNMT"],
      ["chích", "NCMT"],
      ["ncmt", "NCMT"],
      ["đồng giới", "MSM"],
      ["msm", "MSM"],
      ["bán dâm", "Người bán dâm"],
      ["mại dâm", "Người bán dâm"],
      ["mua dâm", "Người mua dâm"],
      ["con của người nhiễm", "Con của NN HIV"],
      ["với người nhiễm", "Bạn tình/vợ chồng NN HIV"],
      ["vợ, chồng", "Bạn tình/vợ chồng NN HIV"],
      ["vợ/chồng", "Bạn tình/vợ chồng NN HIV"],
      ["bạn tình", "Bạn tình/vợ chồng NN HIV"],
      ["bệnh nhân lao", "Bệnh nhân lao"],
      ["nghi ngờ", "Nghi ngờ AIDS"],
      ["nghi aids", "Nghi ngờ AIDS"],
      ["nhiễm trùng", "Người mắc STI"],
      ["phạm nhân", "Phạm nhân/trại viên"],
      ["trại viên", "Phạm nhân/trại viên"],
      ["trại giam", "Phạm nhân/trại viên"],
      ["tạm giam", "Phạm nhân/trại viên"],
      ["giáo dưỡng", "Phạm nhân/trại viên"],
      ["cai nghiện", "Phạm nhân/trại viên"],
      ["máu", "Người cho máu"],
      ["quân sự", "Khám tuyển NVQS"],
      ["nvqs", "Khám tuyển NVQS"],
      ["tình dục khác giới", "Tình dục khác giới"],
      ["khác", "Khác"],
    ];
  function Jn(t) {
    const e = H(t).toLowerCase();
    if (!e) return "Không rõ";
    if (vn.some((n) => n.toLowerCase() === e)) return vn.find((n) => n.toLowerCase() === e);
    for (const [n, i] of Ye) if (e.includes(n)) return i;
    return "Khác";
  }
  const xt = (t) => Jn(t),
    Zn = (t) => {
      const e = vn.indexOf(t);
      return e < 0 ? 99 : e;
    },
    Rt = (t) => String(t ?? "").replace(/^(Tỉnh|Thành phố|TP\.?)\s+/i, ""),
    Qn = { "Các đối tượng khác": ["Các đối tượng", "khác"], "Tình dục khác giới": ["Tình dục", "khác giới"] };
  function te(t, e = 16) {
    if (((t = String(t ?? "")), t.length <= e)) return [t];
    if (Qn[t]) return Qn[t];
    const n = t.indexOf("/");
    if (n > 0 && n + 1 <= e + 3 && t.length - n - 1 <= e + 3) return [t.slice(0, n + 1), t.slice(n + 1)];
    {
      const r = t.split(/\s+/);
      let o = null;
      for (let l = 1; l < r.length; l++) {
        const c = r.slice(0, l).join(" "),
          h = r.slice(l).join(" "),
          d = Math.max(c.length, h.length);
        d <= e + 3 && (!o || d < o[2]) && (o = [c, h, d]);
      }
      if (o) return [o[0], o[1]];
    }
    const i = t.split(/(?<=\/)|\s+/).filter(Boolean),
      s = [];
    let a = "";
    for (const r of i) {
      const o = a && !a.endsWith("/") ? " " : "",
        l = a + o + r;
      l.length > e && a ? (s.push(a), (a = r)) : (a = l);
    }
    return (a && s.push(a), s.length > 3 ? [...s.slice(0, 2), s.slice(2).join(" ")] : s);
  }
  const Ge = /[\u0300\u0301\u0303\u0309\u0323]/g,
    Ue = /^(xã|xa|phường|phuong|thị trấn|thi tran|đặc khu|dac khu)\s+/;
  function ne(t) {
    return H(t)
      .toLowerCase()
      .normalize("NFD")
      .split(/\s+/)
      .filter(Boolean)
      .map((e) => {
        let n = "";
        return (e.replace(Ge, (s) => ((n = s), "")) + n).normalize("NFC");
      })
      .join(" ");
  }
  function ee(t) {
    const e = H(t).toLowerCase().normalize("NFC"),
      n = e.replace(Ue, "");
    return [ne(e), ne(n), G(n)];
  }
  class Dt {
    constructor() {
      this.m = [new Map(), new Map(), new Map()];
    }
    add(e, n, i) {
      ee(n).forEach((s, a) => {
        const r = e + "|" + s,
          o = this.m[a];
        o.set(r, o.has(r) && o.get(r) !== i ? Dt.AMB : i);
      });
    }
    get(e, n) {
      const i = ee(n);
      for (let s = 0; s < 3; s++) {
        const a = this.m[s].get(e + "|" + i[s]);
        if (a !== void 0 && a !== Dt.AMB) return a;
      }
      return null;
    }
  }
  Dt.AMB = {};
  const ie = (t) => /^(đang điều trị|chuyển đi)/i.test(H(t).normalize("NFC")),
    yn = {
      0: "Mã 7 - Không rõ",
      1: "Mã 1 - Giai đoạn cuối của AIDS",
      2: "Hay sốt về buổi chiều tối",
      3: "Mã 3 - Sốc do sử dụng ma túy quá liều",
      4: "Tiêu chảy kéo dài",
      5: "Ho kéo dài > 1 tháng",
      6: "Viêm phổi",
      7: "Lao",
      8: "Mã 6 - Khác (Ghi rõ)",
      9: "Zona",
      10: "Hạch toàn thân",
      11: "Sút cân > 10%",
      12: "Mã 2 - Do mắc bệnh khác",
      13: "Mã 4 - Tự tử",
      14: "Mã 5 - Tai nạn",
    },
    We = new Map(Object.values(yn).map((t) => [G(t), t]));
  function Je(t) {
    const e = H(t)
      .split(/\s*[;,|]\s*/)
      .filter(Boolean)
      .map((n) => (/^\d+(\.0+)?$/.test(n) ? yn[parseInt(n, 10)] || "Mã khác: " + n : We.get(G(n)) || n));
    const r = e.length ? e.find((n) => /^Mã [1-7]\b/.test(n)) || e[0] : yn[0];
    return zzDC[r] || r;
  }
  const vt = (t) => Object.entries(t).sort((e, n) => n[1] - e[1] || rt(e[0], n[0])),
    pt = (t) => {
      const e = String(t).indexOf("|");
      return e < 0 ? t : t.slice(e + 1);
    },
    $a = (t) => {
      const e = String(t).indexOf("|");
      return e < 0 ? "" : t.slice(0, e);
    },
    O = {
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
      cmpNational: "#6f7e91",
      cmpRegion: "#157f8c",
      cmpLocal: "#2a78d6",
    },
    ct = { total: O.blue, alive: O.aqua, dead: O.orange },
    Ze = { "Tình dục": O.blue, "Đường máu": O.orange, "Mẹ truyền sang con": O.aqua, "Không rõ": O.grey },
    kt = ["#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"];
  /* @feature:theme:start */
  const THEME_LIGHT_O = { ...O };
  const THEME_LIGHT_KT = kt.slice();
  const THEME_LIGHT_CN = ["#cde2fb", "#86b6ef", "#3987e5", "#1c5cab", "#0d366b"];
  const THEME_LIGHT_AE = ["#e8f3ec", "#fff1c2", "#ffd27a", "#f59e5b", "#d9534f"];
  let themeForceLight = false;
  function themeReadVar(name, fallback) {
    if (themeForceLight || typeof document === "undefined" || typeof getComputedStyle !== "function") return fallback;
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  }
  function themeSyncPalette(forceLight = false) {
    const prev = themeForceLight;
    if (forceLight) themeForceLight = true;
    try {
      for (const k of Object.keys(THEME_LIGHT_O)) {
        const cssVar = "--chart-" + k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
        O[k] = themeReadVar(cssVar, THEME_LIGHT_O[k]);
      }
      ct.total = O.blue;
      ct.alive = O.aqua;
      ct.dead = O.orange;
      Ze["Tình dục"] = O.blue;
      Ze["Đường máu"] = O.orange;
      Ze["Mẹ truyền sang con"] = O.aqua;
      Ze["Không rõ"] = O.grey;
      for (let idx = 0; idx < THEME_LIGHT_KT.length; idx++) {
        kt[idx] = themeReadVar("--ramp-" + idx, THEME_LIGHT_KT[idx]);
      }
      if (typeof Cn !== "undefined") {
        for (let idx = 0; idx < THEME_LIGHT_CN.length; idx++) {
          Cn[idx] = themeReadVar("--map-ramp-" + idx, THEME_LIGHT_CN[idx]);
        }
      }
      if (typeof ae !== "undefined") {
        for (let idx = 0; idx < THEME_LIGHT_AE.length; idx++) {
          ae[idx] = themeReadVar("--qmap-ramp-" + idx, THEME_LIGHT_AE[idx]);
        }
      }
    } finally {
      themeForceLight = prev;
    }
  }
  function themeChartColors() {
    return {
      text: themeReadVar("--chart-text", "#46556a"),
      ink: themeReadVar("--chart-ink", "#33404f"),
      muted: themeReadVar("--chart-muted", "#576577"),
      grid: themeReadVar("--chart-grid", "#dde3ea"),
      axis: themeReadVar("--chart-axis", "#c9d2dd"),
      halo: themeReadVar("--chart-halo", "#ffffff"),
      tooltipBg: themeReadVar("--tooltip-bg", "#0f2a4a"),
      tooltipInk: themeReadVar("--tooltip-ink", "#ffffff"),
      tooltipBorder: themeReadVar("--tooltip-border", "#173d66"),
    };
  }
  function themeMapColors() {
    return {
      hatchBg: themeReadVar("--map-hatch-bg", "#eef1f4"),
      hatchLine: themeReadVar("--map-hatch-line", "#d5dbe2"),
      surface: themeReadVar("--surface", "#ffffff"),
      line: themeReadVar("--line", "#dde3ea"),
      line2: themeReadVar("--line2", "#c9d2dd"),
      nodata: themeReadVar("--map-nodata", "#e3e7ec"),
      empty: themeReadVar("--map-empty", "#f1f3f5"),
      alertRed: themeReadVar("--map-alert-red", "#c62828"),
      alertYellow: themeReadVar("--map-alert-yellow", "#e6a100"),
      alertOk: themeReadVar("--map-alert-ok", "#e8f3ec"),
      alertNobase: themeReadVar("--map-alert-nobase", "#dfe5ec"),
      alertRedInk: themeReadVar("--map-alert-red-ink", "#b42318"),
      alertYellowInk: themeReadVar("--map-alert-yellow-ink", "#8f5f00"),
    };
  }
  function themeSyncChartDefaults() {
    if (typeof window === "undefined" || typeof window.Chart !== "function") return;
    const tc = themeChartColors();
    const d = window.Chart.defaults;
    d.color = tc.text;
    d.borderColor = tc.grid;
    if (d.plugins?.tooltip) {
      d.plugins.tooltip.backgroundColor = tc.tooltipBg;
      d.plugins.tooltip.titleColor = tc.tooltipInk;
      d.plugins.tooltip.bodyColor = tc.tooltipInk;
      d.plugins.tooltip.borderColor = tc.tooltipBorder;
      d.plugins.tooltip.borderWidth = 1;
    }
  }
  function themeWithLight(fn) {
    const prev = themeForceLight;
    themeForceLight = true;
    themeSyncPalette(true);
    try {
      return fn();
    } finally {
      themeForceLight = prev;
      themeSyncPalette(prev);
    }
  }
  async function themeWithLightAsync(fn) {
    const prev = themeForceLight;
    themeForceLight = true;
    themeSyncPalette(true);
    try {
      return await fn();
    } finally {
      themeForceLight = prev;
      themeSyncPalette(prev);
    }
  }
  /* @feature:theme:end */
  function xn(t) {
    const e = parseInt(t.slice(1, 7), 16);
    return [(e >> 16) & 255, (e >> 8) & 255, e & 255];
  }
  function Qe(t, e, n) {
    const i = xn(t),
      s = xn(e);
    return (
      "#" +
      i
        .map((a, r) =>
          Math.round(a + (s[r] - a) * n)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  }
  function Et(t) {
    if (t <= 1) return [O.blue];
    const e = [];
    if (t <= kt.length) {
      for (let n = 0; n < t; n++) e.push(kt[Math.round((n * (kt.length - 1)) / (t - 1))]);
      return e;
    }
    for (let n = 0; n < t; n++) {
      const i = (n / (t - 1)) * (kt.length - 1),
        s = Math.min(kt.length - 2, Math.floor(i));
      e.push(Qe(kt[s], kt[s + 1], i - s));
    }
    return e;
  }
  function Wt(t) {
    const [e, n, i] = xn(t);
    return 0.299 * e + 0.587 * n + 0.114 * i > 165 ? "#0f2a4a" : "#fff";
  }
  const bn = (t, e) => (t == null || !isFinite(t) ? "" : e ? R(t) + "%" : w(t)),
    Cn = ["#cde2fb", "#86b6ef", "#3987e5", "#1c5cab", "#0d366b"],
    ae = ["#e8f3ec", "#fff1c2", "#ffd27a", "#f59e5b", "#d9534f"];
  /* @feature:theme:start */
  themeSyncPalette(false);
  /* @feature:theme:end */
  function ti(t) {
    const n =
        [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1e3, 2e3, 2500, 5e3, 1e4, 2e4, 25e3, 5e4].find(
          (a) => Math.ceil(t / a) <= 5,
        ) || Math.ceil(t / 5),
      i = Math.max(1, Math.ceil(Math.max(t, 1) / n)),
      s = Array.from({ length: i }, (a, r) => Cn[i === 1 ? 2 : Math.round((r * 4) / (i - 1))]);
    return {
      st: n,
      n: i,
      cols: s,
      color: (a) => s[Math.min(i - 1, Math.max(0, Math.ceil(a / n) - 1))],
      label: (a) => (n === 1 ? `${a + 1} ca` : `${w(a * n + 1)}–${w((a + 1) * n)} ca`),
    };
  }
  const ka = (t) => "Tháng " + t;
  function qt(t, e, n, i, s) {
    if (!t.length) return [];
    if (t.length === 1) return [{ item: t[0], x: e, y: n, w: i, h: s }];
    const a = t.reduce((u, g) => u + g[1], 0);
    let r = 0,
      o = 1,
      l = 1 / 0;
    for (let u = 1; u < t.length; u++) {
      r += t[u - 1][1];
      const g = Math.abs(r - a / 2);
      g < l && ((l = g), (o = u));
    }
    const c = t.slice(0, o),
      h = t.slice(o),
      d = c.reduce((u, g) => u + g[1], 0) / a;
    return i >= s
      ? qt(c, e, n, i * d, s).concat(qt(h, e + i * d, n, i * (1 - d), s))
      : qt(c, e, n, i, s * d).concat(qt(h, e, n + s * d, i, s * (1 - d)));
  }
  function se(t, e) {
    return Et(Math.max(e, 2)).reverse()[t];
  }
  function ei(t) {
    const e = t.reduce((n, i) => n + i[1], 0);
    return e
      ? qt(t, 0, 0, 100, 100)
          .map((n, i) => {
            const [s, a] = n.item,
              r = se(i, t.length);
            return `<div class="tmBox" title="${M(s)}: ${w(a)} (${R((100 * a) / e)}%)" style="left:${n.x}%;top:${n.y}%;width:${n.w}%;height:${n.h}%;background:${r};color:${Wt(r)}"><span>${M(s)}</span><strong>${w(a)} (${R((100 * a) / e)}%)</strong></div>`;
          })
          .join("")
      : '<div class="note" style="padding:20px">Không có ca mới trong kỳ/bộ lọc đang chọn.</div>';
  }
  function ii(t) {
    if (t <= 0) return 1;
    const e = Math.pow(10, Math.floor(Math.log10(t))),
      n = t / e;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * e;
  }
  function $n(t) {
    if (t <= 1) return 1;
    const e = Math.pow(10, Math.floor(Math.log10(t))),
      n = t / e;
    return Math.max(1, (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * e);
  }
  function oe(t) {
    const e = $n(Math.max(t, 1) / 4);
    return Math.max(e, Math.ceil(Math.max(t, 1) / e) * e);
  }
  function re(t, e) {
    if (e) return [0, 25, 50, 75, 100].filter((s) => s <= t);
    const n = $n(t / 4),
      i = [];
    for (let s = 0; s <= t + 1e-9; s += n) i.push(s);
    return i;
  }
  function Ot(t) {
    let e = 0;
    for (const n of t) n > e && (e = n);
    return e;
  }
  function wrapBarLabelLines(text) {
    const str = String(text ?? "");
    const idx = str.indexOf(" (");
    if (idx <= 0 || str.length <= 16) return [str];
    const head = str.slice(0, idx);
    const tail = str.slice(idx + 1);
    if (tail.includes(" · ")) {
      const parts = tail.split(" · ");
      return [head, parts[0], ...parts.slice(1).map((p) => "· " + p)];
    }
    return [head, tail];
  }
  function ai(t) {
    const tc = themeChartColors(),
      n = t.type,
      i = 'font-family="Aptos,Segoe UI,Arial,sans-serif"',
      s = (u, g, p, v = {}) =>
        `<text x="${(+u).toFixed(1)}" y="${(+g).toFixed(1)}"${v.anchor ? ` text-anchor="${v.anchor}"` : ""} font-size="${v.size || 10.5}"${v.weight ? ` font-weight="${v.weight}"` : ""} fill="${v.fill || tc.text}"${v.halo ? ` stroke="${tc.halo}" stroke-width="3" paint-order="stroke"` : ""}${v.rot ? ` transform="rotate(${v.rot} ${(+u).toFixed(1)} ${(+g).toFixed(1)})"` : ""}>${M(p)}</text>`;
    if (n === "treemap") {
      const g = t.items.reduce((p, v) => p + v[1], 0);
      return g
        ? `<svg viewBox="0 0 640 380" width="100%" role="img" ${i}>` +
            qt(t.items, 0, 0, 640, 380)
              .map((p, v) => {
                const [$, b] = p.item,
                  T = se(v, t.items.length),
                  f = Wt(T),
                  m = p.w > 70 && p.h > 34,
                  x = Math.floor(p.w / 6.3);
                return `<g><title>${M($)}: ${w(b)} (${R((100 * b) / g)}%)</title><rect x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" width="${p.w.toFixed(1)}" height="${p.h.toFixed(1)}" fill="${T}" stroke="${tc.halo}" stroke-width="2"/>${m ? s(p.x + p.w / 2, p.y + p.h / 2 - 3, $.length > x ? $.slice(0, Math.max(3, x - 1)) + "…" : $, { anchor: "middle", size: 11, weight: 600, fill: f }) + s(p.x + p.w / 2, p.y + p.h / 2 + 12, `${w(b)} (${R((100 * b) / g)}%)`, { anchor: "middle", size: 11, weight: 700, fill: f }) : ""}</g>`;
              })
              .join("") +
            "</svg>"
        : '<div class="note">Không có số liệu.</div>';
    }
    const a = t.series,
      r = t.labels.map(String),
      o = r.length;
    if (!o) return `<div class="note">${M(t.note || "Không có số liệu.")}</div>`;
    const l = (u, g) => (u.labels ? u.labels[g] : bn(u.data[g], t.pct || u.y2));
    let c = "",
      h;
    if (n === "hbar" || n === "pyramid") {
      const u = Math.max(18, 13 * a.length + 8),
        g = 8;
      if (n === "pyramid") {
        const b = Math.max(1, Ot(a[0].data), Ot(a[1].data)),
          T = (568 / 2 - 52) / b;
        ((c += `<line x1="340" y1="${g}" x2="340" y2="${g + o * u}" stroke="${tc.axis}"/>`),
          r.forEach((f, m) => {
            const x = g + m * u + 3,
              k = u - 6,
              D = a[0].data[m] || 0,
              L = a[1].data[m] || 0;
            ((c += s(48, x + k / 2 + 4, f, { anchor: "end" })),
              (c += `<rect x="${(340 - D * T).toFixed(1)}" y="${x}" width="${(D * T).toFixed(1)}" height="${k}" fill="${a[0].color}"><title>${M(f)} · ${M(a[0].name)}: ${w(D)}</title></rect><rect x="340" y="${x}" width="${(L * T).toFixed(1)}" height="${k}" fill="${a[1].color}"><title>${M(f)} · ${M(a[1].name)}: ${w(L)}</title></rect>`),
              D &&
                (c += s(340 - D * T - 4, x + k / 2 + 4, w(D), {
                  anchor: "end",
                  fill: tc.ink,
                  weight: 600,
                })),
              L && (c += s(340 + L * T + 4, x + k / 2 + 4, w(L), { fill: tc.ink, weight: 600 })));
          }));
      } else {
        const p = Math.min(260, 14 + 6.2 * Math.max(...r.map((f) => f.length))),
          v = 640 - p - (a.some((f) => f.labels) ? 92 : 58),
          $ = oe(Math.max(...a.map((f) => Ot(f.data)))),
          b = v / $,
          T = (u - 4) / a.length;
        for (const f of re($)) {
          const m = p + f * b;
          c += s(m, g + o * u + 14, w(f), { anchor: "middle", size: 10 });
        }
        r.forEach((f, m) => {
          const x = g + m * u + 2;
          ((c += s(p - 8, x + (u - 4) / 2 + 4, f, { anchor: "end" })),
            a.forEach((k, D) => {
              const L = k.data[m] || 0,
                F = x + D * T;
              ((c += `<rect x="${p}" y="${F.toFixed(1)}" width="${(L * b).toFixed(1)}" height="${Math.max(1, T - 1).toFixed(1)}" rx="2" fill="${k.colors ? k.colors[m] : k.color}"><title>${M(f)} · ${M(k.name)}: ${l(k, m)}</title></rect>`),
                L &&
                  (c += s(p + L * b + 4, F + T / 2 + 3.5, l(k, m), {
                    fill: tc.ink,
                    weight: 600,
                    size: 10,
                  })));
            }));
        });
      }
      h = g + o * u + 24;
    } else {
      const u = a.some((S) => S.y2),
        g = 60,
        p = u ? 54 : 14,
        v = 640 - g - p,
        $ = v / o,
        b = Math.max(...r.map((S) => S.length)),
        T = r.map((S) => te(S, t.wrap || (o > 6 ? 13 : 18))),
        f = o > 12 && b * 6 > $ - 4 ? -35 : 0,
        m = Math.max(...T.map((S) => S.length)),
        x = t.id === "kvpnChart" ? 46 : 24,
        k = 250,
        D = f ? 16 + Math.min(150, b * 5.4) : 10 + m * 13;
      h = x + k + D;
      const L = n === "stack100" || n === "area100",
        F = t.pct && L ? 100 : oe(Math.max(...a.filter((S) => !S.y2).map((S) => Ot(S.data)))),
        Z = u ? Math.max(100, ii(Math.max(...a.filter((S) => S.y2).map((S) => Ot(S.data))))) : 1,
        ot = (S) => x + k - (S / F) * k,
        tt = (S) => x + k - (S / Z) * k;
      if (
        (re(F, t.pct && L).forEach((S, et) => {
          const B = ot(S);
          c +=
            (et
              ? ""
              : `<line x1="${g}" y1="${B.toFixed(1)}" x2="${640 - p}" y2="${B.toFixed(1)}" stroke="${tc.axis}"/>`) +
            s(g - 6, B + 3.5, t.pct ? Math.round(S) + "%" : w(S), { anchor: "end", size: 10 });
        }),
        u)
      )
        for (let S = 0; S <= 4; S++)
          c += s(640 - p + 6, tt((Z * S) / 4) + 3.5, Math.round((Z * S) / 4) + "%", { size: 10 });
      (t.yTitle && (c += s(11, x + k / 2, t.yTitle, { anchor: "middle", size: 10, rot: -90 })),
        u && t.y2Title && (c += s(632, x + k / 2, t.y2Title, { anchor: "middle", size: 10, rot: 90 })));
      const gt = a.filter((S) => !S.line && !S.y2),
        y = a.filter((S) => S.line && !S.y2),
        q = a.filter((S) => S.y2);
      (r.forEach((S, et) => {
        const B = g + $ * (et + 0.5);
        if (
          ((c += f
            ? s(B + 4, x + k + 12, S, { anchor: "end", size: 10, rot: f })
            : T[et].map((I, V) => s(B, x + k + 15 + V * 13, I, { anchor: "middle", size: 10 })).join("")),
          L)
        ) {
          const I = $ * 0.8;
          let V = 0;
          a.forEach((Y) => {
            const it = Y.data[et] || 0;
            if (!it) return;
            const Ft = ot(V + it),
              Ut = ot(V);
            ((c += `<rect x="${(B - I / 2).toFixed(1)}" y="${Ft.toFixed(1)}" width="${I.toFixed(1)}" height="${Math.max(0, Ut - Ft - 1).toFixed(1)}" fill="${Y.color}"><title>${M(S)} · ${M(Y.name)}: ${R(it)}%</title></rect>`),
              it >= 5 &&
                (c += s(B, (Ut + Ft) / 2 + 3.5, R(it) + "%", {
                  anchor: "middle",
                  fill: Wt(Y.color),
                  weight: 600,
                  size: 9.5,
                })),
              (V += it));
          });
        } else if (gt.length) {
          const I = $ * 0.84,
            V = I / gt.length;
          gt.forEach((Y, it) => {
            const Ft = Y.data[et] || 0,
              Ut = B - I / 2 + it * V,
              Wn = ot(Ft);
            ((c += `<rect x="${(Ut + 0.5).toFixed(1)}" y="${Wn.toFixed(1)}" width="${Math.max(1, V - 1).toFixed(1)}" height="${(x + k - Wn).toFixed(1)}" rx="2" fill="${Y.colors ? Y.colors[et] : Y.color}"><title>${M(S)} · ${M(Y.name)}: ${l(Y, et)}</title></rect>`),
              Ft &&
                V >= 14 &&
                (() => {
                  const lblLines = t.id === "kvpnChart" ? wrapBarLabelLines(l(Y, et)) : [l(Y, et)];
                  const lblSize = t.id === "kvpnChart" ? 9 : V < 26 ? 8.5 : 10;
                  const lineH = lblSize + 2;
                  lblLines.forEach((ln, li) => {
                    c += s(Ut + V / 2, Wn - 4 - (lblLines.length - 1 - li) * lineH, ln, {
                      anchor: "middle",
                      fill: tc.ink,
                      weight: li === 0 ? 700 : 600,
                      size: li === 0 ? lblSize : Math.max(8, lblSize - 0.5),
                    });
                  });
                })());
          });
        }
      }),
        y.forEach((S) => {
          const et = r.map((B, I) => [g + $ * (I + 0.5), ot(S.data[I] || 0)]);
          c +=
            `<polyline points="${et.map((B) => B[0].toFixed(1) + "," + B[1].toFixed(1)).join(" ")}" fill="none" stroke="${S.color}" stroke-width="2"/>` +
            et
              .map(
                (B, I) =>
                  `<circle cx="${B[0].toFixed(1)}" cy="${B[1].toFixed(1)}" r="4" fill="${S.color}" stroke="${tc.halo}" stroke-width="1.5"><title>${M(r[I])} · ${M(S.name)}: ${l(S, I)}</title></circle>`,
              )
              .join("");
        }),
        q.forEach((S) =>
          r.forEach((et, B) => {
            const I = S.data[B];
            if (I == null) return;
            const V = g + $ * (B + 0.5),
              Y = tt(I);
            c +=
              `<circle cx="${V.toFixed(1)}" cy="${Y.toFixed(1)}" r="6" fill="${S.color}" stroke="${tc.halo}" stroke-width="2"><title>${M(r[B])} · ${M(S.name)}: ${R(I)}%</title></circle>` +
              s(V, Y - 10, R(I) + "%", { anchor: "middle", weight: 700, size: 10, fill: tc.ink, halo: 1 });
          }),
        ));
    }
    const d = a.length > 1 ? a : [];
    if (d.length) {
      let u = 20,
        g = h + 6;
      for (const p of d) {
        const v = 32 + p.name.length * 6.6;
        (u + v > 630 && ((u = 20), (g += 20)),
          (c +=
            (p.y2
              ? `<circle cx="${u + 6}" cy="${g + 6}" r="5" fill="${p.color}"/>`
              : p.line
                ? `<line x1="${u}" y1="${g + 6}" x2="${u + 14}" y2="${g + 6}" stroke="${p.color}" stroke-width="2"/><circle cx="${u + 7}" cy="${g + 6}" r="3.5" fill="${p.color}"/>`
                : `<rect x="${u}" y="${g}" width="12" height="12" rx="2" fill="${p.color}"/>`) +
            s(u + 18, g + 10, p.name, { size: 11 })),
          (u += v));
      }
      h = g + 22;
    }
    return `<svg viewBox="0 0 640 ${Math.ceil(h)}" width="100%" role="img" ${i}>${c}</svg>`;
  }
  function si(t, e) {
    for (const n in e) {
      const i = e[n];
      if (typeof i == "number") t[n] = (t[n] || 0) + i;
      else if (Array.isArray(i)) {
        const s = t[n] || (t[n] = i.map(() => 0));
        i.forEach((a, r) => (s[r] = (s[r] || 0) + (a || 0)));
      } else i && typeof i == "object" && si(t[n] || (t[n] = {}), i);
    }
    return t;
  }
  const _ = (t, e) => (t && t[e]) || 0,
    ce = (t, e, n) => (t && t[e] && t[e][n]) || 0;
  function le(t, e) {
    const n = {};
    for (const i of e) if (t && t[i]) for (const s in t[i]) n[s] = (n[s] || 0) + t[i][s];
    return n;
  }
  function reportKpiNotes(kpi) {
    const notes = [];
    if (kpi.unknown) notes.push(w(kpi.unknown) + " ca tử vong không rõ ngày – chưa tính vào còn sống/tử vong");
    if (kpi.missingDx) notes.push(w(kpi.missingDx) + " hồ sơ thiếu/sai ngày XNKĐ");
    if (kpi.missingArvStart) notes.push(w(kpi.missingArvStart) + " ca có ghi nhận điều trị nhưng thiếu/sai ngày bắt đầu ARV");
    if (kpi.artUnknown) notes.push(w(kpi.artUnknown) + " ca chưa xác định ARV tại mốc báo cáo");
    return notes.join(" · ");
  }
  function kn(t) {
    const e = t.C || {};
    return {
      total: t.t || 0,
      alive: t.a || 0,
      dead: t.d || 0,
      unknown: t.unknown || 0,
      missingDx: t.missingDx || 0,
      artUnknown: t.artUnknown || 0,
      ratio: t.d ? (t.a / t.d).toFixed(2).replace(".", ",") : "–",
      ncomm: Object.keys(e).filter((n) => pt(n) !== X && e[n][0] > 0).length,
      unmapped: t.unm || 0,
      dup: {
        t: (t.dup || [0, 0, 0]).reduce((n, i) => n + i, 0),
        CCCD: _(t.dup, 0),
        CMND: _(t.dup, 1),
        XNKD: _(t.dup, 2),
      },
      raw: t.raw || 0,
      artN: t.art || 0,
      connected: t.connected || 0,
      missingArvStart: t.missingArvStart || 0,
      artPct: t.a ? ut(t.art || 0, t.a) : "—",
    };
  }
  const wn = (t) => {
      const e = t.reduce((n, i) => n + (i || 0), 0);
      return t.map((n) => `${w(n)} (${e ? R((100 * n) / e) : "0,0"}%)`);
    },
    oi = (t) => (t.length ? (t[0] === t[t.length - 1] ? String(t[0]) : `${t[0]}–${t[t.length - 1]}`) : "");
  function Jt(t, e, n) {
    return {
      id: t,
      type: "bar",
      yTitle: "Số ca",
      labels: e.map((i) => i.label ?? i),
      series: [
        { name: "Lũy tích", color: ct.total, data: e.map((i) => n(i)[0]) },
        { name: "Còn sống", color: ct.alive, data: e.map((i) => n(i)[1]) },
        { name: "Tử vong", color: ct.dead, data: e.map((i) => n(i)[2] || 0) },
      ],
    };
  }
  function Zt(t, e, n, i, s) {
    return {
      id: t,
      type: "stack100",
      pct: !0,
      yTitle: "Tỷ trọng (%)",
      labels: n,
      series: i.map((a, r) => ({
        name: a,
        color: s[r],
        data: n.map((o) => {
          const l = (e && e[o]) || {},
            c = Object.values(l).reduce((h, d) => h + d, 0);
          return c ? (100 * (l[a] || 0)) / c : 0;
        }),
      })),
    };
  }
  function buildKvpnChartSpec(kvpn, alive, dead, lifeDate, colors) {
    const title = kvpn?.title || "";
    if (!kvpn || kvpn.missing) {
      return {
        id: "kvpnChart",
        type: "bar",
        ...(title ? { title } : {}),
        yTitle: "Số ca",
        note: kvpn?.missingNote || "Nhập số còn sống và số tử vong của cả nước hoặc khu vực để so sánh",
        labels: [],
        series: [],
      };
    }
    const mode = kvpn.mode || "TINH";
    const series = [];
    const locData = [alive, dead];
    if (mode === "TINH") {
      const hasNat = Boolean(kvpn.national?.hasData);
      const hasReg = Boolean(kvpn.region?.hasData);
      if (hasNat) {
        series.push({
          name: kvpn.national.label || "Cả nước",
          color: colors.cmpNational,
          data: [kvpn.national.alive, kvpn.national.dead],
        });
      }
      if (hasReg) {
        const regData = [kvpn.region.alive, kvpn.region.dead];
        const regSeries = {
          name: kvpn.region.label || "Khu vực",
          color: colors.cmpRegion,
          data: regData,
        };
        if (hasNat) {
          regSeries.labels = regData.map((val, d) => {
            const natVal = d ? kvpn.national.dead : kvpn.national.alive;
            return w(val) + (natVal ? ` (${R((100 * val) / natVal)}% cả nước)` : "");
          });
        }
        series.push(regSeries);
      }
      series.push({
        name: kvpn.localName || "Tỉnh (theo bộ lọc)",
        color: colors.cmpLocal,
        data: locData,
        labels: locData.map((val, d) => {
          const parts = [];
          if (hasReg) {
            const regVal = d ? kvpn.region.dead : kvpn.region.alive;
            if (regVal) parts.push(`${R((100 * val) / regVal)}% khu vực`);
          }
          if (hasNat) {
            const natVal = d ? kvpn.national.dead : kvpn.national.alive;
            if (natVal) parts.push(`${R((100 * val) / natVal)}% cả nước`);
          }
          return w(val) + (parts.length ? ` (${parts.join(" · ")})` : "");
        }),
      });
    } else if (mode === "VIEN") {
      series.push({
        name: kvpn.national?.label || "Cả nước",
        color: colors.cmpNational,
        data: [kvpn.national.alive, kvpn.national.dead],
      });
      series.push({
        name: kvpn.localName || "Khu vực của Viện (theo bộ lọc)",
        color: colors.cmpLocal,
        data: locData,
        labels: locData.map((val, d) => {
          const natVal = d ? kvpn.national.dead : kvpn.national.alive;
          return w(val) + (natVal ? ` (${R((100 * val) / natVal)}% cả nước)` : "");
        }),
      });
    } else if (mode === "XA") {
      series.push({
        name: kvpn.region?.label || kvpn.name || "Toàn tỉnh",
        color: colors.cmpNational,
        data: [kvpn.region.alive, kvpn.region.dead],
      });
      series.push({
        name: kvpn.localName || "Địa phương (theo bộ lọc)",
        color: colors.cmpLocal,
        data: locData,
        labels: locData.map((val, d) => {
          const provVal = d ? kvpn.region.dead : kvpn.region.alive;
          return w(val) + (provVal ? ` (${R((100 * val) / provVal)}%)` : "");
        }),
      });
    } else {
      series.push({
        name: kvpn.national?.label || kvpn.name || "Cả nước",
        color: colors.cmpNational,
        data: [kvpn.national.alive, kvpn.national.dead],
      });
      series.push({
        name: kvpn.localName || "Địa phương (theo bộ lọc)",
        color: colors.cmpLocal,
        data: locData,
        labels: locData.map((val, d) => {
          const natVal = d ? kvpn.national.dead : kvpn.national.alive;
          return w(val) + (natVal ? ` (${R((100 * val) / natVal)}%)` : "");
        }),
      });
    }
    return {
      id: "kvpnChart",
      type: "bar",
      ...(title ? { title } : {}),
      yTitle: "Số ca",
      labels: ["Còn sống", "Tử vong"],
      series,
    };
  }
  function ri(t, e) {
    var o, l, c;
    const n = {},
      i = e.years,
      yearLabel = e.yearLabel,
      s = kn(t),
      a = t.C || {};
    ((n.kvpnChart = buildKvpnChartSpec(e.kvpn, s.alive, s.dead, e.lifeDate, O)),
      (n.overviewChart = {
        id: "overviewChart",
        type: "bar",
        labels: ["Lũy tích", "Còn sống", "Tử vong"],
        series: [
          {
            name: "Số ca",
            color: ct.total,
            colors: [ct.total, ct.alive, ct.dead],
            data: [s.total, s.alive, s.dead],
          },
        ],
      }));
    {
      const h = e.vien ? t.P || {} : e.tierId === "XA" && e.bench ? e.bench.R || {} : t.R || {},
        d = Object.keys(h)
          .filter((u) => !e.vien || u !== X)
          .sort((u, g) => h[g][0] - h[u][0] || rt(u, g));
      n.regionChart = Jt(
        "regionChart",
        d.map((u) => ({ k: u, label: e.vien ? Rt(u) : u })),
        (u) => h[u.k],
      );
    }
    {
      const years = i.slice(-2);
      const counts = years.map((year) => [_(t.ny, year), _(t.dy, year)]);
      const comparable = years.length === 2 && !(e.fullYear && years[1] === e.partialYear);
      const change = (value, previous) =>
        previous ? ` (${value >= previous ? "+" : ""}${R((100 * (value - previous)) / previous)}%)` : "";
      n.periodCompare = {
        id: "periodCompare",
        type: "bar",
        yTitle: "Số ca",
        labels: ["Số HIV mới phát hiện", "Tử vong"],
        series: years.map((year, index) => ({
          name: yearLabel(year),
          color: index === years.length - 1 ? O.blue : O.pale,
          data: counts[index],
          ...(index === 1 && comparable ? {
            labels: counts[index].map((value, metric) => w(value) + change(value, counts[0][metric])),
          } : {}),
        })),
      };
    }
    {
      const h = i.map((u) => _(t.ny, u)),
        d = i.map((u) => _(t.dy, u));
      n.trend = {
        id: "trend",
        type: "bar",
        yTitle: "Số ca",
        y2Title: "TV/MPH (%)",
        labels: i,
        series: [
          { name: "Mới phát hiện", color: ct.total, data: h },
          { name: "Tử vong", color: ct.dead, data: d },
          {
            name: "Tỷ lệ tử vong/mới phát hiện (%)",
            color: O.violet,
            y2: 1,
            data: h.map((u, g) => (u ? (100 * d[g]) / u : null)),
          },
        ],
      };
    }
    {
      const h = i.map((g) => _(t.ny, g)),
        d = i.map((g) => _(t.het, g)),
        u = i.map((g) => _(t.msm, g));
      n.riskTrend = {
        id: "riskTrend",
        type: "combo",
        yTitle: "Số ca",
        labels: i,
        series: [
          { name: "Tổng số MPH", color: O.pale, data: h },
          { name: "Tình dục khác giới", color: O.orange, line: 1, data: d },
          { name: "MSM", color: O.aqua, line: 1, data: u },
          {
            name: "Các nhóm còn lại",
            color: O.violet,
            line: 1,
            data: h.map((g, p) => Math.max(0, g - d[p] - u[p])),
          },
        ],
      };
    }
    if (e.vien) {
      if (e.tierId === "VIEN" && (!e.instituteId || e.instituteId === "IPHCM")) {
        const h = e.bench || t,
          d = h.P || {},
          u = (g, p) => {
            const v = p.map(($) => Object.keys(d).find((b) => G(b) === G($))).filter(Boolean);
            return Jt(
              g,
              v.map(($) => ({ k: $, label: Rt($) })),
              ($) => d[$.k],
            );
          };
        ((n.topHigh = u("topHigh", ["TP. Hồ Chí Minh", "Đồng Nai", "Tây Ninh"])),
          (n.topLow = u("topLow", ["Cần Thơ", "An Giang", "Cà Mau", "Đồng Tháp", "Vĩnh Long"])));
      } else {
        const d = t.P || {},
          h = Object.keys(d).filter((g) => g !== X && d[g][0] > 0),
          topD = [...h].sort((g, p) => d[p][0] - d[g][0] || rt(g, p)).slice(0, 5),
          lowD = [...h].sort((g, p) => d[g][0] - d[p][0] || rt(g, p)).slice(0, 5);
        ((n.topHigh = Jt(
          "topHigh",
          topD.map((g) => ({ k: g, label: Rt(g) })),
          (g) => d[g.k],
        )),
          (n.topLow = Jt(
            "topLow",
            lowD.map((g) => ({ k: g, label: Rt(g) })),
            (g) => d[g.k],
          )));
      }
    } else {
      const peerC = e.tierId === "XA" && e.bench ? e.bench.C || {} : a,
        h = Object.keys(peerC).filter((g) => pt(g) !== X && peerC[g][0] > 0),
        d = [...h].sort((g, p) => peerC[p][0] - peerC[g][0] || rt(g, p)).slice(0, 5),
        u = [...h].sort((g, p) => peerC[g][0] - peerC[p][0] || rt(g, p)).slice(0, 5);
      ((n.topHigh = Jt(
        "topHigh",
        d.map((g) => ({ k: g, label: pt(g) })),
        (g) => peerC[g.k],
      )),
        (n.topLow = Jt(
          "topLow",
          u.map((g) => ({ k: g, label: pt(g) })),
          (g) => peerC[g.k],
        )));
    }
    if (e.tierId === "TW" && Array.isArray(e.instituteRows)) {
      n.instituteCompareChart = Jt(
        "instituteCompareChart",
        e.instituteRows.map((row) => ({ k: row.id, label: row.shortName, row })),
        (item) => [item.row.total, item.row.alive],
      );
    }
    {
      const srcObj = e.tierId === "XA" && e.bench ? e.bench : t,
        srcC = srcObj.C || {},
        h = e.vien ? t.nyP || {} : srcObj.nyC || {},
        d = {};
      for (const p in h)
        !i.some((year) => ce(h, p, year)) ||
          pt(p) === X ||
          p === X ||
          (d[p] =
            (e.vien
              ? (l = (o = t.P) == null ? void 0 : o[p]) == null
                ? void 0
                : l[0]
              : (c = srcC[p]) == null
                ? void 0
                : c[0]) || 0);
      const u = vt(d)
          .map((p) => p[0])
          .slice(0, e.vien ? 99 : 5),
        g = Et(i.length);
      n.communeTrend = {
        id: "communeTrend",
        type: "bar",
        yTitle: "Số ca",
        labels: u.map((p) => (e.vien ? Rt(p) : pt(p))),
        series: i.map((p, v) => ({ name: yearLabel(p), color: g[v], data: u.map(($) => ce(h, $, p)) })),
      };
    }
    ((n.sexNew = Zt("sexNew", t.sx, i, ["Nam", "Nữ"], [O.blue, O.magenta])),
      (n.ageChart = Zt("ageChart", t.ag, i, Kt, Et(Kt.length))));
    {
      const h = Zt(
        "routeChart",
        t.rt,
        i,
        fn,
        fn.map((d) => Ze[d]),
      );
      ((h.type = "area100"), (n.routeChart = h));
    }
    const r = le(t.rk, i);
    const periodRisk = e.periodRisk;
    n.riskChart = {
      id: "riskChart",
      type: "treemap",
      title: `Số HIV mới phát hiện theo nhóm đối tượng${i.length ? ` (${oi(i)})` : ""}`,
      periodNote: e.periodLabel,
      items: vt(periodRisk)
        .filter((h) => h[1] > 0)
        .map(([h, d]) => [xt(h), d]),
      labels: [],
      series: [],
    };
    {
      const h = vt(r)
          .slice(0, 5)
          .map((g) => g[0]),
        d = [...h, "Các đối tượng khác"],
        u = Et(i.length);
      n.riskTrend2 = {
        id: "riskTrend2",
        type: "bar",
        yTitle: "Số ca",
        wrap: 12,
        labels: d.map((g) => (g === "Các đối tượng khác" ? g : xt(g))),
        series: i.map((g, p) => ({
          name: yearLabel(g),
          color: u[p],
          data: d.map((v) =>
            v === "Các đối tượng khác"
              ? Object.entries((t.rk || {})[g] || {})
                  .filter(([$]) => !h.includes($))
                  .reduce(($, [, b]) => $ + b, 0)
              : ce(t.rk, g, v),
          ),
        })),
      };
    }
    n.aliveAgeSex = {
      id: "aliveAgeSex",
      type: "pyramid",
      labels: Nt,
      series: [
        { name: "Nữ", color: O.magenta, data: Nt.map((h) => _(t.py, h + "|F")) },
        { name: "Nam", color: O.blue, data: Nt.map((h) => _(t.py, h + "|M")) },
      ],
    };
    {
      const h = vt(t.eth || {}).slice(0, 12);
      n.aliveEthnicity = {
        id: "aliveEthnicity",
        type: "bar",
        labels: h.map((d) => d[0]),
        series: [{ name: "Còn sống", color: ct.alive, data: h.map((d) => d[1]) }],
      };
    }
    {
      const h = vt(t.ar || {});
      n.aliveRisk = {
        id: "aliveRisk",
        type: "hbar",
        labels: h.map((d) => xt(d[0])),
        series: [
          { name: "Còn sống", color: ct.alive, data: h.map((d) => d[1]), labels: wn(h.map((d) => d[1])) },
        ],
      };
    }
    n.deadAge = Zt("deadAge", t.da, i, Nt, Et(Nt.length));
    {
      const h = vt(t.dr || {});
      n.deadRisk = {
        id: "deadRisk",
        type: "hbar",
        labels: h.map((d) => xt(d[0])),
        series: [
          { name: "Tử vong", color: ct.dead, data: h.map((d) => d[1]), labels: wn(h.map((d) => d[1])) },
        ],
      };
    }
    {
      let h = vt(t.dc || {});
      if (h.length > 10) {
        const u = h.slice(9).reduce((g, p) => g + p[1], 0);
        h = [...h.slice(0, 9), ["Nguyên nhân khác", u]];
      }
      const d = !e.has || e.has.deathCause;
      n.deadCause = {
        id: "deadCause",
        type: "hbar",
        note: d ? "" : "Không có trường Nguyên nhân tử vong trong file HIV INFO",
        labels: d ? h.map((u) => u[0]) : [],
        series: [
          {
            name: "Tử vong",
            color: ct.dead,
            data: d ? h.map((u) => u[1]) : [],
            labels: d ? wn(h.map((u) => u[1])) : [],
          },
        ],
      };
    }
    for (const id of ["kvpnChart", "overviewChart", "regionChart", "topHigh", "topLow", "aliveAgeSex", "aliveEthnicity", "aliveRisk", "deadRisk", "deadCause"]) {
      if (n[id]) n[id].periodNote = "Tính tại " + e.lifeDate;
    }
    if (n.kvpnChart && !e.kvpn.missing) {
      if (e.kvpn.periodNote) n.kvpnChart.periodNote = e.kvpn.periodNote;
      if (e.kvpn.warnNote) n.kvpnChart.warnNote = e.kvpn.warnNote;
    }
    for (const id of ["periodCompare", "trend", "riskTrend", "communeTrend", "sexNew", "ageChart",
      "routeChart", "riskTrend2", "deadAge"]) {
      n[id].labels = n[id].labels.map(yearLabel);
      n[id].periodNote = e.comparisonLabel;
    }
    return n;
  }
  function ci(t, e) {
    const n = e.years,
      i = kn(t),
      s = [],
      a = t.C || {};
    (s.push({
      title: "1. Tổng quan tính tại " + e.lifeDate,
      headers: ["Chỉ số", "Giá trị"],
      rows: [
        ["HIV lũy tích", i.total],
        ["Còn sống", i.alive],
        ["Tử vong", i.dead],
        ["Tỷ số còn sống/tử vong", i.ratio],
        ["Số xã/phường", i.ncomm],
        [
          "Chưa xác định địa bàn",
          Object.keys(a)
            .filter((g) => pt(g) === X)
            .reduce((g, p) => g + a[p][0], 0),
        ],
        ["Số bản ghi trùng đã gộp", i.dup.t],
        ["Còn sống đang điều trị ARV", i.artN],
        ["Còn sống từng kết nối điều trị (theo hồ sơ)", i.connected],
        ["Có ghi nhận điều trị nhưng thiếu/sai ngày bắt đầu ARV", i.missingArvStart],
        ["Tử vong không rõ ngày", i.unknown],
        ["Thiếu/sai ngày XNKĐ", i.missingDx],
        ["Chưa xác định ARV tại mốc báo cáo", i.artUnknown],
        ["Tỷ lệ đang điều trị ARV", i.artPct],
        ["Dân số dùng tính tỷ lệ/100.000 (TB 2025 Cục Thống kê hoặc nhập tay)", (e.pop && e.pop.val) || "—"],
        [
          "Tỷ lệ nhiễm HIV/100.000 dân (còn sống ÷ dân số × 100.000)",
          e.pop && e.pop.val ? R((1e5 * i.alive) / e.pop.val) : "—",
        ],
      ],
    }),
      s.push({
        title: "2. HIV mới phát hiện và tử vong theo năm • " + e.comparisonLabel,
        headers: ["Năm", "Mới phát hiện", "Tử vong", "TV/MPH"],
        rows: n.map((g) => {
          const p = _(t.ny, g),
            v = _(t.dy, g);
          return [e.yearLabel(g), p, v, p ? (v / p).toFixed(3).replace(".", ",") : "—"];
        }),
      }));
    const r = (g, p, v, $ = (b) => b) =>
        s.push({
          title: g + " • " + e.comparisonLabel,
          headers: ["Nhóm", ...n.flatMap((b) => [e.yearLabel(b) + " n", e.yearLabel(b) + " %"])],
          rows: v.map((b) => [
            $(b),
            ...n.flatMap((T) => {
              const f = (p || {})[T] || {},
                m = Object.values(f).reduce((k, D) => k + D, 0),
                x = f[b] || 0;
              return [x, m ? R((100 * x) / m) + "%" : "0,0%"];
            }),
          ]),
        }),
      o = (g) => [...new Set(n.flatMap((p) => Object.keys((g || {})[p] || {})))];
    (r("3. Ca mới theo giới tính", t.sx, o(t.sx).sort(rt)),
      r("4. Ca mới theo nhóm tuổi", t.ag, Kt),
      r("5. Ca mới theo đường lây", t.rt, fn),
      r(
        "6. Ca mới theo nhóm đối tượng",
        t.rk,
        vt(le(t.rk, n)).map((g) => g[0]),
        xt,
      ));
    const l = e.vien ? "Tỉnh/TP" : "Xã/Phường",
      c = e.vien ? t.P || {} : a,
      h = Object.keys(c).filter((g) => pt(g) !== X && g !== X),
      d = (g) => [e.vien ? g : pt(g), c[g][0], c[g][1], c[g][2] || 0];
    (s.push({
      title: `7. Top 5 ${l.toLowerCase()} cao nhất`,
      headers: [l, "Lũy tích", "Còn sống", "Tử vong"],
      rows: [...h]
        .sort((g, p) => c[p][0] - c[g][0])
        .slice(0, 5)
        .map(d),
    }),
      s.push({
        title: `8. 5 ${l.toLowerCase()} thấp nhất`,
        headers: [l, "Lũy tích", "Còn sống", "Tử vong"],
        rows: [...h]
          .sort((g, p) => c[g][0] - c[p][0])
          .slice(0, 5)
          .map(d),
      }));
    const u = (g) => {
      const p = vt(g || {}),
        v = p.reduce(($, b) => $ + b[1], 0);
      return p.map(([$, b]) => [$, b, ut(b, v)]);
    };
    return (
      s.push({
        title: "9. Người còn sống theo nhóm đối tượng",
        headers: ["Nhóm đối tượng", "Số ca", "Tỷ lệ"],
        rows: u(t.ar).map(([g, p, v]) => [xt(g), p, v]),
      }),
      r("10. Tử vong theo nhóm tuổi (năm tử vong)", t.da, Nt),
      s.push({
        title: "11. Tử vong theo nhóm đối tượng",
        headers: ["Nhóm đối tượng", "Số ca", "Tỷ lệ"],
        rows: u(t.dr).map(([g, p, v]) => [xt(g), p, v]),
      }),
      s.push({
        title: "12. Tử vong theo nguyên nhân tử vong",
        headers: ["Nguyên nhân tử vong", "Số ca", "Tỷ lệ"],
        rows: e.has && !e.has.deathCause ? [] : u(t.dc),
      }),
      e.tierId === "TW" &&
        Array.isArray(e.instituteRows) &&
        s.push({
          title: "12b. So sánh 4 khu vực Viện (theo QĐ 1108/QĐ-BYT ngày 21/4/2026)",
          headers: ["Viện khu vực", "Số tỉnh/TP phụ trách", "Số tỉnh có dữ liệu", "Lũy tích", "Còn sống", "Tử vong", "Tỷ trọng (%)"],
          rows: e.instituteRows.map((row) => [
            row.name,
            row.assignedProvinces,
            row.activeProvinces,
            row.total,
            row.alive,
            row.dead,
            ut(row.total, i.total),
          ]),
        }),
      s
    );
  }
  const li = (t) => (typeof t == "number" ? w(t) : M(t ?? "")),
    he = (t) =>
      `<section class="card reportCard"><h3>${M(t.title)}</h3><div class="tw"><table class="tbl"><thead><tr>${t.headers.map((e) => `<th>${M(e)}</th>`).join("")}</tr></thead><tbody>${t.rows.length ? t.rows.map((e) => `<tr>${e.map((n) => `<td>${li(n)}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${t.headers.length}" class="note">Không có số liệu</td></tr>`}</tbody></table></div></section>`,
    Qt = [
      "Thiếu cả CMND/CCCD",
      "Thiếu Xã/Phường hiện tại",
      "Thiếu Hiện trạng cư trú – Tỉnh hiện tại",
      "Thiếu Hiện trạng cư trú – Tỉnh thường trú",
      "Thiếu thông tin dân tộc",
      "Thiếu/Không rõ đối tượng",
      "Thiếu/không có/không rõ đường lây hoặc đường lây không hợp lý",
    ],
    Tn = [
      "Không có thực tế nhưng có số CCCD/CMND/BHYT",
      "Đối tượng nguy cơ không phù hợp với đường lây truyền",
      "Ngày bắt đầu điều trị ARV trước ngày XN khẳng định",
      "Tình trạng AIDS nhưng thiếu ngày chẩn đoán AIDS",
      "Ngày tử vong trước ngày XN khẳng định",
      "Có ngày tử vong nhưng trạng thái vẫn còn sống",
      "Phụ nữ mang thai nhưng giới tính không phải nữ",
      "MSM nhưng giới tính không phải nam",
      "Thiếu ngày XN khẳng định hoặc có ngày sau ngày xuất dữ liệu",
      "Năm sinh không hợp lệ",
      "HTCT “Đang điều trị không yêu cầu rà soát” nhưng trạng thái điều trị hiện tại không phải Đang điều trị/Chuyển đi",
      "Trạng thái điều trị hiện tại là Tử vong nhưng người nhiễm còn sống",
      "HTCT “Đang điều trị” (tỉnh hiện tại/thường trú) nhưng người nhiễm đã tử vong",
      "HTCT “Không có thực tế” nhưng người nhiễm đã tử vong (có ngày tử vong)",
      "Tử vong không rõ ngày (thiếu hoặc sai ngày tử vong)",
    ],
    hi = (t) =>
      t == null || !isFinite(t)
        ? ""
        : t >= 20
          ? " qHeat4"
          : t >= 10
            ? " qHeat3"
            : t >= 5
              ? " qHeat2"
              : t > 0
                ? " qHeat1"
                : "",
    tn = (t) => (!isFinite(t) || t <= 0 ? "" : t >= 20 ? "c4" : t >= 10 ? "c3" : t >= 5 ? "c2" : "c1");
  function W(t, e, n, i) {
    if (e === null)
      return `<div class="qCard"><div class="qLabel">${t}</div><div class="qNA">Không có trường dữ liệu</div></div>`;
    if (n) {
      const s = (100 * e) / n;
      return `<div class="qCard${hi(s)}"><div class="qLabel">${t}</div><div class="qPct">${R(s)}%</div><div class="qCount">${w(e)} trên ${w(n)} hồ sơ</div></div>`;
    }
    return `<div class="qCard"><div class="qLabel">${t}</div><div class="qValue">${w(e)}</div>${i ? `<div class="qSub">${i}</div>` : ""}</div>`;
  }
  const Lt = (t, e) => `<section class="card qSection"><div class="qTitle">${t}</div>${e}</section>`;
  function de(t) {
    return Object.entries(t.sites || {})
      .map(([e, n]) => {
        const [i, s] = e.split("");
        return { site: i, year: s, n };
      })
      .sort((e, n) => {
        const i = Number(e.year),
          s = Number(n.year);
        return isFinite(i) && isFinite(s) && s !== i ? s - i : n.n - e.n || rt(e.site, n.site);
      })
      .slice(0, 10);
  }
  function ge(t, e) {
    return Object.entries(t.cq || {})
      .filter(([, n]) => n[4] > 0)
      .sort((n, i) => i[1][4] - n[1][4] || i[1][0] - n[1][0])
      .slice(0, 10)
      .map(([n, i]) => ({
        commune: pt(n),
        region: (e && e[n]) || "Chưa mapping",
        alive: i[0],
        missId: i[1],
        missRoute: i[2],
        resReview: i[3],
        flag: i[4],
      }));
  }
  function Sn(t, e, n) {
    const i = n
        ? n.reduce(
            (a, r) => {
              var o;
              return ((((o = t.casY) == null ? void 0 : o[r]) || []).forEach((l, c) => (a[c] += l || 0)), a);
            },
            [0, 0, 0, 0, 0],
          )
        : t.cas || [0, 0, 0, 0, 0],
      s = [!0, e.consentRecent, e.rapidRecent, e.rapidRecent, e.recent];
    return {
      id: "qualityRecentChart",
      type: "bar",
      labels: ["Mới phát hiện", "Đồng ý làm XNNM", "Được làm XNNM", "RTRI (+)", "RITA (+)"],
      series: [
        {
          name: "Số ca",
          color: O.navy,
          data: i.map((a, r) => (s[r] ? a : 0)),
          labels: i.map((a, r) => (s[r] ? w(a) : "Không có trường")),
        },
      ],
    };
  }
  const di = (t) =>
    Object.keys(t.casY || {})
      .filter((e) => /^\d{4}$/.test(e))
      .sort();
  function gi(t, e, n, i) {
    const s = t.querySelector(".qCasYear");
    if (!s) return;
    const a = new Bt(s, "Năm phát hiện", () => {
        ((n.sel = a.isAll() ? null : new Set(a.sel)), i(a.isAll() ? null : [...a.sel]));
      }),
      r = di(e);
    if (
      (a.setOptions(
        r
          .slice()
          .reverse()
          .map((o) => ({ v: o, t: o })),
      ),
      n.sel)
    ) {
      const o = r.filter((l) => n.sel.has(l));
      o.length && o.length < r.length ? ((a.sel = new Set(o)), a.draw()) : (n.sel = null);
    }
    return n.sel ? [...n.sel] : null;
  }
  const ZZ_SUSPECT_HTNSG_LABEL = "Nghi trùng Họ tên + Năm sinh + Giới (chỉ báo, không gộp)";
  function ui(t, e, n, i, s, a) {
    const r = t.n || 0,
      o = t.al || 0,
      l = t.dup || [0, 0, 0],
      c = l[0] + l[1] + l[2];
    const secCard =
      n.caseType && !secKeepMode
        ? [
            W(
              "Ca phụ đã loại (trước khi gộp trùng)",
              t.sec || 0,
              null,
              (t.secTotal || 0) !== (t.sec || 0)
                ? `Trong phạm vi lọc (toàn file: ${w(t.secTotal || 0)} ca phụ) · cột Phân loại ca`
                : "Loại ngay khi nạp theo cột Phân loại ca (Ca chính/phụ)",
            ),
          ]
        : [];
    const dateWarnHtml =
      dateFormatWarnings && dateFormatWarnings.length
        ? `<div class="card tierBannerWarn" id="dateFormatWarnBanner" role="alert"><b>⚠ Cảnh báo định dạng cột ngày (không tự động đoán):</b> ${dateFormatWarnings
            .map((item) => {
              const parts = [];
              if (item.mmddCount) parts.push(`${w(item.mmddCount)} dòng nghi định dạng tháng/ngày (mm/dd)`);
              if (item.invalidCount) parts.push(`${w(item.invalidCount)} dòng ngày không hợp lệ/không đúng dd/mm/yyyy`);
              return `<b>${M(item.label)}</b> (${M(item.colName)}): ${parts.join(", ")}`;
            })
            .join(" · ")}. Các ô sai định dạng không được tự đoán đổi ngày/tháng và được tính là thiếu ngày; vui lòng chuẩn hóa về dd/mm/yyyy trong file nguồn.</div>`
        : "";
    const dedupNoteBanner =
      dedupUnmergedCount > 0
        ? `<div class="dedupUnmergeBanner" id="dedupUnmergeBanner" role="status">${M(dedupUnmergeLabel())}</div>`
        : "";
    let h =
      dateWarnHtml +
      Lt(
        "Gộp trùng 3 bước — loại trước khi tạo dữ liệu đã lọc trùng",
        `${dedupNoteBanner}<div class="qGrid">${[...secCard, W("Tổng số bản ghi trùng đã loại", c, null, `Dữ liệu thô ${w(r)} → đã lọc trùng ${w(e.t || 0)}`), W("1. Loại trùng bước CCCD", l[0], null, "Họ tên + Giới tính + Năm sinh + CCCD"), W("2. Loại trùng bước CMND", l[1], null, "Họ tên + Giới tính + Năm sinh + CMND"), W("3. Loại trùng bước XNKĐ", l[2], null, "Họ tên + Giới tính + Năm sinh + Ngày XNKĐ"), W("Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh", t.conf || 0, r), W(ZZ_SUSPECT_HTNSG_LABEL, n.name && n.birth && n.sex ? t.suspHtnsg || 0 : null, null, `${w(t.suspHtnsg || 0)} hồ sơ / ${w(t.suspHtnsgGroups || 0)} nhóm (sau gộp trùng 3 bước)`), W("Nghi trùng (cờ HIV INFO)", n.suspectedDuplicate ? t.susp || 0 : null, r), W("Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)", t.anyF || 0, r), W("Hồ sơ còn sống có ít nhất 1 cờ (lỗi logic hoặc trùng)", t.alAnyF || 0, o)].join("")}</div>`,
      ) +
      '<section class="card qSection dedupReviewSection" id="dedupReviewSection"></section>';
    const d = [
        n.cmnd || n.cccd,
        n.communeCurrent,
        n.resCurrent,
        n.resPermanent,
        n.ethnicity,
        n.risk,
        n.route,
      ],
      u = t.miss || [],
      g = [
        W("1. " + Qt[0], d[0] ? _(u, 0) : null, o),
        n.cccd ? W("2. Sai định dạng CCCD", t.cin || 0, t.cpres || 0) : W("2. Sai định dạng CCCD", null),
      ];
    for (let m = 1; m < 7; m++)
      g.push(W(`${m + 2}. ${Qt[m]}` + (m === 6 ? zzTip(zzTipRoute) : ""), d[m] ? _(u, m) : null, o));
    h += Lt("A. Thiếu thông tin (trong số còn sống)", `<div class="qGrid">${g.join("")}</div>`);
    const p =
        n.rapidRecent && n.risk
          ? `<div class="qCard"><div class="qLabel">1. Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM${zzTip(zzTipTB)}</div><div class="qValue">${ut((t.xn || [])[1] || 0, (t.xn || [])[0] || 0)}</div><div class="qSub">${w((t.xn || [])[1] || 0)} / ${w((t.xn || [])[0] || 0)} hồ sơ được làm XNNM (đã lọc trùng)</div></div>`
          : W("1. Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM" + zzTip(zzTipTB), null),
      v = Sn(e, n, a);
    let $;
    if (!n.bloodSite || !n.consentRecent)
      $ = '<div class="qTableWrap"><div class="qNA">Không có trường Nơi lấy máu / Đồng ý XNNM</div></div>';
    else {
      const m = de(t);
      $ = `<div class="qTableWrap"><div class="miniTitle">3. Những nơi thực hiện XNNM ở BN Lao/nghi ngờ AIDS</div>${m.length ? `<table class="tbl"><thead><tr><th>Nơi lấy máu</th><th>Năm phát hiện</th><th>Số ca được XNNM</th></tr></thead><tbody>${m.map((x) => `<tr><td>${M(x.site)}</td><td>${M(x.year)}</td><td>${w(x.n)}</td></tr>`).join("")}</tbody></table>` : '<div class="note">Không có ca phù hợp.</div>'}</div>`;
    }
    h += Lt(
      "B. Tình hình thực hiện xét nghiệm nhiễm mới",
      `<div class="qPair">${p}<div class="qCard"><div class="qLabel">2. Tình hình thực hiện XNNM (ca mới sau loại trùng)</div><div class="qYearRow"><span>Năm phát hiện (năm XNKĐ)</span><div class="qCasYear"></div></div>${s(v)}</div></div>${$}<div class="qGrid">${n.rapidRecent && n.recent ? W("4. Số RTRI (+) thiếu kết luận nhiễm mới" + zzTip(zzTipRB), (t.xn || [])[3] || 0, (t.xn || [])[2] || 0) : W("4. Số RTRI (+) thiếu kết luận nhiễm mới", null)}</div>`,
    );
    const b = [
      n.resCurrent || n.resPermanent,
      n.risk && n.route,
      n.arv && n.dx,
      n.aidsStatus && n.aidsDate,
      n.death && n.dx,
      n.death && n.status,
      n.risk && n.sex,
      n.risk && n.sex,
      n.dx,
      n.birth,
      n.artStatus && (n.resCurrent || n.resPermanent),
      n.artStatus && n.status,
      n.status && (n.resCurrent || n.resPermanent),
      n.status && n.death && (n.resCurrent || n.resPermanent),
      n.status || n.death,
    ];
    h += Lt(
      "C. Lỗi logic (mẫu số: hồ sơ thô còn sống, các mục 6 và 13–15 tính trên toàn bộ hồ sơ thô)",
      `<div class="qGrid">${Tn.map((m, x) => W(`${x + 1}. ${m}` + (x === 1 ? zzTip(zzTipRR) : x === 8 ? zzTip(zzTipDxDate) : ""), b[x] ? _(zzAll.has(x) ? t.lgT : t.lg, x) : null, zzAll.has(x) ? r : o)).join("")}${W("Hồ sơ có ít nhất 1 lỗi logic", t.lgAny || 0, o)}</div>`,
    );
    const T = ge(t, i);
    return (
      (h += Lt(
        "C1. Top 10 xã/phường có vấn đề chất lượng dữ liệu",
        n.communeCurrent
          ? T.length
            ? `<div class="qTableWrap"><table class="tbl"><thead><tr><th>Xã/Phường</th><th>Khu vực</th><th>Còn sống</th><th>% thiếu CMND/CCCD</th><th>% thiếu/không rõ/không hợp lý đường lây</th><th>% HTCT cần rà soát</th><th>Hồ sơ có cờ</th><th>% có cờ</th></tr></thead><tbody>${T.map(
                (m) => {
                  const x = [m.missId, m.missRoute, m.resReview, m.flag].map((k) => (100 * k) / m.alive);
                  return `<tr><td>${M(m.commune)}</td><td>${M(m.region)}</td><td>${w(m.alive)}</td><td class="${tn(x[0])}">${R(x[0])}%</td><td class="${tn(x[1])}">${R(x[1])}%</td><td class="${tn(x[2])}">${R(x[2])}%</td><td>${w(m.flag)}</td><td class="${tn(x[3])}"><b>${R(x[3])}%</b></td></tr>`;
                },
              ).join("")}</tbody></table></div>`
            : '<div class="qTableWrap"><div class="note">Không có xã/phường có cờ lỗi trong dữ liệu đang đánh giá.</div></div>'
          : '<div class="qTableWrap"><div class="qNA">Không có trường Xã/Phường hiện tại</div></div>',
      )),
      (h += Lt(
        "D. Thời gian chuyển GSCB — ca mới 12 tháng gần nhất",
        `<div class="qGrid">${["≤7 ngày", "8–30 ngày", "31–90 ngày", ">90 ngày"].map((m, x) => (n.transferSurveillanceDate && n.dx ? W(m, _(t.dl, x), t.dln || 0) : W(m, null))).join("")}</div>`,
      )),
      h
    );
  }
  function pi(t, e, n) {
    const i = [],
      s = t.al || 0,
      a = t.dup || [0, 0, 0];
    i.push({
      title: "13. Gộp trùng 3 bước",
      headers: ["Chỉ số", "Số hồ sơ"],
      rows: [
        ...(e.caseType && !secKeepMode ? [["Ca phụ đã loại (trước khi gộp trùng)", t.sec || 0]] : []),
        ["Tổng số bản ghi trùng đã loại", a[0] + a[1] + a[2]],
        ["Bước 1: CCCD", a[0]],
        ["Bước 2: CMND", a[1]],
        ["Bước 3: Ngày XNKĐ", a[2]],
        ["Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh", t.conf || 0],
        ...(e.name && e.birth && e.sex ? [[ZZ_SUSPECT_HTNSG_LABEL, t.suspHtnsg || 0]] : []),
        ...(dedupUnmergedCount > 0 ? [["Đã gỡ khỏi gộp trùng theo quyết định người dùng", dedupUnmergedCount]] : []),
      ],
    });
    const r = [
        e.cmnd || e.cccd,
        e.communeCurrent,
        e.resCurrent,
        e.resPermanent,
        e.ethnicity,
        e.risk,
        e.route,
      ],
      o = [
        [Qt[0], r[0] ? _(t.miss, 0) : null, s],
        ["Sai định dạng CCCD", e.cccd ? t.cin || 0 : null, t.cpres || 0],
        ...Qt.slice(1).map((l, c) => [l, r[c + 1] ? _(t.miss, c + 1) : null, s]),
      ];
    return (
      i.push({
        title: "14. Thiếu thông tin trong số còn sống",
        headers: ["Chỉ số", "Số hồ sơ", "Mẫu số", "Tỷ lệ"],
        rows: o.map(([l, c, h]) => (c === null ? [l, "Không có trường", "—", "—"] : [l, c, h, ut(c, h)])),
      }),
      i.push({
        title: "15. Xét nghiệm nhiễm mới (dữ liệu đã lọc trùng 3 bước)",
        headers: ["Chỉ số", "Số hồ sơ / tỷ lệ"],
        rows: ((X1) => [
          [
            "Được làm XNNM (KQ XN sinh phẩm nhanh: Nhiễm mới/Nhiễm lâu)",
            e.rapidRecent ? X1[0] : "Không có trường",
          ],
          [
            "Trong đó Đối tượng là BN lao/người có triệu chứng nghi ngờ AIDS",
            e.rapidRecent && e.risk ? X1[1] : "Không có trường",
          ],
          [
            "1. Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM",
            e.rapidRecent && e.risk ? ut(X1[1], X1[0]) : "—",
          ],
          ["RTRI (+) (KQ XN sinh phẩm nhanh: Nhiễm mới)", e.rapidRecent ? X1[2] : "Không có trường"],
          [
            "Trong đó Kết luận chẩn đoán nhiễm mới để trống",
            e.rapidRecent && e.recent ? X1[3] : "Không có trường",
          ],
          [
            "4. Số RTRI (+) thiếu kết luận nhiễm mới (tỷ lệ)",
            e.rapidRecent && e.recent ? ut(X1[3], X1[2]) : "—",
          ],
        ])(t.xn || [0, 0, 0, 0]),
      }),
      e.bloodSite &&
        e.consentRecent &&
        i.push({
          title: "16. Top 10 nơi lấy máu – Lao/nghi ngờ AIDS đồng ý XNNM",
          headers: ["Nơi lấy máu", "Năm phát hiện", "Số ca"],
          rows: de(t).map((l) => [l.site, l.year, l.n]),
        }),
      i.push({
        title:
          "17. Lỗi logic và cờ chất lượng (hồ sơ thô còn sống, các mục 6 và 13–15 tính trên toàn bộ hồ sơ thô)",
        headers: ["Chỉ số", "Số hồ sơ"],
        rows: [
          ...Tn.map((l, c) => [
            `${c + 1}. ${l}` + (zzAll.has(c) ? " (toàn bộ hồ sơ thô)" : ""),
            _(zzAll.has(c) ? t.lgT : t.lg, c),
          ]),
          ["Hồ sơ có ít nhất 1 lỗi logic", t.lgAny || 0],
          ["Hồ sơ dữ liệu thô có ít nhất 1 cờ (lỗi logic hoặc trùng)", t.anyF || 0],
        ],
      }),
      e.communeCurrent &&
        i.push({
          title: "18. Top 10 xã/phường có vấn đề chất lượng dữ liệu",
          headers: [
            "Xã/Phường",
            "Khu vực",
            "Còn sống",
            "% thiếu CMND/CCCD",
            "% thiếu/không rõ/không hợp lý đường lây",
            "% HTCT cần rà soát",
            "Hồ sơ có cờ",
            "% có cờ",
          ],
          rows: ge(t, n).map((l) => [
            l.commune,
            l.region,
            l.alive,
            ut(l.missId, l.alive),
            ut(l.missRoute, l.alive),
            ut(l.resReview, l.alive),
            l.flag,
            ut(l.flag, l.alive),
          ]),
        }),
      e.transferSurveillanceDate &&
        e.dx &&
        i.push({
          title: "19. Thời gian chuyển GSCB – ca mới 12 tháng gần nhất",
          headers: ["Thời gian chuyển GSCB", "Số ca", "Tỷ lệ"],
          rows: ["≤7 ngày", "8–30 ngày", "31–90 ngày", ">90 ngày"].map((l, c) => [
            l,
            _(t.dl, c),
            ut(_(t.dl, c), t.dln || 0),
          ]),
        }),
      i
    );
  }
  function mi(t, e, selected) {
    const n = e.selectedTexts(selected),
      i = e.opts
        .filter((s) => !selected.has(s.v) && (!e.groupOption || s.v !== e.groupOption.value))
        .map((s) => s.t);
    return i.length && i.length <= 2 && i.length < n.length
      ? [t, "Loại ca " + i.join(", ")]
      : [t, n.length <= 3 ? n.join(", ") : `${n.slice(0, 3).join(", ")} và ${n.length - 3} mục khác`];
  }
  function wa(t, e, n) {
    return `Số liệu chốt đến <b>${M(t)}</b> · ${e.map(([i, s]) => `${M(i)}: <b>${M(s)}</b>`).join(" · ")} · Số bản ghi trùng: <b>${w(n.t)}</b> (CCCD ${w(n.CCCD)}, CMND ${w(n.CMND)}, Ngày XNKĐ ${w(n.XNKD)})`;
  }
  class Bt {
    constructor(e, n, i, opts = false) {
      const cfg = typeof opts === "object" && opts ? opts : { search: Boolean(opts) };
      ((this.searchAlways = Boolean(cfg.search)),
        (this.groupOption = cfg.groupOption || null),
        (this.host = e),
        (this.name = n),
        (this.onChange = i),
        (this.opts = []),
        (this.sel = new Set()),
        (this.q = ""),
        (this.locked = !1),
        (this.lockedLabel = ""),
        e.classList.add("ms"),
        (e.innerHTML =
          '<button type="button" class="msBtn"><span class="t"></span><span class="c">▼</span></button><div class="msMenu"><input class="msSearch" placeholder="Tìm…" hidden><div class="msList"></div></div>'),
        (this.btn = e.querySelector(".msBtn")),
        (this.list = e.querySelector(".msList")),
        (this.search = e.querySelector(".msSearch")),
        this.search.setAttribute("aria-label", "Tìm " + n.toLowerCase()),
        (this.btn.onclick = (s) => {
          s.stopPropagation();
          if (this.locked) return;
          const a = !e.classList.contains("open");
          (document.querySelectorAll(".ms.open").forEach((r) => r.classList.remove("open")),
            a && (e.classList.add("open"), this.search.hidden || this.search.focus()));
        }),
        (e.querySelector(".msMenu").onclick = (s) => s.stopPropagation()),
        (this.search.oninput = () => {
          ((this.q = G(this.search.value)), this.draw());
        }),
        (this.list.onchange = (s) => {
          const a = s.target;
          if (a.tagName !== "INPUT") return;
          const r = this.visible();
          if (a.dataset.all) {
            a.checked ? r.forEach((o) => this.sel.add(o.v)) : r.forEach((o) => this.sel.delete(o.v));
            this.syncGroup();
          } else {
            const v = this.opts[+a.dataset.i].v;
            a.checked ? this.sel.add(v) : this.sel.delete(v);
            this.syncGroup(v, a.checked);
          }
          (this.draw(), this.onChange());
        }),
        Bt.bound ||
          ((Bt.bound = 1),
          document.addEventListener("click", () =>
            document.querySelectorAll(".ms.open").forEach((s) => s.classList.remove("open")),
          ),
          document.addEventListener("keydown", (s) => {
            s.key === "Escape" &&
              document.querySelectorAll(".ms.open").forEach((a) => a.classList.remove("open"));
          })));
    }
    groupMembers() {
      if (!this.groupOption) return [];
      return this.opts.map((o) => o.v).filter((v) => this.groupOption.isMember(v));
    }
    syncGroup(toggledValue, checked) {
      if (!this.groupOption) return;
      const gv = this.groupOption.value;
      if (!this.opts.some((o) => o.v === gv)) return;
      const members = this.groupMembers();
      if (toggledValue === gv) {
        for (const m of members) checked ? this.sel.add(m) : this.sel.delete(m);
      } else if (members.length) {
        if (members.every((m) => this.sel.has(m))) this.sel.add(gv);
        else this.sel.delete(gv);
      }
    }
    visible() {
      return this.q ? this.opts.filter((e) => e.k.includes(this.q)) : this.opts;
    }
    setOptions(e) {
      const n = this.isFullSel(),
        i = this.sel;
      this.opts = e.map((a, index) => ({ ...a, index, k: G(a.t + " " + (a.s || "")) }));
      const s = new Set(e.map((a) => a.v));
      (n
        ? (this.sel = new Set(s))
        : ((this.sel = new Set([...i].filter((a) => s.has(a)))),
          !this.sel.size && i.size && (this.sel = new Set(s))),
        (this.search.hidden = !this.searchAlways && e.length <= 8),
        this.draw());
    }
    isFullSel() {
      return !this.opts.length || this.sel.size === this.opts.length;
    }
    isAll() {
      return this.sel.size === 0 || this.sel.size === this.opts.length;
    }
    active() {
      return this.isAll() ? null : this.sel;
    }
    reset() {
      ((this.sel = new Set(this.opts.map((e) => e.v))), (this.q = ""), (this.search.value = ""), this.draw());
    }
    setLocked(locked, fallbackLabel = "") {
      this.locked = Boolean(locked);
      this.lockedLabel = fallbackLabel || "";
      this.btn.disabled = this.locked;
      this.host.classList.toggle("ms-locked", this.locked);
      if (this.locked) this.host.classList.remove("open");
      this.draw();
    }
    setSelectedValues(values) {
      const wanted = new Set(values);
      this.sel = new Set(this.opts.filter((o) => wanted.has(o.v)).map((o) => o.v));
      this.draw();
    }
    label() {
      const e = this.sel.size,
        n = this.opts.length;
      if (this.locked && !e && this.lockedLabel) return this.lockedLabel;
      if (!n) return "(Không có dữ liệu)";
      if (e === n) return `Tất cả (${n})`;
      if (!e) return "Chưa chọn — hiển thị tất cả";
      const texts = this.selectedTexts();
      const i = this.opts.filter((s) => !this.sel.has(s.v) && (!this.groupOption || s.v !== this.groupOption.value));
      if (i.length && i.length <= 2 && i.length < texts.length) return "Loại " + i.map((s) => s.t).join(", ");
      if (texts.length === 1) return texts[0];
      return `${texts.length}/${n} mục đã chọn`;
    }
    selectedTexts(selected = this.sel) {
      const group = this.groupOption;
      return this.opts.filter(({ v }) => selected.has(v) &&
        !(group && selected.has(group.value) && group.isMember(v))).map(({ t }) => t);
    }
    draw() {
      const e = this.visible(),
        n = e.filter((r) => this.sel.has(r.v)).length;
      let i = `<label class="all"><input type="checkbox" data-all="1" ${e.length && n === e.length ? "checked" : ""}> ${this.q ? "Tất cả kết quả tìm" : "Tất cả"}</label>`;
      for (const r of e)
        i += `<label><input type="checkbox" data-i="${r.index}" value="${M(r.v)}" ${this.sel.has(r.v) ? "checked" : ""}> <span>${M(r.t)}${r.s ? ` <span class="sub">${M(r.s)}</span>` : ""}</span></label>`;
      this.list.innerHTML = i;
      const s = this.list.querySelector("[data-all]");
      s && (s.indeterminate = n > 0 && n < e.length);
      const a = this.label();
      ((this.btn.querySelector(".t").textContent = a),
        (this.btn.title = a),
        this.btn.setAttribute("aria-label", this.name + ": " + a),
        this.host.classList.toggle("part", !this.isAll()));
    }
  }
  function ue(t, e, n, i, s, a, r, { label, wrap = false }) {
    t.querySelector(".ra") ||
      (t.innerHTML =
        '<div class="track"></div><div class="fill"></div><span class="val a"></span><span class="val b"></span><input type="range" step="1" class="ra"><input type="range" step="1" class="rb">');
    const o = t.querySelector(".ra"),
      l = t.querySelector(".rb"),
      c = t.querySelector(".fill"),
      h = t.querySelector(".val.a"),
      d = t.querySelector(".val.b");
    ((o.min = l.min = e), (o.max = l.max = n), ([o.value, l.value] = i()));
    o.setAttribute("aria-label", label + " bắt đầu");
    l.setAttribute("aria-label", label + " kết thúc");
    const u = () => {
        const [p, v] = i(),
          $ = Math.max(1, n - e),
          b = ((p - e) / $) * 100,
          T = ((v - e) / $) * 100;
        t.toggleAttribute("data-overlap", p === v && e !== n);
        t.toggleAttribute("data-wrap", wrap && p > v);
        o.setAttribute("aria-valuetext", a(p));
        l.setAttribute("aria-valuetext", a(v));
        c.style.setProperty("--range-start", b + "%");
        c.style.setProperty("--range-end", T + "%");
        ((c.style.left = (p <= v ? b : 0) + "%"),
          (c.style.width = (p <= v ? T - b : 100) + "%"),
          (h.style.left = b + "%"),
          (d.style.left = T + "%"),
          (h.textContent = a(p)),
          (d.textContent = p === v ? "" : a(v)));
      },
      g = (p) => {
        let v = +o.value,
          $ = +l.value;
        (!wrap && v > $ && (p === "a" ? (($ = v), (l.value = $)) : ((v = $), (o.value = v))), s(v, $), u(), r());
      };
    o.oninput = () => g("a");
    l.oninput = () => g("b");
    u();
  }
  const buildVariant = "__VARIANT__",
    pe = "__VERSION__",
    C = (t) => document.getElementById(t);
  let fi = buildVariant === "VIEN" ? "VIEN" : "TINH",
    ht = fi === "VIEN",
    activeTier = null,
    analyzedTierKey = "",
    lastKvpnMode = "";

  function getTiersRegistry() {
    if (window.__HEAD_TIERS_DATA__) return window.__HEAD_TIERS_DATA__;
    const el = C("headTiers");
    if (el && typeof el.textContent === "string" && el.textContent.trim()) {
      try {
        return JSON.parse(el.textContent);
      } catch {}
    }
    return null;
  }
  function getAllInstitutes() {
    const reg = getTiersRegistry();
    return Array.isArray(reg?.institutes?.list) ? reg.institutes.list : [];
  }
  function getTier() {
    return window.HEADTier || activeTier || null;
  }
  function getTierKey(tier) {
    if (!tier) return "";
    const a = tier.area || {};
    return [tier.id || "", a.provinceCode || "", a.communeCode || "", a.institute || ""].join("|");
  }
  function isIdentifiedExportAllowed(tier) {
    return (tier || getTier())?.config?.allowIdentifiedExports !== false;
  }
  function isReportAvailable(reportId, tier) {
    const avail = (tier || getTier())?.config?.reports?.available;
    if (!Array.isArray(avail)) return true;
    return avail.some((item) => item && item.id === reportId);
  }
  function getSelectedInstitute(tier) {
    const t = tier || getTier();
    if (!t || t.id !== "VIEN") return null;
    if (t.config?.selectedInstitute) return t.config.selectedInstitute;
    const id = t.area?.institute;
    return id ? getAllInstitutes().find((x) => x.id === id) || null : null;
  }
  function formatInstituteRegionLabel(inst) {
    if (!inst) return "Khu vực";
    const count = Array.isArray(inst.provinces) ? inst.provinces.length : 0;
    const suffix = count ? ` · ${count} tỉnh` : "";
    const presets = {
      NIHE: ["Khu vực miền Bắc", "VSDT TW"],
      IPHCM: ["KVPN", "Pasteur TP.HCM"],
      IPNT: ["Khu vực Nam Trung Bộ", "Pasteur Nha Trang"],
      TIHE: ["Khu vực Tây Nguyên", "VSDT Tây Nguyên"],
    };
    if (presets[inst.id]) {
      const [prefix, tag] = presets[inst.id];
      return `${prefix} (${tag}${suffix})`;
    }
    const tag = String(inst.shortName || inst.name || inst.id).replace(/^Viện\s+/i, "");
    const prefix = inst.regionLabel ? `Khu vực ${inst.regionLabel}` : `Khu vực ${tag}`;
    return `${prefix} (${tag}${suffix})`;
  }
  function getProvinceInstitute(tier) {
    const t = tier || getTier();
    if (!t) return getAllInstitutes().find((x) => x.id === "IPHCM") || null;
    if (t.id !== "TINH") return null;
    const code = t.area?.provinceCode ? String(t.area.provinceCode).padStart(2, "0") : "";
    const name = t.area?.provinceName ? G(t.area.provinceName) : "";
    if (!code && !name) return getAllInstitutes().find((x) => x.id === "IPHCM") || null;
    return (
      getAllInstitutes().find((inst) =>
        (inst.provinces || []).some(
          (p) => (code && String(p.code).padStart(2, "0") === code) || (name && G(p.name) === name),
        ),
      ) || null
    );
  }
  function formatProvinceShortName(name) {
    return String(name ?? "").replace(/^(Tỉnh|Thành phố)\s+/i, "").trim();
  }
  function getCompareMode(tier) {
    const t = tier || getTier();
    if (t?.id === "XA") return "XA";
    if (t?.id === "TW") return "TW";
    if (t?.id === "VIEN" || (!t && ht)) return "VIEN";
    return "TINH";
  }
  function getCompareInfo(tier) {
    const t = tier || getTier();
    const mode = getCompareMode(t);
    if (mode === "XA") {
      const provName = t?.area?.provinceName ? Rt(t.area.provinceName) : "";
      return {
        mode,
        key: "XA:" + (t?.area?.provinceCode || provName),
        title: "Số HIV còn sống, tử vong so với toàn tỉnh" + (provName ? " (" + provName + ")" : ""),
        regionLabel: "Toàn tỉnh" + (provName ? " " + provName : ""),
        localName: "Địa phương (theo bộ lọc)",
        isIphcm: false,
        inst: null,
      };
    }
    if (mode === "TW") {
      return {
        mode,
        key: "TW",
        title: "Số HIV còn sống, tử vong so với cả nước",
        regionLabel: "",
        localName: "Địa phương (theo bộ lọc)",
        isIphcm: false,
        inst: null,
      };
    }
    if (mode === "VIEN") {
      const inst = getSelectedInstitute(t);
      const regionLabel = inst ? formatInstituteRegionLabel(inst) : "Khu vực của Viện (theo bộ lọc)";
      return {
        mode,
        key: "VIEN:" + (inst?.id || ""),
        title: "Số HIV còn sống, tử vong: Khu vực so với cả nước",
        regionLabel,
        localName: regionLabel,
        isIphcm: inst?.id === "IPHCM",
        inst,
      };
    }
    const inst = getProvinceInstitute(t);
    const isIphcm = !inst || inst.id === "IPHCM";
    const provName = t?.area?.provinceName ? formatProvinceShortName(t.area.provinceName) : "";
    return {
      mode: "TINH",
      key: "TINH:" + (inst?.id || "IPHCM"),
      title: "Số HIV còn sống, tử vong: Tỉnh so với khu vực và cả nước",
      regionLabel: inst ? formatInstituteRegionLabel(inst) : "KVPN",
      localName: provName ? `${provName} (theo bộ lọc)` : "Tỉnh (theo bộ lọc)",
      isIphcm,
      inst,
    };
  }
  function getTierMeta(tier) {
    const t = tier || getTier();
    if (!t) {
      return {
        id: fi,
        label: ht ? "Bản VIỆN" : "Bản TỈNH",
        shortLabel: ht ? "Bản VIỆN" : "Bản TỈNH",
        areaLabel: "",
        fullLabel: ht ? "Bản VIỆN" : "Bản TỈNH",
        compareLabel: ht ? "Khu vực của Viện so với cả nước" : "So với khu vực và cả nước",
      };
    }
    const a = t.area || {};
    let areaLabel = "";
    if (t.id === "XA") {
      areaLabel = [a.communeName, a.provinceName].filter(Boolean).join(", ");
    } else if (t.id === "TINH") {
      areaLabel = a.provinceName || "";
    } else if (t.id === "VIEN") {
      const inst = getSelectedInstitute(t);
      areaLabel = inst ? inst.name : a.institute || "";
    } else if (t.id === "TW") {
      areaLabel = "Toàn quốc (34 tỉnh/TP · 4 Viện)";
    }
    const label = t.config?.label || t.id;
    const shortLabel = t.config?.shortLabel || label;
    return {
      id: t.id,
      label,
      shortLabel,
      areaLabel,
      fullLabel: areaLabel ? `${label} — ${areaLabel}` : label,
      compareLabel: t.config?.scope?.compareUnitLabel || "",
    };
  }
  function matchProvinceNameOrCode(provName, provCode, targetName, targetCode) {
    if (targetName && provName && provName !== X && G(provName) === G(targetName)) return true;
    if (targetCode && provCode && (!provName || provName === X)) {
      return String(provCode).padStart(2, "0") === String(targetCode).padStart(2, "0");
    }
    return false;
  }
  function matchCommuneNameOrCode(commName, commCode, targetName, targetCode) {
    if (targetName && commName && commName !== X) {
      const k1 = ee(commName);
      const k2 = ee(targetName);
      if (k1[0] === k2[0] || k1[1] === k2[1] || k1[2] === k2[2]) return true;
    }
    if (targetCode && commCode && String(commCode) === String(targetCode)) return true;
    return false;
  }
  function isInTierScope(rec, tier) {
    const t = tier || activeTier;
    if (!t || t.id === "TW") return true;
    const a = t.area || {};
    if (t.id === "TINH") {
      return matchProvinceNameOrCode(rec.province, rec.provinceCode, a.provinceName, a.provinceCode);
    }
    if (t.id === "XA") {
      return (
        matchProvinceNameOrCode(rec.province, rec.provinceCode, a.provinceName, a.provinceCode) &&
        matchCommuneNameOrCode(rec.commune, rec.communeCode, a.communeName, a.communeCode)
      );
    }
    if (t.id === "VIEN") {
      const inst = getSelectedInstitute(t);
      if (!inst || !Array.isArray(inst.provinces)) return true;
      return inst.provinces.some((p) => matchProvinceNameOrCode(rec.province, rec.provinceCode, p.name, p.code));
    }
    return true;
  }
  function isInTierBenchScope(rec, tier) {
    const t = tier || activeTier;
    if (!t || t.id === "TW") return true;
    if (t.id === "XA") {
      const a = t.area || {};
      return matchProvinceNameOrCode(rec.province, rec.provinceCode, a.provinceName, a.provinceCode);
    }
    return isInTierScope(rec, t);
  }
  function buildInstituteComparisonRows(agg) {
    const insts = getAllInstitutes();
    if (!insts.length) return [];
    const byId = new Map();
    const provToInst = new Map();
    for (const inst of insts) {
      byId.set(inst.id, {
        id: inst.id,
        name: inst.name,
        shortName: inst.shortName || inst.name,
        regionLabel: inst.regionLabel || "",
        assignedProvinces: (inst.provinces || []).length,
        activeProvinces: 0,
        total: 0,
        alive: 0,
        dead: 0,
      });
      for (const p of inst.provinces || []) {
        provToInst.set(G(p.name), inst.id);
      }
    }
    let unmapped = null;
    for (const [provName, counts] of Object.entries(agg?.P || {})) {
      const tot = counts[0] || 0;
      const alv = counts[1] || 0;
      const dead = counts[2] || 0;
      const instId = provName && provName !== X ? provToInst.get(G(provName)) : null;
      if (instId && byId.has(instId)) {
        const row = byId.get(instId);
        row.total += tot;
        row.alive += alv;
        row.dead += dead;
        if (tot > 0) row.activeProvinces++;
      } else if (tot > 0) {
        unmapped ||= {
          id: "OTHER",
          name: "Chưa xác định Viện / địa bàn",
          shortName: "Chưa xác định",
          regionLabel: "",
          assignedProvinces: 0,
          activeProvinces: 0,
          total: 0,
          alive: 0,
          dead: 0,
        };
        unmapped.total += tot;
        unmapped.alive += alv;
        unmapped.dead += dead;
        unmapped.activeProvinces++;
      }
    }
    const rows = insts.map((inst) => byId.get(inst.id));
    if (unmapped) rows.push(unmapped);
    return rows;
  }
  function applyTierUiToShell(tier) {
    const t = tier || getTier();
    activeTier = t;
    const legacy = t?.config?.scope?.legacyVariant;
    if (legacy === "TINH" || legacy === "VIEN") fi = legacy;
    else if (buildVariant === "TINH" || buildVariant === "VIEN") fi = buildVariant;
    else fi = "TINH";
    ht = fi === "VIEN";

    const meta = getTierMeta(t);
    const sub = C("appSubtitle");
    if (sub) {
      sub.textContent =
        "HIV Epidemic Analytics Dashboard · " +
        meta.shortLabel +
        (meta.areaLabel ? " (" + meta.areaLabel + ")" : "") +
        " · v" +
        pe +
        " · Hoạt động ngoại tuyến · Xử lý dữ liệu cục bộ";
    }

    const cmp = getCompareInfo(t);
    const modeChanged = lastKvpnMode !== cmp.key;
    const kvpnTitle = C("kvpnTitle");
    const natRow = C("natInputs");
    const regRow = C("kvpnInputs");
    const natLevelLbl = C("natLevelLabel");
    const regLevelLbl = C("kvpnLevelLabel");
    const natAliveIn = C("natAlive");
    const natDeadIn = C("natDead");
    const natDateIn = C("natDate");
    const aliveWrap = C("kvpnAliveWrap");
    const deadWrap = C("kvpnDeadWrap");
    const aliveLbl = C("kvpnAliveLabel");
    const deadLbl = C("kvpnDeadLabel");
    const aliveIn = C("kvpnAlive");
    const deadIn = C("kvpnDead");
    const refDate = C("kvpnDate");
    const refDateWrap = C("kvpnDateWrap") || refDate?.parentElement;
    const cutoff = reportLifeCutoff();
    const cutoffIso = cutoff ? me(cutoff) : "";

    if (kvpnTitle) kvpnTitle.textContent = cmp.title;
    if (natLevelLbl) natLevelLbl.textContent = "Cả nước";
    if (aliveLbl) aliveLbl.textContent = "Còn sống";
    if (deadLbl) deadLbl.textContent = "Tử vong";

    if (cmp.mode === "XA") {
      if (natRow) natRow.hidden = true;
      if (regRow) regRow.hidden = false;
      if (regLevelLbl) regLevelLbl.textContent = cmp.regionLabel;
      if (aliveWrap) aliveWrap.hidden = false;
      if (deadWrap) deadWrap.hidden = false;
      if (refDateWrap) refDateWrap.hidden = true;
      if (aliveIn) {
        aliveIn.readOnly = true;
        aliveIn.placeholder = "";
      }
      if (deadIn) {
        deadIn.readOnly = true;
        deadIn.placeholder = "";
      }
    } else if (cmp.mode === "VIEN" || cmp.mode === "TW") {
      if (natRow) natRow.hidden = false;
      if (regRow) regRow.hidden = true;
      if (natAliveIn) {
        natAliveIn.readOnly = false;
        natAliveIn.placeholder = "Nhập số liệu";
        if (modeChanged) natAliveIn.value = "";
      }
      if (natDeadIn) {
        natDeadIn.readOnly = false;
        natDeadIn.placeholder = "Nhập số liệu";
        if (modeChanged) natDeadIn.value = "";
      }
      if (natDateIn && modeChanged) {
        natDateIn.value = cutoffIso;
        natAutoDate = cutoffIso;
      }
    } else {
      if (natRow) natRow.hidden = false;
      if (regRow) regRow.hidden = false;
      if (regLevelLbl) regLevelLbl.textContent = cmp.regionLabel;
      if (aliveWrap) aliveWrap.hidden = false;
      if (deadWrap) deadWrap.hidden = false;
      if (refDateWrap) refDateWrap.hidden = false;
      if (natAliveIn) {
        natAliveIn.readOnly = false;
        natAliveIn.placeholder = "Nhập số liệu";
        if (modeChanged) natAliveIn.value = "";
      }
      if (natDeadIn) {
        natDeadIn.readOnly = false;
        natDeadIn.placeholder = "Nhập số liệu";
        if (modeChanged) natDeadIn.value = "";
      }
      if (natDateIn && modeChanged) {
        natDateIn.value = cutoffIso;
        natAutoDate = cutoffIso;
      }
      if (aliveIn) {
        aliveIn.readOnly = false;
        aliveIn.placeholder = cmp.isIphcm ? "" : "Nhập số liệu";
        if (modeChanged) aliveIn.value = cmp.isIphcm ? "151394" : "";
      }
      if (deadIn) {
        deadIn.readOnly = false;
        deadIn.placeholder = cmp.isIphcm ? "" : "Nhập số liệu";
        if (modeChanged) deadIn.value = cmp.isIphcm ? "47977" : "";
      }
      if (refDate && modeChanged) {
        refDate.value = cutoffIso;
        kvpnAutoDate = cutoffIso;
      }
    }
    lastKvpnMode = cmp.key;

    const instCard = C("instituteCompareCard");
    if (instCard) instCard.hidden = t?.id !== "TW";

    const rTitle = C("regionChartTitle");
    const thTitle = C("topHighTitle");
    const thSub = C("topHighSub");
    const tlTitle = C("topLowTitle");
    const tlSub = C("topLowSub");
    const ctTitle = C("communeTrendTitle");
    if (t?.id === "XA") {
      if (rTitle) rTitle.textContent = "Phân bố người nhiễm theo khu vực tỉnh cũ (toàn tỉnh)";
      if (thTitle) thTitle.textContent = "Top 5 xã, phường cao nhất trong tỉnh";
      if (tlTitle) tlTitle.textContent = "5 xã, phường thấp nhất trong tỉnh";
      const xaNote = "So sánh với toàn tỉnh và các xã/phường cùng tỉnh (không áp dụng khóa xã, có áp dụng lọc quần thể).";
      if (thSub) { thSub.textContent = xaNote; thSub.hidden = false; }
      if (tlSub) { tlSub.textContent = xaNote; tlSub.hidden = false; }
      if (ctTitle) ctTitle.textContent = "Xu hướng số ca HIV mới phát hiện tại các xã, phường trọng điểm trong tỉnh";
    } else if (t?.id === "VIEN") {
      const isIphcm = !t.area?.institute || t.area.institute === "IPHCM";
      if (rTitle) rTitle.textContent = "Phân bố người nhiễm theo Tỉnh/thành phố";
      if (thTitle) thTitle.textContent = isIphcm ? "Phân bố người nhiễm ở khu vực Đông Nam Bộ" : "Top 5 Tỉnh/TP có số ca nhiễm cao nhất trong khu vực";
      if (tlTitle) tlTitle.textContent = isIphcm ? "Phân bố người nhiễm ở khu vực Tây Nam Bộ" : "5 Tỉnh/TP có số ca nhiễm thấp nhất trong khu vực";
      const vienNote = "So sánh vùng: không áp dụng lọc địa bàn, có áp dụng lọc giới/tuổi/đối tượng/cư trú.";
      if (thSub) { thSub.textContent = isIphcm ? vienNote : ""; thSub.hidden = !isIphcm; }
      if (tlSub) { tlSub.textContent = isIphcm ? vienNote : ""; tlSub.hidden = !isIphcm; }
      if (ctTitle) ctTitle.textContent = "Xu hướng số ca HIV mới phát hiện tại tỉnh/thành phố";
    } else if (t?.id === "TW") {
      if (rTitle) rTitle.textContent = "Phân bố người nhiễm theo Tỉnh/thành phố (toàn quốc)";
      if (thTitle) thTitle.textContent = "Top 5 Tỉnh/TP có số ca nhiễm cao nhất toàn quốc";
      if (tlTitle) tlTitle.textContent = "5 Tỉnh/TP có số ca nhiễm thấp nhất toàn quốc";
      if (thSub) { thSub.textContent = ""; thSub.hidden = true; }
      if (tlSub) { tlSub.textContent = ""; tlSub.hidden = true; }
      if (ctTitle) ctTitle.textContent = "Xu hướng số ca HIV mới phát hiện tại tỉnh/thành phố";
    } else {
      if (rTitle) rTitle.textContent = "Phân bố người nhiễm theo khu vực tỉnh cũ";
      if (thTitle) thTitle.textContent = "Xã, phường có số ca nhiễm cao nhất";
      if (tlTitle) tlTitle.textContent = "Xã, phường có số ca nhiễm thấp nhất";
      if (thSub) { thSub.textContent = ""; thSub.hidden = true; }
      if (tlSub) { tlSub.textContent = ""; tlSub.hidden = true; }
      if (ctTitle) ctTitle.textContent = "Xu hướng số ca HIV mới phát hiện tại các xã, phường trọng điểm";
    }

    const isXa = t?.id === "XA";
    const allowId = isIdentifiedExportAllowed(t);
    const allowMinutes = allowId && isReportAvailable("bien_ban_v29", t);
    const exBtn = C("excelBtn");
    if (exBtn) {
      exBtn.textContent = isXa ? "Xuất Excel (mẫu xã rút gọn)" : "Xuất Excel (bộ bảng số)";
      exBtn.title = isXa
        ? "Xuất mẫu báo cáo rút gọn tuyến xã ra Excel (1–2 trang, không định danh)."
        : "Xuất toàn bộ bộ bảng số báo cáo ra Excel (19 bảng).";
      let tWordBtn = C("tierWordBtn");
      if (!tWordBtn && exBtn.parentElement) {
        tWordBtn = document.createElement("button");
        tWordBtn.type = "button";
        tWordBtn.className = "btn navy";
        tWordBtn.id = "tierWordBtn";
        tWordBtn.textContent = "Xuất báo cáo Word (.docx)";
        tWordBtn.title = "Xuất mẫu báo cáo tình hình dịch HIV/AIDS theo thể thức NĐ30 ra Word (.docx, không định danh).";
        tWordBtn.onclick = () => openTierReportDialog("docx");
        exBtn.insertAdjacentElement("beforebegin", tWordBtn);
      }
      if (tWordBtn) {
        tWordBtn.hidden = isXa;
        tWordBtn.disabled = isXa;
      }
      let tExcelBtn = C("tierExcelBtn");
      if (!tExcelBtn && exBtn.parentElement) {
        tExcelBtn = document.createElement("button");
        tExcelBtn.type = "button";
        tExcelBtn.className = "btn navy";
        tExcelBtn.id = "tierExcelBtn";
        tExcelBtn.textContent = "Xuất báo cáo Excel";
        tExcelBtn.title = "Xuất mẫu báo cáo tình hình dịch HIV/AIDS theo thể thức NĐ30 ra Excel (sheet Bao_cao in A4 kèm từng bảng số, không định danh).";
        tExcelBtn.onclick = () => openTierReportDialog("xlsx");
        if (tWordBtn) tWordBtn.insertAdjacentElement("afterend", tExcelBtn);
        else exBtn.insertAdjacentElement("beforebegin", tExcelBtn);
      }
      if (tExcelBtn) {
        tExcelBtn.hidden = isXa;
        tExcelBtn.disabled = isXa;
      }
      let wBtn = C("xaWordBtn");
      if (!wBtn && exBtn.parentElement) {
        wBtn = document.createElement("button");
        wBtn.type = "button";
        wBtn.className = "btn navy";
        wBtn.id = "xaWordBtn";
        wBtn.textContent = "Xuất Word (.docx)";
        wBtn.title = "Xuất mẫu báo cáo rút gọn tuyến xã ra Word (.docx) theo thể thức NĐ30 (1–2 trang, không định danh).";
        wBtn.onclick = () => exportXaWordReport();
        exBtn.insertAdjacentElement("afterend", wBtn);
      }
      if (wBtn) {
        wBtn.hidden = !isXa;
        wBtn.disabled = !isXa;
      }
    }
    const qBtn = C("qListExportBtn");
    if (qBtn) {
      qBtn.hidden = !allowId;
      qBtn.disabled = !allowId;
    }
    const mBtn = C("minutesBtn");
    if (mBtn) {
      mBtn.hidden = !allowMinutes;
      mBtn.disabled = !allowMinutes;
    }
    const rNote = C("reportTierNote");
    if (rNote) {
      rNote.textContent = isXa
        ? "Tuyến xã: nút Xuất Word (.docx) và Xuất Excel xuất mẫu báo cáo rút gọn tuyến xã (1–2 trang, thể thức NĐ30, không định danh)."
        : allowId
          ? "Nút Xuất báo cáo Word/Excel xuất báo cáo tổng hợp theo thể thức NĐ30 (không định danh); nút Xuất Excel (bộ bảng số) xuất bộ 19 bảng. Các bảng dùng chung dữ liệu đã lọc trùng, cùng Bộ lọc chung và kỳ báo cáo với Dashboard. Biên bản hiện tại nhận dữ liệu trong bộ nhớ, không lưu ra tệp."
          : "Chế độ tổng hợp (" + meta.shortLabel + "): nút Xuất báo cáo Word/Excel xuất báo cáo tổng hợp theo thể thức NĐ30 (không định danh); đã tắt xuất danh sách có định danh và biên bản chi tiết ca bệnh.";
    }
    if (!allowId) {
      document.querySelectorAll("#qualityContent .qListBtn").forEach((btn) => btn.remove());
      const qModal = C("qListModal");
      if (qModal) qModal.classList.remove("on");
    }
  }
  function updateTierScopeUi() {
    const bar = C("tierScopeBar");
    const notice = C("tierScopeNotice");
    const t = activeTier;
    const meta = getTierMeta(t);
    if (bar) {
      if (!t) {
        bar.hidden = true;
      } else {
        let txt = "";
        if (t.id === "XA") {
          txt = "🔒 Phạm vi tuyến xã: " + meta.areaLabel + " (khóa Tỉnh & Xã) · " + meta.compareLabel;
        } else if (t.id === "TINH") {
          txt = "🔒 Phạm vi tuyến tỉnh: " + meta.areaLabel + " (khóa Tỉnh/TP) · " + meta.compareLabel;
        } else if (t.id === "VIEN") {
          const inst = getSelectedInstitute(t);
          txt =
            "🔒 Phạm vi tuyến Viện: " +
            meta.areaLabel +
            (inst ? " (" + inst.provinces.length + " tỉnh/TP theo QĐ 1108/QĐ-BYT)" : "") +
            " · " +
            meta.compareLabel;
        } else {
          txt = "Phạm vi tuyến Trung ương: Toàn quốc (34 tỉnh/TP · 4 khu vực Viện theo QĐ 1108/QĐ-BYT)";
        }
        bar.textContent = txt;
        bar.hidden = false;
      }
    }
    if (notice) {
      if (!t || !j.length) {
        notice.hidden = true;
      } else {
        const outDedup = j.filter((r) => !isInTierScope(r, t)).length;
        const outRaw = dt.filter((r) => !isInTierScope(r, t)).length;
        if (outDedup > 0 || outRaw > 0) {
          notice.textContent =
            "⚠ File HIV INFO có " +
            w(outDedup) +
            " hồ sơ đã lọc trùng (" +
            w(outRaw) +
            " bản ghi thô) nằm ngoài phạm vi " +
            meta.shortLabel +
            (meta.areaLabel ? " (" + meta.areaLabel + ")" : "") +
            ". Các ca ngoài phạm vi không bị tự động xóa khỏi tệp gốc, chỉ ẩn khỏi phân tích theo tuyến.";
          notice.hidden = false;
        } else {
          notice.hidden = true;
        }
      }
    }
  }
  function applyTierScopeToControls() {
    if (!K.province || !K.region || !K.communeKey) return;
    K.province.setLocked(false);
    K.region.setLocked(false);
    K.communeKey.setLocked(false);
    const t = activeTier;
    if (!t) {
      updateTierScopeUi();
      return;
    }
    const a = t.area || {};
    if (t.id === "TINH") {
      const matched = K.province.opts
        .filter((o) => matchProvinceNameOrCode(o.v, null, a.provinceName, a.provinceCode))
        .map((o) => o.v);
      K.province.setSelectedValues(matched);
      K.province.setLocked(true, (a.provinceName || "Tỉnh đã chọn") + " (0 ca trong file)");
      In();
    } else if (t.id === "XA") {
      const matchedP = K.province.opts
        .filter((o) => matchProvinceNameOrCode(o.v, null, a.provinceName, a.provinceCode))
        .map((o) => o.v);
      K.province.setSelectedValues(matchedP);
      K.province.setLocked(true, (a.provinceName || "Tỉnh đã chọn") + " (0 ca trong file)");
      In();
      const matchedC = K.communeKey.opts
        .filter((o) => matchCommuneNameOrCode(o.t, null, a.communeName, a.communeCode))
        .map((o) => o.v);
      K.communeKey.setSelectedValues(matchedC);
      K.communeKey.setLocked(true, (a.communeName || "Xã đã chọn") + " (0 ca trong file)");
      K.region.setLocked(true);
    } else if (t.id === "VIEN") {
      const inScopeProvs = _t(
        j.filter((r) => isInTierScope(r, t)),
        "province",
      )
        .sort((s, b) => (s === X) - (b === X) || rt(s, b))
        .map((s) => ({ v: s, t: s }));
      K.province.opts = [];
      K.province.setOptions(inScopeProvs);
      In();
    }
    updateTierScopeUi();
  }
  function inferFileFilters(name) {
    const ext = (String(name || "").match(/\.([a-z0-9]+)$/i)?.[1] || "").toLowerCase();
    const map = {
      xlsx: { name: "Excel Workbook", extensions: ["xlsx"] },
      pptx: { name: "PowerPoint Presentation", extensions: ["pptx"] },
      html: { name: "HTML Document", extensions: ["html"] },
      htm: { name: "HTML Document", extensions: ["html", "htm"] },
      docx: { name: "Word Document", extensions: ["docx"] },
      json: { name: "JSON File", extensions: ["json"] },
    };
    return map[ext] ? [map[ext]] : undefined;
  }
  async function saveExportFile(name, bytes, mime) {
    const api = window.dashboardAPI;
    if (api && typeof api.chooseSavePath === "function" && typeof api.writeFile === "function") {
      const chosen = await api.chooseSavePath(name, inferFileFilters(name));
      if (!chosen || chosen.canceled) return { saved: false, canceled: true, viaIpc: true, filePath: "" };
      if (!chosen.ok || !chosen.filePath) throw new Error(chosen.error || "Không chọn được nơi lưu tệp.");
      let payloadBytes;
      if (typeof bytes === "string") {
        payloadBytes = new TextEncoder().encode(bytes);
      } else if (bytes instanceof Blob) {
        payloadBytes = new Uint8Array(await bytes.arrayBuffer());
      } else if (bytes instanceof ArrayBuffer) {
        payloadBytes = new Uint8Array(bytes);
      } else if (ArrayBuffer.isView(bytes)) {
        payloadBytes = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      } else {
        payloadBytes = new Uint8Array(bytes || 0);
      }
      const res = await api.writeFile({ filePath: chosen.filePath, bytes: payloadBytes });
      if (!res || !res.ok) throw new Error(res?.error || "Không thể ghi tệp.");
      return { saved: true, canceled: false, viaIpc: true, filePath: chosen.filePath };
    }
    if (api && typeof api.chooseSavePath === "function" && typeof api.writeDashboard === "function" && /\.html?$/i.test(name)) {
      const chosen = await api.chooseSavePath(name, inferFileFilters(name));
      if (!chosen || chosen.canceled) return { saved: false, canceled: true, viaIpc: true, filePath: "" };
      if (!chosen.ok || !chosen.filePath) throw new Error(chosen.error || "Không chọn được nơi lưu tệp.");
      const html = typeof bytes === "string" ? bytes : bytes instanceof Blob ? await bytes.text() : new TextDecoder().decode(bytes);
      const res = await api.writeDashboard({ filePath: chosen.filePath, html });
      if (!res || !res.ok) throw new Error(res?.error || "Không thể ghi tệp.");
      return { saved: true, canceled: false, viaIpc: true, filePath: chosen.filePath };
    }
    const defaultMime =
      mime ||
      (/\.xlsx$/i.test(name)
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : /\.pptx$/i.test(name)
          ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
          : /\.html?$/i.test(name)
            ? "text/html;charset=utf-8"
            : /\.json$/i.test(name)
              ? "application/json;charset=utf-8"
              : "application/octet-stream");
    const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: defaultMime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { saved: true, canceled: false, viaIpc: false, filePath: name };
  }
  let j = [],
    dt = [],
    secRemovedRecs = [],
    secRemovedTotal = 0,
    secKeepMode = !1,
    dateFormatWarnings = [],
    Xt = {},
    vi = [],
    nn = new Map(),
    zzDedupMaster = new Map(),
    Mn = new Set(),
    zzCccdConflict = new Map(),
    zzSuspectHtnsg = { groups: [], bySrc: new Map(), groupCount: 0, recordCount: 0 },
    Nn = null,
    rawDedupCache = null,
    rawBySrc = new Map(),
    baselineRemovedSrcs = new Set(),
    baselineAudit = [],
    dedupExclusions = [],
    dedupUnmergedSrcs = [],
    dedupUnmergedCount = 0,
    dedupPending = new Map(),
    dedupRevealAllowed = !1,
    dedupFilterStep = "ALL",
    dedupSearchQuery = "",
    dedupPage = 1,
    dedupImportNote = "",
    dedupImportError = !1;
  const dedupUnmergeLabel = () =>
    dedupUnmergedCount > 0
      ? `Đã gỡ ${w(dedupUnmergedCount)} bản ghi khỏi gộp trùng theo quyết định người dùng`
      : "";
  const me = (t) =>
    yt(t)
      ? `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`
      : "";
  let fe = 0,
    yi = 0,
    Dn = new Date(),
    z = null,
    ve = "",
    en = null,
    qn = new Dt(),
    an = new Map(),
    ye = !1;
  const Ln = () => new Promise((t) => setTimeout(t, 0)),
    yt = (t) => t instanceof Date && !isNaN(t),
    sn = (t) => fmtDateVi(t, "–");
  function Ta(t, e) {
    let n = -1 / 0;
    for (const i of t) {
      const s = e(i);
      s > n && (n = s);
    }
    return n;
  }
  function xi(t) {
    return [...t.entries()].sort((e, n) => n[1] - e[1] || rt(e[0], n[0]));
  }
  function bi(t, e) {
    const n = new Map();
    for (const i of t) {
      const s = e(i);
      n.set(s, (n.get(s) || 0) + 1);
    }
    return n;
  }
  function st(t) {
    C("status").innerHTML = t;
  }
  function xe(t) {
    return G(t)
      .replace(/[“”"'`]/g, "")
      .replace(/[^a-z0-9]/g, "");
  }
  function P(t, e) {
    for (const n of e) {
      const i = xe(n),
        s = t.find((a) => xe(a) === i);
      if (s) return s;
    }
    return "";
  }
  /* @date-parser:start */
  const HEADDateUtils = (() => {
    function cleanDateText(t) {
      return String(t ?? "")
        .replace(/[\uFEFF\u200B-\u200D]/g, "")
        .replace(/\u00A0/g, " ")
        .trim();
    }
    function makeValidLocalDate(y, m, d) {
      if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
      if (y < 1900 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return null;
      const dt = new Date(y, m - 1, d);
      if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
      return dt;
    }
    function isValidTimeSuffix(raw) {
      const s = cleanDateText(raw);
      if (!s) return true;
      const m = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(?:\s*(AM|PM))?(?:\s*(?:Z|[+-]\d{2}:?\d{2}))?$/i.exec(s);
      if (!m) return false;
      const hh = +m[1],
        mm = +m[2],
        ss = m[3] == null ? 0 : +m[3],
        ampm = m[4];
      if (mm > 59 || ss > 59) return false;
      if (ampm) return hh >= 1 && hh <= 12;
      return hh >= 0 && hh <= 23;
    }
    function isDateObj(t) {
      return t instanceof Date || Object.prototype.toString.call(t) === "[object Date]";
    }
    function parseViDate(t, opts) {
      if (t == null || t === "") return null;
      if (isDateObj(t)) {
        return isNaN(t.getTime()) ? null : makeValidLocalDate(t.getFullYear(), t.getMonth() + 1, t.getDate());
      }
      if (typeof t === "number") {
        if (!Number.isFinite(t)) return null;
        const date1904 = Boolean(opts && opts.date1904);
        const serial = Math.floor(t);
        if (serial < (date1904 ? 0 : 1) || serial > 2958465 || (!date1904 && serial === 60)) return null;
        const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, serial < 60 ? 31 : 30);
        const u = new Date(epoch + serial * 86400000);
        return makeValidLocalDate(u.getUTCFullYear(), u.getUTCMonth() + 1, u.getUTCDate());
      }
      const e = cleanDateText(t);
      if (!e) return null;
      if (/^\d{5,7}(?:\.\d+)?$/.test(e)) return parseViDate(Number(e), opts);
      const iso = /^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})(?:[T\s]+(.+))?$/.exec(e);
      if (iso) {
        if (iso[4] && !isValidTimeSuffix(iso[4])) return null;
        return makeValidLocalDate(+iso[1], +iso[2], +iso[3]);
      }
      const dmy4 = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:[T\s]+(.+))?$/.exec(e);
      if (dmy4) {
        if (dmy4[4] && !isValidTimeSuffix(dmy4[4])) return null;
        return makeValidLocalDate(+dmy4[3], +dmy4[2], +dmy4[1]);
      }
      const dmy2 = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2})(?:[T\s]+(.+))?$/.exec(e);
      if (dmy2) {
        if (dmy2[4] && !isValidTimeSuffix(dmy2[4])) return null;
        const yy = +dmy2[3];
        const fullYear = yy <= 49 ? 2000 + yy : 1900 + yy;
        return makeValidLocalDate(fullYear, +dmy2[2], +dmy2[1]);
      }
      return null;
    }
    function detectDateFormatIssue(val) {
      if (val == null || val === "" || isDateObj(val) || typeof val === "number") return null;
      const e = cleanDateText(val);
      if (!e) return null;
      if (/^(không rõ|chưa rõ|không xác định|chưa xác định|không có thông tin|không có|chưa có|na|n\/a|null|none|[-–—]+)$/i.test(e)) {
        return null;
      }
      if (parseViDate(e)) return null;
      if (/^\d{4,6}(?:\.\d+)?$/.test(e)) return null;
      const m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})(?:[T\s]+.+)?$/.exec(e);
      if (m) {
        const p1 = +m[1],
          p2 = +m[2];
        if (p1 >= 1 && p1 <= 12 && p2 >= 13 && p2 <= 31) return { kind: "mmdd" };
        return { kind: "invalid_calendar" };
      }
      return { kind: "unrecognized" };
    }
    function inspectDateColumns(rows, cols) {
      const checks = [
        ["dx", "Ngày XN khẳng định"],
        ["arv", "Ngày điều trị ARV"],
        ["death", "Ngày tử vong"],
        ["aidsDate", "Ngày chẩn đoán AIDS"],
        ["transferSurveillanceDate", "Ngày chuyển GSCB"],
      ];
      const out = [];
      for (const [field, label] of checks) {
        const colName = cols && cols[field];
        if (!colName) continue;
        let mmddCount = 0,
          invalidCount = 0;
        for (let idx = 0; idx < rows.length; idx++) {
          const issue = detectDateFormatIssue(rows[idx][colName]);
          if (!issue) continue;
          if (issue.kind === "mmdd") mmddCount++;
          else invalidCount++;
        }
        if (mmddCount > 0 || invalidCount > 0) {
          out.push({ field, colName, label, mmddCount, invalidCount });
        }
      }
      return out;
    }
    function isSecondaryCaseValue(val) {
      const e = cleanDateText(val);
      if (!e) return false;
      const norm = e
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/gi, "d")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      return norm === "caphu";
    }
    return Object.freeze({
      parseViDate,
      detectDateFormatIssue,
      inspectDateColumns,
      isSecondaryCaseValue,
    });
  })();
  if (typeof window !== "undefined") window.HEADDateUtils = HEADDateUtils;
  /* @date-parser:end */
  const bt = HEADDateUtils.parseViDate;
  function Ci(t, e) {
    if (!t || !e) return "Không rõ";
    const n = e.getFullYear() - t;
    return n < 15 ? "<15" : n < 20 ? "15–19" : n < 25 ? "20–24" : n < 50 ? "25–49" : "50+";
  }
  function be(t, e) {
    if (!t || !e) return "Không rõ";
    const n = e.getFullYear() - t;
    return n < 18 ? "<18" : n < 30 ? "18–29" : n < 45 ? "30–44" : n < 60 ? "45–59" : n < 75 ? "60–74" : "75+";
  }
  function Ce(t) {
    const e = H(t);
    return ["PNMT. Giai đoạn chuyển dạ, đẻ", "PNMT. Thời kỳ mang thai", "Phụ nữ mang thai"].includes(e)
      ? "PNMT"
      : e === "Người có quan hệ tình dục đồng giới"
        ? "MSM"
        : !e || e === "Không rõ"
          ? "Không rõ"
          : e;
  }
  function $i(t) {
    const e = String(t || "");
    return e === "MSM" || /\bmsm\b/i.test(e) || /quan hệ tình dục đồng giới/i.test(e);
  }
  function $e(t) {
    const e = H(t);
    if (!e) return "Không rõ";
    const n = at(e);
    return n.indexOf("ma1") === 0 ||
      n.includes("layquaduongmau") ||
      n.includes("tiemchichmatuy") ||
      n.includes("truyenmau") ||
      n.includes("tainannghenghiep")
      ? "Đường máu"
      : n.indexOf("ma2") === 0 ||
          n.includes("layquaduongtinhduc") ||
          n.includes("tinhducdonggioi") ||
          n.includes("tinhduckhacgioi")
        ? "Tình dục"
        : n.indexOf("ma3") === 0 || n.includes("metruyensangcon")
          ? "Mẹ truyền sang con"
          : "Không rõ";
  }
  const wt = (t) => /^(còn sống|alive)$/i.test(H(t)),
    ke = (t) => /^(tuvong|datuvong|dachet|dead)$/.test(at(t)),
    Pn = {},
    we = {};
  function on(t, e) {
    return Pn[t + e]
      ? Pn[t + e]
      : (Pn[t + e] = (async () => {
          const n = C("pl_" + t);
          if (!n) throw Error("Thiếu gói dữ liệu " + t);
          if (typeof DecompressionStream > "u")
            throw Error("Trình duyệt quá cũ: cần Chrome/Edge 80 trở lên.");
          const i = atob(n.textContent.trim()),
            s = new Uint8Array(i.length);
          for (let r = 0; r < i.length; r++) s[r] = i.charCodeAt(r);
          const a = await new Response(
            new Blob([s]).stream().pipeThrough(new DecompressionStream("gzip")),
          ).arrayBuffer();
          return e === "bin" ? new Uint8Array(a) : new TextDecoder().decode(a);
        })());
  }
  function rn(t) {
    return (
      we[t] ||
      (we[t] = on(t, "text").then((e) => {
        const n = document.createElement("script");
        ((n.textContent = e), document.head.appendChild(n), n.remove());
      }))
    );
  }
  async function Te() {
    if (ye) return;
    const t = JSON.parse(await on("maprows", "text"));
    for (const e of t)
      (qn.add(G(e[0]), e[1], e[2]),
        e[3] && e[4] && an.set(String(e[3]).trim() + "|" + String(e[4]).trim(), e[2]));
    ye = !0;
  }
  let Se = null;
  function Me() {
    return (
      Se ||
      (Se = rn("chart").then(() => {
        window.ChartDataLabels && Chart.register(ChartDataLabels);
        const t = Chart.defaults;
        ((t.font.family = 'Aptos,"Segoe UI",Roboto,Arial,sans-serif'),
          (t.font.size = 11.5),
          (t.animation = !1),
          (t.responsiveAnimationDuration = 0),
          (t.devicePixelRatio = Math.min(2, window.devicePixelRatio || 1)),
          (t.plugins.legend.labels.boxWidth = 12),
          (t.plugins.legend.labels.boxHeight = 12),
          (t.plugins.legend.labels.padding = 12),
          (t.plugins.tooltip.padding = 9),
          (t.plugins.tooltip.cornerRadius = 6),
          t.plugins.datalabels && ((t.plugins.datalabels.clamp = !0), (t.plugins.datalabels.clip = !1)),
          themeSyncChartDefaults());
      }))
    );
  }
  async function ki(t) {
    const e = /\.csv$/i.test(t.name || "");
    let n = null;
    if (e) {
      const a = new Uint8Array(await t.arrayBuffer());
      let r = "utf-8",
        o = 0;
      (a.length >= 2 && a[0] === 255 && a[1] === 254
        ? ((r = "utf-16le"), (o = 2))
        : a.length >= 2 && a[0] === 254 && a[1] === 255
          ? ((r = "utf-16be"), (o = 2))
          : a.length >= 3 && a[0] === 239 && a[1] === 187 && a[2] === 191 && (o = 3),
        (n = new TextDecoder(r).decode(a.subarray(o)).replace(/^﻿/, "")));
    }
    const i = await on("xlsx", "text"),
      s =
        'self.onmessage=function(e){try{var d=e.data,wb=d.text!=null?XLSX.read(d.text,{type:"string",cellDates:true}):XLSX.read(new Uint8Array(d.buf),{type:"array",cellDates:true});var sn=wb.SheetNames.indexOf("DATA")>=0?"DATA":wb.SheetNames[0];self.postMessage({ok:true,rows:XLSX.utils.sheet_to_json(wb.Sheets[sn],{defval:"",raw:false})})}catch(err){self.postMessage({ok:false,error:String(err&&err.message||err)})}};';
    try {
      return await new Promise(async (a, r) => {
        let o;
        try {
          const l = URL.createObjectURL(
            new Blob(
              [
                i,
                `
;`,
                s,
              ],
              { type: "text/javascript" },
            ),
          );
          ((o = new Worker(l)), setTimeout(() => URL.revokeObjectURL(l), 4e3));
        } catch {
          const c = Error("worker");
          return ((c.wf = 1), r(c));
        }
        if (
          ((o.onmessage = (l) => {
            (o.terminate(), l.data.ok ? a(l.data.rows) : r(Error(l.data.error)));
          }),
          (o.onerror = (l) => {
            (l.preventDefault && l.preventDefault(), o.terminate());
            const c = Error("worker");
            ((c.wf = 1), r(c));
          }),
          n != null)
        )
          o.postMessage({ text: n });
        else {
          const l = await t.arrayBuffer();
          o.postMessage({ buf: l }, [l]);
        }
      });
    } catch (a) {
      if (!a.wf) throw a;
      await rn("xlsx");
      const r =
          n != null
            ? XLSX.read(n, { type: "string", cellDates: !0 })
            : XLSX.read(await t.arrayBuffer(), { type: "array", cellDates: !0 }),
        o = r.SheetNames.includes("DATA") ? "DATA" : r.SheetNames[0];
      return XLSX.utils.sheet_to_json(r.Sheets[o], { defval: "", raw: !1 });
    }
  }
  /* @dedup-engine:start */
  const HEADDedup = (() => {
    const STEPS = ["CCCD", "CMND", "XNKĐ"];
    const STEP_SET = new Set(STEPS);
    const STEP_LABELS = { CCCD: "CCCD", CMND: "CMND", "XNKĐ": "Ngày XNKĐ" };

    function cleanText(val) {
      return String(val ?? "")
        .replace(/[\uFEFF\u200B-\u200D]/g, "")
        .replace(/\u00A0/g, " ")
        .trim();
    }

    function defaultNormKey(val) {
      return cleanText(val)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/[^a-z0-9]/g, "");
    }

    function isDateObj(d) {
      return d instanceof Date || Object.prototype.toString.call(d) === "[object Date]";
    }

    function defaultFormatIso(d) {
      if (!isDateObj(d) || isNaN(d.getTime())) return "";
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }

    function formatViDate(d) {
      if (!isDateObj(d) || isNaN(d.getTime())) return "";
      return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
    }

    function defaultParseDate(val) {
      if (typeof HEADDateUtils !== "undefined" && HEADDateUtils && typeof HEADDateUtils.parseViDate === "function") {
        return HEADDateUtils.parseViDate(val);
      }
      if (isDateObj(val)) return isNaN(val.getTime()) ? null : new Date(val.getFullYear(), val.getMonth(), val.getDate());
      const s = cleanText(val);
      if (!s) return null;
      const iso = /^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/.exec(s);
      if (iso) {
        const d = new Date(+iso[1], +iso[2] - 1, +iso[3]);
        return d.getFullYear() === +iso[1] && d.getMonth() === +iso[2] - 1 && d.getDate() === +iso[3] ? d : null;
      }
      const dmy = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/.exec(s);
      if (dmy) {
        const d = new Date(+dmy[3], +dmy[2] - 1, +dmy[1]);
        return d.getFullYear() === +dmy[3] && d.getMonth() === +dmy[2] - 1 && d.getDate() === +dmy[1] ? d : null;
      }
      return null;
    }

    function pairKey(step, a, b) {
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      return `${step}|${lo}|${hi}`;
    }

    function normalizeExclusionSet(exclusions) {
      const out = new Set();
      if (!exclusions) return out;
      if (exclusions instanceof Set) {
        for (const k of exclusions) if (typeof k === "string" && k) out.add(k);
        return out;
      }
      if (Array.isArray(exclusions)) {
        for (const item of exclusions) {
          if (!item) continue;
          if (typeof item === "string") {
            out.add(item);
            continue;
          }
          const step = item.step;
          const a = Number(item.srcA ?? item.a);
          const b = Number(item.srcB ?? item.b);
          if (STEP_SET.has(step) && Number.isFinite(a) && Number.isFinite(b) && a !== b) {
            out.add(pairKey(step, a, b));
          }
        }
      }
      return out;
    }

    function hasPairConflict(step, srcsA, srcsB, exclSet) {
      if (!exclSet || !exclSet.size) return false;
      for (let i = 0; i < srcsA.length; i++) {
        const a = srcsA[i];
        for (let j = 0; j < srcsB.length; j++) {
          const b = srcsB[j];
          if (a !== b && exclSet.has(pairKey(step, a, b))) return true;
        }
      }
      return false;
    }

    function buildPairsForRemoval(step, members, removedSrcs) {
      if (!STEP_SET.has(step) || !Array.isArray(members) || !Array.isArray(removedSrcs)) return [];
      const seen = new Set();
      const out = [];
      for (const rawX of removedSrcs) {
        const x = Number(rawX);
        if (!Number.isFinite(x)) continue;
        for (const rawOther of members) {
          const other = Number(rawOther);
          if (!Number.isFinite(other) || other === x) continue;
          const lo = x < other ? x : other;
          const hi = x < other ? other : x;
          const k = pairKey(step, lo, hi);
          if (!seen.has(k)) {
            seen.add(k);
            out.push({ step, srcA: lo, srcB: hi });
          }
        }
      }
      return out;
    }

    function mergeExclusions(existing, additions) {
      const map = new Map();
      for (const list of [existing || [], additions || []]) {
        for (const item of list) {
          if (!item || !STEP_SET.has(item.step)) continue;
          const a = Number(item.srcA ?? item.a);
          const b = Number(item.srcB ?? item.b);
          if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) continue;
          const lo = a < b ? a : b;
          const hi = a < b ? b : a;
          const k = pairKey(item.step, lo, hi);
          if (!map.has(k)) map.set(k, { step: item.step, srcA: lo, srcB: hi });
        }
      }
      return [...map.values()].sort(
        (x, y) => STEPS.indexOf(x.step) - STEPS.indexOf(y.step) || x.srcA - y.srcA || x.srcB - y.srcB,
      );
    }

    function dedupRows(t, e, n, rowSrcs, exclusions, helpers) {
      const normKey = helpers?.normKey || defaultNormKey;
      const trimVal = helpers?.trimVal || cleanText;
      const parseDate = helpers?.parseDate || defaultParseDate;
      const formatIso = helpers?.formatIso || defaultFormatIso;
      const exclSet = normalizeExclusionSet(exclusions);

      let i = t.map((r, o) => {
        const src = rowSrcs ? rowSrcs[o] : o + 2;
        return { r: { ...r }, src, merged: [src] };
      });
      const s = [];
      const a = (r) => (n.dx ? (r._dx === void 0 ? (r._dx = parseDate(r.r[n.dx])) : r._dx) : null);
      const compareMaster = (v, $) => {
        const b = a(v.z),
          T = a($.z);
        return b && T ? b - T : b ? -1 : T ? 1 : v.z.src - $.z.src;
      };

      const mergeCluster = (step, keyCol, keyNorm, d) => {
        if (d.length < 2) return null;
        const u = d[0].z,
          g = [...d].sort((v, $) => {
            const b = a(v.z),
              T = a($.z);
            return (T ? +T : 0) - (b ? +b : 0);
          });
        const filled = {};
        for (const v of e) {
          if (!trimVal(u.r[v])) {
            const $ = g.find((b) => trimVal(b.z.r[v]));
            if ($) {
              u.r[v] = $.z.r[v];
              filled[v] = $.z.src;
            }
          }
        }
        const p = [];
        const members = [u.src];
        const removedIdxs = [];
        for (const v of d.slice(1)) {
          removedIdxs.push(v.i);
          p.push(v.z.src);
          members.push(v.z.src);
          u.merged.push(...v.z.merged);
        }
        const stepDate = step === "XNKĐ" ? parseDate(u.r[keyCol]) : null;
        const keyParts = {
          name: n.name ? trimVal(u.r[n.name]) : "",
          sex: n.sex ? trimVal(u.r[n.sex]) : "",
          birth: n.birth ? trimVal(u.r[n.birth]) : "",
          stepValue: step === "XNKĐ" ? (stepDate ? formatViDate(stepDate) : trimVal(u.r[keyCol])) : trimVal(u.r[keyCol]),
        };
        return {
          removedIdxs,
          auditEntry: {
            step,
            key: keyNorm,
            keyParts,
            master: u.src,
            members,
            rows: [...new Set(u.merged)],
            removed: p,
            filled,
          },
        };
      };

      for (const [r, o] of [
        ["CCCD", n.cccd],
        ["CMND", n.cmnd],
        ["XNKĐ", n.dx],
      ]) {
        if (!o) continue;
        const l = new Map();
        i.forEach((h, d) => {
          const u = normKey(h.r[n.name]),
            g = normKey(h.r[n.sex]),
            p = normKey(h.r[n.birth]);
          let v;
          if (r === "XNKĐ") {
            const $ = parseDate(h.r[o]);
            v = $ ? formatIso($) : "";
          } else v = normKey(h.r[o]);
          if (u && g && p && v) {
            const $ = u + "|" + g + "|" + p + "|" + v,
              b = l.get($);
            b ? b.push(d) : l.set($, [d]);
          }
        });
        const c = new Set();
        for (const [keyNorm, h] of l.entries()) {
          if (h.length < 2) continue;
          const sorted = h.map((v) => ({ z: i[v], i: v })).sort(compareMaster);
          let clusters;
          if (!exclSet.size) {
            clusters = [sorted];
          } else {
            clusters = [];
            for (const item of sorted) {
              let placed = false;
              for (const cluster of clusters) {
                const conflict = cluster.some((existing) =>
                  hasPairConflict(r, existing.z.merged, item.z.merged, exclSet),
                );
                if (!conflict) {
                  cluster.push(item);
                  placed = true;
                  break;
                }
              }
              if (!placed) clusters.push([item]);
            }
          }
          for (const cluster of clusters) {
            const res = mergeCluster(r, o, keyNorm, cluster);
            if (res) {
              for (const idx of res.removedIdxs) c.add(idx);
              s.push(res.auditEntry);
            }
          }
        }
        i = i.filter((h, d) => !c.has(d));
      }
      return { rows: i.map((r) => r.r), srcs: i.map((r) => r.src), audit: s };
    }

    function maskName(name) {
      const s = cleanText(name);
      if (!s) return "—";
      return s
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => {
          const ch = Array.from(word)[0] || "";
          return ch.toLocaleUpperCase("vi-VN") + ".";
        })
        .join(" ");
    }

    function maskIdNumber(val) {
      const s = cleanText(val).replace(/\s+/g, "");
      if (!s) return "—";
      if (s.length <= 4) return "*".repeat(s.length);
      return "*".repeat(s.length - 4) + s.slice(-4);
    }

    function maskPatientCode(code) {
      const s = cleanText(code);
      if (!s) return "—";
      const chars = Array.from(s);
      if (chars.length <= 3) return "*".repeat(chars.length);
      if (chars.length <= 6) return chars[0] + "*".repeat(chars.length - 2) + chars[chars.length - 1];
      const keep = chars.length <= 8 ? 2 : 3;
      const midLen = Math.max(3, chars.length - keep * 2);
      return chars.slice(0, keep).join("") + "*".repeat(midLen) + chars.slice(-keep).join("");
    }

    function formatPatientCode(code, { allowIdentified = false } = {}) {
      const s = cleanText(code);
      if (!s) return "—";
      return allowIdentified ? s : maskPatientCode(s);
    }

    function formatGroupKey(auditEntry, { reveal = false } = {}) {
      const kp = (auditEntry && auditEntry.keyParts) || {};
      const name = reveal ? kp.name || "—" : maskName(kp.name);
      const sex = kp.sex || "—";
      const birth = kp.birth || "—";
      const stepVal =
        auditEntry && auditEntry.step === "XNKĐ"
          ? kp.stepValue || "—"
          : reveal
            ? kp.stepValue || "—"
            : maskIdNumber(kp.stepValue);
      return `${name} | ${sex} | ${birth} | ${stepVal}`;
    }

    function normPatientCode(code) {
      return cleanText(code).toLowerCase();
    }

    function serializeDecisions(exclusions, rawBySrcMap, patientCodeCol, exportedAt = new Date()) {
      const decisions = [];
      const seen = new Set();
      let skippedMissingCode = 0;
      const readRaw = (src) => {
        const entry = rawBySrcMap && typeof rawBySrcMap.get === "function" ? rawBySrcMap.get(src) : null;
        if (!entry) return null;
        return entry._raw || entry;
      };
      for (const item of exclusions || []) {
        if (!item || !STEP_SET.has(item.step)) continue;
        const rowA = readRaw(item.srcA);
        const rowB = readRaw(item.srcB);
        const codeA = patientCodeCol && rowA ? cleanText(rowA[patientCodeCol]) : "";
        const codeB = patientCodeCol && rowB ? cleanText(rowB[patientCodeCol]) : "";
        if (!codeA || !codeB) {
          skippedMissingCode++;
          continue;
        }
        const nA = normPatientCode(codeA);
        const nB = normPatientCode(codeB);
        if (nA === nB) continue;
        const [first, second] = nA < nB ? [codeA, codeB] : [codeB, codeA];
        const k = `${item.step}|${normPatientCode(first)}|${normPatientCode(second)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        decisions.push({
          step: item.step,
          patientCodeA: first,
          patientCodeB: second,
        });
      }
      const dateObj = isDateObj(exportedAt) && !isNaN(exportedAt.getTime()) ? exportedAt : new Date();
      return {
        payload: {
          schema: "head-dedup-exclusions",
          version: 1,
          exportedAt: dateObj.toISOString(),
          decisions,
        },
        skippedMissingCode,
      };
    }

    function resolveImportedDecisions(payload, keptRows, keptSrcs, patientCodeCol) {
      if (!payload || typeof payload !== "object" || payload.schema !== "head-dedup-exclusions" || !Array.isArray(payload.decisions)) {
        throw new Error("Tệp JSON không đúng định dạng quyết định gỡ trùng của HEAD.");
      }
      if (!patientCodeCol) {
        throw new Error("File HIV INFO hiện tại không có cột Mã bệnh nhân để khớp quyết định gỡ trùng.");
      }
      const codeToSrcs = new Map();
      for (let idx = 0; idx < keptRows.length; idx++) {
        const code = normPatientCode(keptRows[idx]?.[patientCodeCol]);
        if (!code) continue;
        const src = keptSrcs ? keptSrcs[idx] : idx + 2;
        const list = codeToSrcs.get(code);
        if (list) list.push(src);
        else codeToSrcs.set(code, [src]);
      }
      const found = [];
      let matched = 0;
      let unmatched = 0;
      for (const dec of payload.decisions) {
        if (!dec || !STEP_SET.has(dec.step)) {
          unmatched++;
          continue;
        }
        const srcsA = codeToSrcs.get(normPatientCode(dec.patientCodeA));
        const srcsB = codeToSrcs.get(normPatientCode(dec.patientCodeB));
        if (!srcsA || !srcsB) {
          unmatched++;
          continue;
        }
        let addedAny = false;
        for (const a of srcsA) {
          for (const b of srcsB) {
            if (a !== b) {
              found.push({ step: dec.step, srcA: a < b ? a : b, srcB: a < b ? b : a });
              addedAny = true;
            }
          }
        }
        if (addedAny) matched++;
        else unmatched++;
      }
      return {
        exclusions: mergeExclusions([], found),
        matched,
        unmatched,
        total: payload.decisions.length,
      };
    }

    const MISSING_SUSPECT_VALUES = new Set([
      "không rõ",
      "chưa rõ",
      "không xác định",
      "chưa xác định",
      "không có thông tin",
      "na",
      "n/a",
    ]);

    function isMissingSuspectValue(val) {
      const s = cleanText(val).toLowerCase();
      return !s || MISSING_SUSPECT_VALUES.has(s);
    }

    function findSuspectHtnsg(rows, srcs, colMap, helpers) {
      const empty = { groups: [], bySrc: new Map(), groupCount: 0, recordCount: 0 };
      if (!Array.isArray(rows) || rows.length < 2 || !colMap || !colMap.name || !colMap.birth || !colMap.sex) {
        return empty;
      }
      const normKey = helpers?.normKey || defaultNormKey;
      const trimVal = helpers?.trimVal || cleanText;
      const buckets = new Map();
      for (let idx = 0; idx < rows.length; idx++) {
        const r = rows[idx];
        if (!r) continue;
        const rawName = r[colMap.name];
        const rawBirth = r[colMap.birth];
        const rawSex = r[colMap.sex];
        if (isMissingSuspectValue(rawName) || isMissingSuspectValue(rawBirth) || isMissingSuspectValue(rawSex)) {
          continue;
        }
        const u = normKey(rawName);
        const p = normKey(rawBirth);
        const g = normKey(rawSex);
        if (!u || !p || !g) continue;
        const k = `${u}|${p}|${g}`;
        const src = Array.isArray(srcs) ? srcs[idx] : idx + 2;
        const patientCode = colMap.patientCode ? trimVal(r[colMap.patientCode]) : "";
        const list = buckets.get(k);
        if (list) list.push({ src, patientCode });
        else buckets.set(k, [{ src, patientCode }]);
      }
      const groups = [];
      for (const [key, members] of buckets.entries()) {
        if (members.length < 2) continue;
        members.sort((a, b) => a.src - b.src);
        groups.push({ groupId: 0, key, members });
      }
      groups.sort((a, b) => a.members[0].src - b.members[0].src);
      const bySrc = new Map();
      groups.forEach((grp, idx) => {
        grp.groupId = idx + 1;
        for (const m of grp.members) {
          bySrc.set(m.src, {
            groupId: grp.groupId,
            key: grp.key,
            members: grp.members,
            partners: grp.members.filter((x) => x.src !== m.src),
          });
        }
      });
      return {
        groups,
        bySrc,
        groupCount: groups.length,
        recordCount: bySrc.size,
      };
    }

    return Object.freeze({
      STEPS,
      STEP_LABELS,
      cleanText,
      normKey: defaultNormKey,
      formatViDate,
      pairKey,
      normalizeExclusionSet,
      hasPairConflict,
      buildPairsForRemoval,
      mergeExclusions,
      dedupRows,
      findSuspectHtnsg,
      maskName,
      maskIdNumber,
      maskPatientCode,
      formatPatientCode,
      formatGroupKey,
      serializeDecisions,
      resolveImportedDecisions,
    });
  })();
  if (typeof window !== "undefined") window.HEADDedup = HEADDedup;
  /* @dedup-engine:end */
  function wi(t, e, n, rowSrcs, exclusions) {
    return HEADDedup.dedupRows(t, e, n, rowSrcs, exclusions, {
      normKey: at,
      trimVal: H,
      parseDate: bt,
      formatIso: me,
    });
  }
  function zzComputeSuspectHtnsg(dedupRowsArr, dedupSrcsArr, colMap) {
    return HEADDedup.findSuspectHtnsg(dedupRowsArr, dedupSrcsArr, colMap, {
      normKey: at,
      trimVal: H,
    });
  }
  const arvEndColumns = ["Ngày kết thúc điều trị", "Ngày kết thúc điều trị ARV", "Ngày bỏ trị", "Ngày chuyển đi", "Ngày ngừng điều trị"];

  function Ti(t) {
    const e = {
      province: P(t, ["Tỉnh HT", "Tỉnh/TP hiện tại", "Tỉnh hiện tại"]),
      provinceCode: P(t, ["Mã Tỉnh/TP hiện tại", "Mã tỉnh hiện tại", "Mã Tỉnh HT"]),
      commune: P(t, [
        "Xã HT",
        "Xã/Phường hiện tại",
        "Phường/Xã hiện tại",
        "Xã hiện tại",
        "Phường xã hiện tại",
      ]),
      communeCode: P(t, ["Mã Phường/Xã hiện tại", "Mã Xã/Phường hiện tại", "Mã xã hiện tại", "Mã Xã HT"]),
      dx: P(t, ["Ngày XNKĐ", "Ngày XN khẳng định đầu tiên"]),
      sex: P(t, ["Giới", "Giới tính"]),
      birth: P(t, ["Năm sinh"]),
      risk: P(t, ["Đối tượng 2", "Đối tượng"]),
      route: P(t, ["Đường lây", "Đường lây 2"]),
      ethnicity: P(t, ["Dân tộc"]),
      diagnosisFacility: P(t, ["Cơ sở khẳng định đầu tiên", "Cơ sở xét nghiệm khẳng định", "Cơ sở xét nghiệm khẳng định đầu tiên", "Cơ sở khẳng định", "Nơi XNKĐ", "Nơi xét nghiệm khẳng định", "Nơi khẳng định HIV"]),
      detectionSite: P(t, ["Nơi phát hiện", "Cơ sở phát hiện", "Cơ sở phát hiện HIV", "Tỉnh/TP phát hiện", "Tỉnh phát hiện"]),
      treatmentFacility: P(t, ["Cơ sở điều trị hiện tại", "Cơ sở điều trị", "Nơi điều trị hiện tại"]),
      resCurrent: P(t, [
        "Hiện trạng cư trú theo Tỉnh hiện tại",
        "Hiện trạng cư trú - Tỉnh Hiện tại",
        "Hiện trạng cư trú",
      ]),
      death: P(t, ["Ngày tử vong"]),
      name: P(t, ["Họ và tên", "Họ tên"]),
      patientCode: P(t, ["Mã bệnh nhân", "Mã BN", "Mã HIV Info 3.1", "Mã người nhiễm"]),
      updatedAt: P(t, ["Ngày cập nhật", "Ngày cập nhật gần nhất", "Ngày sửa đổi", "Ngày cập nhật hồ sơ"]),
      cccd: P(t, ["Số CCCD", "CCCD"]),
      cmnd: P(t, ["Số CMND", "CMND"]),
      bhyt: P(t, ["Số thẻ BHYT"]),
      status: P(t, ["Trạng thái người nhiễm", "Trạng thái 2"]),
      arv: P(t, ["Ngày ARV", "Ngày điều trị ARV lần đầu"]),
      arvEnd: arvEndColumns.map((label) => P(t, [label])).filter(Boolean),
      vlDate: P(t, ["Ngày XN TLVR", "Ngày TLVR gần nhất", "Ngày xét nghiệm tải lượng virus", "Ngày xét nghiệm tải lượng virut", "Ngày xét nghiệm tải lượng virus gần nhất"]),
      artStatus: P(t, ["Trạng thái điều trị hiện tại", "Trạng thái điều trị"]),
      deathCause: P(t, ["Nguyên nhân tử vong", "Nguyên nhân TV", "Lý do tử vong"]),
      screen: P(t, ["Kết quả sàng lọc nhiễm mới", "Kết quả sàng lọc nhiễm mới (RTRI)"]),
      vl: P(t, ["TLVR gần nhất", "Tải lượng virus", "Kết quả tải lượng virut", "Kết quả tải lượng virus"]),
      recentConclusion: P(t, ["Kết luận nhiễm mới", "Nhiễm mới", "Kết luận"]),
      aidsStatus: P(t, ["Tình trạng AIDS", "Trạng thái AIDS", "AIDS"]),
      aidsDate: P(t, ["Ngày chẩn đoán AIDS", "Ngày CĐ AIDS"]),
      recent: P(t, ["Kết luận chẩn đoán nhiễm mới", "Kết luận nhiễm mới", "Nhiễm mới", "Kết luận"]),
      resPermanent: P(t, [
        "Hiện trạng cư trú theo Tỉnh thường trú",
        "Hiện trạng cư trú - Tỉnh thường trú",
        "Hiện trạng cư trú Tỉnh thường trú",
      ]),
      provincePermanent: P(t, ["Tỉnh/TP thường trú", "Tỉnh thường trú"]),
      communePermanent: P(t, ["Xã/Phường thường trú", "Xã thường trú", "Phường/Xã thường trú"]),
      bloodSite: P(t, ["Nơi lấy máu", "Cơ sở lấy máu"]),
      consentRecent: P(t, ["Đồng ý làm XNNM", "Đồng ý làm xét nghiệm nhiễm mới", "Tư vấn và đồng ý XNNM"]),
      rapidRecent: P(t, [
        "Kết quả XN bằng sinh phẩm nhanh",
        "Kết quả xét nghiệm bằng sinh phẩm nhanh",
        "Kết quả XN sinh phẩm nhanh",
      ]),
      recentDone: P(t, [
        "Kết quả XN bằng sinh phẩm nhanh",
        "Kết quả xét nghiệm bằng sinh phẩm nhanh",
        "Được làm xét nghiệm nhiễm mới",
        "Đã làm xét nghiệm nhiễm mới",
      ]),
      transferSurveillanceDate: P(t, ["Ngày chuyển giám sát ca bệnh", "Ngày chuyển GSCB"]),
      suspectedDuplicate: P(t, ["Nghi trùng", "Nghi trùng HIV INFO", "Cờ nghi trùng"]),
      caseType: P(t, [
        "Phân loại ca (Ca chính/phụ)",
        "Phân loại ca (Ca chính / phụ)",
        "Phân loại ca",
        "Loại ca (Ca chính/phụ)",
        "Loại ca",
      ]),
    };
    return (
      (e.provinceCurrent = e.province),
      (e.communeCurrent = e.commune),
      (e.dataEntryDate = e.transferSurveillanceDate),
      e
    );
  }
  function Ne(t, e, n) {
    const i = H(t[n.province]),
      s = n.provinceCode ? H(t[n.provinceCode]) : "",
      a = n.commune ? H(t[n.commune]) : "",
      r = n.communeCode ? H(t[n.communeCode]) : "",
      o = (a ? qn.get(G(i), a) : null) || (s && r ? an.get(s + "|" + r) : null) || "Chưa mapping",
      l = a || (r ? "Mã " + r : X),
      c = i || X,
      h = n.dx ? bt(t[n.dx]) : null,
      d = n.arv ? bt(t[n.arv]) : null,
      u = n.death ? bt(t[n.death]) : null,
      g = n.birth ? Number(t[n.birth]) : NaN,
      p = g > 1900 ? g : null,
      v = n.artStatus ? H(t[n.artStatus]) : "";
    let $ = "Chưa điều trị";
    if (d && h) {
      const m = Math.round((d - h) / 864e5);
      $ = m < 0 ? "Lỗi: ARV trước XNKĐ" : m <= 7 ? "≤7 ngày" : ">7 ngày";
    } else d && !h && ($ = "Thiếu/không hợp lệ XNKĐ");
    const b = n.screen ? H(t[n.screen]) : "",
      T = n.vl ? H(t[n.vl]) : "",
      f = n.recentConclusion ? H(t[n.recentConclusion]) : "";
    const ethnicity = (n.ethnicity && H(t[n.ethnicity])) || "Không rõ";
    const record = {
      _raw: t,
      _src: e,
      province: c,
      provinceCode: s,
      region: o,
      commune: l,
      communeCode: r,
      communeKey: c + "|" + l,
      dxDate: h,
      arvDate: d,
      deathDate: u,
      deathDateInvalid: Boolean(n.death && H(t[n.death]) && !u),
      arvEndDate: (n.arvEnd || []).reduce((earliest, column) => {
        const end = bt(t[column]);
        return end && (!earliest || end < earliest) ? end : earliest;
      }, null),
      vlDate: n.vlDate ? bt(t[n.vlDate]) : null,
      year: h ? String(h.getFullYear()) : "",
      month: h ? h.getMonth() + 1 : null,
      deathYear: u ? String(u.getFullYear()) : "",
      deathMonth: u ? u.getMonth() + 1 : null,
      birthYear: p,
      deathAge: be(g, u),
      sex: (n.sex && H(t[n.sex])) || "Không rõ",
      age: Ci(g, h),
      risk: n.risk ? Jn(t[n.risk]) : "Không rõ",
      route: n.route ? $e(t[n.route]) : "Không rõ",
      ethnicity,
      filterEthnicity: lt(ethnicity) ? unknownFilterValue : at(ethnicity) === "kinh" ? "Kinh" : ethnicity,
      diagnosisFacility: [n.diagnosisFacility ? H(t[n.diagnosisFacility]) : "", n.detectionSite ? H(t[n.detectionSite]) : ""].find((value) => !lt(value)) || unknownFilterValue,
      treatmentFacility: n.treatmentFacility && !lt(t[n.treatmentFacility]) ? H(t[n.treatmentFacility]) : unknownFilterValue,
      residence: (n.resCurrent && H(t[n.resCurrent])) || "Không rõ",
      status: (n.status && H(t[n.status])) || "Không rõ",
      art: ie(v),
      artStatus: v,
      artTime: $,
      deathCause: n.deathCause ? Je(t[n.deathCause]) : "Không rõ",
      recentStage: /nhiễm mới|rtri/i.test(f)
        ? "Kết luận nhiễm mới"
        : b && T
          ? "Có sàng lọc + TLVR"
          : /nhiễm mới|rtri/i.test(b)
            ? "RTRI nhiễm mới"
            : b
              ? "Đã sàng lọc nhiễm mới"
              : "Chưa/không có sàng lọc",
      vl: T,
      aidsDate: n.aidsDate ? bt(t[n.aidsDate]) : null,
      aidsStatus: n.aidsStatus ? H(t[n.aidsStatus]) : "",
    };
    record.aids = aidsFilterValue(record);
    return record;
  }
  const J = (t) => H(t || "");
  function lt(t) {
    const e = J(t).toLowerCase();
    return (
      !e ||
      ["không rõ", "chưa rõ", "không xác định", "chưa xác định", "không có thông tin", "na", "n/a"].includes(
        e,
      )
    );
  }
  const N = (t, e) => {
      var i;
      const n = Xt[e];
      return n ? ((i = t._raw) == null ? void 0 : i[n]) : void 0;
    },
    E = (t) => !!Xt[t],
    cn = (t) => wt(t.status),
    Si = (t) => /pnmt|phụ nữ mang thai|giai đoạn chuyển dạ|thời kỳ mang thai/i.test(J(N(t, "risk"))),
    Mi = (t) => /nữ|female/i.test(J(N(t, "sex"))),
    Ni = (t) => /aids/i.test(J(N(t, "aidsStatus"))),
    Di = (t) =>
      /không (có )?thực tế/i.test(J(N(t, "resCurrent"))) ||
      /không (có )?thực tế/i.test(J(N(t, "resPermanent"))),
    qi = (t) => [N(t, "cccd"), N(t, "cmnd"), N(t, "bhyt")].some((e) => !lt(e));
  function Li(t) {
    const e = Ce(N(t, "risk")),
      n = $e(N(t, "route")),
      i = at(e);
    return e === "MSM"
      ? n !== "Tình dục"
      : i.includes("concuanguoinhiem")
        ? n !== "Mẹ truyền sang con"
        : i === "ncmt" || i.includes("nguoitiemchichmatuy") || i.includes("tiemchichmatuy")
          ? n !== "Đường máu"
          : !1;
  }
  function Pi(t) {
    const e = Number(N(t, "birth")),
      n = new Date().getFullYear();
    return !Number.isFinite(e) || e < 1900 || e > n;
  }
  const Ai = (t) => !yt(t.dxDate) || t.dxDate > Dn,
    Ii = new Set(
      "001 002 004 006 008 010 011 012 014 015 017 019 020 022 024 025 026 027 030 031 033 034 035 036 037 038 040 042 044 045 046 048 049 051 052 054 056 058 060 062 064 066 067 068 070 072 074 075 077 079 080 082 083 084 086 087 089 091 092 093 094 095 096".split(
        " ",
      ),
    );
  function Hi(t) {
    const e = J(N(t, "cccd")).replace(/\s+/g, "");
    if (!e) return !1;
    if (!/^\d{12}$/.test(e) || !Ii.has(e.slice(0, 3))) return !0;
    const n = at(N(t, "sex")),
      i = e.charAt(3);
    if (
      ((n === "nam" || n === "male") && !["0", "2"].includes(i)) ||
      ((n === "nu" || n === "female") && !["1", "3"].includes(i))
    )
      return !0;
    const s = String(N(t, "birth") || "").trim();
    return /^\d{4}$/.test(s) && s.slice(-2) !== e.slice(4, 6);
  }
  function Fi(t) {
    const e = N(t, "risk"),
      n = at(e);
    return Ce(e) === "MSM" || n === "msm" || n.includes("namquanhetinhducdonggioi");
  }
  const Ki = (t) => {
    const e = at(N(t, "sex"));
    return e === "nam" || e === "male";
  };
  function Ri(t) {
    const e = t.dxDate,
      n = t.arvDate,
      i = t.deathDate;
    return [
      Di(t) && qi(t),
      Li(t),
      !!(n && e && n < e),
      Ni(t) && lt(N(t, "aidsDate")),
      !!(i && e && i < e),
      !!(i && cn(t)),
      Si(t) && !Mi(t),
      Fi(t) && !Ki(t),
      E("dx") && Ai(t),
      Pi(t),
      E("artStatus") && Ei(t),
      E("artStatus") && E("status") && cn(t) && zzArtDead(t),
      E("status") && (E("resCurrent") || E("resPermanent")) && ke(t.status) && zzResDT(t),
      E("status") &&
        E("death") &&
        (E("resCurrent") || E("resPermanent")) &&
        ke(t.status) &&
        yt(t.deathDate) &&
        Di(t),
      unknownDeathDate(t),
    ];
  }
  function Ei(t) {
    return (
      ["resCurrent", "resPermanent"].some((n) => at(N(t, n)).includes("dangdieutri")) &&
      !ie(N(t, "artStatus"))
    );
  }
  function De(t) {
    const e = at(N(t, "resCurrent"));
    return (
      !e ||
      e.includes("chuaro") ||
      e.includes("chuaxacdinh") ||
      e.includes("khongro") ||
      e.includes("khongthucte") ||
      e.includes("khongcothucte")
    );
  }
  function Oi(t) {
    const e = new Map();
    for (const i of t) {
      const s = J(N(i, "cccd")).replace(/\s+/g, "");
      if (s) {
        const a = e.get(s);
        a ? a.push(i) : e.set(s, [i]);
      }
    }
    const n = new Set();
    for (const i of e.values()) {
      if (i.length < 2) continue;
      new Set(i.map((a) => [at(N(a, "name")), at(N(a, "sex")), at(N(a, "birth"))].join("|"))).size > 1 &&
        i.forEach((a) => n.add(a._src));
    }
    return n;
  }
  const nt = (t, e) => {
      let n = 0;
      for (const i of t) e(i) && n++;
      return n;
    },
    An = (t) => nn.has(t._src) || Mn.has(t._src) || zzSuspectHtnsg.bySrc.has(t._src);
  function updateAnalysisStatus(currentTier) {
    const tier = currentTier || getTier();
    const inScopeCount = j.filter((h) => isInTierScope(h, tier)).length,
      outScopeCount = j.length - inScopeCount,
      c = j.filter((h) => h.region === "Chưa mapping").length,
      unmergeNote = dedupUnmergeLabel();
    st(
      `<span class="good">✓ Phân tích xong ${w(inScopeCount)} hồ sơ trong phạm vi (tổng file: ${w(j.length)} lọc trùng / ${w(fe)} thô${secRemovedTotal ? `, đã loại ${w(secRemovedTotal)} ca phụ` : ""})</span>${outScopeCount ? ` • <span class="warn">${w(outScopeCount)} ca ngoài phạm vi tuyến</span>` : ""} • ${c ? `<span class="bad">${w(c)} chưa mapping khu vực</span>` : "mapping khu vực đầy đủ"}${unmergeNote ? ` • <span class="warn">${M(unmergeNote)}</span>` : ""}`,
    );
  }
  function recomputeFromDedup() {
    if (!rawDedupCache) return;
    const { keptRows, keptSrcs, cols, colMap } = rawDedupCache;
    const r = wi(keptRows, cols, colMap, keptSrcs, dedupExclusions);
    vi = r.audit;
    nn = new Map();
    zzDedupMaster = new Map();
    for (const h of r.audit) for (const d of h.removed) { nn.set(d, h.step); zzDedupMaster.set(d, h.master); }
    zzSuspectHtnsg = zzComputeSuspectHtnsg(r.rows, r.srcs, colMap);
    dedupUnmergedSrcs = [...baselineRemovedSrcs].filter((src) => !nn.has(src));
    dedupUnmergedCount = dedupUnmergedSrcs.length;
    j = r.rows.map((h, d) => Ne(h, r.srcs[d], colMap));
    yi = r.rows.length;
    zzDataVer++;
    const prevNn = Nn;
    let maxDx = null;
    for (const h of j) h.dxDate && (!maxDx || h.dxDate > maxDx) && (maxDx = h.dxDate);
    Nn = maxDx;
    if (!z || (prevNn && +z === +prevNn)) {
      z = Nn;
      C("cutoffInput").value = me(z);
    }
    ft = "";
    refreshAppliedFilters(true);
    updateAnalysisStatus(getTier());
    /* @feature:bridge:start */
    document.dispatchEvent(new CustomEvent("head:hiv-ready"));
    /* @feature:bridge:end */
  }
  async function Bi() {
    const t = en;
    if (t) {
      const currentTier = getTier();
      if (!currentTier) {
        st('<span class="bad">Vui lòng chọn tuyến công tác và địa bàn trước khi phân tích dữ liệu.</span>');
        const changeBtn = C("wlcChangeTierBtn");
        if (changeBtn) changeBtn.click();
        return;
      }
      applyTierUiToShell(currentTier);
      const reBanner = C("tierReanalyzeBanner");
      if (reBanner) reBanner.hidden = !0;
      C("analyze").disabled = !0;
      try {
        (st("Đang đọc file…"), await Ln(), await Te());
        const e = performance.now(),
          rawAll = await ki(t),
          i = performance.now();
        if (!rawAll.length) throw Error("File không có dữ liệu");
        const s = Object.keys(rawAll[0]),
          a = Ti(s);
        if (!a.province) throw Error("Không nhận diện được Tỉnh/TP hiện tại.");
        if (!a.commune && !a.communeCode) throw Error("Không nhận diện được tên hoặc mã Xã/Phường hiện tại.");
        secKeepMode = Boolean(window.__HEAD_KEEP_SECONDARY__);
        const keptRows = [],
          keptSrcs = [],
          removedSecRaw = [];
        for (let idx = 0; idx < rawAll.length; idx++) {
          const row = rawAll[idx];
          if (a.caseType && !secKeepMode && HEADDateUtils.isSecondaryCaseValue(row[a.caseType])) {
            removedSecRaw.push({ row, src: idx + 2 });
          } else {
            keptRows.push(row);
            keptSrcs.push(idx + 2);
          }
        }
        secRemovedRecs = removedSecRaw.map(({ row, src }) => Ne(row, src, a));
        secRemovedTotal = secRemovedRecs.length;
        dateFormatWarnings = HEADDateUtils.inspectDateColumns(keptRows, a);
        rawDedupCache = { keptRows, keptSrcs, cols: s, colMap: a, fileName: t.name };
        dedupExclusions = [];
        dedupUnmergedSrcs = [];
        dedupUnmergedCount = 0;
        dedupPending = new Map();
        dedupRevealAllowed = !1;
        dedupFilterStep = "ALL";
        dedupSearchQuery = "";
        dedupPage = 1;
        dedupImportNote = "";
        dedupImportError = !1;
        (st(
          `Đang gộp trùng ${w(keptRows.length)} bản ghi` +
            (secRemovedTotal ? ` (đã loại ${w(secRemovedTotal)} ca phụ)…` : "…"),
        ),
          await Ln());
        ((Xt = a), (Dn = t.lastModified ? new Date(t.lastModified) : new Date()));
        const r = wi(keptRows, s, a, keptSrcs),
          o = performance.now();
        ((vi = r.audit), (nn = new Map()), (zzDedupMaster = new Map()));
        for (const h of r.audit) for (const d of h.removed) { nn.set(d, h.step); zzDedupMaster.set(d, h.master); }
        zzSuspectHtnsg = zzComputeSuspectHtnsg(r.rows, r.srcs, a);
        baselineAudit = r.audit;
        baselineRemovedSrcs = new Set(nn.keys());
        ((fe = keptRows.length),
          zzDataVer++,
          (yi = r.rows.length),
          st("Đang tạo biến và chỉ số chất lượng…"),
          await Ln(),
          (dt = keptRows.map((h, d) => Ne(h, keptSrcs[d], a))),
          (rawBySrc = new Map(dt.map((h) => [h._src, h]))),
          (j = r.rows.map((h, d) => Ne(h, r.srcs[d], a))),
          (Mn = Oi(dt)),
          (zzCccdConflict = zzBuildCccdConflictMap(dt)));
        for (const h of dt) ((h.flags = Ri(h)), (h.anyLogic = h.flags.some(Boolean)));
        const l = performance.now();
        z = null;
        for (const h of j) h.dxDate && (!z || h.dxDate > z) && (z = h.dxDate);
        ((ve = t.name),
          (Nn = z),
          (analyzedTierKey = getTierKey(currentTier)),
          (C("cutoffInput").value = me(z)),
          await Me(),
          _i(),
          (C("emptyState").hidden = !0),
          (C("filterPanel").hidden = !1),
          (C("embedBtn").disabled = !1),
          Fe(Vt),
          publishAppliedFilters(),
          console.debug(
            `[timing] đọc ${(i - e) | 0}ms, gộp trùng ${(o - i) | 0}ms, biến/chất lượng ${(l - o) | 0}ms, dựng ${(performance.now() - l) | 0}ms`,
          ));
        updateAnalysisStatus(currentTier);
        /* @feature:bridge:start */
        document.dispatchEvent(new CustomEvent("head:hiv-ready"));
        /* @feature:bridge:end */
      } catch (e) {
        (console.error(e), st(`<span class="bad">${M(e.message || e)}</span>`));
      } finally {
        C("analyze").disabled = !1;
      }
    }
  }
  const unknownFilterValue = "Không rõ";
  const minorityOption = "Dân tộc thiểu số";
  const hmedGroups = ["Có ở cả hai", "Chỉ HIV INFO – không có thông tin điều trị", "Khớp nhiều"];
  const noHmedGroup = "Ngoài mốc đối soát HMED";
  const noHmedStatus = "Không có trạng thái HMED";

  function aidsFilterValue(record) {
    const status = at(record.aidsStatus);
    if (/^(khong|chua|no|false|0)/.test(status)) return "Không ghi nhận AIDS";
    return record.aidsDate || /^(co|yes|true|1|aids|giaidoanaids)$/.test(status) || status.includes("aids")
      ? "Có AIDS"
      : "Không ghi nhận AIDS";
  }

  const reportDate = (date) => fmtDateVi(date, "—");

  function reportLifeCutoff() {
    if (!z || !A.y2) return z;
    const end = new Date(A.y2, A.m2, 0);
    return end < z ? end : z;
  }

  function unknownDeathDate(record) {
    const { dxDate, deathDate, deathDateInvalid, status } = record;
    return deathDateInvalid || (deathDate ? !yt(deathDate) || (yt(dxDate) && deathDate < dxDate) : ke(status));
  }

  function classifyLifeAtCutoff(record, cutoff) {
    if (!cutoff || !yt(record.dxDate) || record.dxDate > cutoff) return "out";
    if (unknownDeathDate(record)) return "unknown";
    return record.deathDate && record.deathDate <= cutoff ? "dead" : "alive";
  }

  function aliveAtReportCutoff(record, cutoff) {
    return classifyLifeAtCutoff(record, cutoff) === "alive";
  }

  function deadAtReportCutoff(record, cutoff) {
    return classifyLifeAtCutoff(record, cutoff) === "dead";
  }

  function validDeathEvent(record) {
    return yt(record.dxDate) && yt(record.deathDate) && record.deathDate >= record.dxDate && !record.deathDateInvalid;
  }

  const validArvStart = (record) => yt(record.arvDate) && record.arvDate >= record.dxDate;

  function classifyArvAtCutoff(record, cutoff, dataCutoff, life = classifyLifeAtCutoff(record, cutoff)) {
    if (life !== "alive" || (yt(record.arvDate) && record.arvDate > cutoff)) return "inactive";
    const started = validArvStart(record);
    if (yt(record.arvEndDate)) return started && record.arvEndDate > cutoff ? "active" : "inactive";
    if (/^(?:da)?(botri|matdau|chuyendi|ngung|tamngung|dungdieutri|tuvong|dachet|dead|stopped|lost|transferredout)/.test(at(record.artStatus))) {
      return cutoff < dataCutoff ? "unknown" : "inactive";
    }
    return started ? "active" : "inactive";
  }

  const advancedFilterDefinitions = [
    { key: "route", label: "Đường lây", columns: ["route"], values: () => fn },
    { key: "ethnicity", label: "Dân tộc", columns: ["ethnicity"], value: (row) => row.filterEthnicity,
      groupOption: { value: minorityOption, isMember: (v) => v !== "Kinh" && v !== minorityOption && v !== unknownFilterValue },
      values: () => ["Kinh", minorityOption, ...advancedValues((row) => row.filterEthnicity)
        .filter((value) => value !== "Kinh" && value !== minorityOption)] },
    { key: "lifeStatus", label: "Tình trạng sống", columns: ["status", "death"],
      value: (row, cutoff) => ({ alive: "Còn sống", dead: "Tử vong", unknown: "Tử vong không rõ ngày" })[classifyLifeAtCutoff(row, cutoff)],
      values: () => ["Còn sống", "Tử vong", "Tử vong không rõ ngày"] },
    { key: "artStatus", label: "Tình trạng ARV", columns: ["artStatus"],
      value: (row) => row.artStatus || unknownFilterValue },
    { key: "aids", label: "AIDS", columns: ["aidsStatus", "aidsDate"], values: () => ["Có AIDS", "Không ghi nhận AIDS"] },
    { key: "diagnosisFacility", label: "Cơ sở xét nghiệm khẳng định / nơi phát hiện",
      columns: ["diagnosisFacility", "detectionSite"], search: true },
    { key: "treatmentFacility", label: "Cơ sở điều trị hiện tại", columns: ["treatmentFacility"], search: true },
    { key: "hmedGroup", label: "Nhóm ghép HMED", value: (row) => linkedRows.get(row._src)?.group ?? noHmedGroup,
      values: () => [...hmedGroups, noHmedGroup] },
    { key: "hmedStatus", label: "Trạng thái điều trị HMED", value: (row) => linkedRows.get(row._src)?.status ?? noHmedStatus,
      values: () => [...(window.HEADLink?.STATES || []), noHmedStatus] },
  ];
  let linkedRows = new Map();
  let linkedSnapshot = null;

  function advancedValues(valueFor) {
    const values = new Set();
    for (const rows of [j, dt]) for (const row of rows) values.add(valueFor(row));
    return [...values].sort(rt);
  }

  function setAdvancedOptions(definition, available) {
    const control = K[definition.key];
    control.host.parentElement.hidden = !available;
    control.setOptions(available ? (definition.values?.() ??
      advancedValues(definition.value ?? ((row) => row[definition.key]))).map((value) => ({ v: value, t: value })) : []);
  }

  function updateAdvancedPanel() {
    const panel = C("advancedFilters");
    panel.hidden = !advancedFilterDefinitions.some(({ key }) => !K[key].host.parentElement.hidden);
    C("advancedLinkNote").textContent = linkedSnapshot
      ? "Sáu trạng thái HMED dùng ngày chốt của phiên ghép. Hồ sơ Chỉ HMED nằm ngoài phạm vi dịch tễ HIV INFO."
      : "Các bộ lọc HMED sẽ xuất hiện sau khi ghép HIV INFO với HMED.";
  }

  function initializeAdvancedFilters() {
    linkedSnapshot = null;
    linkedRows = new Map();
    const grid = C("advancedFilterGrid");
    if (!grid.childElementCount) {
      grid.innerHTML = advancedFilterDefinitions.map(({ key, label }) =>
        `<div class="fItem" hidden><label>${M(label)}</label><div id="f_${key}"></div></div>`).join("");
    }
    for (const definition of advancedFilterDefinitions) {
      const { key, label, columns, search, groupOption } = definition;
      K[key] ||= new Bt(C("f_" + key), label, Pt, { search, groupOption });
      K[key].opts = [];
      K[key].reset();
      setAdvancedOptions(definition, Boolean(columns?.some(E)));
    }
    updateAdvancedPanel();
  }

  function refreshLinkedFilters() {
    if (!K.hmedGroup) return;
    const data = window.HEADData;
    const combined = data?.hmed && data.link ? data.combined : null;
    if (combined === linkedSnapshot) return;
    linkedSnapshot = combined;
    linkedRows = new Map();

    if (combined) {
      const ambiguous = new Set(data.link.ambiguous.flatMap(({ hivIdxs }) => hivIdxs));
      for (const row of combined) {
        const record = j[row.hivIdx];
        if (!record) continue;
        const group = ambiguous.has(row.hivIdx) ? hmedGroups[2]
          : row.hmedIdx == null ? hmedGroups[1] : hmedGroups[0];
        linkedRows.set(record._src, { group, status: row.hmedStatus || noHmedStatus });
      }
      // Walk backward so rows from an earlier deduplication step inherit their final master.
      for (let index = vi.length - 1; index >= 0; index--) {
        const entry = vi[index];
        const group = linkedRows.get(entry.master);
        if (group) for (const source of entry.removed) linkedRows.set(source, group);
      }
    }
    for (const definition of advancedFilterDefinitions.filter(({ columns }) => !columns)) {
      const { key } = definition;
      setAdvancedOptions(definition, Boolean(combined));
      const control = K[key];
      const previous = appliedFilters[key]?.selected;
      const valid = control.opts.filter(({ v }) => previous?.has(v)).map(({ v }) => v);
      const selected = valid.length && valid.length < control.opts.length ? new Set(valid) : null;
      appliedFilters[key] = captureFilter(definition, selected);
    }
    updateAdvancedPanel();
    Pt();
    refreshAppliedFilters();
  }
  document.addEventListener("head:data-changed", refreshLinkedFilters);

  const ln = [
      { key: "province", label: "Tỉnh/TP" },
      { key: "region", label: "Khu vực" },
      { key: "communeKey", label: "Xã/Phường" },
      { key: "residence", label: "Cư trú" },
      { key: "sex", label: "Giới tính" },
      { key: "age", label: "Nhóm tuổi" },
      { key: "risk", label: "Đối tượng" },
      ...advancedFilterDefinitions,
    ],
    Xi = new Set(["province", "region", "communeKey"]),
    K = {},
    pendingPeriod = { y1: 0, y2: 0, m1: 1, m2: 12, years: [], comparison: "same" };
  let A = { ...pendingPeriod };
  const appliedFilters = {};
  let Q = {};
  function _t(t, e) {
    const n = new Set();
    for (const i of t) n.add(i[e]);
    return [...n];
  }
  function qe(t, e) {
    const n = e.map((i) => [i, K[i].active()]).filter((i) => i[1]);
    return n.length ? t.filter((i) => n.every(([s, a]) => a.has(i[s]))) : t;
  }
  function In(t) {
    const base = activeTier
      ? activeTier.id === "XA"
        ? j.filter((r) => isInTierBenchScope(r, activeTier))
        : j.filter((r) => isInTierScope(r, activeTier))
      : j;
    const e = qe(base, ["province"]);
    t ||
      K.region.setOptions(
        _t(e, "region")
          .sort((a, r) => (a === "Chưa mapping") - (r === "Chưa mapping") || rt(a, r))
          .map((a) => ({ v: a, t: a })),
      );
    const n = qe(e, ["region"]),
      i = new Set(n.map((a) => a.province)).size > 1,
      s = new Map();
    for (const a of n) s.has(a.communeKey) || s.set(a.communeKey, a);
    K.communeKey.setOptions(
      [...s.values()]
        .sort(
          (a, r) =>
            (a.commune === X) - (r.commune === X) || rt(a.commune, r.commune) || rt(a.province, r.province),
        )
        .map((a) => ({ v: a.communeKey, t: a.commune, s: i ? a.province : "" })),
    );
  }
  function _i() {
    initializeAdvancedFilters();
    const t = (s) => () => {
      ((s === "province" || s === "region") && In(s === "region"), Pt());
    };
    for (const s of ln) {
      const host = C("f_" + s.key);
      if (host && !K[s.key]) K[s.key] = new Bt(host, s.label, t(s.key));
    }
    ((K.province.opts = []),
      K.province.setOptions(
        _t(j, "province")
          .sort((s, a) => (s === X) - (a === X) || rt(s, a))
          .map((s) => ({ v: s, t: s })),
      ));
    for (const s of ["sex", "residence"])
      ((K[s].opts = []),
        K[s].setOptions(
          _t(j, s)
            .sort(rt)
            .map((a) => ({ v: a, t: a })),
        ));
    ((K.age.opts = []),
      K.age.setOptions(
        _t(j, "age")
          .sort((s, a) => Kt.indexOf(s) - Kt.indexOf(a))
          .map((s) => ({ v: s, t: s })),
      ),
      (K.risk.opts = []),
      K.risk.setOptions(
        _t(j, "risk")
          .sort((s, a) => Zn(s) - Zn(a) || rt(s, a))
          .map((s) => ({ v: s, t: s })),
      ),
      (K.region.opts = []),
      (K.communeKey.opts = []),
      In(),
      applyTierScopeToControls(),
      (pendingPeriod.years = [...new Set(j.flatMap(({ year, deathYear }) => [year, deathYear])
        .filter((year) => /^\d{4}$/.test(year)))].map(Number).sort((a, b) => a - b)));
    setDefaultPeriod();
    initPeriodControls();
    applyFilters(false);
  }
  function initPeriodControls() {
    const { years, y2 } = pendingPeriod;
    const min = years[0] ?? y2;
    const max = Math.max(years.at(-1) ?? y2, y2);
    ue(C("yearRange"), Math.min(min, y2), max, () => [pendingPeriod.y1, pendingPeriod.y2], (from, to) => {
      pendingPeriod.y1 = from;
      pendingPeriod.y2 = to;
    }, String, Pt, { label: "Năm" });
    ue(C("monthRange"), 1, 12, () => [pendingPeriod.m1, pendingPeriod.m2], (from, to) => {
      pendingPeriod.m1 = from;
      pendingPeriod.m2 = to;
    }, (month) => "Tháng " + month, Pt, { label: "Tháng", wrap: true });
    C("yMin").textContent = Math.min(min, y2);
    C("yMax").textContent = max;
  }
  function setDefaultPeriod() {
    const { years } = pendingPeriod;
    const y2 = z?.getFullYear() ?? years.at(-1) ?? new Date().getFullYear();
    Object.assign(pendingPeriod, {
      y2, y1: Math.min(y2, Math.max(years[0] ?? y2, y2 - 4)),
      m1: 1, m2: z ? z.getMonth() + 1 : 12, comparison: "same",
    });
    C("yearComparison").value = pendingPeriod.comparison;
  }
  function ji() {
    for (const { key } of ln) K[key].reset();
    In();
    applyTierScopeToControls();
    setDefaultPeriod();
    initPeriodControls();
    applyFilters();
  }
  let hn = 0;
  const Ct = { dash: 1, quality: 1, problem: 1, report: 1 };
  const selectedFilter = (key) => appliedFilters[key]?.selected;
  function captureFilter({ key, label }, selected = K[key]?.active()) {
    const control = K[key];
    if (!control?.opts.length || control.host.parentElement.hidden) return null;
    if (!selected) return { selected: null, summary: null, labels: ["Tất cả"] };
    const labels = control.groupOption && selected.has(control.groupOption.value)
      ? control.selectedTexts(selected)
      : control.opts.filter(({ v }) => selected.has(v)).map(({ t, s }) => s ? t + " (" + s + ")" : t);
    return { selected: new Set(selected), summary: mi(label, control, selected), labels };
  }
  function Pt() {
    const changed = ["y1", "y2", "m1", "m2", "comparison"].some((key) => pendingPeriod[key] !== A[key]) ||
      ln.some(({ key }) => {
        const draft = K[key]?.active();
        const applied = selectedFilter(key);
        return (draft?.size || 0) !== (applied?.size || 0) || Boolean(draft && [...draft].some((value) => !applied?.has(value)));
      });
    C("applyFilters").disabled = !changed;
    C("filterPending").hidden = !changed;
  }
  function publishAppliedFilters() {
    document.dispatchEvent(new CustomEvent("head:filters-applied"));
  }
  function applyFilters(render = true) {
    A = { ...pendingPeriod };
    for (const definition of ln) appliedFilters[definition.key] = captureFilter(definition);
    document.querySelectorAll("#filterPanel .ms.open").forEach((menu) => menu.classList.remove("open"));
    Pt();
    refreshAppliedFilters(render);
    if (render) publishAppliedFilters();
  }
  function refreshAppliedFilters(render = true) {
    Q = {};
    for (const tab in Ct) Ct[tab] = 1;
    clearTimeout(hn);
    Vi();
    if (render) It(Vt);
  }
  function Hn(t, cutoff = reportLifeCutoff()) {
    const filters = [];
    if (activeTier) {
      filters.push(t ? (row) => isInTierBenchScope(row, activeTier) : (row) => isInTierScope(row, activeTier));
    }
    for (const { key, value } of ln) {
      if (t && Xi.has(key)) continue;
      const selected = selectedFilter(key);
      if (!selected) continue;
      if (key === "ethnicity" && selected.has(minorityOption)) {
        filters.push((row) => row.filterEthnicity !== "Kinh" && row.filterEthnicity !== unknownFilterValue ||
          selected.has(row.filterEthnicity));
      } else {
        filters.push(value ? (row) => selected.has(value(row, cutoff)) : (row) => selected.has(row[key]));
      }
    }
    return (row) => filters.every((matches) => matches(row));
  }
  const At = () => Q.d || (Q.d = j.filter(Hn(!1))),
    dn = () => Q.r || (Q.r = dt.filter(Hn(!1))),
    Le = () => Q.ng || (Q.ng = j.filter(Hn(!0))),
    secInScope = () => Q.sec || (Q.sec = secRemovedRecs.filter(Hn(!1)));
  function jt() {
    const last = Math.min(A.y2, z?.getFullYear() ?? A.y2);
    return A.y1 ? Array.from({ length: Math.max(0, last - A.y1 + 1) }, (_, index) => String(A.y1 + index)) : [];
  }
  function monthInPeriod(month, { m1, m2 }) {
    return month >= 1 && month <= 12 &&
      (m1 <= m2 ? month >= m1 && month <= m2 : month >= m1 || month <= m2);
  }
  function comparisonMonthLimit(period, cutoff) {
    return cutoff && period.y1 <= cutoff.getFullYear() && cutoff.getFullYear() <= period.y2
      ? cutoff.getMonth() + 1 : 12;
  }
  function periodMatcher(period, cutoff, annual = false) {
    const cutoffYear = cutoff?.getFullYear();
    const cutoffMonth = cutoff ? cutoff.getMonth() + 1 : 12;
    const nextDay = cutoff ? new Date(cutoffYear, cutoffMonth - 1, cutoff.getDate() + 1) : null;
    const full = annual && period.comparison === "full";
    const same = annual && !full && cutoff && period.y1 <= cutoffYear && cutoffYear <= period.y2;
    const monthLimit = same ? cutoffMonth : 12;
    return (year, month, date) => {
      const y = Number(year);
      return y >= period.y1 && y <= period.y2 && month >= 1 && month <= monthLimit &&
        (!full ? monthInPeriod(month, period) : month <= 12) &&
        (!cutoff || y < cutoffYear || (y === cutoffYear && month <= cutoffMonth && (!date || date < nextDay))) &&
        (!same || month !== cutoffMonth || !date || date.getDate() <= cutoff.getDate());
    };
  }
  function Ae() {
    if (!Q.p) {
      const matches = periodMatcher(A, z);
      Q.p = At().filter(({ year, month, dxDate }) => matches(year, month, dxDate));
    }
    return Q.p;
  }
  function Sa() {
    if (!Q.pd) {
      const matches = periodMatcher(A, z);
      Q.pd = At().filter((row) => validDeathEvent(row) && matches(row.deathYear, row.deathMonth, row.deathDate));
    }
    return Q.pd;
  }
  function Ie(t) {
    return String(t);
  }
  function periodMonths(period, limit = 12) {
    return Array.from({ length: 12 }, (_, index) => (period.m1 + index - 1) % 12 + 1)
      .filter((month) => month <= limit && monthInPeriod(month, period));
  }
  function monthLabel(months) {
    if (!months.length) return "không có tháng trước ngày chốt";
    const groups = [];
    for (const month of months) {
      const last = groups.at(-1);
      if (last && last.at(-1) + 1 === month) last.push(month);
      else groups.push([month]);
    }
    return "tháng " + groups.map((group) => group.length === 1 ? group[0] : `${group[0]}–${group.at(-1)}`).join(" và ");
  }
  function He() {
    return monthLabel(periodMonths(A));
  }
  function gn() {
    const years = jt();
    return years.length ? `${oi(years)}, ${He()}` : "Chưa có năm";
  }
  function partialCutoffYear() {
    return z && (z.getMonth() !== 11 || z.getDate() !== 31) ? String(z.getFullYear()) : null;
  }
  function comparisonYearLabel(year) {
    return A.comparison === "full" && year === partialCutoffYear()
      ? `${year} (đến ${reportDate(z)})` : year;
  }
  function comparisonLabel() {
    if (A.comparison === "full") {
      const year = partialCutoffYear();
      return year && jt().includes(year) ? `Cả năm • ${comparisonYearLabel(year)}` : "Cả năm";
    }
    const months = periodMonths(A, comparisonMonthLimit(A, z));
    if (!months.length) return "So sánh cùng kỳ • Không có tháng trước ngày chốt";
    const partialDay = z && jt().includes(String(z.getFullYear())) && months.includes(z.getMonth() + 1) && z.getDate() < new Date(z.getFullYear(), z.getMonth() + 1, 0).getDate();
    return `So sánh cùng kỳ ${monthLabel(months)} các năm${partialDay ? " (đến ngày " + z.getDate() + "/" + (z.getMonth() + 1) + ")" : ""}`;
  }
  function monthlyPeriodSpec() {
    const months = periodMonths(A);
    const countMonths = (rows, key) => {
      const counts = {};
      for (const row of rows) mt(counts, row[key]);
      return months.map((month) => _(counts, month));
    };
    return {
      id: "monthlyPeriod",
      type: "bar",
      periodNote: "Kỳ báo cáo " + gn(),
      yTitle: "Số ca",
      labels: months.map((month) => "Tháng " + month),
      series: [
        { name: "Mới phát hiện", color: ct.total, data: countMonths(Ae(), "month") },
        { name: "Tử vong", color: ct.dead, data: countMonths(Sa(), "deathMonth") },
      ],
    };
  }
  function un(t = !0) {
    const e = ln.map(({ key }) => appliedFilters[key]?.summary).filter(Boolean);
    if (t) e.push(["Kỳ báo cáo", gn()], ["So sánh theo năm", comparisonLabel()]);
    return e;
  }
  function Vi() {
    if (!j.length) {
      C("fSummary").innerHTML = "";
      return;
    }
    C("advancedFilterCount").textContent = advancedFilterDefinitions.filter(({ key }) => selectedFilter(key)).length;
    const e = un(false);
    ((C("fSummary").innerHTML =
      (e.length
        ? e.map(([n, i]) => `<span class="chip" title="${M(n + ": " + i)}">${M(n)}: ${M(i)}</span>`).join("")
        : '<span class="chip muted">Toàn bộ dữ liệu</span>') +
      `<span class="chip muted">Kỳ: ${M(gn())}</span>`),
      C("periodChip") && (C("periodChip").textContent = "Kỳ báo cáo: " + gn()));
  }
  let Vt = "dash";
  function Fe(t, e) {
    ((Vt = t),
      document.querySelectorAll(".tab").forEach((n) => n.classList.toggle("active", n.dataset.tab === t)),
      document
        .querySelectorAll(".view")
        .forEach((n) => n.classList.toggle("on", !!j.length && n.id === "view-" + t)),
      j.length && It(t, e));
  }
  function It(t, e) {
    if (!(!j.length || (!Ct[t] && !e))) {
      Ct[t] = 0;
      try {
        t === "dash" ? Ui() : t === "quality" ? aa() : t === "problem" ? ra() : t === "report" && ca();
      } catch (n) {
        (console.error(n), st(`<span class="bad">Lỗi hiển thị: ${M(n.message)}</span>`));
      }
    }
  }
  const Ke = {},
    zt = {};
  function Fn(t) {
    Ke[t.id] = t;
    const e = C(t.id);
    if (!e) return;
    /* @feature:chart-excel:start */
    const chartExcelHeading = e.closest("section")?.querySelector("h3") || e.closest(".qCard")?.querySelector(".qLabel");
    if (chartExcelHeading) chartExcelButton(chartExcelHeading.parentElement, t.id, chartExcelHeading);
    /* @feature:chart-excel:end */
    const section = e.closest("section");
    if (section) {
      if (t.periodNote) {
        let note = section.querySelector(".filterPeriodNote");
        if (!note) {
          note = document.createElement("p");
          note.className = "filterPeriodNote";
          section.querySelector("h3").insertAdjacentElement("afterend", note);
        }
        note.textContent = t.periodNote;
      }
      let warn = section.querySelector(".refDateWarn");
      if (t.warnNote) {
        if (!warn) {
          warn = document.createElement("p");
          warn.className = "refDateWarn";
          const anchor = section.querySelector(".filterPeriodNote") || section.querySelector("h3");
          anchor.insertAdjacentElement("afterend", warn);
        }
        warn.textContent = t.warnNote;
      } else if (warn) {
        warn.remove();
      }
    }
    if (t.type === "treemap") {
      e.innerHTML = ei(t.items);
      return;
    }
    {
      const s = e.parentElement;
      let a = s.querySelector(".cnote");
      t.note
        ? (a || ((a = document.createElement("div")), (a.className = "cnote"), s.append(a)),
          (a.textContent = t.note))
        : a && a.remove();
    }
    const n = zi(t),
      i = zt[t.id];
    i && i.config.type === n.type && i.canvas === e
      ? ((i.data = n.data), (i.options = n.options), i.update("none"))
      : (i && i.destroy(), (zt[t.id] = new Chart(e, n)));
  }
  function zi(t) {
    const tc = themeChartColors(),
      e = t.type,
      n = e === "hbar" || e === "pyramid",
      i = e === "stack100" || e === "area100" || e === "pyramid",
      a = {
        beginAtZero: !0,
        grid: { display: !1, color: tc.grid },
        border: { display: !1 },
        ticks: { color: tc.text, precision: 0, padding: 6, callback: (d) => w(d) },
        stacked: i,
      },
      r = !n && t.labels.length > 12,
      o = {
        grid: { display: !1, color: tc.grid },
        border: { color: tc.axis },
        stacked: i,
        ticks: { color: tc.text, autoSkip: !1, maxRotation: r ? 50 : 0, minRotation: 0, padding: 4 },
      };
    if (
      (!n &&
        !r &&
        (o.ticks.callback = function (d) {
          const u = te(t.labels[d], t.wrap || (t.labels.length > 6 ? 13 : 18));
          return u.length === 1 ? u[0] : u;
        }),
      t.pct && ((a.max = 100), (a.ticks.callback = (d) => d + "%")),
      t.yTitle && (a.title = { display: !0, text: t.yTitle, color: tc.muted }),
      e === "pyramid")
    ) {
      const d = Math.max(1, ...t.series[0].data, ...t.series[1].data),
        u = $n((d * 1.3) / 4),
        g = Math.ceil((d * 1.3) / u) * u;
      Object.assign(a, {
        min: -g,
        max: g,
        ticks: { color: tc.text, callback: (p) => (Number.isInteger(p) ? w(Math.abs(p)) : ""), stepSize: u, precision: 0 },
      });
    }
    n &&
      (o.ticks.callback = function (d) {
        const u = String(this.getLabelForValue(d));
        return u.length > 42 ? u.slice(0, 40) + "…" : u;
      });
    const l = t.series.length * t.labels.length > 60,
      c = t.series.map((d, u) => {
        const g = e === "area100" || d.line || d.y2,
          p = {
            type: g ? "line" : "bar",
            label: d.name,
            data: e === "pyramid" && u === 0 ? d.data.map((v) => -v) : d.data,
            backgroundColor: d.colors || (e === "area100" ? d.color + "d9" : d.color),
            borderColor: g ? d.color : tc.halo,
            borderWidth: g ? 2 : i ? 1 : 0,
            borderRadius: i ? 0 : 3,
            borderSkipped: "start",
            categoryPercentage: 0.84,
            barPercentage: 1,
            order: g ? 0 : 1,
          };
        return (
          g &&
            Object.assign(p, {
              fill: e === "area100" ? (u ? "-1" : "origin") : !1,
              tension: 0.25,
              pointRadius: e === "area100" ? 0 : 4,
              pointHoverRadius: 6,
              pointBackgroundColor: d.color,
              pointBorderColor: tc.halo,
              pointBorderWidth: 2,
              stack: e === "area100" ? "a" : void 0,
            }),
          d.y2 &&
            Object.assign(p, {
              yAxisID: "y1",
              showLine: !1,
              pointRadius: 7,
              pointHoverRadius: 9,
              pointStyle: "circle",
            }),
          (e === "stack100" || e === "pyramid") && (p.stack = "s"),
          (p.datalabels = Yi(t, d, g, n, l)),
          p
        );
      }),
      h = n ? { x: a, y: o } : { x: o, y: a };
    if (!t.labels.length && t.note) {
      h.x.display = !1;
      h.y.display = !1;
    }
    if (t.series.some((d) => d.y2)) {
      const d = Math.max(
        100,
        ...t.series.filter((u) => u.y2).flatMap((u) => u.data.filter((g) => g != null)),
      );
      h.y1 = {
        position: "right",
        min: 0,
        max: d > 100 ? Math.ceil(d / 10) * 10 : 100,
        grid: { display: !1 },
        border: { display: !1 },
        ticks: { color: tc.text, callback: (u) => u + "%" },
        title: { display: !0, text: t.y2Title || "%", color: tc.muted },
      };
    }
    return {
      type: e === "area100" ? "line" : "bar",
      data: { labels: t.labels, datasets: c },
      options: {
        responsive: !0,
        maintainAspectRatio: !1,
        animation: !1,
        indexAxis: n ? "y" : "x",
        interaction: { mode: n ? "nearest" : "index", intersect: n },
        layout: {
          padding: {
            top: t.id === "kvpnChart" ? 44 : 24,
            right: n ? (t.series.some((d) => d.labels) ? 96 : 50) : 10,
            left: 4,
            bottom: 0,
          },
        },
        plugins: {
          legend: { display: t.series.length > 1, position: "bottom", labels: { color: tc.text } },
          tooltip: {
            backgroundColor: tc.tooltipBg,
            titleColor: tc.tooltipInk,
            bodyColor: tc.tooltipInk,
            borderColor: tc.tooltipBorder,
            borderWidth: 1,
            callbacks: {
              label: (d) => {
                const u = t.series[d.datasetIndex],
                  g = u.data[d.dataIndex];
                return ` ${u.name}: ${u.labels ? u.labels[d.dataIndex] : bn(g, t.pct || u.y2)}`;
              },
            },
          },
        },
        scales: h,
      },
    };
  }
  function Yi(t, e, n, i, s) {
    const tc = themeChartColors(),
      a = t.type,
      r = { color: tc.ink, font: { size: s ? 9 : 10, weight: "600" }, clip: !1, clamp: !0 };
    return a === "stack100" || a === "area100"
      ? {
          ...r,
          display: (o) => (e.data[o.dataIndex] || 0) >= (a === "area100" ? 6 : 5),
          anchor: "center",
          align: "center",
          formatter: (o) => R(o) + "%",
          color: Wt(e.color),
        }
      : e.y2
        ? {
            ...r,
            display: (o) => e.data[o.dataIndex] != null,
            anchor: "end",
            align: "top",
            offset: 6,
            formatter: (o) => R(o) + "%",
            font: { size: 10, weight: "700" },
          }
        : n
          ? { display: !1 }
          : a === "pyramid"
            ? {
                ...r,
                display: (o) => !!e.data[o.dataIndex],
                anchor: (o) => (o.datasetIndex === 0 ? "start" : "end"),
                align: (o) => (o.datasetIndex === 0 ? "left" : "right"),
                offset: 3,
                clamp: !1,
                formatter: (o) => w(Math.abs(o)),
              }
            : {
                ...r,
                display: (o) => !!e.data[o.dataIndex],
                anchor: "end",
                align: "end",
                offset: 2,
                textAlign: "center",
                formatter: (o, l) => {
                  const raw = e.labels ? e.labels[l.dataIndex] : bn(o, t.pct);
                  return t.id === "kvpnChart" && typeof raw === "string"
                    ? wrapBarLabelLines(raw).join("\n")
                    : raw;
                },
                rotation: !i && s && t.series.length > 3 ? -90 : 0,
              };
  }
  const mt = (t, e, n = 1) => {
      t[e] = (t[e] || 0) + n;
    },
    Tt = (t, e, n) => {
      const i = t[e] || (t[e] = {});
      i[n] = (i[n] || 0) + 1;
    };
  function Kn(t, e, n) {
    const i = {
        t: 0,
        a: 0,
        d: 0,
        unknown: 0,
        missingDx: 0,
        artUnknown: 0,
        missingArvStart: 0,
        connected: 0,
        unm: 0,
        C: {},
        R: {},
        P: {},
        ny: {},
        dy: {},
        nyC: {},
        nyP: {},
        sx: {},
        ag: {},
        rt: {},
        rk: {},
        het: {},
        msm: {},
        da: {},
        py: {},
        eth: {},
        ar: {},
        dr: {},
        dc: {},
        art: 0,
        cas: [0, 0, 0, 0, 0],
        casY: {},
        xn: [0, 0, 0, 0],
      },
      s = e.lifeCutoff,
      inComparison = n
        ? periodMatcher({ y1: 1, y2: 9999, m1: 1, m2: 12 }, e.cutoff)
        : periodMatcher(e.period, e.cutoff, true),
      r = ht ? null : (o) => (o.commune === X ? X : o.region),
      lifeCutoff = e.lifeCutoff,
      annualDayAllowed = (date) => !e.exportSameDay || date.getMonth() !== e.cutoff.getMonth() || date.getDate() <= e.cutoff.getDate();
    for (const o of t) {
      const life = classifyLifeAtCutoff(o, lifeCutoff);
      const l = Number(life === "alive");
      const dead = Number(life === "dead");
      if (!yt(o.dxDate)) i.missingDx++;
      if (life !== "out") {
        i.t++;
        i.a += l;
        i.d += dead;
        i.unknown += Number(life === "unknown");
        if (o.commune === X || o.region === "Chưa mapping") i.unm++;
        const arv = classifyArvAtCutoff(o, lifeCutoff, e.cutoff, life);
        i.art += Number(arv === "active");
        i.artUnknown += Number(arv === "unknown");
        if (l) {
          const datedStart = validArvStart(o);
          const currentConnection = +lifeCutoff === +e.cutoff && !datedStart && o.art;
          i.connected += Number(Boolean(datedStart && o.arvDate <= lifeCutoff || currentConnection));
          i.missingArvStart += Number(Boolean(currentConnection));
        }
      }
      if (E("rapidRecent")) {
        const zr = J(N(o, "rapidRecent"));
        (/nhiễm mới|nhiễm lâu|recent|long/i.test(zr) && (i.xn[0]++, zzTbRisk(o) && i.xn[1]++),
          /nhiễm mới|recent/i.test(zr) && (i.xn[2]++, E("recent") && J(N(o, "recent")) === "" && i.xn[3]++));
      }
      if (life !== "out") for (const [c, h] of [
        [i.C, o.communeKey],
        [i.P, o.province],
        [i.R, ht ? o.region : r(o)],
      ]) {
        const d = c[h] || (c[h] = [0, 0, 0, 0]);
        (d[0]++, (d[1] += l), (d[2] += dead), (d[3] += Number(life === "unknown")));
      }
      if (yt(o.dxDate) && o.year && o.month && inComparison(o.year, o.month, o.dxDate) && annualDayAllowed(o.dxDate)) {
        const c = n ? o.year + "-" + o.month : o.year;
        (mt(i.ny, c),
          Tt(i.nyC, o.communeKey, c),
          Tt(i.nyP, o.province, c),
          Tt(i.sx, c, o.sex),
          Tt(i.ag, c, o.age),
          Tt(i.rt, c, o.route),
          Tt(i.rk, c, o.risk),
          /tình dục khác giới/i.test(o.risk) && mt(i.het, c),
          $i(o.risk) && mt(i.msm, c));
      }
      if (validDeathEvent(o) && o.deathYear && o.deathMonth && inComparison(o.deathYear, o.deathMonth, o.deathDate) && annualDayAllowed(o.deathDate)) {
        const c = n ? o.deathYear + "-" + o.deathMonth : o.deathYear;
        (mt(i.dy, c), Tt(i.da, c, o.deathAge));
      }
      if (
        (l &&
          (mt(
            i.py,
            be(o.birthYear, s) + "|" + (/nữ|female/i.test(o.sex) ? "F" : /nam|male/i.test(o.sex) ? "M" : "U"),
          ),
          mt(i.eth, o.ethnicity),
          mt(i.ar, o.risk)),
        dead && (mt(i.dr, o.risk), mt(i.dc, o.deathCause || "Không rõ")),
        o.dxDate)
      ) {
        const c = [1, 0, 0, 0, 0];
        if ((E("consentRecent") && ze(N(o, "consentRecent")) && (c[1] = 1), E("rapidRecent"))) {
          const d = J(N(o, "rapidRecent"));
          (/nhiễm mới|nhiễm lâu|recent|long/i.test(d) && (c[2] = 1),
            /nhiễm mới|recent/i.test(d) && (c[3] = 1));
        }
        E("recent") && /nhiễm mới|recent/i.test(J(N(o, "recent"))) && (c[4] = 1);
        const h = i.casY[o.year] || (i.casY[o.year] = [0, 0, 0, 0, 0]);
        for (let d = 0; d < 5; d++) ((i.cas[d] += c[d]), (h[d] += c[d]));
      }
    }
    return i;
  }
  function Re(t, e) {
    const n = {
        n: 0,
        al: 0,
        dup: [0, 0, 0],
        conf: 0,
        suspHtnsg: 0,
        suspHtnsgGroups: 0,
        susp: 0,
        anyF: 0,
        alAnyF: 0,
        miss: [0, 0, 0, 0, 0, 0, 0],
        cin: 0,
        cpres: 0,
        lg: Tn.map(() => 0),
        lgT: Tn.map(() => 0),
        lgAny: 0,
        tb: 0,
        tbc: 0,
        sites: {},
        dl: [0, 0, 0, 0],
        dln: 0,
        cq: {},
      },
      i = Gi(),
      s = { CCCD: 0, CMND: 1, XNKĐ: 2 },
      suspHtnsgGroupIds = new Set();
    for (const a of t) {
      n.n++;
      const r = nn.get(a._src);
      (r && n.dup[s[r]]++,
        Mn.has(a._src) && n.conf++,
        E("suspectedDuplicate") && /có|nghi|yes|1|true/i.test(J(N(a, "suspectedDuplicate"))) && n.susp++);
      const suspH = zzSuspectHtnsg.bySrc.get(a._src);
      if (suspH) {
        n.suspHtnsg++;
        suspHtnsgGroupIds.add(suspH.groupId);
      }
      const o = a.anyLogic || An(a);
      a.flags.forEach((l, c) => {
        l && n.lgT[c]++;
      });
      if ((o && n.anyF++, a.dxDate && a.dxDate >= e.dlStart && a.dxDate <= e.dlEnd)) {
        n.dln++;
        const l = E("transferSurveillanceDate") ? bt(N(a, "transferSurveillanceDate")) : null;
        if (l && l <= e.dlEnd) {
          const c = Math.round((l - a.dxDate) / 864e5);
          n.dl[c <= 7 ? 0 : c <= 30 ? 1 : c <= 90 ? 2 : 3]++;
        }
      }
      if (aliveAtReportCutoff(a, e.lifeCutoff)) {
        if (
          (n.al++,
          o && n.alAnyF++,
          i.forEach((l, c) => {
            l && l(a) && n.miss[c]++;
          }),
          E("cccd") && (lt(N(a, "cccd")) || n.cpres++, Hi(a) && n.cin++),
          a.flags.forEach((l, c) => {
            l && n.lg[c]++;
          }),
          a.anyLogic && n.lgAny++,
          a.dxDate &&
            a.dxDate.getFullYear() >= 2017 &&
            /lao|nghi ngờ.*aids|triệu chứng.*aids/i.test(J(N(a, "risk"))) &&
            (n.tb++, E("consentRecent") && ze(N(a, "consentRecent"))))
        ) {
          n.tbc++;
          const l = J(N(a, "bloodSite"));
          E("bloodSite") && l && l !== "Không rõ" && mt(n.sites, l + "" + a.dxDate.getFullYear());
        }
        if (a.commune !== X) {
          const l = n.cq[a.communeKey] || (n.cq[a.communeKey] = [0, 0, 0, 0, 0]);
          (l[0]++,
            lt(N(a, "cccd")) && lt(N(a, "cmnd")) && l[1]++,
            zzRt(a) && l[2]++,
            De(a) && l[3]++,
            o && l[4]++);
        }
      }
    }
    n.suspHtnsgGroups = suspHtnsgGroupIds.size;
    return n;
  }
  function Gi() {
    const t = (e) => (n) => lt(N(n, e));
    return [
      E("cmnd") || E("cccd") ? (e) => lt(N(e, "cmnd")) && lt(N(e, "cccd")) : null,
      E("communeCurrent") ? t("communeCurrent") : null,
      E("resCurrent") ? t("resCurrent") : null,
      E("resPermanent") ? t("resPermanent") : null,
      E("ethnicity") ? t("ethnicity") : null,
      E("risk") ? t("risk") : null,
      E("route") ? zzRt : null,
    ];
  }
  function pn() {
    const t = {};
    for (const e in Xt) t[e] = !!Xt[e];
    return t;
  }
  function priorYearDate(date, offsetDays = 0) {
    const year = date.getFullYear() - 1;
    const month = date.getMonth();
    const day = Math.min(date.getDate(), new Date(year, month + 1, 0).getDate());
    return new Date(year, month, day + offsetDays);
  }
  function Ee() {
    const e = z || new Date();
    const n = reportLifeCutoff() || e;
    return {
        period: A,
        cutoff: z,
        lifeCutoff: n,
        cy: e.getFullYear(),
        dlStart: priorYearDate(n, 1),
        dlEnd: n,
      };
  }
  function Rn(t) {
    const e = {};
    for (const n of t) n.communeKey in e || (e[n.communeKey] = n.region);
    return e;
  }
  const KVPN_STALE_DAYS = 90;
  const KVPN_STALE_WARN = "Số tham chiếu cách mốc báo cáo hơn 90 ngày, so sánh chỉ mang tính tham khảo";
  let kvpnAutoDate = "";
  let natAutoDate = "";

  function calendarDayDiff(a, b) {
    if (!yt(a) || !yt(b)) return 0;
    const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.abs(Math.round((ua - ub) / 86400000));
  }

  function kvpnMissingMessage(mode) {
    if (mode === "VIEN" || mode === "TW") return "Nhập số còn sống và số tử vong của cả nước để so sánh";
    return "Nhập số còn sống và số tử vong của cả nước hoặc khu vực để so sánh";
  }

  function kvpnDateMeta(cutoff, reference, sameSource = false) {
    const tLabel = reportDate(cutoff);
    if (sameSource || !yt(cutoff)) {
      return {
        refDate: cutoff ? me(cutoff) : "",
        refDateLabel: tLabel,
        diffDays: 0,
        stale: false,
        periodNote: "Tính tại " + tLabel,
        warnNote: "",
      };
    }
    const effective = yt(reference) ? reference : cutoff;
    const diffDays = calendarDayDiff(effective, cutoff);
    const refLabel = reportDate(effective);
    const stale = diffDays > KVPN_STALE_DAYS;
    return {
      refDate: me(effective),
      refDateLabel: refLabel,
      diffDays,
      stale,
      periodNote: diffDays === 0
        ? "Tính tại " + tLabel
        : `Địa bàn tính tại ${tLabel}; số tham chiếu tại ${refLabel} (lệch ${diffDays} ngày)`,
      warnNote: stale ? KVPN_STALE_WARN : "",
    };
  }

  function kvpnComposeDateNotes(cutoff, subjectLabel, activeLevels) {
    const tLabel = reportDate(cutoff);
    if (!yt(cutoff) || !activeLevels.length) {
      return { periodNote: "Tính tại " + tLabel, warnNote: "", diffDays: 0, stale: false, staleLevels: [] };
    }
    const maxDiff = Math.max(...activeLevels.map((lv) => lv.diffDays || 0));
    const staleLevels = activeLevels.filter((lv) => lv.stale).map((lv) => lv.noteName);
    const stale = staleLevels.length > 0;
    const periodNote =
      maxDiff === 0
        ? "Tính tại " + tLabel
        : [
            `${subjectLabel} tính tại ${tLabel}`,
            ...activeLevels.map((lv) =>
              lv.diffDays === 0
                ? `${lv.noteName} tại ${lv.refDateLabel}`
                : `${lv.noteName} tại ${lv.refDateLabel} (lệch ${lv.diffDays} ngày)`,
            ),
          ].join("; ");
    const warnNote = stale
      ? `Số tham chiếu ${staleLevels.join(" và ")} cách mốc báo cáo hơn ${KVPN_STALE_DAYS} ngày, so sánh chỉ mang tính tham khảo`
      : "";
    return { periodNote, warnNote, diffDays: maxDiff, stale, staleLevels };
  }

  function syncAutoRefDate(inputEl, which, cutoff, cutoffIso) {
    const getAuto = () => (which === "nat" ? natAutoDate : kvpnAutoDate);
    const setAuto = (v) => {
      if (which === "nat") natAutoDate = v;
      else kvpnAutoDate = v;
    };
    let rawRef = String(inputEl?.value ?? "").trim();
    if (inputEl && cutoffIso) {
      if (getAuto() && rawRef === getAuto() && rawRef !== cutoffIso) {
        inputEl.value = cutoffIso;
        setAuto(cutoffIso);
        rawRef = cutoffIso;
      } else if (!rawRef && (typeof document === "undefined" || document.activeElement !== inputEl)) {
        inputEl.value = cutoffIso;
        setAuto(cutoffIso);
        rawRef = cutoffIso;
      }
    }
    const parsedRef = rawRef ? bt(rawRef) : null;
    return kvpnDateMeta(cutoff, parsedRef, false);
  }

  function readNumericPair(aliveEl, deadEl) {
    const rawA = String(aliveEl?.value ?? "").trim();
    const rawD = String(deadEl?.value ?? "").trim();
    const alive = rawA === "" ? NaN : Number(rawA);
    const dead = rawD === "" ? NaN : Number(rawD);
    const hasData = rawA !== "" && rawD !== "" && Number.isFinite(alive) && Number.isFinite(dead);
    return { hasData, alive: hasData ? alive : null, dead: hasData ? dead : null };
  }

  function En(benchOverride, aggOverride) {
    const n = z || new Date();
    const cutoff = reportLifeCutoff();
    const cutoffIso = cutoff ? me(cutoff) : "";
    const cmp = getCompareInfo(activeTier);
    let kvpn;
    if (cmp.mode === "XA") {
      const pb = benchOverride || (Q.agg ? Q.agg.bench : Kn(Le(), Ee()));
      const provAlive = pb ? pb.a : 0;
      const provDead = pb?.d || 0;
      const aliveIn = C("kvpnAlive");
      const deadIn = C("kvpnDead");
      if (aliveIn) aliveIn.value = String(provAlive);
      if (deadIn) deadIn.value = String(provDead);
      const dm = kvpnDateMeta(cutoff, cutoff, true);
      const region = {
        label: cmp.regionLabel,
        noteName: "toàn tỉnh",
        alive: provAlive,
        dead: provDead,
        hasData: true,
        ...dm,
      };
      kvpn = {
        mode: "XA",
        title: cmp.title,
        name: cmp.regionLabel,
        localName: cmp.localName,
        national: null,
        region,
        activeLevels: [region],
        ka: provAlive,
        kd: provDead,
        missing: false,
        missingNote: "",
        staleLevels: [],
        ...dm,
      };
    } else if (cmp.mode === "VIEN" || cmp.mode === "TW") {
      const natDateMeta = syncAutoRefDate(C("natDate"), "nat", cutoff, cutoffIso);
      const natNums = readNumericPair(C("natAlive"), C("natDead"));
      const national = {
        label: "Cả nước",
        noteName: "cả nước",
        ...natNums,
        ...natDateMeta,
      };
      const activeLevels = national.hasData ? [national] : [];
      const subject = cmp.mode === "VIEN" ? "Khu vực" : "Địa bàn";
      const notes = kvpnComposeDateNotes(cutoff, subject, activeLevels);
      kvpn = {
        mode: cmp.mode,
        title: cmp.title,
        name: "Cả nước",
        localName: cmp.localName,
        national,
        region: null,
        activeLevels,
        ka: national.alive,
        kd: national.dead,
        missing: !national.hasData,
        missingNote: kvpnMissingMessage(cmp.mode),
        refDate: natDateMeta.refDate,
        refDateLabel: natDateMeta.refDateLabel,
        ...notes,
      };
    } else {
      const natDateMeta = syncAutoRefDate(C("natDate"), "nat", cutoff, cutoffIso);
      const regDateMeta = syncAutoRefDate(C("kvpnDate"), "reg", cutoff, cutoffIso);
      const natNums = readNumericPair(C("natAlive"), C("natDead"));
      const regNums = readNumericPair(C("kvpnAlive"), C("kvpnDead"));
      const national = {
        label: "Cả nước",
        noteName: "cả nước",
        ...natNums,
        ...natDateMeta,
      };
      const region = {
        label: cmp.regionLabel,
        noteName: "khu vực",
        ...regNums,
        ...regDateMeta,
      };
      const activeLevels = [];
      if (region.hasData) activeLevels.push(region);
      if (national.hasData) activeLevels.push(national);
      const missing = activeLevels.length === 0;
      const notes = kvpnComposeDateNotes(cutoff, "Tỉnh", activeLevels);
      const activeNames = [];
      if (national.hasData) activeNames.push(national.label);
      if (region.hasData) activeNames.push(region.label);
      kvpn = {
        mode: "TINH",
        title: cmp.title,
        name: activeNames.length ? activeNames.join(" · ") : cmp.regionLabel,
        localName: cmp.localName,
        national,
        region,
        activeLevels,
        ka: region.hasData ? region.alive : national.alive,
        kd: region.hasData ? region.dead : national.dead,
        missing,
        missingNote: kvpnMissingMessage("TINH"),
        refDate: region.hasData ? regDateMeta.refDate : natDateMeta.refDate,
        refDateLabel: region.hasData ? regDateMeta.refDateLabel : natDateMeta.refDateLabel,
        ...notes,
      };
    }
    const instRows =
      activeTier?.id === "TW"
        ? buildInstituteComparisonRows(aggOverride || (Q.agg ? Q.agg.A : Kn(At(), Ee())))
        : null;
    return {
      vien: ht,
      tierId: activeTier?.id || fi,
      instituteId: activeTier?.area?.institute || "",
      instituteRows: instRows,
      has: pn(),
      years: jt(),
      kvpn,
      pc: { cm: n.getMonth() + 1, day: n.getDate(), cy: n.getFullYear(), partial: Boolean(partialCutoffYear()),
        partialMonth: n.getDate() < new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate(), date: reportDate(n) },
      fullYear: A.comparison === "full",
      partialYear: partialCutoffYear(),
      yearLabel: comparisonYearLabel,
      comparisonLabel: comparisonLabel(),
      periodLabel: "Kỳ báo cáo " + gn(),
      lifeDate: reportDate(reportLifeCutoff()),
      periodRisk: Ae().reduce((counts, { risk }) => (mt(counts, risk), counts), {}),
      pop: zzPopVal(),
    };
  }
  function mn() {
    if (Q.agg) return Q.agg;
    const t = Ee(),
      e = Kn(At(), t),
      n = Re(dn(), t);
    const secN = secInScope().length;
    ((e.dup = n.dup),
      (e.raw = n.n),
      (e.sec = secN),
      (e.secTotal = secRemovedTotal),
      (n.sec = secN),
      (n.secTotal = secRemovedTotal),
      (n.cas = e.cas),
      (n.xn = e.xn));
    const i = { A: e, Q: n, actx: t };
    if (ht || activeTier?.id === "XA") {
      const s = Kn(Le(), t);
      i.bench = s;
    }
    return (Q.agg = i);
  }
  /* @phcr-engine:start */
  const HEADAlerts = (() => {
    const DEFAULT_EXCESS_OVER_MEAN = 2;
    const DEFAULT_MIN_EXCESS = DEFAULT_EXCESS_OVER_MEAN;
    const DEFAULT_SD_MODE = "sample";
    const PROVINCE_SUGGESTION_LABEL = "Gợi ý theo dự thảo HD PHCR 01/12/2026 – chưa ban hành";
    const SIGNAL_DISCLAIMER =
      "Đây là tín hiệu cảnh báo, chưa khẳng định chùm ca. Cần xác minh số liệu và đánh giá dịch tễ.";
    const DEFAULT_MIN_MONTHLY_BY_PROVINCE = Object.freeze({
      "ho chi minh": 3,
      "thanh hoa": 2,
      "nghe an": 2,
      "ha tinh": 2,
      "quang tri": 2,
      hue: 2,
      "lao cai": 2,
      "lai chau": 2,
      "dien bien": 2,
      "son la": 2,
      "tuyen quang": 2,
      "cao bang": 2,
      "lang son": 2,
      "thai nguyen": 2,
      "phu tho": 2,
    });
    const EPS = 1e-9;

    function normalizeProvinceKey(name) {
      let s = String(name || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "d")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
      s = s.replace(/^(?:thanh pho|tp\.?|tinh)\s+/, "").trim();
      if (s === "thua thien hue") return "hue";
      if (s === "tp ho chi minh" || s === "tphcm") return "ho chi minh";
      return s;
    }

    function toLocalDate(input) {
      if (input && (input instanceof Date || Object.prototype.toString.call(input) === "[object Date]")) {
        return isNaN(input.getTime()) ? null : input;
      }
      if (typeof input === "number" && Number.isFinite(input)) {
        const d = new Date(input);
        return isNaN(d.getTime()) ? null : d;
      }
      if (typeof input === "string") {
        const s = input.trim();
        if (!s) return null;
        let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
        if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(s);
        if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
        const d = new Date(s);
        return isNaN(d.getTime()) ? null : d;
      }
      return null;
    }

    function makeYearMonth(year, month) {
      const y = Number(year);
      const m = Number(month);
      if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) return null;
      const mm = String(m).padStart(2, "0");
      return { year: y, month: m, ym: `${y}-${mm}`, vi: `${mm}/${y}`, monthIndex: y * 12 + (m - 1) };
    }

    function parseYearMonth(input) {
      if (!input) return null;
      if (typeof input === "object" && input.year && input.month) {
        return makeYearMonth(input.year, input.month);
      }
      const m = /^(\d{4})-(\d{1,2})$/.exec(String(input).trim());
      if (m) return makeYearMonth(Number(m[1]), Number(m[2]));
      const mVi = /^(\d{1,2})\/(\d{4})$/.exec(String(input).trim());
      if (mVi) return makeYearMonth(Number(mVi[2]), Number(mVi[1]));
      return null;
    }

    function shiftYearMonth(ymOrObj, deltaMonths) {
      const base = parseYearMonth(ymOrObj);
      if (!base) return null;
      const idx = base.monthIndex + Number(deltaMonths || 0);
      const y = Math.floor(idx / 12);
      const m = ((idx % 12) + 12) % 12 + 1;
      return makeYearMonth(y, m);
    }

    function defaultEvalMonth(cutoffDate) {
      const d = toLocalDate(cutoffDate);
      if (!d) return null;
      const y = d.getFullYear();
      const m0 = d.getMonth();
      const lastDay = new Date(y, m0 + 1, 0).getDate();
      if (d.getDate() === lastDay) return makeYearMonth(y, m0 + 1);
      return m0 === 0 ? makeYearMonth(y - 1, 12) : makeYearMonth(y, m0);
    }

    function getPhcrWindows(evalMonth) {
      const T = parseYearMonth(evalMonth);
      if (!T) return null;
      return {
        T,
        X: { start: shiftYearMonth(T, -11), end: T },
        C: { start: shiftYearMonth(T, -23), end: shiftYearMonth(T, -12) },
        B: { start: shiftYearMonth(T, -35), end: shiftYearMonth(T, -24) },
        A: { start: shiftYearMonth(T, -47), end: shiftYearMonth(T, -36) },
      };
    }

    function getSuggestedMinMonthly(provinceName) {
      const key = normalizeProvinceKey(provinceName);
      return Object.prototype.hasOwnProperty.call(DEFAULT_MIN_MONTHLY_BY_PROVINCE, key)
        ? DEFAULT_MIN_MONTHLY_BY_PROVINCE[key]
        : null;
    }

    function getEffectiveMinMonthly(provinceName, overrides) {
      const key = normalizeProvinceKey(provinceName);
      if (overrides && key && Object.prototype.hasOwnProperty.call(overrides, key)) {
        const v = overrides[key];
        if (v === null || v === "" || v === undefined) return null;
        const n = Number(v);
        return Number.isFinite(n) && n > 0 ? n : null;
      }
      return getSuggestedMinMonthly(provinceName);
    }

    function formatDecVi(num) {
      return Number.isFinite(num) ? num.toFixed(2).replace(".", ",") : "–";
    }

    function evaluatePhcrCounts(counts, options = {}) {
      const A = Number(counts?.A) || 0;
      const B = Number(counts?.B) || 0;
      const C = Number(counts?.C) || 0;
      const X = Number(counts?.X) || 0;
      const monthT = Number(counts?.monthT) || 0;
      const hasSufficientBaseline =
        counts?.hasSufficientBaseline !== undefined
          ? Boolean(counts.hasSufficientBaseline)
          : options.hasSufficientBaseline !== undefined
            ? Boolean(options.hasSufficientBaseline)
            : true;
      const requiredFromVi = counts?.requiredFromVi || options.requiredFromVi || "";
      const excessParamRaw =
        options.excessOverMean !== undefined && options.excessOverMean !== null && options.excessOverMean !== ""
          ? options.excessOverMean
          : options.minExcess !== undefined && options.minExcess !== null && options.minExcess !== ""
            ? options.minExcess
            : DEFAULT_EXCESS_OVER_MEAN;
      const excessOverMeanNum = Number(excessParamRaw);
      const excessOverMean =
        Number.isFinite(excessOverMeanNum) && excessOverMeanNum >= 0
          ? excessOverMeanNum
          : DEFAULT_EXCESS_OVER_MEAN;
      const minExcess = excessOverMean;
      const sdMode = options.sdMode === "population" ? "population" : DEFAULT_SD_MODE;
      let minMonthly = null;
      if (options.minMonthly !== undefined) {
        if (options.minMonthly !== null && options.minMonthly !== "") {
          const n = Number(options.minMonthly);
          minMonthly = Number.isFinite(n) && n > 0 ? n : null;
        }
      } else if (options.provinceName) {
        minMonthly = getEffectiveMinMonthly(options.provinceName, options.minMonthlyByProvince);
      }

      const mu = (A + B + C) / 3;
      const ss = (A - mu) ** 2 + (B - mu) ** 2 + (C - mu) ** 2;
      const sd = Math.sqrt(ss / (sdMode === "population" ? 3 : 2));
      const threshold = mu + 2 * sd;
      const meanPlusK = mu + excessOverMean;
      const excess = X - mu;
      const primaryMet = hasSufficientBaseline && X > threshold + EPS && X > meanPlusK + EPS;
      const supplementMet = minMonthly !== null && monthT >= minMonthly;
      const level = primaryMet ? "red" : supplementMet ? "yellow" : null;
      const alert = level !== null;
      let criteriaStatus = "Không";
      if (primaryMet && supplementMet) criteriaStatus = "Chính + Bổ sung";
      else if (primaryMet) criteriaStatus = "Chính";
      else if (supplementMet && !hasSufficientBaseline) criteriaStatus = "Bổ sung (Không đủ nền)";
      else if (supplementMet) criteriaStatus = "Bổ sung";
      else if (!hasSufficientBaseline) criteriaStatus = "Không đủ nền";

      const insufficientBaselineMessage = hasSufficientBaseline
        ? ""
        : requiredFromVi
          ? `Không đủ 48 tháng dữ liệu nền (cần từ ${requiredFromVi})`
          : "Không đủ 48 tháng dữ liệu nền";

      return {
        A,
        B,
        C,
        X,
        monthT,
        mean: mu,
        mu,
        sd,
        sigma: sd,
        sdMode,
        sdLabel: sdMode === "population" ? "SD tổng thể (n)" : "SD mẫu (n−1)",
        threshold,
        meanPlusK,
        excess,
        excessOverMean,
        minExcess,
        minMonthly,
        hasSufficientBaseline,
        insufficientBaselineMessage,
        primaryMet,
        supplementMet,
        level,
        alert,
        criteriaStatus,
      };
    }

    function evaluatePhcrCommune(records, options = {}) {
      const list = Array.isArray(records) ? records : [];
      const cutoff = toLocalDate(options.cutoffDate);
      let minDx = null;
      let maxDx = null;
      for (const rec of list) {
        const d = toLocalDate(rec?.dxDate);
        if (!d || (cutoff && d > cutoff)) continue;
        if (!minDx || d < minDx) minDx = d;
        if (!maxDx || d > maxDx) maxDx = d;
      }
      const evalObj =
        parseYearMonth(options.evalMonth) || defaultEvalMonth(options.cutoffDate || maxDx);
      const windows = evalObj ? getPhcrWindows(evalObj) : null;
      if (!windows) {
        return {
          ...evaluatePhcrCounts(
            { A: 0, B: 0, C: 0, X: 0, monthT: 0, hasSufficientBaseline: false },
            options,
          ),
          windows: null,
          evalMonth: null,
          evalMonthVi: "",
          rowsX: [],
          rowsT: [],
          subset: [],
        };
      }

      let A = 0;
      let B = 0;
      let C = 0;
      let X = 0;
      let monthT = 0;
      const rowsX = [];
      const rowsT = [];
      const tIdx = windows.T.monthIndex;
      const xStart = windows.X.start.monthIndex;
      const cStart = windows.C.start.monthIndex;
      const cEnd = windows.C.end.monthIndex;
      const bStart = windows.B.start.monthIndex;
      const bEnd = windows.B.end.monthIndex;
      const aStart = windows.A.start.monthIndex;
      const aEnd = windows.A.end.monthIndex;

      for (const rec of list) {
        const d = toLocalDate(rec?.dxDate);
        if (!d || (cutoff && d > cutoff)) continue;
        const mIdx = d.getFullYear() * 12 + d.getMonth();
        if (mIdx >= xStart && mIdx <= tIdx) {
          X++;
          rowsX.push(rec);
          if (mIdx === tIdx) {
            monthT++;
            rowsT.push(rec);
          }
        } else if (mIdx >= cStart && mIdx <= cEnd) {
          C++;
        } else if (mIdx >= bStart && mIdx <= bEnd) {
          B++;
        } else if (mIdx >= aStart && mIdx <= aEnd) {
          A++;
        }
      }

      let hasSufficientBaseline;
      if (options.hasSufficientBaseline !== undefined) {
        hasSufficientBaseline = Boolean(options.hasSufficientBaseline);
      } else {
        const earliest =
          options.scopeEarliestDx !== undefined ? toLocalDate(options.scopeEarliestDx) : minDx;
        const earliestIdx = earliest ? earliest.getFullYear() * 12 + earliest.getMonth() : null;
        hasSufficientBaseline = earliestIdx !== null && earliestIdx <= aStart;
      }

      const res = evaluatePhcrCounts(
        { A, B, C, X, monthT, hasSufficientBaseline, requiredFromVi: windows.A.start.vi },
        options,
      );
      return {
        ...res,
        windows,
        evalMonth: windows.T.ym,
        evalMonthVi: windows.T.vi,
        rowsX,
        rowsT,
        subset: res.primaryMet ? rowsX : rowsT,
      };
    }

    function evaluatePhcrAll(records, options = {}) {
      const list = Array.isArray(records) ? records : [];
      const cutoff = toLocalDate(options.cutoffDate);
      let minDx = null;
      let maxDx = null;
      for (const rec of list) {
        const d = toLocalDate(rec?.dxDate);
        if (!d || (cutoff && d > cutoff)) continue;
        if (!minDx || d < minDx) minDx = d;
        if (!maxDx || d > maxDx) maxDx = d;
      }
      const evalObj =
        parseYearMonth(options.evalMonth) || defaultEvalMonth(options.cutoffDate || maxDx);
      const windows = evalObj ? getPhcrWindows(evalObj) : null;
      const sdMode = options.sdMode === "population" ? "population" : DEFAULT_SD_MODE;
      const sdLabel = sdMode === "population" ? "SD tổng thể (n)" : "SD mẫu (n−1)";
      const excessParamRaw =
        options.excessOverMean !== undefined && options.excessOverMean !== null && options.excessOverMean !== ""
          ? options.excessOverMean
          : options.minExcess !== undefined && options.minExcess !== null && options.minExcess !== ""
            ? options.minExcess
            : DEFAULT_EXCESS_OVER_MEAN;
      const excessOverMeanNum = Number(excessParamRaw);
      const excessOverMean =
        Number.isFinite(excessOverMeanNum) && excessOverMeanNum >= 0
          ? excessOverMeanNum
          : DEFAULT_EXCESS_OVER_MEAN;
      const minExcess = excessOverMean;

      if (!windows) {
        return {
          evalMonth: null,
          evalMonthVi: "",
          windows: null,
          sdMode,
          sdLabel,
          excessOverMean,
          minExcess,
          hasSufficientBaseline: false,
          insufficientBaselineMessage: "Không đủ 48 tháng dữ liệu nền",
          communes: [],
          alerted: [],
          redCount: 0,
          yellowCount: 0,
          provinceSummary: [],
        };
      }

      const earliest =
        options.scopeEarliestDx !== undefined ? toLocalDate(options.scopeEarliestDx) : minDx;
      const earliestIdx = earliest ? earliest.getFullYear() * 12 + earliest.getMonth() : null;
      const aStart = windows.A.start.monthIndex;
      const hasSufficientBaseline =
        options.hasSufficientBaseline !== undefined
          ? Boolean(options.hasSufficientBaseline)
          : earliestIdx !== null && earliestIdx <= aStart;
      const insufficientBaselineMessage = hasSufficientBaseline
        ? ""
        : `Không đủ 48 tháng dữ liệu nền (cần từ ${windows.A.start.vi})`;

      const groups = new Map();
      for (const rec of list) {
        const prov = String(rec?.province || "").trim() || "Không xác định";
        const comm = String(rec?.commune || "").trim() || "Không xác định";
        const key = rec?.communeKey || `${prov}|${comm}`;
        let g = groups.get(key);
        if (!g) {
          g = { communeKey: key, province: prov, commune: comm, rows: [] };
          groups.set(key, g);
        }
        g.rows.push(rec);
      }

      const communes = [];
      const provMap = new Map();
      let redCount = 0;
      let yellowCount = 0;

      for (const g of groups.values()) {
        const evaluated = evaluatePhcrCommune(g.rows, {
          ...options,
          evalMonth: windows.T.ym,
          provinceName: g.province,
          hasSufficientBaseline,
          excessOverMean,
          minExcess,
          sdMode,
        });
        const item = {
          communeKey: g.communeKey,
          province: g.province,
          commune: g.commune,
          totalCases: g.rows.length,
          ...evaluated,
        };
        communes.push(item);
        if (item.level === "red") redCount++;
        else if (item.level === "yellow") yellowCount++;

        let ps = provMap.get(g.province);
        if (!ps) {
          ps = {
            province: g.province,
            totalCommunesWithCases: 0,
            redCount: 0,
            yellowCount: 0,
            alertCount: 0,
            minMonthly: item.minMonthly,
          };
          provMap.set(g.province, ps);
        }
        ps.totalCommunesWithCases++;
        if (item.level === "red") {
          ps.redCount++;
          ps.alertCount++;
        } else if (item.level === "yellow") {
          ps.yellowCount++;
          ps.alertCount++;
        }
      }

      const alerted = communes
        .filter((c) => c.alert)
        .sort(
          (a, b) =>
            (a.level === "red" ? 0 : 1) - (b.level === "red" ? 0 : 1) ||
            b.excess - a.excess ||
            b.X - a.X ||
            b.monthT - a.monthT ||
            a.commune.localeCompare(b.commune, "vi"),
        );

      const provinceSummary = [...provMap.values()]
        .map((ps) => ({
          ...ps,
          pctAlerted: ps.totalCommunesWithCases
            ? (100 * ps.alertCount) / ps.totalCommunesWithCases
            : 0,
        }))
        .sort(
          (a, b) =>
            b.alertCount - a.alertCount ||
            b.redCount - a.redCount ||
            a.province.localeCompare(b.province, "vi"),
        );

      return {
        evalMonth: windows.T.ym,
        evalMonthVi: windows.T.vi,
        windows,
        sdMode,
        sdLabel,
        excessOverMean,
        minExcess,
        hasSufficientBaseline,
        insufficientBaselineMessage,
        communes,
        alerted,
        redCount,
        yellowCount,
        provinceSummary,
      };
    }

    function migratePhcrPreference(saved) {
      if (!saved || typeof saved !== "object") {
        return { migrated: false, excessOverMean: DEFAULT_EXCESS_OVER_MEAN };
      }
      const hasNewKey =
        saved.excessOverMean !== undefined && saved.excessOverMean !== null && saved.excessOverMean !== "";
      const raw = hasNewKey ? Number(saved.excessOverMean) : Number(saved.minExcess);
      if (!Number.isFinite(raw) || raw < 0 || raw > 1000) {
        return { migrated: false, excessOverMean: DEFAULT_EXCESS_OVER_MEAN };
      }
      if (!hasNewKey && raw === 3) {
        return { migrated: true, excessOverMean: DEFAULT_EXCESS_OVER_MEAN };
      }
      return { migrated: false, excessOverMean: raw };
    }

    function formatPhcrMessage(item, { multiProvince = false } = {}) {
      if (!item) return "";
      const rawComm = String(item.commune || "Không xác định").trim();
      const baseName = /^(?:xã|phường|thị trấn|đặc khu)\s/i.test(rawComm) ? rawComm : `Xã ${rawComm}`;
      const label =
        multiProvince && item.province && item.province !== "Không xác định"
          ? `${baseName} (${item.province})`
          : baseName;
      const tVi = item.windows?.T?.vi || item.evalMonthVi || "";
      const xStartVi = item.windows?.X?.start?.vi || "";
      const xEndVi = item.windows?.X?.end?.vi || "";
      const suppPart =
        item.supplementMet && item.minMonthly != null
          ? `; tháng ${tVi}: ${item.monthT} ca ≥ ${item.minMonthly}`
          : "";
      if (!item.hasSufficientBaseline) {
        return `${label}: ${item.insufficientBaselineMessage}${suppPart}. ${SIGNAL_DISCLAIMER}`;
      }
      const kVal = item.excessOverMean ?? item.minExcess ?? DEFAULT_EXCESS_OVER_MEAN;
      const kText = String(kVal).replace(".", ",");
      return `${label}: 12 tháng gần nhất (${xStartVi}–${xEndVi}) ${item.X} ca; nền A/B/C = ${item.A}/${item.B}/${item.C}; TB ${formatDecVi(item.mean)}; SD ${formatDecVi(item.sd)}; ngưỡng TB+2SD ${formatDecVi(item.threshold)}; vượt TB ${formatDecVi(item.excess)} ca (X > TB + ${kText})${suppPart}. ${SIGNAL_DISCLAIMER}`;
    }

    return Object.freeze({
      DEFAULT_EXCESS_OVER_MEAN,
      DEFAULT_MIN_EXCESS,
      DEFAULT_SD_MODE,
      PROVINCE_SUGGESTION_LABEL,
      SIGNAL_DISCLAIMER,
      DEFAULT_MIN_MONTHLY_BY_PROVINCE,
      normalizeProvinceKey,
      toLocalDate,
      parseYearMonth,
      shiftYearMonth,
      defaultEvalMonth,
      getPhcrWindows,
      getSuggestedMinMonthly,
      getEffectiveMinMonthly,
      formatDecVi,
      migratePhcrPreference,
      evaluatePhcrCounts,
      evaluatePhcrCommune,
      evaluatePhcrAll,
      formatPhcrMessage,
    });
  })();
  if (typeof window !== "undefined") window.HEADAlerts = HEADAlerts;
  /* @phcr-engine:end */

  const phcrState = {
    minExcess: HEADAlerts.DEFAULT_MIN_EXCESS,
    sdMode: HEADAlerts.DEFAULT_SD_MODE,
    evalMonth: "",
    minMonthlyByProvince: {},
    loaded: false,
  };
  let lastPhcrResult = null;

  function getPhcrDefaultEvalMonth(refDate) {
    let d = refDate || z || Nn;
    if (!d && j.length) {
      for (const rec of j) rec.dxDate && (!d || rec.dxDate > d) && (d = rec.dxDate);
    }
    return HEADAlerts.defaultEvalMonth(d || new Date());
  }

  function getPhcrOptions(refDate) {
    const defT = getPhcrDefaultEvalMonth(refDate);
    const chosenT = HEADAlerts.parseYearMonth(phcrState.evalMonth) || defT;
    return {
      excessOverMean: phcrState.minExcess,
      minExcess: phcrState.minExcess,
      sdMode: phcrState.sdMode,
      evalMonth: chosenT ? chosenT.ym : "",
      cutoffDate: refDate || z || Nn,
      minMonthlyByProvince: phcrState.minMonthlyByProvince,
    };
  }

  function sanitizePhcrStateForPref() {
    const cleanMin = {};
    for (const [k, v] of Object.entries(phcrState.minMonthlyByProvince || {})) {
      const key = HEADAlerts.normalizeProvinceKey(k);
      if (!key) continue;
      if (v === null || v === "") cleanMin[key] = null;
      else {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) cleanMin[key] = Math.round(n);
      }
    }
    return {
      minExcess: Number.isFinite(phcrState.minExcess) ? phcrState.minExcess : HEADAlerts.DEFAULT_MIN_EXCESS,
      sdMode: phcrState.sdMode === "population" ? "population" : "sample",
      evalMonth: HEADAlerts.parseYearMonth(phcrState.evalMonth)?.ym || "",
      minMonthlyByProvince: cleanMin,
    };
  }

  function savePhcrPreference() {
    try {
      const api = window.dashboardAPI;
      if (api && typeof api.setPreference === "function") {
        Promise.resolve(api.setPreference("phcrParams", sanitizePhcrStateForPref())).catch(() => {});
      }
    } catch {}
  }

  async function loadPhcrPreference() {
    try {
      const api = window.dashboardAPI;
      if (!api || typeof api.getPreference !== "function") return;
      const saved = await Promise.resolve(api.getPreference("phcrParams"));
      if (!saved || typeof saved !== "object") return;
      const mig = HEADAlerts.migratePhcrPreference(saved);
      phcrState.minExcess = mig.excessOverMean;
      if (saved.sdMode === "population" || saved.sdMode === "sample") phcrState.sdMode = saved.sdMode;
      if (typeof saved.evalMonth === "string") {
        phcrState.evalMonth = HEADAlerts.parseYearMonth(saved.evalMonth)?.ym || "";
      }
      if (saved.minMonthlyByProvince && typeof saved.minMonthlyByProvince === "object") {
        const next = {};
        for (const [k, v] of Object.entries(saved.minMonthlyByProvince)) {
          const key = HEADAlerts.normalizeProvinceKey(k);
          if (!key) continue;
          if (v === null || v === "") next[key] = null;
          else {
            const n = Number(v);
            if (Number.isFinite(n) && n > 0) next[key] = Math.round(n);
          }
        }
        phcrState.minMonthlyByProvince = next;
      }
      phcrState.loaded = true;
      if (mig.migrated) savePhcrPreference();
      renderPhcrParamPanels();
      if (j.length) {
        Ct.problem = 1;
        if (Vt === "problem") ra();
        if (Vt === "dash" && Yt.on) St();
      }
    } catch {}
  }

  function collectPhcrProvinceEntries() {
    const byKey = new Map();
    const addProv = (name, inScope) => {
      const clean = H(name);
      if (!clean || clean === X) return;
      const key = HEADAlerts.normalizeProvinceKey(clean);
      if (!key) return;
      const existing = byKey.get(key);
      if (!existing) byKey.set(key, { key, name: clean, inScope: Boolean(inScope) });
      else if (inScope) existing.inScope = true;
    };
    const t = activeTier || getTier();
    if (t?.area?.provinceName) addProv(t.area.provinceName, true);
    if (j.length) {
      for (const rec of At()) addProv(rec.province, true);
    }
    if (t?.id === "VIEN") {
      const inst = getSelectedInstitute(t);
      for (const p of inst?.provinces || []) addProv(p.name, true);
    }
    for (const inst of getAllInstitutes()) {
      for (const p of inst.provinces || []) addProv(p.name, t?.id === "TW");
    }
    return [...byKey.values()].sort(
      (a, b) => (b.inScope ? 1 : 0) - (a.inScope ? 1 : 0) || rt(a.name, b.name),
    );
  }

  function renderPhcrProvinceSummaryHtml(phcrRes) {
    if (!phcrRes) return "";
    const rows = phcrRes.provinceSummary || [];
    const totComm = rows.reduce((s, r) => s + r.totalCommunesWithCases, 0);
    const totRed = rows.reduce((s, r) => s + r.redCount, 0);
    const totYel = rows.reduce((s, r) => s + r.yellowCount, 0);
    const totAlert = rows.reduce((s, r) => s + r.alertCount, 0);
    return `<section class="card phcrSummaryCard"><h3>Tóm tắt cảnh báo dịch PHCR theo tỉnh/thành phố</h3><div class="sub">Tháng đánh giá T: <b>${M(phcrRes.evalMonthVi || "–")}</b> · Độ lệch chuẩn: <b>${M(phcrRes.sdLabel)}</b> · Vượt TB nền: <b>X &gt; μ + ${M(String(phcrRes.excessOverMean ?? phcrRes.minExcess))}</b> · Tính theo từng xã/phường, không xuất danh sách định danh ca bệnh.</div><div class="tw"><table class="tbl"><thead><tr><th>Tỉnh/TP</th><th>Số xã cảnh báo / Tổng xã có ca</th><th>Xã mức Đỏ</th><th>Xã mức Vàng</th><th>Tỷ lệ xã cảnh báo</th><th>Ngưỡng tháng T (minMonthly)</th></tr></thead><tbody>${rows
      .map(
        (row) =>
          `<tr><td>${M(row.province)}</td><td><b>${w(row.alertCount)}</b> / ${w(row.totalCommunesWithCases)}</td><td>${w(row.redCount)}</td><td>${w(row.yellowCount)}</td><td>${ut(row.alertCount, row.totalCommunesWithCases)}</td><td>${row.minMonthly != null ? "≥ " + w(row.minMonthly) + " ca" : "Tắt (trống)"}</td></tr>`,
      )
      .join("")}${
      rows.length > 1
        ? `<tr class="phcrTotalRow"><td>Tổng cộng</td><td>${w(totAlert)} / ${w(totComm)}</td><td>${w(totRed)}</td><td>${w(totYel)}</td><td>${ut(totAlert, totComm)}</td><td>—</td></tr>`
        : ""
    }${rows.length ? "" : '<tr><td colspan="6" class="note">Không có dữ liệu xã/phường trong phạm vi lọc.</td></tr>'}</tbody></table></div></section>`;
  }

  function onPhcrParamsChanged() {
    savePhcrPreference();
    renderPhcrParamPanels();
    Ct.problem = 1;
    if (j.length) {
      if (Vt === "problem") ra();
      if (Vt === "dash" && Yt.on) St();
    }
  }

  function buildPhcrPanelInto(host, kind) {
    if (!host) return;
    const prevDetails = host.querySelector("details.phcrBox");
    const prevProvDetails = host.querySelector("details.phcrProvDetails");
    const isOpen = prevDetails ? prevDetails.open : kind === "problem" || Boolean(Yt.on);
    const isProvOpen = prevProvDetails ? prevProvDetails.open : false;

    const defT = getPhcrDefaultEvalMonth();
    const activeT = HEADAlerts.parseYearMonth(phcrState.evalMonth) || defT;
    const sdLabel = phcrState.sdMode === "population" ? "SD tổng thể (n)" : "SD mẫu (n−1)";
    const provs = collectPhcrProvinceEntries();
    const inScopeProvs = provs.filter((p) => p.inScope);
    const singleProv = inScopeProvs.length === 1 ? inScopeProvs[0] : null;
    const singleVal = singleProv
      ? HEADAlerts.getEffectiveMinMonthly(singleProv.name, phcrState.minMonthlyByProvince)
      : null;

    host.innerHTML = `<details class="phcrBox" data-phcr-kind="${kind}"${isOpen ? " open" : ""}>
      <summary>Tham số cảnh báo dịch (PHCR) <span class="phcrDraftTag">${M(HEADAlerts.PROVINCE_SUGGESTION_LABEL)}</span> <span class="chip muted">Tháng T: ${M(activeT ? activeT.vi : "–")} · ${M(sdLabel)} · X &gt; μ + ${M(String(phcrState.minExcess))}</span></summary>
      <div class="phcrGrid">
        <div class="phcrField">
          <label for="phcrMonth_${kind}">Tháng đánh giá T ${phcrState.evalMonth ? "(chọn tay)" : "(mặc định theo ngày chốt)"}</label>
          <div class="phcrInlineRow">
            <input id="phcrMonth_${kind}" type="month" data-phcr="evalMonth" value="${M(activeT ? activeT.ym : "")}">
            <button type="button" class="btn ghost sm" data-phcr-reset="evalMonth" title="Đặt lại tháng T mặc định theo ngày chốt">↺</button>
          </div>
        </div>
        <div class="phcrField">
          <label for="phcrExcess_${kind}" title="Theo dự thảo HD PHCR 01/12/2026 ('cao hơn trung bình 2 trường hợp') và bài CDC 2019 ('>2 diagnoses'); so sánh lớn hơn chặt X > μ + k, mặc định k = 2">Vượt trung bình nền hơn k ca (X &gt; μ + k) ⓘ</label>
          <input id="phcrExcess_${kind}" type="number" min="0" max="1000" step="1" data-phcr="minExcess" value="${M(String(phcrState.minExcess))}">
        </div>
        <div class="phcrField">
          <label for="phcrSd_${kind}">Độ lệch chuẩn (SD)</label>
          <select id="phcrSd_${kind}" data-phcr="sdMode">
            <option value="sample"${phcrState.sdMode !== "population" ? " selected" : ""}>SD mẫu (n−1) — STDEV.S</option>
            <option value="population"${phcrState.sdMode === "population" ? " selected" : ""}>SD tổng thể (n) — STDEV.P</option>
          </select>
        </div>
        ${
          singleProv
            ? `<div class="phcrField">
          <label for="phcrProvSingle_${kind}">Ca tối thiểu tháng T — ${M(singleProv.name)}</label>
          <div class="phcrInlineRow">
            <input id="phcrProvSingle_${kind}" type="number" min="1" max="10000" step="1" placeholder="Để trống = tắt" data-phcr-prov="${M(singleProv.key)}" value="${singleVal != null ? M(String(singleVal)) : ""}">
            <button type="button" class="btn ghost sm" data-phcr-reset="minMonthly" title="Khôi phục gợi ý theo dự thảo HD PHCR">↺</button>
          </div>
        </div>`
            : `<div class="phcrField">
          <label>Ca tối thiểu tháng T theo tỉnh (minMonthly)</label>
          <button type="button" class="btn ghost sm" data-phcr-reset="minMonthly">↺ Khôi phục gợi ý tỉnh</button>
        </div>`
        }
      </div>
      <p class="phcrNote">Lưu ý: tiêu chí chính áp dụng đồng thời X &gt; μ + 2σ và X &gt; μ + k (mặc định k = 2 theo dự thảo HD PHCR 01/12/2026 “cao hơn trung bình 2 trường hợp” và bài CDC 2019 “&gt;2 diagnoses”). Tiêu chí bổ sung tháng T để trống sẽ tắt. ${M(HEADAlerts.PROVINCE_SUGGESTION_LABEL)}.</p>
      <details class="phcrProvDetails"${isProvOpen ? " open" : ""}>
        <summary>Ngưỡng ca tối thiểu trong tháng T theo tỉnh (${w(inScopeProvs.length || provs.length)} tỉnh — ${M(HEADAlerts.PROVINCE_SUGGESTION_LABEL)})</summary>
        <div class="phcrProvGrid">${(inScopeProvs.length ? inScopeProvs : provs)
          .map((p) => {
            const eff = HEADAlerts.getEffectiveMinMonthly(p.name, phcrState.minMonthlyByProvince);
            return `<label class="phcrProvItem"><span>${M(p.name)}</span><input type="number" min="1" max="10000" step="1" placeholder="Tắt" data-phcr-prov="${M(p.key)}" value="${eff != null ? M(String(eff)) : ""}"></label>`;
          })
          .join("")}</div>
      </details>
    </details>`;

    const monthIn = host.querySelector('[data-phcr="evalMonth"]');
    if (monthIn) {
      monthIn.onchange = () => {
        phcrState.evalMonth = HEADAlerts.parseYearMonth(monthIn.value)?.ym || "";
        onPhcrParamsChanged();
      };
    }
    const excessIn = host.querySelector('[data-phcr="minExcess"]');
    if (excessIn) {
      excessIn.onchange = () => {
        const val = Number(excessIn.value);
        phcrState.minExcess = Number.isFinite(val) && val >= 0 ? Math.min(1000, val) : HEADAlerts.DEFAULT_MIN_EXCESS;
        onPhcrParamsChanged();
      };
    }
    const sdSel = host.querySelector('[data-phcr="sdMode"]');
    if (sdSel) {
      sdSel.onchange = () => {
        phcrState.sdMode = sdSel.value === "population" ? "population" : "sample";
        onPhcrParamsChanged();
      };
    }
    host.querySelectorAll("[data-phcr-prov]").forEach((inp) => {
      inp.onchange = () => {
        const pKey = inp.dataset.phcrProv;
        const raw = inp.value.trim();
        if (!raw) {
          phcrState.minMonthlyByProvince[pKey] = null;
        } else {
          const num = Number(raw);
          phcrState.minMonthlyByProvince[pKey] = Number.isFinite(num) && num >= 1 ? Math.round(num) : null;
        }
        onPhcrParamsChanged();
      };
    });
    host.querySelectorAll("[data-phcr-reset]").forEach((btn) => {
      btn.onclick = () => {
        if (btn.dataset.phcrReset === "evalMonth") {
          phcrState.evalMonth = "";
        } else if (btn.dataset.phcrReset === "minMonthly") {
          phcrState.minMonthlyByProvince = {};
        }
        onPhcrParamsChanged();
      };
    });
  }

  function renderPhcrParamPanels() {
    buildPhcrPanelInto(C("phcrParamsMap"), "map");
    buildPhcrPanelInto(C("phcrParamsProblem"), "problem");
  }

  const zzTip = (t) => ` <span class="tipI" title="${M(t)}">ⓘ</span>`,
    zzTipRR =
      "Gắn cờ khi giá trị gốc cột Đối tượng mâu thuẫn với nhóm Đường lây: (1) Đối tượng là MSM/Người có quan hệ tình dục đồng giới nhưng Đường lây không thuộc nhóm Tình dục (Mã 2); (2) Đối tượng là Con của người nhiễm HIV nhưng Đường lây không phải Mẹ truyền sang con (Mã 3); (3) Đối tượng là NCMT/Người tiêm chích ma túy nhưng Đường lây không thuộc nhóm Đường máu (Mã 1). Đường lây trống/không rõ ở 3 nhóm này cũng bị gắn cờ. Mẫu số: hồ sơ thô (trước gộp trùng) còn sống theo Bộ lọc chung.",
    zzTipTB =
      "Tính trên dữ liệu ĐÃ LỌC TRÙNG 3 bước, theo Bộ lọc chung. Mẫu số: hồ sơ có Kết quả XN bằng sinh phẩm nhanh là Nhiễm mới hoặc Nhiễm lâu (được làm XNNM). Tử số: trong mẫu số, hồ sơ có Đối tượng là Bệnh nhân lao hoặc Người có triệu chứng lâm sàng nghi ngờ AIDS (cột Đối tượng chứa “lao”, “nghi ngờ … AIDS” hoặc “triệu chứng … AIDS”).",
    zzTipRB =
      "Tính trên dữ liệu ĐÃ LỌC TRÙNG 3 bước, theo Bộ lọc chung. Mẫu số: hồ sơ có Kết quả XN bằng sinh phẩm nhanh là Nhiễm mới (RTRI +). Tử số: trong mẫu số, hồ sơ có cột Kết luận chẩn đoán nhiễm mới để trống (Blanks).",
    zzTipRoute =
      "Hồ sơ thô còn sống có Đường lây trống, “Không có”, “Không rõ” hoặc giá trị không xếp được vào Đường máu (Mã 1)/Tình dục (Mã 2)/Mẹ truyền sang con (Mã 3); CỘNG hồ sơ có đường lây không hợp lý với Đối tượng (lỗi logic số 2). Mỗi hồ sơ chỉ đếm 1 lần.",
    zzTipDxDate =
      "Chỉ xét cột Ngày XN khẳng định (KHÔNG xét Ngày cập nhật và Ngày xã yêu cầu cập nhật). Ngày xuất dữ liệu lấy từ thời điểm sửa đổi tệp (file.lastModified) của file HIV INFO; nếu không có thì lấy ngày hiện tại. Nếu cột ngày có định dạng lạ (ví dụ mm/dd), phần mềm hiển thị cảnh báo chất lượng dữ liệu thay vì tự đoán.",
    zzAll = new Set([5, 12, 13, 14]),
    zzNm = {
      XU_HUONG_TONG: "Xu hướng ca mới chung",
      PHCR_XA: "Cảnh báo dịch xã/phường (PHCR)",
      XA_CUM_NM: "Cụm nhiễm mới",
      XA_HTCT: "Xã/phường nhiều HTCT cần rà soát",
      CO_CAU: "Thay đổi cơ cấu đối tượng",
      CD_MUON: "Chẩn đoán muộn",
      TV_SOM: "Tử vong sớm sau chẩn đoán",
      CHUA_ARV: "Ca mới chưa kết nối ARV",
      MAT_DAU_DT: "Mất dấu điều trị",
      TLVR_QUA_HAN: "Tải lượng virus quá hạn",
      TRE_NHAP: "Trễ nhập liệu",
      THIEU_TT: "Thiếu thông tin",
      LOI_LOGIC: "Lỗi logic dữ liệu",
      TRUNG: "Bản ghi trùng",
    },
    zzPOP = {
      "ho chi minh": 13800000,
      "ha noi": 8860000,
      "dong nai": 4490000,
      "hai phong": 4150000,
      "ninh binh": 3840000,
      "thanh hoa": 3770000,
      "an giang": 3740000,
      "phu tho": 3700000,
      "bac ninh": 3570000,
      "nghe an": 3450000,
      "vinh long": 3400000,
      "dong thap": 3400000,
      "lam dong": 3360000,
      "hung yen": 3310000,
      "can tho": 3220000,
      "gia lai": 3180000,
      "da nang": 3060000,
      "tay ninh": 2980000,
      "dak lak": 2850000,
      "ca mau": 2150000,
      "khanh hoa": 1900000,
      "quang ngai": 1880000,
      "tuyen quang": 1760000,
      "thai nguyen": 1750000,
      "lao cai": 1670000,
      "quang tri": 1580000,
      "quang ninh": 1410000,
      "ha tinh": 1340000,
      "son la": 1340000,
      "hue": 1190000,
      "lang son": 820000,
      "dien bien": 670000,
      "cao bang": 560000,
      "lai chau": 500000,
    };
  let zzDataVer = 0,
    zzPopOv = {};
  try {
    zzPopOv = JSON.parse(localStorage.getItem("hiv_dashboard_pop_v1") || "{}") || {};
  } catch {}
  function zzTipCntF() {
    const k = Object.keys(_n);
    return `Số LOẠI cảnh báo trong danh mục theo dõi (${k.length} loại: ${k.map((e) => zzNm[e] || e).join(", ")}). Đây là danh mục, không phải số vấn đề phát hiện được — số vấn đề vượt ngưỡng xem ô “Vấn đề đang hiển thị”. Với các trường của HIV INFO hiện tính được 7 loại: Xu hướng ca mới chung, Cảnh báo dịch xã/phường (PHCR), Ca mới chưa kết nối ARV, Tử vong sớm sau chẩn đoán, Xã/phường nhiều HTCT cần rà soát, Lỗi logic dữ liệu, Bản ghi trùng; các loại còn lại cần dữ liệu HTS/OPC.`;
  }
  function zzRt(t) {
    return $e(N(t, "route")) === "Không rõ" || Li(t);
  }
  function zzArtDead(t) {
    return /^(tuvong|dachet|dead)/.test(at(N(t, "artStatus")));
  }
  function zzResDT(t) {
    return ["resCurrent", "resPermanent"].some((e) => at(N(t, e)).includes("dangdieutri"));
  }
  function zzPopSave() {
    try {
      localStorage.setItem("hiv_dashboard_pop_v1", JSON.stringify(zzPopOv));
    } catch {}
  }
  function zzPopProvs() {
    const t = selectedFilter("province");
    const base = activeTier ? j.filter((e) => isInTierScope(e, activeTier)) : j;
    return [...new Set(t ? [...t] : base.map((e) => e.province))].filter((e) => e !== X).sort();
  }
  function zzPopVal() {
    const t = zzPopProvs(),
      e = t.join("|");
    let n = 0;
    const i = [];
    for (const a of t) {
      const r = zzPOP[G(a)];
      r ? (n += r) : i.push(a);
    }
    const s = zzPopOv[e] != null;
    return { ps: t, k: e, def: n, miss: i, ov: s, val: s ? zzPopOv[e] : n };
  }
  function zzPopExport() {
    const t = {};
    for (const e of new Set(j.map((n) => n.province))) {
      const n = zzPOP[G(e)];
      n && (t[e] = n);
    }
    return { d: t, ov: { ...zzPopOv } };
  }
  function zzPopShow() {
    const t = C("popRate"),
      e = C("popInput");
    if (!t || !e) return;
    e._b ||
      ((e._b = 1),
      e.addEventListener("input", () => {
        const o = zzPopVal(),
          l = Math.round(Number(e.value));
        (l > 0 ? (zzPopOv[o.k] = l) : delete zzPopOv[o.k], zzPopSave(), zzPopShow());
      }),
      (C("popReset").onclick = () => {
        (delete zzPopOv[zzPopVal().k], zzPopSave(), (e.value = ""), zzPopShow());
      }));
    const n = zzPopVal(),
      i = Oe.alive || 0,
      s = ["region", "communeKey", "residence", "sex", "age", "risk"].some((key) => selectedFilter(key));
    (document.activeElement !== e && (e.value = n.val || ""),
      (t.textContent = n.val > 0 ? R((1e5 * i) / n.val) : "—"));
    let a = `${w(i)} còn sống / ${n.val > 0 ? w(n.val) : "?"} dân · tính tại ${reportDate(reportLifeCutoff())}`;
    ((a += n.ov
      ? " · dân số nhập tay"
      : n.miss.length
        ? " · chưa có dân số: " + n.miss.map(Rt).join(", ")
        : " · dân số TB 2025 (Cục Thống kê)"),
      s && (a += " · ⚠ đang lọc dưới cấp tỉnh/quần thể: nhập dân số tương ứng"),
      (C("popSub").textContent = a));
  }
  const zzDC = {
      "Mã 7 - Không rõ": "Không rõ",
      "Mã 1 - Giai đoạn cuối của AIDS": "AIDS",
      "Mã 3 - Sốc do sử dụng ma túy quá liều": "Sốc do sử dụng ma túy quá liều",
      "Mã 6 - Khác (Ghi rõ)": "Khác (Ghi rõ)",
      "Mã 2 - Do mắc bệnh khác": "Bệnh khác",
      "Mã 4 - Tự tử": "Tự tử",
      "Mã 5 - Tai nạn": "Tai nạn",
    },
    zzCols = [
      "name",
      "sex",
      "birth",
      "cccd",
      "cmnd",
      "bhyt",
      "province",
      "commune",
      "resCurrent",
      "resPermanent",
      "dx",
      "risk",
      "route",
      "ethnicity",
      "status",
      "death",
      "deathCause",
      "arv",
      "artStatus",
      "aidsStatus",
      "aidsDate",
      "consentRecent",
      "rapidRecent",
      "recent",
      "bloodSite",
      "transferSurveillanceDate",
      "suspectedDuplicate",
    ],
    zzNorm = (t) => String(t).replace(/ⓘ/g, "").replace(/\s+/g, " ").trim();
  function zzTbRisk(t) {
    return /lao|nghi ngờ.*aids|triệu chứng.*aids/i.test(J(N(t, "risk")));
  }
  function zzQItems() {
    const t = dn(),
      e = t.filter((row) => aliveAtReportCutoff(row, reportLifeCutoff())),
      n = At(),
      i = Gi(),
      s = [],
      a = (c, h, d, u) => s.push({ sec: c, label: h, f: d, dedup: !!u }),
      r = "Gộp trùng và cờ",
      o = "A. Thiếu thông tin (còn sống)",
      l = "B. Xét nghiệm nhiễm mới",
      c = "C. Lỗi logic";
    (a(r, "Tổng số bản ghi trùng đã loại", () => t.filter((h) => nn.has(h._src))),
      a(r, "1. Loại trùng bước CCCD", () => t.filter((h) => nn.get(h._src) === "CCCD")),
      a(r, "2. Loại trùng bước CMND", () => t.filter((h) => nn.get(h._src) === "CMND")),
      a(r, "3. Loại trùng bước XNKĐ", () => t.filter((h) => nn.get(h._src) === "XNKĐ")),
      a(r, "Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh", () => t.filter((h) => Mn.has(h._src))),
      E("name") &&
        E("birth") &&
        E("sex") &&
        a(
          r,
          ZZ_SUSPECT_HTNSG_LABEL,
          () =>
            t
              .filter((h) => zzSuspectHtnsg.bySrc.has(h._src))
              .sort((x, y) => {
                const gx = zzSuspectHtnsg.bySrc.get(x._src)?.groupId || 0;
                const gy = zzSuspectHtnsg.bySrc.get(y._src)?.groupId || 0;
                return gx - gy || (x._src || 0) - (y._src || 0);
              }),
          1,
        ),
      E("suspectedDuplicate") &&
        a(r, "Nghi trùng (cờ HIV INFO)", () =>
          t.filter((h) => /có|nghi|yes|1|true/i.test(J(N(h, "suspectedDuplicate")))),
        ),
      a(r, "Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)", () => t.filter((h) => h.anyLogic || An(h))),
      a(r, "Hồ sơ còn sống có ít nhất 1 cờ (lỗi logic hoặc trùng)", () =>
        e.filter((h) => h.anyLogic || An(h)),
      ),
      i[0] && a(o, "1. " + Qt[0], () => e.filter(i[0])),
      E("cccd") && a(o, "2. Sai định dạng CCCD", () => e.filter(Hi)));
    for (let h = 1; h < 7; h++) i[h] && a(o, `${h + 2}. ${Qt[h]}`, () => e.filter(i[h]));
    (E("rapidRecent") &&
      E("risk") &&
      a(
        l,
        "1. Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM",
        () => n.filter((h) => /nhiễm mới|nhiễm lâu|recent|long/i.test(J(N(h, "rapidRecent"))) && zzTbRisk(h)),
        1,
      ),
      E("rapidRecent") &&
        E("recent") &&
        a(
          l,
          "4. Số RTRI (+) thiếu kết luận nhiễm mới",
          () => n.filter((h) => /nhiễm mới|recent/i.test(J(N(h, "rapidRecent"))) && J(N(h, "recent")) === ""),
          1,
        ),
      Tn.forEach((h, d) => a(c, `${d + 1}. ${h}`, () => (zzAll.has(d) ? t : e).filter((u) => u.flags[d]))),
      a(c, "Hồ sơ có ít nhất 1 lỗi logic", () => e.filter((h) => h.anyLogic)));
    if (E("transferSurveillanceDate") && E("dx")) {
      const h = Ee(),
        d = (u) =>
          t.filter((g) => {
            if (!(g.dxDate && g.dxDate >= h.dlStart && g.dxDate <= h.dlEnd)) return !1;
            const p = bt(N(g, "transferSurveillanceDate"));
            if (!p || p > h.dlEnd) return !1;
            const v = Math.round((p - g.dxDate) / 864e5);
            return (v <= 7 ? 0 : v <= 30 ? 1 : v <= 90 ? 2 : 3) === u;
          });
      ["≤7 ngày", "8–30 ngày", "31–90 ngày", ">90 ngày"].forEach((u, g) =>
        a("D. Thời gian chuyển GSCB (12 tháng)", u, () => d(g)),
      );
    }
    return s;
  }
  function zzFmtDmy(d) {
    return fmtDateVi(d, "");
  }
  function logicErrorDetail(row, i) {
    switch (i) {
      case 0: {
        const rc = J(N(row, "resCurrent")),
          rp = J(N(row, "resPermanent"));
        const htct = /không (có )?thực tế/i.test(rc)
          ? rc
          : /không (có )?thực tế/i.test(rp)
            ? rp
            : rc || rp || "Không có thực tế";
        const docs = [
          ["CCCD", "cccd"],
          ["CMND", "cmnd"],
          ["BHYT", "bhyt"],
        ]
          .filter(([, k]) => !lt(N(row, k)))
          .map(([lbl, k]) => `${lbl} (${J(N(row, k)).replace(/\s+/g, "").length} ký tự)`);
        return docs.length ? `HTCT: ${htct} – có ${docs.join(", ")}` : `HTCT: ${htct}`;
      }
      case 1: {
        const risk = Ce(N(row, "risk")),
          rawRoute = J(N(row, "route")),
          normRoute = $e(rawRoute),
          route = rawRoute ? (normRoute === "Không rõ" ? rawRoute : normRoute) : "Trống";
        return `Đối tượng: ${risk} – Đường lây: ${route}`;
      }
      case 2: {
        if (yt(row.arvDate) && yt(row.dxDate)) {
          const diff = Math.round((row.dxDate - row.arvDate) / 864e5);
          return `Ngày ARV ${zzFmtDmy(row.arvDate)} trước ngày XNKĐ ${zzFmtDmy(row.dxDate)} (sớm hơn ${diff} ngày)`;
        }
        return Tn[2];
      }
      case 3: {
        const aidsSt = J(N(row, "aidsStatus")) || row.aidsStatus || "AIDS",
          rawAidsDate = J(N(row, "aidsDate"));
        return rawAidsDate
          ? `Tình trạng AIDS: ${aidsSt} – Ngày CĐ AIDS: ${rawAidsDate}`
          : `Tình trạng AIDS: ${aidsSt} – Thiếu ngày chẩn đoán AIDS`;
      }
      case 4: {
        if (yt(row.deathDate) && yt(row.dxDate)) {
          const diff = Math.round((row.dxDate - row.deathDate) / 864e5);
          return `Ngày TV ${zzFmtDmy(row.deathDate)} trước ngày XNKĐ ${zzFmtDmy(row.dxDate)} (sớm hơn ${diff} ngày)`;
        }
        return Tn[4];
      }
      case 5: {
        const stVal = J(N(row, "status")) || row.status || "Còn sống";
        return yt(row.deathDate) ? `Ngày TV ${zzFmtDmy(row.deathDate)} – Trạng thái: ${stVal}` : Tn[5];
      }
      case 6: {
        const risk = Ce(N(row, "risk")) || "PNMT",
          sex = J(N(row, "sex")) || "Trống";
        return `Đối tượng: ${risk} – Giới tính: ${sex}`;
      }
      case 7: {
        const risk = Ce(N(row, "risk")) || "MSM",
          sex = J(N(row, "sex")) || "Trống";
        return `Đối tượng: ${risk} – Giới tính: ${sex}`;
      }
      case 8: {
        if (!yt(row.dxDate)) {
          const rawDx = J(N(row, "dx"));
          return rawDx ? `Ngày XNKĐ không hợp lệ: ${rawDx}` : "Thiếu ngày XNKĐ";
        }
        if (yt(Dn) && row.dxDate > Dn) {
          return `Ngày XNKĐ ${zzFmtDmy(row.dxDate)} sau ngày xuất dữ liệu ${zzFmtDmy(Dn)}`;
        }
        return Tn[8];
      }
      case 9: {
        const rawBirth = J(N(row, "birth"));
        return rawBirth ? `Năm sinh: ${rawBirth}` : "Thiếu năm sinh";
      }
      case 10: {
        const rc = J(N(row, "resCurrent")),
          rp = J(N(row, "resPermanent"));
        const htct = at(rc).includes("dangdieutri")
          ? rc
          : at(rp).includes("dangdieutri")
            ? rp
            : rc || rp || "Đang điều trị";
        const artSt = J(N(row, "artStatus")) || "Trống";
        return `HTCT: ${htct} – Trạng thái ĐT: ${artSt}`;
      }
      case 11: {
        const artSt = J(N(row, "artStatus")) || row.artStatus || "Tử vong",
          stVal = J(N(row, "status")) || row.status || "Còn sống";
        return `Trạng thái ĐT: ${artSt} – Trạng thái: ${stVal}`;
      }
      case 12: {
        const rc = J(N(row, "resCurrent")),
          rp = J(N(row, "resPermanent"));
        const htct = at(rc).includes("dangdieutri")
          ? rc
          : at(rp).includes("dangdieutri")
            ? rp
            : rc || rp || "Đang điều trị";
        const stVal = J(N(row, "status")) || row.status || "Tử vong";
        return `HTCT: ${htct} – Trạng thái: ${stVal}`;
      }
      case 13: {
        const rc = J(N(row, "resCurrent")),
          rp = J(N(row, "resPermanent"));
        const htct = /không (có )?thực tế/i.test(rc)
          ? rc
          : /không (có )?thực tế/i.test(rp)
            ? rp
            : rc || rp || "Không có thực tế";
        const stVal = J(N(row, "status")) || row.status || "Tử vong";
        return yt(row.deathDate)
          ? `HTCT: ${htct} – Trạng thái: ${stVal} (Ngày TV ${zzFmtDmy(row.deathDate)})`
          : `HTCT: ${htct} – Trạng thái: ${stVal}`;
      }
      case 14: {
        if (row.deathDateInvalid) {
          const rawDeath = J(N(row, "death"));
          return rawDeath ? `Ngày TV không hợp lệ: ${rawDeath}` : "Ngày TV không hợp lệ";
        }
        if (row.deathDate) {
          if (yt(row.deathDate) && yt(row.dxDate) && row.deathDate < row.dxDate) {
            const diff = Math.round((row.dxDate - row.deathDate) / 864e5);
            return `Ngày TV ${zzFmtDmy(row.deathDate)} trước ngày XNKĐ ${zzFmtDmy(row.dxDate)} (sớm hơn ${diff} ngày)`;
          }
          if (!yt(row.deathDate)) {
            const rawDeath = J(N(row, "death"));
            return rawDeath ? `Ngày TV không hợp lệ: ${rawDeath}` : "Ngày TV không hợp lệ";
          }
        }
        if (!row.deathDate && ke(row.status)) {
          const stVal = J(N(row, "status")) || row.status || "Tử vong";
          return `Trạng thái: ${stVal} – Thiếu ngày tử vong`;
        }
        return Tn[14];
      }
      default:
        return Tn[i] || "";
    }
  }
  const zzLogicFields = [
    ["resCurrent", "resPermanent", "cccd", "cmnd", "bhyt"],
    ["risk", "route"],
    ["arv", "dx"],
    ["aidsStatus", "aidsDate"],
    ["death", "dx"],
    ["death", "status"],
    ["risk", "sex"],
    ["risk", "sex"],
    ["dx"],
    ["birth"],
    ["resCurrent", "resPermanent", "artStatus"],
    ["artStatus", "status"],
    ["resCurrent", "resPermanent", "status"],
    ["resCurrent", "resPermanent", "status", "death"],
    ["death", "status", "dx"],
  ];
  const zzLogicSheetNames = [
    "C01 Không TT có giấy tờ",
    "C02 Đối tượng-Đường lây",
    "C03 ARV trước XNKĐ",
    "C04 AIDS thiếu ngày CĐ",
    "C05 TV trước XNKĐ",
    "C06 Có ngày TV còn sống",
    "C07 PNMT không phải nữ",
    "C08 MSM không phải nam",
    "C09 Thiếu-sai ngày XNKĐ",
    "C10 Năm sinh không hợp lệ",
    "C11 HTCT ĐT sai TT ĐT",
    "C12 TT ĐT TV còn sống",
    "C13 HTCT ĐT đã tử vong",
    "C14 Không TT đã tử vong",
    "C15 TV không rõ ngày",
  ];
  const zzExactSheetNames = {
    "Tổng số bản ghi trùng đã loại": "G-Đã gộp trùng",
    "1. Loại trùng bước CCCD": "G01 Trùng CCCD",
    "2. Loại trùng bước CMND": "G02 Trùng CMND",
    "3. Loại trùng bước XNKĐ": "G03 Trùng XNKĐ",
    "Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh": "G04 Trùng CCCD khác TT",
    [ZZ_SUSPECT_HTNSG_LABEL]: "G06 Nghi trùng HT-NS-Giới",
    "Nghi trùng (cờ HIV INFO)": "G05 Nghi trùng HIV INFO",
    "Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)": "G-Có ít nhất 1 cờ",
    "Hồ sơ còn sống có ít nhất 1 cờ (lỗi logic hoặc trùng)": "G-Sống có ít nhất 1 cờ",
    "1. Thiếu cả CMND/CCCD": "A01 Thiếu CMND-CCCD",
    "2. Sai định dạng CCCD": "A02 Sai định dạng CCCD",
    "3. Thiếu Xã/Phường hiện tại": "A03 Thiếu Xã-Phường HT",
    "4. Thiếu Hiện trạng cư trú – Tỉnh hiện tại": "A04 Thiếu HTCT hiện tại",
    "5. Thiếu Hiện trạng cư trú – Tỉnh thường trú": "A05 Thiếu HTCT thường trú",
    "6. Thiếu thông tin dân tộc": "A06 Thiếu dân tộc",
    "7. Thiếu/Không rõ đối tượng": "A07 Thiếu đối tượng",
    "8. Thiếu/không có/không rõ đường lây hoặc đường lây không hợp lý": "A08 Thiếu đường lây",
    "1. Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM": "B01 Lao-AIDS làm XNNM",
    "4. Số RTRI (+) thiếu kết luận nhiễm mới": "B04 RTRI+ thiếu kết luận",
    "Hồ sơ có ít nhất 1 lỗi logic": "C-Tổng lỗi logic",
    "≤7 ngày": "D01 Chuyển GSCB ≤7 ngày",
    "8–30 ngày": "D02 Chuyển GSCB 8-30 ngày",
    "31–90 ngày": "D03 Chuyển GSCB 31-90 ngày",
    ">90 ngày": "D04 Chuyển GSCB >90 ngày",
  };
  function zzBuildCccdConflictMap(rows) {
    const byCccd = new Map();
    for (const r of rows || []) {
      const s = J(N(r, "cccd")).replace(/\s+/g, "");
      if (s) {
        const arr = byCccd.get(s);
        arr ? arr.push(r) : byCccd.set(s, [r]);
      }
    }
    const out = new Map();
    for (const grp of byCccd.values()) {
      if (grp.length < 2) continue;
      const sig = (a) => [at(N(a, "name")), at(N(a, "sex")), at(N(a, "birth"))].join("|");
      if (new Set(grp.map(sig)).size <= 1) continue;
      for (const a of grp) {
        const aName = at(N(a, "name")),
          aSex = at(N(a, "sex")),
          aBirth = at(N(a, "birth"));
        const diffRows = grp.filter((b) => b._src !== a._src && sig(b) !== sig(a));
        const partners = (diffRows.length ? diffRows : grp.filter((b) => b._src !== a._src))
          .map((b) => b._src)
          .sort((x, y) => x - y);
        const diffFields = [];
        if (diffRows.some((b) => at(N(b, "name")) !== aName)) diffFields.push("Họ tên");
        if (diffRows.some((b) => at(N(b, "sex")) !== aSex)) diffFields.push("Giới tính");
        if (diffRows.some((b) => at(N(b, "birth")) !== aBirth)) diffFields.push("Năm sinh");
        out.set(a._src, {
          partners,
          diffFields: diffFields.length ? diffFields : ["Họ tên", "Giới tính", "Năm sinh"],
        });
      }
    }
    return out;
  }
  function zzDupReasons(row) {
    const reasons = [];
    if (!row) return reasons;
    const step = nn.get(row._src);
    if (step) {
      const master = zzDedupMaster.get(row._src);
      reasons.push(master != null ? `Gộp trùng bước ${step} với dòng ${master}` : `Gộp trùng bước ${step}`);
    }
    if (Mn.has(row._src)) {
      const info = zzCccdConflict.get(row._src);
      if (info && info.partners && info.partners.length) {
        reasons.push(`Trùng CCCD nhưng khác ${info.diffFields.join("/")} với dòng ${info.partners.join(", ")}`);
      } else {
        reasons.push("Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh");
      }
    }
    const suspH = zzSuspectHtnsg.bySrc.get(row._src);
    if (suspH && suspH.partners && suspH.partners.length) {
      const allowCode = isIdentifiedExportAllowed();
      const partnerStr = suspH.partners
        .map((p) => (allowCode && p.patientCode ? `${p.src} (${p.patientCode})` : String(p.src)))
        .join(", ");
      reasons.push(`Nghi trùng Họ tên + Năm sinh + Giới với dòng ${partnerStr}`);
    }
    if (E("suspectedDuplicate") && /có|nghi|yes|1|true/i.test(J(N(row, "suspectedDuplicate")))) {
      reasons.push("Nghi trùng (cờ HIV INFO)");
    }
    return reasons;
  }
  function zzSingleLogicIndex(item) {
    if (!item || item.sec !== "C. Lỗi logic") return -1;
    if (Number.isInteger(item.errIdx) && item.errIdx >= 0 && item.errIdx < Tn.length) return item.errIdx;
    const m = /^(\d+)\.\s/.exec(String(item.label || ""));
    if (!m) return -1;
    const idx = Number(m[1]) - 1;
    return idx >= 0 && idx < Tn.length ? idx : -1;
  }
  function zzLogicErrorFieldsForRow(row, errIdx) {
    const base = zzLogicFields[errIdx] || [];
    if (!row) return base;
    if (errIdx === 0) {
      const ht = ["resCurrent", "resPermanent"].filter((k) => /không (có )?thực tế/i.test(J(N(row, k))));
      const docs = ["cccd", "cmnd", "bhyt"].filter((k) => !lt(N(row, k)));
      return [...(ht.length ? ht : ["resCurrent", "resPermanent"]), ...(docs.length ? docs : ["cccd", "cmnd", "bhyt"])];
    }
    if (errIdx === 10) {
      const ht = ["resCurrent", "resPermanent"].filter((k) => at(N(row, k)).includes("dangdieutri"));
      return [...(ht.length ? ht : ["resCurrent", "resPermanent"]), "artStatus"];
    }
    if (errIdx === 12) {
      const ht = ["resCurrent", "resPermanent"].filter((k) => at(N(row, k)).includes("dangdieutri"));
      return [...(ht.length ? ht : ["resCurrent", "resPermanent"]), "status"];
    }
    if (errIdx === 13) {
      const ht = ["resCurrent", "resPermanent"].filter((k) => /không (có )?thực tế/i.test(J(N(row, k))));
      return [...(ht.length ? ht : ["resCurrent", "resPermanent"]), "status", "death"];
    }
    if (errIdx === 14) {
      if (row.deathDate && yt(row.deathDate) && yt(row.dxDate) && row.deathDate < row.dxDate) {
        return ke(row.status) ? ["death", "dx", "status"] : ["death", "dx"];
      }
      return ["death", "status"];
    }
    return base;
  }
  const zzIsSuspectHtnsgItem = (t) => !!(t && t.label === ZZ_SUSPECT_HTNSG_LABEL);
  function zzRowHighlightKeys(item, row) {
    const out = new Set();
    if (!zzHasLogicCols(item) || !row) return out;
    if (zzIsSuspectHtnsgItem(item)) {
      if (zzSuspectHtnsg.bySrc.has(row._src)) {
        out.add("name");
        out.add("birth");
        out.add("sex");
      }
      return out;
    }
    const singleIdx = zzSingleLogicIndex(item);
    if (singleIdx >= 0) {
      if (Array.isArray(row.flags) && row.flags[singleIdx]) {
        for (const k of zzLogicErrorFieldsForRow(row, singleIdx)) out.add(k);
      }
      return out;
    }
    for (const idx of zzLogicIndices(row)) {
      for (const k of zzLogicErrorFieldsForRow(row, idx)) out.add(k);
    }
    if (item.sec === "Gộp trùng và cờ" && zzSuspectHtnsg.bySrc.has(row._src)) {
      out.add("name");
      out.add("birth");
      out.add("sex");
    }
    return out;
  }
  function zzLogicIndices(row) {
    const out = [];
    if (Array.isArray(row && row.flags)) {
      for (let i = 0; i < Tn.length; i++) if (row.flags[i]) out.push(i);
    }
    return out;
  }
  function zzLogicSummary(row, includeDupReason = !1) {
    const idxs = zzLogicIndices(row);
    const dupReasons = includeDupReason ? zzDupReasons(row) : [];
    if (idxs.length === 0 && dupReasons.length > 0) {
      return {
        count: 0,
        names: "(không có lỗi logic – cờ trùng)",
        detail: dupReasons.join("; "),
      };
    }
    let detail =
      idxs.length === 1
        ? logicErrorDetail(row, idxs[0])
        : idxs.map((i) => `[${i + 1}] ${logicErrorDetail(row, i)}`).join("; ");
    if (dupReasons.length > 0 && detail) {
      detail = `${detail}; ${dupReasons.join("; ")}`;
    }
    return {
      count: idxs.length,
      names: idxs.map((i) => `${i + 1}. ${Tn[i]}`).join("; "),
      detail,
    };
  }
  const zzHasLogicCols = (t) => !!(t && (t.sec === "C. Lỗi logic" || t.sec === "Gộp trùng và cờ")),
    zzIsAnyLogicItem = (t) => !!(t && t.label === "Hồ sơ có ít nhất 1 lỗi logic"),
    zzIsAnyFlagItem = (t) =>
      !!(
        t &&
        (t.label === "Hồ sơ có ít nhất 1 lỗi logic" ||
          t.label === "Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)" ||
          t.label === "Hồ sơ còn sống có ít nhất 1 cờ (lỗi logic hoặc trùng)")
      );
  const zzDateCols = new Set(["dx", "death", "arv", "aidsDate", "transferSurveillanceDate"]);
  function zzSortFlagRows(rows) {
    return [...rows].sort(
      (x, y) =>
        zzLogicIndices(y).length - zzLogicIndices(x).length ||
        rt(J(N(x, "province")), J(N(y, "province"))) ||
        rt(J(N(x, "commune")), J(N(y, "commune"))) ||
        (x._src || 0) - (y._src || 0),
    );
  }
  function zzOrderedDataCols(item, rows) {
    const avail = zzCols.filter((a) => Xt[a]);
    if (!zzHasLogicCols(item)) {
      return { errorKeys: [], geoKeys: [], restKeys: avail, orderedKeys: avail };
    }
    const availSet = new Set(avail);
    const singleIdx = zzSingleLogicIndex(item);
    const errorKeys = [];
    const used = new Set();
    const pushKey = (arr, k) => {
      if (availSet.has(k) && !used.has(k)) {
        used.add(k);
        arr.push(k);
      }
    };
    if (zzIsSuspectHtnsgItem(item)) {
      for (const k of ["name", "birth", "sex"]) pushKey(errorKeys, k);
    } else if (singleIdx >= 0) {
      for (const k of zzLogicFields[singleIdx] || []) pushKey(errorKeys, k);
    } else {
      for (let idx = 0; idx < zzLogicFields.length; idx++) {
        if (!rows.some((r) => r && Array.isArray(r.flags) && r.flags[idx])) continue;
        for (const k of zzLogicFields[idx]) pushKey(errorKeys, k);
      }
    }
    const geoKeys = [];
    pushKey(geoKeys, "province");
    pushKey(geoKeys, "commune");
    const restKeys = [];
    for (const k of avail) pushKey(restKeys, k);
    return {
      errorKeys,
      geoKeys,
      restKeys,
      orderedKeys: [...errorKeys, ...geoKeys, ...restKeys],
    };
  }
  function zzBuildQualityTable(t, e, forExcel = !1) {
    const hasLogic = zzHasLogicCols(t),
      includePatientCode = hasLogic && isIdentifiedExportAllowed(),
      includeDupStep = !!(t && t.sec && t.sec.startsWith("Gộp")),
      rows = zzIsAnyFlagItem(t) ? zzSortFlagRows(e) : e,
      { errorKeys, geoKeys, restKeys } = zzOrderedDataCols(t, rows);
    const headers = [];
    const colKeys = [];
    const addCol = (label, key) => {
      headers.push(label);
      colKeys.push(key);
    };
    addCol("STT", "_stt");
    if (includePatientCode) addCol("Mã BN", "_patientCode");
    addCol("Dòng trong file HIV INFO", "_src");
    if (hasLogic) {
      addCol("Số lỗi logic", "_errCount");
      addCol("Lỗi logic", "_errNames");
      addCol("Nội dung cần rà soát", "_errDetail");
      for (const k of errorKeys) addCol(Xt[k], k);
      for (const k of geoKeys) addCol(Xt[k], k);
      if (includeDupStep) addCol("Bước gộp trùng", "_dupStep");
      for (const k of restKeys) addCol(Xt[k], k);
    } else {
      for (const k of restKeys) addCol(Xt[k], k);
    }
    const keyToColIdx = new Map();
    colKeys.forEach((k, idx) => {
      if (!k.startsWith("_")) keyToColIdx.set(k, idx);
    });
    const aoa = [headers];
    const highlights = [];
    const formatCell = (row, key) => {
      const c = N(row, key);
      if (c instanceof Date && !isNaN(c)) {
        return forExcel ? excelDateCell(c) : fmtDateVi(c, "");
      }
      if (zzDateCols.has(key) && c !== "" && c != null) {
        const parsed = bt(c);
        return parsed ? (forExcel ? excelDateCell(parsed) : fmtDateVi(parsed, "")) : String(c);
      }
      return c ?? "";
    };
    rows.forEach((a, r) => {
      const o = [r + 1];
      if (includePatientCode) {
        o.push(Xt.patientCode ? H(a._raw?.[Xt.patientCode]) : "");
      }
      o.push(a._src ?? "");
      if (hasLogic) {
        const lg = zzLogicSummary(a, includeDupStep);
        o.push(lg.count, lg.names, lg.detail);
        for (const k of errorKeys) o.push(formatCell(a, k));
        for (const k of geoKeys) o.push(formatCell(a, k));
        if (includeDupStep) o.push(nn.get(a._src) || "");
        for (const k of restKeys) o.push(formatCell(a, k));
      } else {
        for (const k of restKeys) o.push(formatCell(a, k));
      }
      aoa.push(o);
      const rowHl = new Set();
      if (hasLogic) {
        for (const k of zzRowHighlightKeys(t, a)) {
          const ci = keyToColIdx.get(k);
          if (ci != null) rowHl.add(ci);
        }
      }
      highlights.push(rowHl);
    });
    return {
      aoa,
      headers,
      colKeys,
      rows,
      highlights,
      hasLogic,
      includePatientCode,
    };
  }
  function zzAoa(t, e, forExcel = !1) {
    return zzBuildQualityTable(t, e, forExcel).aoa;
  }
  function zzTrimSheetNameWordSafe(raw, maxLen = 31) {
    const clean = String(raw || "")
      .replace(/[\\\/\?\*\[\]:]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (clean.length <= maxLen) return clean || "Sheet";
    const cut = clean.slice(0, maxLen);
    const sp = cut.lastIndexOf(" ");
    return (sp >= Math.floor(maxLen * 0.5) ? cut.slice(0, sp) : cut).trim() || "Sheet";
  }
  function zzSheetName(item, idx, usedNames) {
    let base = "";
    const singleIdx = zzSingleLogicIndex(item);
    if (singleIdx >= 0 && zzLogicSheetNames[singleIdx]) {
      base = zzLogicSheetNames[singleIdx];
    } else if (item && zzExactSheetNames[item.label]) {
      base = zzExactSheetNames[item.label];
    } else {
      base = zzTrimSheetNameWordSafe(`${String((idx || 0) + 1).padStart(2, "0")} ${item?.label || "Sheet"}`, 31);
    }
    base = zzTrimSheetNameWordSafe(base, 31);
    let candidate = base;
    for (let d = 2; usedNames && usedNames.has(candidate.toLowerCase()); d++) {
      const suffix = `_${d}`;
      candidate = zzTrimSheetNameWordSafe(base, 31 - suffix.length) + suffix;
    }
    if (usedNames) usedNames.add(candidate.toLowerCase());
    return candidate;
  }
  function zzExcelColLetters(c) {
    let s = "";
    let n = c + 1;
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }
  async function patchQualityXlsxBytes(rawBytes, JSZipApi, sheetPatches) {
    if (!JSZipApi || !Array.isArray(sheetPatches) || !sheetPatches.length) return rawBytes;
    const zip = await JSZipApi.loadAsync(rawBytes);
    const stylesEntry = zip.file("xl/styles.xml");
    let origXfCount = 0;
    const hasAnyHighlights = sheetPatches.some((p) => p && p.highlightRefs && p.highlightRefs.size > 0);
    if (hasAnyHighlights && stylesEntry) {
      let stylesXml = await stylesEntry.async("string");
      let errFontId = 0;
      stylesXml = stylesXml.replace(/<fonts\b([^>]*)>([\s\S]*?)<\/fonts>/, (_m, attrs, inner) => {
        const count = (inner.match(/<font\b/g) || []).length;
        errFontId = count;
        const nextAttrs = /\bcount="\d+"/.test(attrs)
          ? attrs.replace(/\bcount="\d+"/, `count="${count + 1}"`)
          : `${attrs} count="${count + 1}"`;
        return `<fonts${nextAttrs}>${inner}<font><b/><sz val="11"/><color rgb="FF842029"/><name val="Calibri"/><family val="2"/></font></fonts>`;
      });
      let errFillId = 0;
      stylesXml = stylesXml.replace(/<fills\b([^>]*)>([\s\S]*?)<\/fills>/, (_m, attrs, inner) => {
        const count = (inner.match(/<fill\b/g) || []).length;
        errFillId = count;
        const nextAttrs = /\bcount="\d+"/.test(attrs)
          ? attrs.replace(/\bcount="\d+"/, `count="${count + 1}"`)
          : `${attrs} count="${count + 1}"`;
        return `<fills${nextAttrs}>${inner}<fill><patternFill patternType="solid"><fgColor rgb="FFF8D7DA"/><bgColor indexed="64"/></patternFill></fill></fills>`;
      });
      stylesXml = stylesXml.replace(/<cellXfs\b([^>]*)>([\s\S]*?)<\/cellXfs>/, (_m, attrs, inner) => {
        const xfs = inner.match(/<xf\b[^>]*(?:\/>|>[\s\S]*?<\/xf>)/g) || [];
        origXfCount = xfs.length;
        const cloned = xfs
          .map((xfXml) =>
            xfXml.replace(/^<xf\b([^>]*?)(\/?>)/, (_xm, xAttrs, xEnd) => {
              const cleaned = xAttrs
                .replace(/\s+fontId="[^"]*"/g, "")
                .replace(/\s+fillId="[^"]*"/g, "")
                .replace(/\s+applyFont="[^"]*"/g, "")
                .replace(/\s+applyFill="[^"]*"/g, "");
              return `<xf${cleaned} fontId="${errFontId}" fillId="${errFillId}" applyFont="1" applyFill="1"${xEnd}`;
            }),
          )
          .join("");
        const nextAttrs = /\bcount="\d+"/.test(attrs)
          ? attrs.replace(/\bcount="\d+"/, `count="${origXfCount * 2}"`)
          : `${attrs} count="${origXfCount * 2}"`;
        return `<cellXfs${nextAttrs}>${inner}${cloned}</cellXfs>`;
      });
      zip.file("xl/styles.xml", stylesXml);
    }
    for (const patch of sheetPatches) {
      if (!patch || !patch.sheetNum) continue;
      const sheetPath = `xl/worksheets/sheet${patch.sheetNum}.xml`;
      const entry = zip.file(sheetPath);
      if (!entry) continue;
      let xml = await entry.async("string");
      let changed = !1;
      if (origXfCount > 0 && patch.highlightRefs && patch.highlightRefs.size > 0) {
        const hlRefs = patch.highlightRefs;
        xml = xml.replace(/<c r="([A-Z]+\d+)"([^>]*?)(\/?)>/g, (full, ref, attrs, selfClose) => {
          if (!hlRefs.has(ref)) return full;
          const sm = /\bs="(\d+)"/.exec(attrs);
          const baseS = sm ? Number(sm[1]) : 0;
          const nextS = baseS < origXfCount ? origXfCount + baseS : baseS;
          const nextAttrs = sm ? attrs.replace(/\bs="\d+"/, `s="${nextS}"`) : `${attrs} s="${nextS}"`;
          return `<c r="${ref}"${nextAttrs}${selfClose}>`;
        });
        changed = !0;
      }
      if (patch.freeze && (patch.freeze.xSplit > 0 || patch.freeze.ySplit > 0)) {
        const xSplit = patch.freeze.xSplit || 0;
        const ySplit = patch.freeze.ySplit || 0;
        const topLeftCell = `${zzExcelColLetters(xSplit)}${ySplit + 1}`;
        let paneXml;
        if (xSplit > 0 && ySplit > 0) {
          paneXml =
            `<pane xSplit="${xSplit}" ySplit="${ySplit}" topLeftCell="${topLeftCell}" activePane="bottomRight" state="frozen"/>` +
            `<selection pane="topRight" activeCell="${zzExcelColLetters(xSplit)}1" sqref="${zzExcelColLetters(xSplit)}1"/>` +
            `<selection pane="bottomLeft" activeCell="A${ySplit + 1}" sqref="A${ySplit + 1}"/>` +
            `<selection pane="bottomRight" activeCell="${topLeftCell}" sqref="${topLeftCell}"/>`;
        } else if (ySplit > 0) {
          paneXml =
            `<pane ySplit="${ySplit}" topLeftCell="A${ySplit + 1}" activePane="bottomLeft" state="frozen"/>` +
            `<selection pane="bottomLeft" activeCell="A${ySplit + 1}" sqref="A${ySplit + 1}"/>`;
        } else {
          paneXml =
            `<pane xSplit="${xSplit}" topLeftCell="${zzExcelColLetters(xSplit)}1" activePane="topRight" state="frozen"/>` +
            `<selection pane="topRight" activeCell="${zzExcelColLetters(xSplit)}1" sqref="${zzExcelColLetters(xSplit)}1"/>`;
        }
        if (/<sheetView([^>]*)\/>/.test(xml)) {
          xml = xml.replace(/<sheetView([^>]*)\/>/, `<sheetView$1>${paneXml}</sheetView>`);
          changed = !0;
        } else if (/<sheetView([^>]*)>[\s\S]*?<\/sheetView>/.test(xml)) {
          xml = xml.replace(/<sheetView([^>]*)>[\s\S]*?<\/sheetView>/, `<sheetView$1>${paneXml}</sheetView>`);
          changed = !0;
        }
      }
      if (changed) zip.file(sheetPath, xml);
    }
    return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  }
  function zzQOpen(t) {
    if (!isIdentifiedExportAllowed()) {
      st('<span class="bad">Tuyến hiện tại chỉ hiển thị số liệu tổng hợp, không cho phép xem/xuất danh sách định danh.</span>');
      return;
    }
    let e = C("qListModal");
    e ||
      ((e = document.createElement("div")),
      (e.id = "qListModal"),
      (e.className = "modal"),
      (e.innerHTML =
        '<div class="modalBox qlBox"><div class="qlHead"><h2></h2><span class="qlActs"><button class="btn navy sm" type="button" data-x="1">Xuất Excel mục này</button> <button class="btn ghost sm" type="button" data-c="1">Đóng</button></span></div><div class="note qlNote"></div><div class="qlLegend" hidden><span class="qlLegendSwatch" aria-hidden="true"></span><span>Ô tô đỏ là trường gây lỗi</span></div><div class="qlWrap"></div></div>'),
      document.body.append(e),
      (e.onclick = (l) => {
        (l.target === e || l.target.dataset.c) && e.classList.remove("on");
      }));
    const n = t.f(),
      tbl = zzBuildQualityTable(t, n, !1),
      i = tbl.aoa,
      s = 500;
    ((e.querySelector("h2").textContent = t.label),
      (e.querySelector(".qlNote").textContent =
        `${t.sec} · ${w(n.length)} hồ sơ · ${t.dedup ? "dữ liệu đã lọc trùng" : "dữ liệu thô HIV INFO"} theo Bộ lọc chung${n.length > s ? ` · đang hiển thị ${s} dòng đầu — bấm “Xuất Excel mục này” để lấy đủ danh sách` : ""}`));
    const legendEl = e.querySelector(".qlLegend");
    if (legendEl) legendEl.hidden = !tbl.hasLogic;
    const a = i[0],
      r = i.slice(1, s + 1),
      hlSlice = tbl.highlights.slice(0, s),
      wrapCol = a.map((h) => h === "Nội dung cần rà soát" || h === "Lỗi logic"),
      numCol = a.map((h) => h === "Số lỗi logic");
    ((e.querySelector(".qlWrap").innerHTML = n.length
      ? `<table class="tbl"><thead><tr>${a.map((l, idx) => `<th${wrapCol[idx] ? ' class="qlWrapCell"' : numCol[idx] ? ' class="num"' : ""}>${M(l)}</th>`).join("")}</tr></thead><tbody>${r.map((l, rIdx) => {
          const rowHl = hlSlice[rIdx];
          return `<tr>${l
            .map((c, idx) => {
              const isErr = !!(rowHl && rowHl.has(idx));
              if (wrapCol[idx]) {
                return `<td class="qlWrapCell${isErr ? " qlErrCell" : ""}"><div class="qlWrapInner">${M(c)}</div></td>`;
              }
              const cls = [numCol[idx] ? "num" : "", isErr ? "qlErrCell" : ""].filter(Boolean).join(" ");
              return `<td${cls ? ` class="${cls}"` : ""}>${M(c)}</td>`;
            })
            .join("")}</tr>`;
        }).join("")}</tbody></table>`
      : '<div class="note" style="padding:16px">Không có hồ sơ.</div>'),
      (e.querySelector("[data-x]").onclick = () => zzQExport([t])),
      e.classList.add("on"));
  }
  function zzQDecorate() {
    const t = C("qualityContent");
    if (!t) return;
    if (!isIdentifiedExportAllowed()) {
      t.querySelectorAll(".qListBtn").forEach((btn) => btn.remove());
      return;
    }
    const e = new Map(zzQItems().map((n) => [zzNorm(n.label), n]));
    t.querySelectorAll(".qCard").forEach((n) => {
      const i = n.querySelector(".qLabel");
      if (!i || n.querySelector(".qNA") || n.querySelector(".qListBtn")) return;
      const s = e.get(zzNorm(i.textContent));
      if (!s) return;
      const a = document.createElement("button");
      ((a.type = "button"),
        (a.className = "qListBtn"),
        (a.textContent = "☰ Xem danh sách"),
        (a.onclick = () => zzQOpen(s)),
        n.append(a));
    });
  }
  async function zzQExport(t) {
    if (!isIdentifiedExportAllowed()) {
      st('<span class="bad">Tuyến hiện tại không cho phép xuất danh sách có định danh.</span>');
      return;
    }
    try {
      (st("Đang xuất danh sách chất lượng dữ liệu…"), await Promise.all([rn("xlsx"), rn("pptx")]));
      const meta = getTierMeta();
      const e = XLSX.utils.book_new(),
        n = new Set(["muc luc"]),
        i = [
          ["DANH SÁCH CHẤT LƯỢNG DỮ LIỆU HIV INFO — " + meta.fullLabel],
          ["Tuyến công tác", meta.label],
          ...(meta.areaLabel ? [["Đơn vị / Địa bàn", meta.areaLabel]] : []),
          ["Nguồn", ve],
          ["Mốc kỳ báo cáo (tính tại)", excelDateCell(reportLifeCutoff()) || reportDate(reportLifeCutoff())],
          ["Ngày chốt dữ liệu", excelDateCell(z) || sn(z)],
          ["Ngày tạo", excelDateCell(new Date(), !0)],
          ["Chú thích", "Ô tô đỏ là trường gây lỗi"],
          [],
          ["BỘ LỌC ĐANG ÁP DỤNG"],
          ...un(),
          [],
          ["STT", "Nhóm", "Mục", "Số hồ sơ", "Sheet"],
        ],
        s = [],
        sheetPatches = [];
      t.forEach((o, l) => {
        const c = o.f();
        let h = "";
        if (c.length) {
          h = zzSheetName(o, l, n);
          const tbl = zzBuildQualityTable(o, c, !0);
          const prefixRows = tbl.hasLogic
            ? [[`${o.sec} — ${o.label}`], ["Ô tô đỏ là trường gây lỗi"]]
            : [[`${o.sec} — ${o.label}`]];
          const sheetAoa = [...prefixRows, ...tbl.aoa];
          const headerRow0 = prefixRows.length;
          const dataStartRow1 = headerRow0 + 2;
          const sheetNum = s.length + 2;
          const highlightRefs = new Set();
          if (tbl.hasLogic) {
            tbl.highlights.forEach((colSet, rIdx) => {
              const excelRow1 = dataStartRow1 + rIdx;
              for (const cIdx of colSet) {
                highlightRefs.add(`${zzExcelColLetters(cIdx)}${excelRow1}`);
              }
            });
          }
          const freezeX = tbl.includePatientCode ? 3 : 2;
          const freezeY = headerRow0 + 1;
          s.push({
            name: h,
            aoa: sheetAoa,
            headers: tbl.headers,
            headerRow0,
            rowCount: tbl.rows.length,
            autoFilter: tbl.hasLogic,
          });
          sheetPatches.push({
            sheetNum,
            highlightRefs,
            freeze: { xSplit: freezeX, ySplit: freezeY },
          });
        }
        i.push([l + 1, o.sec, o.label, c.length, h || "(không có hồ sơ)"]);
      });
      const a = aoaToSheetVi(XLSX, i);
      ((a["!cols"] = [{ wch: 6 }, { wch: 30 }, { wch: 70 }, { wch: 10 }, { wch: 32 }]),
        XLSX.utils.book_append_sheet(e, a, "Muc luc"));
      for (const item of s) {
        const c = aoaToSheetVi(XLSX, item.aoa);
        c["!cols"] = item.headers.map((h) =>
          h === "STT"
            ? { wch: 7 }
            : h === "Mã BN"
              ? { wch: 16 }
              : h === "Dòng trong file HIV INFO"
                ? { wch: 12 }
                : h === "Số lỗi logic"
                  ? { wch: 13 }
                  : h === "Lỗi logic"
                    ? { wch: 44 }
                    : h === "Nội dung cần rà soát"
                      ? { wch: 48 }
                      : { wch: Math.min(30, Math.max(12, String(h).length + 2)) },
        );
        if (item.autoFilter && item.headers.length > 0) {
          const lastCol = zzExcelColLetters(item.headers.length - 1);
          const startRow1 = item.headerRow0 + 1;
          const endRow1 = startRow1 + item.rowCount;
          c["!autofilter"] = { ref: `A${startRow1}:${lastCol}${endRow1}` };
        }
        XLSX.utils.book_append_sheet(e, c, item.name);
      }
      const r = new Date(),
        fname = `Danh_sach_chat_luong_du_lieu_${r.getFullYear()}${String(r.getMonth() + 1).padStart(2, "0")}${String(r.getDate()).padStart(2, "0")}.xlsx`,
        rawBytes = XLSX.write(e, { bookType: "xlsx", type: "array", compression: !0 }),
        finalBytes = await patchQualityXlsxBytes(rawBytes, window.JSZip, sheetPatches),
        saved = await saveExportFile(fname, finalBytes);
      if (saved.canceled) {
        st("Đã hủy lưu danh sách chất lượng dữ liệu.");
      } else {
        st(
          saved.viaIpc
            ? `<span class="good">Đã lưu: ${M(saved.filePath)}</span> (${s.length} mục + sheet “Muc luc”).`
            : `<span class="good">✓ Đã xuất danh sách chất lượng dữ liệu: ${s.length} mục có hồ sơ (mỗi mục một sheet) + sheet “Muc luc”.</span>`,
        );
      }
    } catch (e) {
      (console.error(e), st(`<span class="bad">Không thể xuất danh sách: ${M(e.message || e)}</span>`));
    }
  }
  const Oe = {};
  function Ui() {
    var a, r;
    const { A: t, bench: e } = mn(),
      n = kn(t),
      i = En(e, t);
    ((i.bench = e),
      Object.assign(Oe, n),
      (C("total").textContent = w(n.total)),
      (C("alive").textContent = w(n.alive)),
      (C("dead").textContent = w(n.dead)),
      (C("ratio").textContent = n.ratio),
      (C("artPct").textContent = n.artPct),
      (C("artSub").textContent = `${w(n.artN)}/${w(n.alive)} còn sống · tính tại ${i.lifeDate}`),
      zzPopShow(),
      (C("ncomm").textContent = w(n.ncomm)),
      (C("unmapped").textContent = w(n.unmapped)),
      (C("duplicate").textContent = w(n.dup.t)),
      (C("dupAudit").innerHTML =
        `<span class="pill">Dữ liệu thô <b>${w(n.raw)}</b></span> <span class="pill">Đã lọc trùng <b>${w(At().length)}</b></span>` +
        (Xt.caseType && !secKeepMode
          ? ` <span class="pill" title="Đã loại ${w(t.sec || 0)} dòng Ca phụ trong phạm vi (toàn file: ${w(secRemovedTotal)}) theo cột Phân loại ca trước khi gộp trùng">Đã loại ca phụ <b>${w(t.sec || 0)}</b></span>`
          : "") +
        ` <span class="pill">CCCD <b>${w(n.dup.CCCD)}</b></span> <span class="pill">CMND <b>${w(n.dup.CMND)}</b></span> <span class="pill">XNKĐ <b>${w(n.dup.XNKD)}</b></span>` +
        (dedupUnmergedCount > 0 ? ` <span class="pill dedupUnmergePill">${M(dedupUnmergeLabel())}</span>` : "")),
      (C("exportDate").textContent = sn(Dn)));
    document.querySelectorAll("[data-life-date]").forEach((node) => { node.textContent = "Tính tại " + i.lifeDate; });
    const lifeNote = C("lifeKpiNote");
    lifeNote.textContent = [`Từng kết nối điều trị (theo hồ sơ) tại ${i.lifeDate}: ${w(n.connected)} ca còn sống`, reportKpiNotes(n)].filter(Boolean).join(" · ");
    lifeNote.hidden = !lifeNote.textContent;
    C("newInPeriod").textContent = w(Ae().length);
    C("deadInPeriod").textContent = w(Sa().length);
    const s = { ...ri(t, i), monthlyPeriod: monthlyPeriodSpec() };
    for (const o in s) Fn(s[o]);
    for (const o in s)
      if (s[o].title) {
        const l =
          (r = (a = C(o)) == null ? void 0 : a.closest("section")) == null ? void 0 : r.querySelector("h3");
        l && (l.textContent = s[o].title);
      }
    const instTbl = C("instituteCompareTable");
    if (instTbl) {
      if (i.tierId === "TW" && Array.isArray(i.instituteRows)) {
        instTbl.innerHTML = `<table class="tbl"><thead><tr><th>Viện khu vực</th><th>Số tỉnh phụ trách</th><th>Tỉnh có dữ liệu</th><th>Lũy tích</th><th>Còn sống</th><th>Tử vong</th><th>Tỷ trọng</th></tr></thead><tbody>${i.instituteRows
          .map(
            (row) =>
              `<tr><td>${M(row.name)}</td><td>${w(row.assignedProvinces)}</td><td>${w(row.activeProvinces)}</td><td>${w(row.total)}</td><td>${w(row.alive)}</td><td>${w(row.dead)}</td><td>${ut(row.total, n.total)}</td></tr>`,
          )
          .join("")}</tbody></table>`;
      } else {
        instTbl.innerHTML = "";
      }
    }
    renderPhcrParamPanels();
    St();
  }
  const Wi = "http://www.w3.org/2000/svg",
    On = [
      { id: "cumulative", label: "Lũy tích", kind: "count" },
      { id: "alive", label: "Còn sống", kind: "count" },
      { id: "dead", label: "Tử vong", kind: "count" },
      { id: "period", label: "Ca mới trong kỳ báo cáo (Bộ lọc chung)", kind: "count" },
      { id: "new12", label: "Ca mới 12 tháng gần nhất", kind: "count" },
      { id: "ytd", label: "Ca mới từ đầu năm", kind: "count" },
      { id: "prevYtd", label: "Ca mới cùng kỳ năm trước", kind: "count" },
      { id: "aliveArt", label: "Còn sống đang điều trị ARV", kind: "count" },
      { id: "arvPct", label: "Tỷ lệ điều trị ARV trên người còn sống", kind: "percent" },
      { id: "vlSuppressed", label: "Có tải lượng virus dưới 1.000", kind: "count" },
      { id: "late12", label: "Chẩn đoán muộn trong 12 tháng gần nhất", kind: "count" },
    ];
  let Bn = null,
    Xn = { key: null };
  const Yt = { on: !1 };
  async function Be() {
    if (Bn) return Bn;
    const t = await on("geo", "bin"),
      e = t.indexOf(10),
      n = JSON.parse(new TextDecoder().decode(t.subarray(0, e)));
    let i = e + 1;
    const s = () => {
        let c = 0,
          h = 1,
          d;
        do ((d = t[i++]), (c += (d & 127) * h), (h *= 128));
        while (d & 128);
        return c % 2 ? -(c + 1) / 2 : c / 2;
      },
      a = n.q,
      r = new Map(),
      o = new Map();
    return (Bn = {
      provinces: n.p.map(([c, h, d]) => {
        const u = {
          code: c,
          name: h,
          communes: d.map(([g, p, v, $]) => {
            const b = [];
            let T = 1 / 0,
              f = 1 / 0,
              m = -1 / 0,
              x = -1 / 0;
            for (const k of $)
              for (const D of k) {
                const L = new Float64Array(D * 2);
                let F = 0,
                  Z = 0;
                for (let ot = 0; ot < D; ot++) {
                  ((F += s()), (Z += s()));
                  const tt = F / a,
                    gt = Z / a;
                  ((L[2 * ot] = tt),
                    (L[2 * ot + 1] = gt),
                    tt < T && (T = tt),
                    tt > m && (m = tt),
                    gt < f && (f = gt),
                    gt > x && (x = gt));
                }
                b.push(L);
              }
            return { code: g, name: p, short: v, rings: b, bbox: [T, f, m, x] };
          }),
        };
        return (r.set(String(c).padStart(2, "0"), u), o.set(G(h), u), u);
      }),
      byCode: r,
      byName: o,
    });
  }
  const Ma = (t) => G(t).replace(/^(xa|phuong|thi tran|dac khu)\s+/, "");
  function Ji(t) {
    const e = String(t || "")
      .trim()
      .toLowerCase();
    if (!e) return !1;
    if (/không phát hiện|khong phat hien|undetect|âm tính|am tinh/.test(e)) return !0;
    const n = e
      .replace(/\./g, "")
      .replace(",", ".")
      .match(/-?\d+(?:\.\d+)?/);
    return !!n && Number(n[0]) < 1e3;
  }
  function Zi(t) {
    if (!yt(t.dxDate)) return !1;
    if (yt(t.aidsDate)) {
      const e = (t.aidsDate - t.dxDate) / 864e5;
      return e >= 0 && e <= 90;
    }
    return /aids|muộn|muon/i.test(String(t.aidsStatus || ""));
  }
  function Qi(t, e, n) {
    const i = (s, a, r) => yt(s.dxDate) && s.dxDate >= a && s.dxDate <= r,
      lifeCutoff = reportLifeCutoff();
    switch (t) {
      case "cumulative":
        return nt(e, (row) => classifyLifeAtCutoff(row, lifeCutoff) !== "out");
      case "alive":
        return nt(e, (s) => aliveAtReportCutoff(s, lifeCutoff));
      case "dead":
        return nt(e, (s) => deadAtReportCutoff(s, lifeCutoff));
      case "period":
        return nt(e, (s) => n.pset.has(s));
      case "aliveArt":
        return nt(e, (s) => classifyArvAtCutoff(s, lifeCutoff, z) === "active");
      case "arvPct": {
        const s = nt(e, (a) => aliveAtReportCutoff(a, lifeCutoff));
        return s ? (100 * nt(e, (a) => classifyArvAtCutoff(a, lifeCutoff, z) === "active")) / s : null;
      }
      case "vlSuppressed":
        return nt(e, (s) => aliveAtReportCutoff(s, lifeCutoff) && yt(s.vlDate) && s.vlDate <= lifeCutoff && Ji(s.vl));
      case "new12":
        return nt(e, (s) => i(s, n.start12, n.latest));
      case "ytd":
        return nt(e, (s) => i(s, n.ytdStart, n.latest));
      case "prevYtd":
        return nt(e, (s) => i(s, n.prevStart, n.prevEnd));
      case "late12":
        return nt(e, (s) => i(s, n.start12, n.latest) && Zi(s));
    }
    return 0;
  }
  function ta(t, e, opts = {}) {
    return HEADAlerts.evaluatePhcrCommune(t, { ...getPhcrOptions(e), ...opts });
  }
  function na() {
    const t = C("mapMetric");
    t.options.length ||
      ((t.innerHTML = On.map((i) => `<option value="${i.id}">${M(i.label)}</option>`).join("")),
      (t.onchange = () => {
        ((Yt.on = !1), C("outbreakBtn").classList.remove("active"), St());
      }));
    const e = C("outbreakBtn");
    e.dataset.b ||
      ((e.dataset.b = 1),
      (e.onclick = () => {
        ((Yt.on = !Yt.on), e.classList.toggle("active", Yt.on));
        const mapPhcrDetails = C("phcrParamsMap")?.querySelector("details.phcrBox");
        if (mapPhcrDetails && Yt.on) mapPhcrDetails.open = true;
        St();
      }));
    const n = C("qualityMapCutoff");
    n &&
      !n.dataset.b &&
      ((n.dataset.b = 1),
      (n.onchange = () => { n._autoCutoff = ""; St("quality"); }),
      (C("qualityMapField").onchange = () => St("quality")));
  }
  const U = (t, e = {}, n) => {
    const i = document.createElementNS(Wi, t);
    for (const s in e) i.setAttribute(s, e[s]);
    return (n != null && (i.textContent = n), i);
  };
  function Xe(t) {
    const e = t.map((f) => f.code).join(",");
    if (Xn.key === e) return Xn;
    const n = [];
    t.forEach((f) => f.communes.forEach((m) => n.push({ p: f, c: m })));
    const i = (f) => f.c.code === "26732",
      s = n.filter((f) => !i(f)),
      a = n.filter(i),
      r = (f) => {
        let m = 1 / 0,
          x = 1 / 0,
          k = -1 / 0,
          D = -1 / 0;
        for (const L of f) {
          const F = L.c.bbox;
          (F[0] < m && (m = F[0]), F[1] < x && (x = F[1]), F[2] > k && (k = F[2]), F[3] > D && (D = F[3]));
        }
        return [m, x, k, D];
      },
      [o, l, c, h] = r(s.length ? s : n),
      d = { x: 28, y: 70, w: 730, h: 610 },
      u = 12,
      g = Math.cos((((l + h) / 2) * Math.PI) / 180),
      p = Math.min((d.w - 2 * u) / ((c - o) * g || 1), (d.h - 2 * u) / (h - l || 1)),
      v = d.x + (d.w - (c - o) * g * p) / 2,
      $ = d.y + (d.h - (h - l) * p) / 2;
    let b = (f, m) => [v + (f - o) * g * p, $ + (h - m) * p],
      T = null;
    if (a.length) {
      const [f, m, x, k] = r(a),
        D = Math.min(135 / ((x - f) * g || 1), 110 / (k - m || 1));
      T = (L, F) => [600 + (L - f) * g * D, 660 - (F - m) * D];
    }
    for (const f of n) {
      const m = i(f) && T ? T : b;
      let x = "";
      for (const k of f.c.rings) {
        for (let D = 0; D < k.length; D += 2) {
          const [L, F] = m(k[D], k[D + 1]);
          x += (D ? "L" : "M") + L.toFixed(1) + "," + F.toFixed(1);
        }
        x += "Z";
      }
      f.d = x;
    }
    return (Xn = { key: e, units: n, hasIsland: a.length > 0 });
  }
  function _e(t, e) {
    const n = selectedFilter("province"),
      i = n ? [...n] : [...new Set(e.map((a) => a.province))],
      s = [];
    for (const a of i) {
      if (a === X) continue;
      let r = t.byName.get(G(a));
      if (!r) {
        const o = j.find((l) => l.province === a && l.provinceCode);
        o && (r = t.byCode.get(String(o.provinceCode).padStart(2, "0")));
      }
      r && !s.includes(r) && s.push(r);
    }
    return s;
  }
  function je(t) {
    return (
      an.get(String(t.p.code).padStart(2, "0") + "|" + String(t.c.code).padStart(5, "0")) ||
      an.get(String(t.p.code) + "|" + String(t.c.code)) ||
      qn.get(G(t.p.name), t.c.name) ||
      "Chưa mapping"
    );
  }
  function Ve(t, e) {
    const n = new Map(),
      i = new Dt();
    for (const r of t.units) (n.set(r.c.code, r), i.add(G(r.p.name), r.c.name, r));
    const s = new Map(e.map((r) => [G(r.name), r])),
      a = new Map(e.map((r) => [String(r.code).padStart(2, "0"), r]));
    return (r, o) => {
      const l = s.get(G(r.province)) || a.get(String(r.provinceCode || "").padStart(2, "0"));
      if (!l) return null;
      const c =
        (r.communeCode && n.get(String(r.communeCode).padStart(5, "0"))) || i.get(G(l.name), r.commune);
      return c && c.p === l ? (o ? o(c, r) : c.rows.push(r), c) : null;
    };
  }
  async function ea(t) {
    const e = await Be(),
      n = _e(e, t);
    if (!n.length) return null;
    const i = Xe(n),
      s = Ve(i, n),
      a = new Map();
    for (const l of t)
      s(l, (c) => {
        let h = a.get(c);
        (h || a.set(c, (h = new Set())), h.add(l.communeKey));
      });
    const r = (l) => {
        let c = "",
          h = 0,
          d = 0;
        for (const u of l.split("Z")) {
          if (!u) continue;
          (u
            .slice(1)
            .split("L")
            .map((p) => p.split(",").map(Number))
            .forEach(([p, v], $) => {
              const b = Math.round(p),
                T = Math.round(v);
              ($ === 0 ? (c += `M${b} ${T}`) : (b !== h || T !== d) && (c += `l${b - h} ${T - d}`),
                (h = b),
                (d = T));
            }),
            (c += "z"));
        }
        return c;
      },
      o = (l) => {
        let c = 1e9,
          h = 1e9,
          d = -1e9,
          u = -1e9;
        for (const g of l.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)) {
          const p = +g[1],
            v = +g[2];
          (p < c && (c = p), p > d && (d = p), v < h && (h = v), v > u && (u = v));
        }
        return [c, h, d, u].map(Math.round);
      };
    return {
      island: i.hasIsland,
      units: i.units.map((l) => ({
        d: r(l.d),
        n: l.c.name,
        s: l.c.short,
        p: l.p.name,
        rg: je(l),
        b: l.c.code === "26732" ? null : o(l.d),
        k: [...(a.get(l) || [])],
      })),
    };
  }
  async function St(t, targetSvg = null) {
    const e = t === "quality",
      n = !e && Yt.on,
      i = targetSvg || C(e ? "qmapSvg" : "mapSvg"),
      s = C(e ? "qmapStatus" : "mapStatus");
    if ((na(), !j.length)) {
      (i.replaceChildren(), !targetSvg && (s.textContent = "Nạp và phân tích tệp HIV INFO để vẽ bản đồ."));
      return;
    }
    !targetSvg && (s.textContent = "Đang dựng bản đồ…");
    const qualityInput = e ? C("qualityMapCutoff") : null;
    const snapshotCutoff = reportLifeCutoff();
    if (qualityInput) {
      qualityInput.max = me(z);
      if (!qualityInput.value || qualityInput.value === qualityInput._autoCutoff) qualityInput.value = qualityInput._autoCutoff = me(snapshotCutoff);
      if (yt(z) && bt(qualityInput.value) > z) qualityInput.value = me(z);
    }
    const qualityCutoff = qualityInput ? bt(qualityInput.value) || snapshotCutoff : null;
    const a = await Be(),
      r = e ? dt.filter(Hn(false, qualityCutoff)) : At(),
      o = _e(a, r);
    if ((i.replaceChildren(), !o.length)) {
      !targetSvg && (s.textContent = "Không ghép được địa giới cho Tỉnh/TP trong bộ lọc.");
      return;
    }
    const l = Xe(o),
      c = Ve(l, o);
    for (const y of l.units) y.rows = [];
    let h = 0;
    for (const y of r) c(y) || h++;
    const d = selectedFilter("region"),
      u = selectedFilter("communeKey");
    let g = () => !0;
    if (d || u) {
      const y = new Set();
      for (const q of j) (!d || d.has(q.region)) && (!u || u.has(q.communeKey)) && c(q, (S) => y.add(S));
      g = u ? (q) => y.has(q) : (q) => y.has(q) || d.has(je(q));
    }
    let p = null,
      earliestDx = null;
    for (const y of r) {
      if (y.dxDate) {
        (!p || y.dxDate > p) && (p = y.dxDate);
        (!earliestDx || y.dxDate < earliestDx) && (earliestDx = y.dxDate);
      }
    }
    p = qualityCutoff || snapshotCutoff || p || new Date();
    const phcrOpts = getPhcrOptions(z || p),
      phcrWin = HEADAlerts.getPhcrWindows(
        phcrOpts.evalMonth || HEADAlerts.defaultEvalMonth(phcrOpts.cutoffDate || p),
      ),
      phcrSdLabel = phcrOpts.sdMode === "population" ? "SD tổng thể (n)" : "SD mẫu (n−1)",
      phcrHasBaseline =
        Boolean(phcrWin && earliestDx) &&
        earliestDx.getFullYear() * 12 + earliestDx.getMonth() <= phcrWin.A.start.monthIndex,
      v = {
        latest: p,
        start12: priorYearDate(p, 1),
        ytdStart: new Date(p.getFullYear(), 0, 1),
        prevStart: new Date(p.getFullYear() - 1, 0, 1),
        prevEnd: priorYearDate(p),
        pset: new Set(Ae()),
      },
      $ = { ...(On.find((y) => y.id === C("mapMetric").value) || On[0]) };
    for (const y of l.units)
      ((y.st = null),
        (y.value = null),
        (y.inF = g(y)),
        y.inF &&
          (n
            ? ((y.st = ta(y.rows, z || p, {
                evalMonth: phcrWin?.T?.ym,
                provinceName: y.p.name,
                hasSufficientBaseline: phcrHasBaseline,
              })),
              (y.value = y.st.level === "red" ? 2 : y.st.level === "yellow" ? 1 : 0))
            : (y.value = Qi($.id, y.rows, v))));
    if (e) {
      const S = C("qualityMapField").value,
        et = r.filter((row) => aliveAtReportCutoff(row, qualityCutoff));
      for (const I of l.units) I.qrows = [];
      for (const I of et) c(I, (V, Y) => V.qrows.push(Y));
      const B =
        S === "missId"
          ? E("cccd") && E("cmnd")
          : S === "missRoute"
            ? E("route")
            : S === "resReview"
              ? E("resCurrent")
              : !0;
      for (const I of l.units) {
        if (!I.inF) continue;
        const V = I.qrows,
          Y = nt(V, (it) =>
            S === "missId"
              ? lt(N(it, "cccd")) && lt(N(it, "cmnd"))
              : S === "missRoute"
                ? zzRt(it)
                : S === "resReview"
                  ? De(it)
                  : it.anyLogic || An(it),
          );
        ((I.value = B && V.length ? (100 * Y) / V.length : null), (I.qden = V.length), (I.qbad = Y));
      }
      (($.kind = "qpercent"),
        ($.label = "Dữ liệu thô còn sống — " + C("qualityMapField").selectedOptions[0].text));
    }
    const mc = themeMapColors(),
      b = document.createDocumentFragment(),
      T = U("defs"),
      f = U("pattern", {
        id: "hatch",
        width: 6,
        height: 6,
        patternUnits: "userSpaceOnUse",
        patternTransform: "rotate(45)",
      });
    (f.append(
      U("rect", { width: 6, height: 6, fill: mc.hatchBg }),
      U("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: mc.hatchLine, "stroke-width": 2 }),
    ),
      T.append(f),
      b.append(T));
    const m = o.length <= 3 ? o.map((y) => Rt(y.name)).join(" + ") : `${o.length} Tỉnh/TP`;
    (b.append(
      U(
        "text",
        { x: 28, y: 31, class: "mT" },
        `${n ? `CẢNH BÁO DỊCH (PHCR) — X > μ + 2σ & X > μ + ${phcrOpts.excessOverMean}` : $.label} — ${m}`,
      ),
    ),
      b.append(
        U(
          "text",
          { x: 28, y: 52, class: n ? "mA" : "mL" },
          n
            ? `Dữ liệu đã lọc trùng, theo Bộ lọc chung • tháng T: ${phcrWin?.T?.vi || "–"} • ${phcrSdLabel}${!phcrHasBaseline && phcrWin ? ` • Không đủ 48 tháng nền (cần từ ${phcrWin.A.start.vi})` : ""}`
            : `${e ? "Dữ liệu thô" : "Dữ liệu đã lọc trùng"}, theo Bộ lọc chung • tháng đánh giá ${String(p.getMonth() + 1).padStart(2, "0")}/${p.getFullYear()}${!e && $.id === "period" ? " • kỳ " + gn() : ""}`,
        ),
      ),
      l.hasIsland &&
        (b.append(
          U("rect", { x: 590, y: 535, width: 160, height: 140, fill: mc.surface, stroke: mc.line2, rx: 4 }),
        ),
        b.append(U("text", { x: 600, y: 552, class: "mL" }, "Côn Đảo*"))));
    let x = 0;
    for (const y of l.units) y.value != null && isFinite(y.value) && y.value > x && (x = y.value);
    const k = ti(x),
      D = (y) =>
        y == null || !isFinite(y) ? "Chưa có số liệu" : $.kind === "count" ? w(Math.round(y)) : R(y) + "%",
      L = (y) => (y <= 0 ? 0 : y < 5 ? 1 : y < 10 ? 2 : y < 20 ? 3 : 4);
    for (const y of l.units) {
      let q = mc.nodata;
      y.inF
        ? n
          ? (q =
              y.st?.level === "red"
                ? mc.alertRed
                : y.st?.level === "yellow"
                  ? mc.alertYellow
                  : y.st?.hasSufficientBaseline
                    ? mc.alertOk
                    : mc.alertNobase)
          : y.value != null &&
            ($.kind === "count"
              ? (q = y.value === 0 ? mc.empty : k.color(y.value))
              : $.kind === "percent"
                ? (q = Cn[Math.min(4, Math.floor(Math.max(0, Math.min(99.999, y.value)) / 20))])
                : (q = ae[L(y.value)]))
        : (q = "url(#hatch)");
      const S = U("path", { d: y.d, fill: q, class: "mapUnit", "fill-rule": "evenodd" });
      (S.append(
        U(
          "title",
          {},
          y.inF
            ? n
              ? `${y.p.name} • ${y.c.name}: X=${y.st.X} ca; A/B/C=${y.st.A}/${y.st.B}/${y.st.C}; TB=${HEADAlerts.formatDecVi(y.st.mean)}; SD=${HEADAlerts.formatDecVi(y.st.sd)} (${y.st.sdLabel}); ngưỡng TB+2SD=${HEADAlerts.formatDecVi(y.st.threshold)}; TB+${y.st.excessOverMean}=${HEADAlerts.formatDecVi(y.st.meanPlusK)}; vượt TB=${HEADAlerts.formatDecVi(y.st.excess)}; tháng ${phcrWin?.T?.vi || ""}=${y.st.monthT} ca${y.st.minMonthly != null ? ` (≥${y.st.minMonthly})` : ""} — ${y.st.criteriaStatus}`
              : $.kind === "qpercent"
                ? `${y.p.name} • ${y.c.name}: ${D(y.value)} (${w(y.qbad || 0)}/${w(y.qden || 0)} hồ sơ)`
                : `${y.p.name} • ${y.c.name}: ${D(y.value)}`
            : `${y.p.name} • ${y.c.name}: ngoài bộ lọc địa bàn`,
        ),
      ),
        b.append(S));
    }
    const F = (
        n
          ? l.units
              .filter((y) => y.inF && y.st?.alert)
              .sort(
                (y, q) =>
                  (y.st.level === "red" ? 0 : 1) - (q.st.level === "red" ? 0 : 1) ||
                  q.st.excess - y.st.excess ||
                  q.st.X - y.st.X ||
                  q.st.monthT - y.st.monthT,
              )
          : l.units.filter((y) => y.value != null && y.value > 0).sort((y, q) => q.value - y.value)
      ).slice(0, 10),
      Z = 800;
    (b.append(U("line", { x1: 780, y1: 65, x2: 780, y2: 685, stroke: mc.line })),
      b.append(
        U("text", { x: Z, y: 92, class: "mT" }, n ? "Xã/phường có cảnh báo" : "10 xã/phường cao nhất"),
      ),
      F.forEach((y, q) => {
        (b.append(
          U(
            "text",
            { x: Z, y: 122 + q * 33, class: "mS" },
            `${q + 1}. ${y.c.short}${o.length > 1 ? " (" + Rt(y.p.name) + ")" : ""}`,
          ),
        ),
          b.append(
            U(
              "text",
              {
                x: 1010,
                y: 122 + q * 33,
                class: "mS",
                "text-anchor": "end",
                "font-weight": "700",
                ...(n ? { fill: y.st.level === "red" ? mc.alertRedInk : mc.alertYellowInk } : {}),
              },
              n
                ? y.st.level === "red"
                  ? `Đỏ · ${y.st.X} ca`
                  : `Vàng · T:${y.st.monthT}`
                : D(y.value),
            ),
          ));
      }),
      F.length || b.append(U("text", { x: Z, y: 122, class: "mL" }, "Không có xã/phường nào.")));
    const ot = 486;
    b.append(U("text", { x: Z, y: ot, class: "mT" }, "Chú giải"));
    const tt = (y, q, S) => {
      (b.append(
        U("rect", { x: Z, y: ot + 16 + y * 24, width: 18, height: 16, rx: 2, fill: q, stroke: mc.line2 }),
      ),
        b.append(U("text", { x: Z + 28, y: ot + 29 + y * 24, class: "mL" }, S)));
    };
    (n
      ? (tt(0, mc.alertRed, `Đỏ: X > μ+2σ & X > μ+${phcrOpts.excessOverMean}`),
        tt(1, mc.alertYellow, "Vàng: tháng T ≥ ngưỡng tỉnh"),
        tt(2, mc.alertOk, "Không vượt ngưỡng"),
        !phcrHasBaseline && tt(3, mc.alertNobase, "Không đủ 48 tháng nền"))
      : $.kind === "percent"
        ? [0, 20, 40, 60, 80].forEach((y, q) => tt(q, Cn[q], q < 4 ? `${y}–<${y + 20}%` : "80–100%"))
        : $.kind === "qpercent"
          ? ["0%", ">0–<5%", "5–<10%", "10–<20%", "≥20%"].forEach((y, q) => tt(q, ae[q], y))
          : k.cols.forEach((y, q) => tt(q, y, k.label(q))),
      tt(5, mc.empty, $.kind === "count" && !n ? "0 ca" : "Không có số liệu"),
      tt(6, "url(#hatch)", "Ngoài bộ lọc địa bàn"),
      i.append(b));
    /* @feature:chart-excel:start */
    chartExcelRememberMap(i, l.units, $, n);
    /* @feature:chart-excel:end */
    if (targetSvg) return;
    const gt = l.units.filter((y) => y.inF).length;
    const redUnits = n ? l.units.filter((y) => y.inF && y.st?.level === "red").length : 0;
    const yelUnits = n ? l.units.filter((y) => y.inF && y.st?.level === "yellow").length : 0;
    const mapSummaryEl = C("phcrMapSummary");
    if (!e && mapSummaryEl) {
      if (n && (activeTier?.id === "VIEN" || activeTier?.id === "TW")) {
        const phcrMapRes = HEADAlerts.evaluatePhcrAll(r, { ...phcrOpts, evalMonth: phcrWin?.T?.ym });
        mapSummaryEl.innerHTML = renderPhcrProvinceSummaryHtml(phcrMapRes);
        mapSummaryEl.hidden = false;
      } else {
        mapSummaryEl.innerHTML = "";
        mapSummaryEl.hidden = true;
      }
    }
    s.textContent = e
      ? `Tính trên dữ liệu thô còn sống theo Bộ lọc chung, ngày chốt ${C("qualityMapCutoff").value}. Màu phản ánh tỷ lệ của chỉ số đã chọn; không phải kết luận chất lượng chung. Không khôi phục được lịch sử trạng thái cư trú/điều trị.`
      : `Tính tại ${reportDate(p)}. Đang hiển thị ${o.length} Tỉnh/TP, ${w(gt)}/${w(l.units.length)} xã/phường trong bộ lọc.${
          n
            ? ` Cảnh báo PHCR (tháng T = ${phcrWin?.T?.vi || "–"}, ${phcrSdLabel}, X > μ + ${phcrOpts.excessOverMean}): ${w(redUnits)} xã Đỏ, ${w(yelUnits)} xã Vàng.${!phcrHasBaseline && phcrWin ? ` Không đủ 48 tháng dữ liệu nền (cần từ ${phcrWin.A.start.vi}).` : ""}`
            : ""
        }${h ? ` ${w(h)} hồ sơ chưa ghép được vào ranh giới xã (chưa xác định/khác tên).` : ""}`;
  }
  const ze = (t) => /^(có|co|yes|1|true)$/i.test(J(t)),
    ia = { sel: null },
    DEDUP_PAGE_SIZE = 20;

  function ensureDedupConfirmDialog() {
    let dlg = C("dedupConfirmDialog");
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "dedupConfirmDialog";
    dlg.className = "dedupDialog";
    dlg.setAttribute("aria-labelledby", "dedupConfirmTitle");
    dlg.innerHTML =
      '<div><h2 id="dedupConfirmTitle"></h2><p id="dedupConfirmBody"></p><div class="dedupDialogActions"><button type="button" class="btn ghost sm" value="cancel" id="dedupConfirmCancel" autofocus>Hủy</button><button type="button" class="btn navy sm" value="confirm" id="dedupConfirmOk">Tiếp tục</button></div></div>';
    document.body.append(dlg);
    C("dedupConfirmCancel").onclick = () => dlg.close("cancel");
    C("dedupConfirmOk").onclick = () => dlg.close("confirm");
    return dlg;
  }

  function confirmDedupAction({ title, message, confirmLabel }) {
    const dlg = ensureDedupConfirmDialog();
    C("dedupConfirmTitle").textContent = title || "Xác nhận";
    C("dedupConfirmBody").textContent = message || "";
    C("dedupConfirmOk").textContent = confirmLabel || "Tiếp tục";
    dlg.returnValue = "";
    return new Promise((resolve) => {
      dlg.addEventListener(
        "close",
        () => resolve(dlg.returnValue === "confirm"),
        { once: true },
      );
      dlg.showModal();
    });
  }

  function dedupGroupId(g) {
    return `${g.step}|${g.master}|${g.key || ""}`;
  }

  function dedupInScopeGroups() {
    const inScopeSrcs = new Set(dn().map((r) => r._src));
    return vi.filter((g) => {
      const mems = g.members || g.rows || [g.master, ...(g.removed || [])];
      return mems.some((src) => inScopeSrcs.has(src));
    });
  }

  function dedupPendingCountFor(groups) {
    let count = 0;
    for (const g of groups) {
      const sel = dedupPending.get(dedupGroupId(g));
      if (!sel || !sel.size) continue;
      for (const src of g.removed || []) if (sel.has(src)) count++;
    }
    return count;
  }

  function formatRawDateCell(rawVal) {
    const d = bt(rawVal);
    if (d) return HEADDedup.formatViDate(d);
    const txt = H(rawVal);
    return txt || "—";
  }

  function filterDedupGroups(groups, allowIdentified) {
    const step = dedupFilterStep || "ALL";
    const q = H(dedupSearchQuery).toLowerCase();
    return groups.filter((g) => {
      if (step !== "ALL" && g.step !== step) return false;
      if (!q) return true;
      const mems = g.members || [g.master, ...(g.removed || [])];
      return mems.some((src) => {
        if (String(src).includes(q)) return true;
        if (allowIdentified && Xt.patientCode) {
          const rec = rawBySrc.get(src);
          const code = rec && rec._raw ? H(rec._raw[Xt.patientCode]).toLowerCase() : "";
          if (code && code.includes(q)) return true;
        }
        return false;
      });
    });
  }

  function buildDedupGroupCardsHtml(filteredGroups, page, reveal, allowIdentified = false) {
    if (!filteredGroups.length) {
      return '<div class="note">Không có nhóm gộp trùng phù hợp điều kiện đang chọn.</div>';
    }
    const totalPages = Math.max(1, Math.ceil(filteredGroups.length / DEDUP_PAGE_SIZE));
    const curPage = Math.min(Math.max(1, page), totalPages);
    const startIdx = (curPage - 1) * DEDUP_PAGE_SIZE;
    const slice = filteredGroups.slice(startIdx, startIdx + DEDUP_PAGE_SIZE);

    return slice
      .map((g, offset) => {
        const ordinal = startIdx + offset + 1;
        const gid = dedupGroupId(g);
        const sel = dedupPending.get(gid) || new Set();
        const removed = g.removed || [];
        const allSelected = removed.length > 0 && removed.every((src) => sel.has(src));
        const mems = g.members || [g.master, ...removed];
        const stepLabel = HEADDedup.STEP_LABELS[g.step] || g.step;
        const keyText = HEADDedup.formatGroupKey(g, { reveal });
        const filledBySrc = new Map();
        for (const [colName, srcRow] of Object.entries(g.filled || {})) {
          const list = filledBySrc.get(srcRow);
          if (list) list.push(colName);
          else filledBySrc.set(srcRow, [colName]);
        }

        const rowsHtml = mems
          .map((src) => {
            const rec = rawBySrc.get(src);
            const raw = (rec && rec._raw) || {};
            const isMaster = src === g.master;
            const rawCode = Xt.patientCode ? H(raw[Xt.patientCode]) : "";
            const codeDisp = HEADDedup.formatPatientCode(rawCode, { allowIdentified });
            const dxDisp = rec && rec.dxDate ? HEADDedup.formatViDate(rec.dxDate) : Xt.dx ? formatRawDateCell(raw[Xt.dx]) : "—";
            const updDisp = Xt.updatedAt ? formatRawDateCell(raw[Xt.updatedAt]) : "—";
            const communeDisp = rec ? rec.commune || "—" : "—";
            const filledCols = isMaster ? [] : filledBySrc.get(src) || [];
            const filledDisp = filledCols.length ? filledCols.join(", ") : "—";
            const actionHtml = isMaster
              ? "—"
              : `<label class="dedupCheckLabel"><input type="checkbox" class="dedupRowCheck" data-gid="${M(gid)}" data-src="${src}"${sel.has(src) ? " checked" : ""}> Gỡ khỏi nhóm</label>`;
            return `<tr><td>${w(src)}</td><td>${M(codeDisp)}</td><td>${isMaster ? '<span class="dedupRoleMaster">Ca chính</span>' : '<span class="dedupRoleMerged">Đã gộp</span>'}</td><td>${M(dxDisp)}</td><td>${M(updDisp)}</td><td>${M(communeDisp)}</td><td class="dedupFilledCol">${M(filledDisp)}</td><td>${actionHtml}</td></tr>`;
          })
          .join("");

        return `<div class="dedupGroupCard" data-gid="${M(gid)}"><div class="dedupGroupHead"><div class="dedupGroupMeta"><span class="dedupGroupIdx">Nhóm #${w(ordinal)}</span><span class="dedupStepBadge">${M(stepLabel)}</span><span class="dedupKeyText">Khóa gộp: <b>${M(keyText)}</b></span></div><button type="button" class="btn ghost sm dedupUnmergeGroupBtn" data-gid="${M(gid)}">${allSelected ? "Bỏ chọn gỡ cả nhóm" : "Gỡ cả nhóm"}</button></div><div class="dedupTableWrap"><table class="tbl dedupTable"><thead><tr><th>Dòng file</th><th>Mã BN</th><th>Vai trò</th><th>Ngày XNKĐ</th><th>Ngày cập nhật</th><th>Xã HT</th><th>Trường bổ sung cho ca chính</th><th>Gỡ trùng</th></tr></thead><tbody>${rowsHtml}</tbody></table></div></div>`;
      })
      .join("");
  }

  function updateDedupPendingUi(inScopeGroups) {
    const pendingN = dedupPendingCountFor(inScopeGroups);
    const noteEl = C("dedupPendingNote");
    const applyBtn = C("dedupApplyBtn");
    const undoBtn = C("dedupUndoAllBtn");
    if (noteEl) {
      if (pendingN > 0) {
        noteEl.textContent = `Đã chọn gỡ ${w(pendingN)} bản ghi — bấm “Áp dụng gỡ trùng” để chạy lại phân tích.`;
        noteEl.classList.add("active");
      } else if (dedupUnmergedCount > 0) {
        noteEl.textContent = `${dedupUnmergeLabel()}. Chưa có lựa chọn gỡ mới chờ áp dụng.`;
        noteEl.classList.remove("active");
      } else if (dedupExclusions.length > 0) {
        noteEl.textContent = `Đang áp dụng ${w(dedupExclusions.length)} cặp loại trừ gộp trùng.`;
        noteEl.classList.remove("active");
      } else {
        noteEl.textContent = "Chọn “Gỡ khỏi nhóm” hoặc “Gỡ cả nhóm” nếu phát hiện gộp sai, sau đó bấm “Áp dụng gỡ trùng”.";
        noteEl.classList.remove("active");
      }
    }
    if (applyBtn) applyBtn.disabled = pendingN === 0;
    if (undoBtn) undoBtn.disabled = dedupExclusions.length === 0 && pendingN === 0;
  }

  function paintDedupListOnly() {
    const host = C("dedupReviewSection");
    if (!host) return;
    const allowIdentified = isIdentifiedExportAllowed();
    const reveal = allowIdentified && dedupRevealAllowed;
    const inScopeGroups = dedupInScopeGroups();
    const filtered = filterDedupGroups(inScopeGroups, allowIdentified);
    const totalPages = Math.max(1, Math.ceil(filtered.length / DEDUP_PAGE_SIZE));
    if (dedupPage > totalPages) dedupPage = totalPages;
    if (dedupPage < 1) dedupPage = 1;

    const listEl = C("dedupGroupList");
    if (listEl) {
      listEl.innerHTML = buildDedupGroupCardsHtml(filtered, dedupPage, reveal, allowIdentified);
    }
    const pagerEl = C("dedupPager");
    if (pagerEl) {
      if (!filtered.length) {
        pagerEl.innerHTML = `<span>0 / ${w(inScopeGroups.length)} nhóm</span>`;
      } else {
        const from = (dedupPage - 1) * DEDUP_PAGE_SIZE + 1;
        const to = Math.min(filtered.length, dedupPage * DEDUP_PAGE_SIZE);
        pagerEl.innerHTML = `<span>Hiển thị nhóm ${w(from)}–${w(to)} / ${w(filtered.length)} nhóm${filtered.length !== inScopeGroups.length ? ` (lọc từ ${w(inScopeGroups.length)} nhóm)` : ""}</span>${totalPages > 1 ? `<div class="dedupPagerBtns"><button type="button" class="btn ghost sm" id="dedupPrevPage"${dedupPage <= 1 ? " disabled" : ""}>← Trước</button><span>Trang ${w(dedupPage)} / ${w(totalPages)}</span><button type="button" class="btn ghost sm" id="dedupNextPage"${dedupPage >= totalPages ? " disabled" : ""}>Sau →</button></div>` : ""}`;
        const prevBtn = C("dedupPrevPage");
        const nextBtn = C("dedupNextPage");
        if (prevBtn) prevBtn.onclick = () => { dedupPage = Math.max(1, dedupPage - 1); paintDedupListOnly(); };
        if (nextBtn) nextBtn.onclick = () => { dedupPage = Math.min(totalPages, dedupPage + 1); paintDedupListOnly(); };
      }
    }
    updateDedupPendingUi(inScopeGroups);
  }

  async function exportDedupExcel() {
    if (!isIdentifiedExportAllowed()) {
      st('<span class="bad">Tuyến hiện tại không cho phép xuất danh sách có định danh.</span>');
      return;
    }
    const ok = await confirmDedupAction({
      title: "Xác nhận xuất danh sách gộp trùng",
      message: "File chứa thông tin định danh – chỉ lưu trên máy được phép.",
      confirmLabel: "Tiếp tục xuất",
    });
    if (!ok) return;
    try {
      st("Đang xuất danh sách gộp trùng…");
      await rn("xlsx");
      const inScopeSrcs = new Set(dn().map((r) => r._src));
      const inScopeGroups = dedupInScopeGroups();
      const unmergedSet = new Set(dedupUnmergedSrcs);
      const header = [
        "Nhóm",
        "Bước",
        "Khóa đầy đủ",
        "Vai trò",
        "Dòng file",
        "Mã BN",
        "Họ tên",
        "Giới",
        "Năm sinh",
        "CCCD",
        "CMND",
        "Ngày XNKĐ",
        "Trạng thái gỡ",
      ];
      const rows = [header];
      let groupNo = 0;

      const pushRow = (num, step, fullKey, role, src, statusText) => {
        const rec = rawBySrc.get(src);
        const raw = (rec && rec._raw) || {};
        rows.push([
          num,
          HEADDedup.STEP_LABELS[step] || step,
          fullKey,
          role,
          src,
          Xt.patientCode ? H(raw[Xt.patientCode]) : "",
          Xt.name ? H(raw[Xt.name]) : "",
          Xt.sex ? H(raw[Xt.sex]) : "",
          Xt.birth ? H(raw[Xt.birth]) : "",
          Xt.cccd ? H(raw[Xt.cccd]) : "",
          Xt.cmnd ? H(raw[Xt.cmnd]) : "",
          rec && rec.dxDate
            ? excelDateCell(rec.dxDate)
            : Xt.dx
              ? excelDateCell(bt(raw[Xt.dx])) || formatRawDateCell(raw[Xt.dx])
              : "",
          statusText,
        ]);
      };

      for (const g of inScopeGroups) {
        groupNo++;
        const gid = dedupGroupId(g);
        const sel = dedupPending.get(gid) || new Set();
        const fullKey = HEADDedup.formatGroupKey(g, { reveal: true });
        const mems = g.members || [g.master, ...(g.removed || [])];
        for (const src of mems) {
          const isMaster = src === g.master;
          const statusText = isMaster ? "Đang gộp" : sel.has(src) ? "Chọn gỡ (chưa áp dụng)" : "Đang gộp";
          pushRow(groupNo, g.step, fullKey, isMaster ? "Ca chính" : "Đã gộp", src, statusText);
        }
      }

      if (unmergedSet.size > 0) {
        for (const bg of baselineAudit) {
          const mems = bg.members || [bg.master, ...(bg.removed || [])];
          if (!mems.some((s) => inScopeSrcs.has(s))) continue;
          const bgUnmerged = (bg.removed || []).filter((s) => unmergedSet.has(s));
          if (!bgUnmerged.length) continue;
          groupNo++;
          const fullKey = HEADDedup.formatGroupKey(bg, { reveal: true });
          for (const src of mems) {
            const isMaster = src === bg.master;
            const statusText = unmergedSet.has(src)
              ? "Đã gỡ"
              : isMaster
                ? "Ca chính (nhóm đã gỡ)"
                : nn.has(src)
                  ? "Đang gộp"
                  : "Đã gỡ";
            pushRow(groupNo, bg.step, fullKey, isMaster ? "Ca chính" : "Đã gộp", src, statusText);
          }
        }
      }

      const wb = XLSX.utils.book_new();
      const ws = aoaToSheetVi(XLSX, rows);
      ws["!cols"] = [
        { wch: 8 },
        { wch: 12 },
        { wch: 44 },
        { wch: 11 },
        { wch: 11 },
        { wch: 16 },
        { wch: 24 },
        { wch: 9 },
        { wch: 10 },
        { wch: 16 },
        { wch: 14 },
        { wch: 13 },
        { wch: 22 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, "Danh sach gop trung");
      const now = new Date();
      const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
      const fname = `HEAD_DS_gop_trung_${stamp}.xlsx`;
      const rawBytes = XLSX.write(wb, { bookType: "xlsx", type: "array", compression: !0 });
      const saved = await saveExportFile(fname, rawBytes);
      if (saved.canceled) {
        st("Đã hủy lưu danh sách gộp trùng.");
      } else {
        st(
          saved.viaIpc
            ? `<span class="good">Đã lưu: ${M(saved.filePath)}</span> (${w(rows.length - 1)} bản ghi).`
            : `<span class="good">✓ Đã xuất danh sách gộp trùng (${w(rows.length - 1)} bản ghi).</span>`,
        );
      }
    } catch (err) {
      console.error(err);
      st(`<span class="bad">Không thể xuất danh sách gộp trùng: ${M(err.message || err)}</span>`);
    }
  }

  async function exportDedupDecisions() {
    if (!isIdentifiedExportAllowed()) {
      st('<span class="bad">Tuyến hiện tại không cho phép xuất tệp có định danh.</span>');
      return;
    }
    if (!dedupExclusions.length) {
      st('<span class="warn">Chưa có quyết định gỡ trùng nào được áp dụng để xuất.</span>');
      return;
    }
    const ok = await confirmDedupAction({
      title: "Xác nhận xuất quyết định gỡ trùng",
      message: "File JSON chứa Mã bệnh nhân của từng cặp gỡ trùng – chỉ lưu trên máy được phép.",
      confirmLabel: "Tiếp tục xuất",
    });
    if (!ok) return;
    try {
      const { payload, skippedMissingCode } = HEADDedup.serializeDecisions(
        dedupExclusions,
        rawBySrc,
        Xt.patientCode,
        new Date(),
      );
      if (!payload.decisions.length) {
        st('<span class="bad">Không thể xuất: các bản ghi đã gỡ đều thiếu cột Mã bệnh nhân.</span>');
        return;
      }
      const now = new Date();
      const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
      const fname = `HEAD_quyet_dinh_go_trung_${stamp}.json`;
      const text = JSON.stringify(payload, null, 2) + "\n";
      const saved = await saveExportFile(fname, text, "application/json;charset=utf-8");
      if (saved.canceled) {
        st("Đã hủy lưu tệp quyết định gỡ trùng.");
      } else {
        const skipNote = skippedMissingCode ? ` (bỏ qua ${w(skippedMissingCode)} cặp thiếu Mã BN)` : "";
        st(
          saved.viaIpc
            ? `<span class="good">Đã lưu quyết định gỡ trùng: ${M(saved.filePath)}</span> (${w(payload.decisions.length)} quyết định${skipNote}).`
            : `<span class="good">✓ Đã xuất ${w(payload.decisions.length)} quyết định gỡ trùng${skipNote}.</span>`,
        );
      }
    } catch (err) {
      console.error(err);
      st(`<span class="bad">Không thể xuất quyết định gỡ trùng: ${M(err.message || err)}</span>`);
    }
  }

  async function importDedupDecisionsFile(file) {
    if (!file || !rawDedupCache) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = HEADDedup.resolveImportedDecisions(
        parsed,
        rawDedupCache.keptRows,
        rawDedupCache.keptSrcs,
        Xt.patientCode,
      );
      dedupImportError = !1;
      dedupImportNote = `Đã nạp quyết định gỡ trùng: khớp ${w(res.matched)} quyết định, không khớp ${w(res.unmatched)} quyết định (tổng ${w(res.total)}).`;
      if (res.exclusions.length) {
        dedupExclusions = HEADDedup.mergeExclusions(dedupExclusions, res.exclusions);
        dedupPending = new Map();
        dedupPage = 1;
        recomputeFromDedup();
      } else {
        renderDedupReview();
      }
      st(`<span class="good">${M(dedupImportNote)}</span>`);
    } catch (err) {
      console.error(err);
      dedupImportError = !0;
      dedupImportNote = `Không thể nạp quyết định gỡ trùng: ${err.message || err}`;
      renderDedupReview();
      st(`<span class="bad">${M(dedupImportNote)}</span>`);
    }
  }

  function renderDedupReview() {
    const host = C("dedupReviewSection");
    if (!host) return;
    const allowIdentified = isIdentifiedExportAllowed();
    if (!allowIdentified) dedupRevealAllowed = !1;
    const reveal = allowIdentified && dedupRevealAllowed;
    const wasDetailsOpen = Boolean(C("dedupMaskedDetails")?.open);
    const inScopeGroups = dedupInScopeGroups();
    const totalRemoved = inScopeGroups.reduce((sum, g) => sum + (g.removed?.length || 0), 0);

    const stepSummary = HEADDedup.STEPS.map((step) => {
      const gs = inScopeGroups.filter((g) => g.step === step);
      return {
        step,
        label: HEADDedup.STEP_LABELS[step] || step,
        criteria:
          step === "CCCD"
            ? "Họ tên + Giới tính + Năm sinh + CCCD"
            : step === "CMND"
              ? "Họ tên + Giới tính + Năm sinh + CMND"
              : "Họ tên + Giới tính + Năm sinh + Ngày XNKĐ",
        groups: gs.length,
        removed: gs.reduce((sum, g) => sum + (g.removed?.length || 0), 0),
      };
    });

    const headerHtml = `<div class="qTitle dedupTitleRow"><span class="dedupTitleLeft"><span>Danh sách gộp trùng</span><span class="dedupCountPill">${w(inScopeGroups.length)} nhóm · ${w(totalRemoved)} bản ghi trùng</span></span>${dedupUnmergedCount > 0 ? `<span class="dedupUnmergeTag" id="dedupUnmergeTag">${M(dedupUnmergeLabel())}</span>` : ""}</div>`;

    const stepOptionsHtml = `<option value="ALL"${dedupFilterStep === "ALL" ? " selected" : ""}>Tất cả bước (${w(inScopeGroups.length)})</option>${stepSummary.map((s) => `<option value="${s.step}"${dedupFilterStep === s.step ? " selected" : ""}>${M(s.label)} (${w(s.groups)})</option>`).join("")}`;

    const privacyLabel = reveal
      ? "Đang hiện định danh (phiên hiện tại)"
      : allowIdentified
        ? "Đang che họ tên, CCCD/CMND"
        : "Đang che định danh (họ tên, CCCD/CMND, Mã BN)";
    const controlsHtml = `<div class="dedupToolbar"><div class="dedupFilters"><label>Bước gộp <select id="dedupStepFilter">${stepOptionsHtml}</select></label><input type="search" id="dedupSearch" value="${M(dedupSearchQuery)}" placeholder="${allowIdentified ? "Tìm theo số dòng hoặc Mã BN…" : "Tìm theo số dòng…"}"><span class="dedupPrivacyTag${reveal ? " revealed" : ""}" id="dedupPrivacyTag">${privacyLabel}</span></div>${
      allowIdentified
        ? `<div class="dedupActionBtns"><button type="button" class="btn ghost sm" id="dedupRevealBtn">${reveal ? "Ẩn định danh" : "Hiện định danh"}</button><button type="button" class="btn navy sm" id="dedupExportXlsxBtn">Xuất danh sách gộp trùng (Excel)</button><button type="button" class="btn ghost sm" id="dedupExportJsonBtn"${dedupExclusions.length ? "" : " disabled"}>Xuất quyết định gỡ trùng</button><button type="button" class="btn ghost sm" id="dedupImportJsonBtn">Nạp quyết định gỡ trùng</button><input type="file" id="dedupImportJsonInput" accept=".json,application/json" hidden></div>`
        : ""
    }</div><div class="dedupApplyBar"><span class="dedupPendingNote" id="dedupPendingNote"></span><div class="dedupActionBtns"><button type="button" class="btn navy sm" id="dedupApplyBtn" disabled>Áp dụng gỡ trùng</button><button type="button" class="btn ghost sm" id="dedupUndoAllBtn" disabled>Hoàn tác tất cả</button></div></div>${dedupImportNote ? `<p class="dedupImportNote${dedupImportError ? " err" : ""}" id="dedupImportNote" role="status">${M(dedupImportNote)}</p>` : ""}<div class="dedupGroupList" id="dedupGroupList"></div><div class="dedupPager" id="dedupPager"></div>`;

    const qSusp = mn().Q;
    const suspHtnsgRecs = qSusp.suspHtnsg || 0;
    const suspHtnsgGrps = qSusp.suspHtnsgGroups || 0;
    const suspectNoteHtml = `<p class="note dedupSuspectNote" id="dedupSuspectNote">Danh sách này chỉ liệt kê các bản ghi đã gộp qua 3 bước (CCCD → CMND → Ngày XNKĐ). ${
      suspHtnsgRecs > 0
        ? `Ngoài ra có ${w(suspHtnsgRecs)} hồ sơ (${w(suspHtnsgGrps)} nhóm) nghi trùng Họ tên + Năm sinh + Giới (chỉ báo, không gộp${allowIdentified ? " — xem danh sách tại mục phía trên" : ""}).`
        : "Không có hồ sơ nghi trùng Họ tên + Năm sinh + Giới (chỉ báo, không gộp)."
    }</p>`;

    if (!allowIdentified) {
      const countTableHtml = `<div class="dedupTableWrap"><table class="tbl"><thead><tr><th>Bước gộp</th><th>Khóa gộp</th><th>Số nhóm</th><th>Số bản ghi trùng đã loại</th></tr></thead><tbody>${stepSummary.map((s) => `<tr><td>${M(s.label)}</td><td>${M(s.criteria)}</td><td>${w(s.groups)}</td><td>${w(s.removed)}</td></tr>`).join("")}<tr><td><b>Tổng cộng</b></td><td>3 bước tuần tự</td><td><b>${w(inScopeGroups.length)}</b></td><td><b>${w(totalRemoved)}</b></td></tr></tbody></table></div>`;
      host.innerHTML = `${headerHtml}<div class="dedupBody">${suspectNoteHtml}${countTableHtml}<details class="dedupMaskedDetails" id="dedupMaskedDetails"${wasDetailsOpen ? " open" : ""}><summary>Gỡ trùng ở chế độ che định danh (${w(inScopeGroups.length)} nhóm — ẩn thông tin định danh)</summary><div class="dedupMaskedInner">${controlsHtml}</div></details></div>`;
    } else {
      host.innerHTML = `${headerHtml}<div class="dedupBody">${suspectNoteHtml}${controlsHtml}</div>`;
    }

    const stepSel = C("dedupStepFilter");
    if (stepSel) {
      stepSel.onchange = () => {
        dedupFilterStep = stepSel.value;
        dedupPage = 1;
        paintDedupListOnly();
      };
    }
    const searchIn = C("dedupSearch");
    if (searchIn) {
      searchIn.oninput = () => {
        dedupSearchQuery = searchIn.value;
        dedupPage = 1;
        paintDedupListOnly();
      };
    }
    const revealBtn = C("dedupRevealBtn");
    if (revealBtn) {
      revealBtn.onclick = async () => {
        if (!isIdentifiedExportAllowed()) return;
        if (dedupRevealAllowed) {
          dedupRevealAllowed = !1;
          renderDedupReview();
          return;
        }
        const ok = await confirmDedupAction({
          title: "Xác nhận hiện định danh",
          message: "Thông tin định danh (Họ tên, CCCD/CMND) sẽ chỉ hiển thị trên màn hình trong phiên hiện tại – chỉ sử dụng trên máy được phép.",
          confirmLabel: "Tiếp tục hiện định danh",
        });
        if (ok) {
          dedupRevealAllowed = !0;
          renderDedupReview();
        }
      };
    }
    const exportXlsxBtn = C("dedupExportXlsxBtn");
    if (exportXlsxBtn) exportXlsxBtn.onclick = exportDedupExcel;
    const exportJsonBtn = C("dedupExportJsonBtn");
    if (exportJsonBtn) exportJsonBtn.onclick = exportDedupDecisions;
    const importJsonBtn = C("dedupImportJsonBtn");
    const importJsonInput = C("dedupImportJsonInput");
    if (importJsonBtn && importJsonInput) {
      importJsonBtn.onclick = () => importJsonInput.click();
      importJsonInput.onchange = async () => {
        const f = importJsonInput.files && importJsonInput.files[0];
        importJsonInput.value = "";
        if (f) await importDedupDecisionsFile(f);
      };
    }

    const listEl = C("dedupGroupList");
    if (listEl) {
      listEl.addEventListener("change", (ev) => {
        const cb = ev.target && ev.target.closest ? ev.target.closest(".dedupRowCheck") : null;
        if (!cb) return;
        const gid = cb.dataset.gid;
        const src = Number(cb.dataset.src);
        let sel = dedupPending.get(gid);
        if (!sel) {
          sel = new Set();
          dedupPending.set(gid, sel);
        }
        if (cb.checked) sel.add(src);
        else sel.delete(src);
        if (!sel.size) dedupPending.delete(gid);
        const card = cb.closest(".dedupGroupCard");
        const groupBtn = card && card.querySelector(".dedupUnmergeGroupBtn");
        const grp = inScopeGroups.find((g) => dedupGroupId(g) === gid);
        if (groupBtn && grp) {
          const allSel = (grp.removed || []).length > 0 && grp.removed.every((s) => sel.has(s));
          groupBtn.textContent = allSel ? "Bỏ chọn gỡ cả nhóm" : "Gỡ cả nhóm";
        }
        updateDedupPendingUi(inScopeGroups);
      });
      listEl.addEventListener("click", (ev) => {
        const btn = ev.target && ev.target.closest ? ev.target.closest(".dedupUnmergeGroupBtn") : null;
        if (!btn) return;
        const gid = btn.dataset.gid;
        const grp = inScopeGroups.find((g) => dedupGroupId(g) === gid);
        if (!grp) return;
        const removed = grp.removed || [];
        let sel = dedupPending.get(gid);
        const allSel = sel && removed.length > 0 && removed.every((s) => sel.has(s));
        if (allSel) {
          dedupPending.delete(gid);
        } else {
          sel = new Set(removed);
          dedupPending.set(gid, sel);
        }
        paintDedupListOnly();
      });
    }

    const applyBtn = C("dedupApplyBtn");
    if (applyBtn) {
      applyBtn.onclick = () => {
        const added = [];
        for (const g of inScopeGroups) {
          const sel = dedupPending.get(dedupGroupId(g));
          if (!sel || !sel.size) continue;
          const mems = g.members || [g.master, ...(g.removed || [])];
          const chosen = (g.removed || []).filter((src) => sel.has(src));
          if (chosen.length) {
            added.push(...HEADDedup.buildPairsForRemoval(g.step, mems, chosen));
          }
        }
        if (!added.length) return;
        dedupExclusions = HEADDedup.mergeExclusions(dedupExclusions, added);
        dedupPending = new Map();
        dedupImportNote = "";
        dedupPage = 1;
        recomputeFromDedup();
      };
    }

    const undoBtn = C("dedupUndoAllBtn");
    if (undoBtn) {
      undoBtn.onclick = () => {
        dedupExclusions = [];
        dedupPending = new Map();
        dedupImportNote = "";
        dedupImportError = !1;
        dedupPage = 1;
        recomputeFromDedup();
      };
    }

    paintDedupListOnly();
  }

  function aa() {
    const { A: t, Q: e } = mn(),
      n = pn();
    let i = null;
    const s = (r) => (
      (i = r),
      '<div class="cbox" style="height:260px"><canvas id="qualityRecentChart"></canvas></div>'
    );
    ((C("qualityContent").innerHTML = `<p class="note">Mẫu số còn sống tính tại ${reportDate(reportLifeCutoff())}.</p>` + ui(e, t, n, Rn(dt), s, null)),
      zt.qualityRecentChart && (zt.qualityRecentChart.destroy(), delete zt.qualityRecentChart));
    const a = gi(C("qualityContent"), t, ia, (r) => Fn(Sn(t, n, r)));
    (Fn(a ? Sn(t, n, a) : i), zzQDecorate(), renderDedupReview(), St("quality"));
  }
  const _n = {
      XU_HUONG_TONG: {
        group: "Xu hướng",
        weight: 60,
        q: "Thay đổi do số người được xét nghiệm thay đổi hay do tỷ lệ dương tính thay đổi? Trong kỳ có đợt/chiến dịch xét nghiệm, thay đổi cơ sở xét nghiệm? Các tháng gần nhất đã nhập đủ chưa?",
        src: "Báo cáo xét nghiệm HTS (số XN, số dương tính) cùng kỳ; sổ A10; kế hoạch xét nghiệm cộng đồng",
      },
      PHCR_XA: {
        group: "Ở đâu",
        weight: 50,
        q: "Ca tăng tập trung ở nhóm đối tượng, độ tuổi nào? Có đợt xét nghiệm chủ động, nhập dồn hồ sơ cũ, ca chuyển đến/ngoại tỉnh hay dấu hiệu lây truyền mới (nhiễm mới)?",
        src: "Trạm y tế xã/phường; sổ XNKĐ và ngày nhập liệu; kết quả xét nghiệm nhiễm mới; đánh giá dịch tễ thực địa (theo dự thảo HD PHCR 01/12/2026)",
      },
      XA_CUM_NM: {
        group: "Ở đâu",
        weight: 55,
        q: "Các ca nhiễm mới có liên quan dịch tễ (cùng mạng lưới bạn tình/bạn chích, cùng địa điểm)? Có cần điều tra, truy vết và xét nghiệm bạn tình/bạn chích?",
        src: "Phiếu điều tra ca nhiễm mới; trạm y tế xã; cơ sở điều trị",
      },
      XA_HTCT: {
        group: "Chất lượng",
        weight: 20,
        q: 'Người "Không có thực tế/Mất dấu/Chưa xác định" ở xã này thực tế ở đâu? Có cần rà soát lại địa chỉ?',
        src: "Trạm y tế xã; cơ sở điều trị",
      },
      CO_CAU: {
        group: "Ai",
        weight: 40,
        q: 'Tỷ trọng tăng do số ca nhóm này tăng hay do nhóm khác giảm? Có thay đổi cách ghi nhận đối tượng (giảm "Không rõ"/"Khác")? Hoạt động tiếp cận, xét nghiệm, PrEP cho nhóm này thay đổi ra sao?',
        src: "Số liệu tiếp cận, xét nghiệm, PrEP của nhóm; báo cáo dự án/tổ chức cộng đồng",
      },
      CD_MUON: {
        group: "Phát hiện muộn",
        weight: 35,
        q: "Nhóm nào phát hiện muộn nhiều nhất (tuổi, giới, đối tượng, nơi phát hiện)? Tỷ lệ có CD4 lúc chẩn đoán là bao nhiêu (mẫu số có đại diện không)?",
        src: "Hồ sơ OPC (CD4 ban đầu, giai đoạn lâm sàng); nguồn phát hiện",
      },
      TV_SOM: {
        group: "Phát hiện muộn",
        weight: 35,
        q: "Người tử vong sớm được phát hiện ở đâu, CD4 ban đầu bao nhiêu? Đã được kết nối ARV kịp thời chưa? Nguyên nhân tử vong?",
        src: "Sổ A6, giấy báo tử; hồ sơ bệnh viện/OPC",
      },
      CHUA_ARV: {
        group: "Điều trị",
        weight: 40,
        q: "Ca chưa kết nối đang ở đâu (chưa đến OPC, điều trị nơi khác, mất liên lạc)? Dữ liệu điều trị đã đồng bộ với HIV INFO chưa?",
        src: "Danh sách chuyển gửi; dữ liệu OPC; trạng thái kết nối DLĐT",
      },
      MAT_DAU_DT: {
        group: "Điều trị",
        weight: 30,
        q: 'Người đã từng điều trị nhưng hiện không "Đang điều trị": bỏ trị, chuyển đi hay chưa cập nhật?',
        src: "Dữ liệu OPC; danh sách bỏ trị/chuyển đi",
      },
      TLVR_QUA_HAN: {
        group: "Điều trị",
        weight: 30,
        q: "Người đang điều trị chưa có tải lượng virus trong 12 tháng: chưa được làm hay chưa cập nhật?",
        src: "Phòng xét nghiệm TLVR; hồ sơ OPC",
      },
      TRE_NHAP: {
        group: "Chất lượng",
        weight: 25,
        q: "Độ trễ nhập liệu có làm số các tháng gần nhất thấp giả tạo không? Cơ sở nào nhập trễ?",
        src: "Ngày nhập liệu theo cơ sở khẳng định",
      },
      THIEU_TT: {
        group: "Chất lượng",
        weight: 20,
        q: "Thông tin thiếu tập trung ở xã/cơ sở nào? Có thể bổ sung từ nguồn nào?",
        src: "Trạm y tế xã; OPC; hồ sơ gốc",
      },
      LOI_LOGIC: {
        group: "Chất lượng",
        weight: 20,
        q: "Lỗi do nhập liệu hay do dữ liệu nguồn? Ưu tiên xác minh loại lỗi nào trước?",
        src: "Danh sách hồ sơ có cờ trong HIV INFO; hồ sơ gốc",
      },
      TRUNG: {
        group: "Chất lượng",
        weight: 15,
        q: "Các hồ sơ nghi trùng có phải cùng một người? Hồ sơ nào là ca chính?",
        src: "CCCD, mã MPI, cơ sở khẳng định",
      },
    },
    $t = (t, e) => (e ? (100 * t) / e : 0);
  function Mt(t, e, n, i, s) {
    const a = _n[t];
    return {
      code: t,
      level: e,
      group: a.group,
      weight: a.weight,
      problem: n,
      subset: i || [],
      check: s || "",
      q: a.q,
      src: a.src,
    };
  }
  function jn(t, e) {
    return xi(bi(t, (n) => e(n) || "Không rõ"))[0] || ["Không rõ", 0];
  }
  function Vn(t) {
    if (!t.length) return "Không có hồ sơ liên quan.";
    const [e, n] = jn(t, (o) => xt(o.risk)),
      [i, s] = jn(t, (o) => o.age),
      [a, r] = jn(t, (o) => o.sex);
    return `Trong ${w(t.length)} hồ sơ liên quan: đối tượng nhiều nhất ${e} (${w(n)}, ${$t(n, t.length).toFixed(0)}%); nhóm tuổi nhiều nhất ${i} (${$t(s, t.length).toFixed(0)}%); giới nhiều nhất ${a} (${$t(r, t.length).toFixed(0)}%).`;
  }
  function Gt(t) {
    if (!t.length) return "Không có hồ sơ để kiểm tra.";
    let e = 0,
      n = 0,
      i = 0,
      s = 0,
      a = 0;
    for (const r of t) {
      An(r) && e++;
      const o = E("transferSurveillanceDate") ? bt(N(r, "transferSurveillanceDate")) : null,
        l = r.dxDate;
      (o && l && o >= l && (i++, (o - l) / 864e5 > 30 && n++),
        l &&
          l.getFullYear() >= 2017 &&
          /lao|nghi ngờ.*aids|triệu chứng.*aids/i.test(J(N(r, "risk"))) &&
          (a++, /có|duong|dương|positive/i.test(J(N(r, "recentDone"))) && s++));
    }
    return `Kiểm tra trước khi kết luận: ${a ? `${s}/${a} hồ sơ nhóm Lao/nghi AIDS có ghi nhận XNNM` : "không có mẫu số XNNM phù hợp để diễn giải"}; cờ trùng/xung đột CCCD trong nhóm: ${e}; ${i ? `${R($t(n, i))}% (${n}/${i}) có độ trễ chuyển GSCB >30 ngày` : "không đủ cặp ngày để tính độ trễ"}. Các yếu tố nguồn phát hiện/ngoại tỉnh chỉ kết luận khi có trường dữ liệu phù hợp.`;
  }
  function getTierThreshold(code) {
    return activeTier?.config?.thresholds?.[code] || null;
  }
  function sa() {
    const t = [],
      e = At(),
      i = dn().filter((row) => aliveAtReportCutoff(row, reportLifeCutoff())),
      s = jt().slice(-2);
    const comparable = s.length === 2 && !(A.comparison === "full" && s[1] === partialCutoffYear());
    if (comparable) {
      const matches = periodMatcher(A, z, true);
      const n = e.filter(({ year, month, dxDate }) => matches(year, month, dxDate));
      const c = s[s.length - 1],
        h = s[s.length - 2],
        d = n.filter((g) => g.year === c),
        u = nt(n, (g) => g.year === h),
        rule = getTierThreshold("XU_HUONG_TONG");
      let lvl = null;
      const diff = d.length - u,
        absDiff = Math.abs(diff),
        g = u ? (100 * diff) / u : 0;
      if (rule?.mode === "small_sample_hybrid") {
        const minD = rule.minDenomForPct ?? 10;
        if (u < minD) {
          if (absDiff >= (rule.smallSample?.red?.minAbsDiff ?? 5) && d.length >= (rule.smallSample?.red?.minCurr ?? 8)) lvl = "red";
          else if (absDiff >= (rule.smallSample?.yellow?.minAbsDiff ?? 3) && d.length >= (rule.smallSample?.yellow?.minCurr ?? 5)) lvl = "yellow";
        } else {
          if (Math.abs(g) >= (rule.red?.absPct ?? 50) && absDiff >= (rule.red?.minAbsDiff ?? 5)) lvl = "red";
          else if (Math.abs(g) >= (rule.yellow?.absPct ?? 25) && absDiff >= (rule.yellow?.minAbsDiff ?? 3)) lvl = "yellow";
        }
      } else {
        const minPrev = rule?.minPrev ?? 1;
        const yPct = rule?.yellow?.absPct ?? 10;
        const rPct = rule?.red?.absPct ?? 20;
        if (u >= minPrev && Math.abs(g) >= yPct) {
          lvl = Math.abs(g) >= rPct ? "red" : "yellow";
        }
      }
      if (lvl) {
        t.push(
          Mt(
            "XU_HUONG_TONG",
            lvl,
            `Ca HIV mới phát hiện trong kỳ ${Ie(c)} ${diff >= 0 ? "TĂNG" : "GIẢM"} ${u ? Math.abs(g).toFixed(0) + "%" : absDiff + " ca"} so với ${Ie(h)} (${w(d.length)} so với ${w(u)} ca). ${comparisonLabel()}. Các tháng gần nhất cần được xem là số liệu có thể chưa hoàn tất.`,
            d,
            Gt(d),
          ),
        );
      }
    }
    const a = reportLifeCutoff();
    lastPhcrResult = HEADAlerts.evaluatePhcrAll(e, getPhcrOptions(z || a));
    if (lastPhcrResult && lastPhcrResult.alerted.length) {
      const multiProv = new Set(e.map((f) => f.province).filter((p) => p && p !== X)).size > 1;
      for (const item of lastPhcrResult.alerted) {
        t.push(
          Mt(
            "PHCR_XA",
            item.level,
            HEADAlerts.formatPhcrMessage(item, { multiProvince: multiProv }),
            item.subset,
            Gt(item.subset),
          ),
        );
      }
    }
    if (a) {
      const b = new Date(a);
      b.setFullYear(b.getFullYear() - 2);
      const dx24 = e.filter((f) => f.dxDate && f.dxDate >= b && f.dxDate <= a),
        T = dx24.filter((f) => validDeathEvent(f) && f.deathDate <= a && f.deathDate - f.dxDate <= 365 * 864e5),
        tvRule = getTierThreshold("TV_SOM");
      let tvLvl = null;
      if (tvRule?.mode === "percent") {
        const minDenom = tvRule.minDenom ?? 50;
        const pctVal = $t(T.length, dx24.length);
        if (dx24.length >= minDenom) {
          if (pctVal >= (tvRule.red?.pct ?? 10)) tvLvl = "red";
          else if (pctVal >= (tvRule.yellow?.pct ?? 5)) tvLvl = "yellow";
        }
      } else {
        const yMin = tvRule?.yellow?.minCount ?? 10;
        const rMin = tvRule?.red?.minCount ?? 50;
        if (T.length >= yMin) tvLvl = T.length >= rMin ? "red" : "yellow";
      }
      if (
        (tvLvl &&
          t.push(
            Mt(
              "TV_SOM",
              tvLvl,
              tvRule?.mode === "percent"
                ? `${R($t(T.length, dx24.length))}% (${w(T.length)}/${w(dx24.length)}) người chẩn đoán trong 24 tháng gần nhất đã tử vong trong vòng 12 tháng sau chẩn đoán.`
                : `${w(T.length)} người được chẩn đoán trong 24 tháng gần nhất đã tử vong trong vòng 12 tháng sau chẩn đoán.`,
              T,
              Gt(T),
            ),
          ),
        E("arv"))
      ) {
        const f = new Date(a);
        f.setFullYear(f.getFullYear() - 1);
        const m = e.filter((k) => k.dxDate && k.dxDate >= f && k.dxDate <= a),
          x = m.filter((k) => !k.arvDate || k.arvDate > a || k.arvDate < k.dxDate || k.arvDate - k.dxDate > 30 * 864e5),
          arvRule = getTierThreshold("CHUA_ARV"),
          k = $t(x.length, m.length);
        let arvLvl = null;
        if (arvRule?.mode === "small_sample_hybrid") {
          const minD = arvRule.minDenomForPct ?? 10;
          if (m.length < minD) {
            if (x.length >= (arvRule.smallSample?.red?.minCount ?? 4)) arvLvl = "red";
            else if (x.length >= (arvRule.smallSample?.yellow?.minCount ?? 2)) arvLvl = "yellow";
          } else {
            if (k >= (arvRule.red?.pct ?? 50) && x.length >= (arvRule.red?.minCount ?? 4)) arvLvl = "red";
            else if (k >= (arvRule.yellow?.pct ?? 20) && x.length >= (arvRule.yellow?.minCount ?? 2)) arvLvl = "yellow";
          }
        } else {
          const minDenom = arvRule?.minDenom ?? 20;
          const yPct = arvRule?.yellow?.pct ?? 20;
          const rPct = arvRule?.red?.pct ?? 50;
          if (m.length >= minDenom && k >= yPct) arvLvl = k >= rPct ? "red" : "yellow";
        }
        if (arvLvl) {
          t.push(
            Mt(
              "CHUA_ARV",
              arvLvl,
              `${k.toFixed(0)}% ca mới chẩn đoán 12 tháng gần nhất chưa có bằng chứng điều trị ARV trong vòng 30 ngày (${x.length}/${m.length} ca; trong đó ${nt(x, (D) => !D.arvDate)} ca chưa có ngày điều trị ARV).`,
              x,
              Gt(x),
            ),
          );
        }
      }
    }
    const htctRule = getTierThreshold("XA_HTCT"),
      htctByProv = htctRule?.unit === "province",
      r = new Map();
    for (const c of i) {
      const h = htctByProv ? c.province : c.communeKey;
      let d = r.get(h);
      (d || r.set(h, (d = { n: 0, b: 0, rows: [], name: htctByProv ? c.province : c.commune })),
        d.n++,
        /không (có )?thực tế|mất dấu|chưa xác định|không xác định/i.test(J(N(c, "resCurrent"))) &&
          (d.b++, d.rows.push(c)));
    }
    for (const c of r.values()) {
      const h = $t(c.b, c.n);
      let htctLvl = null;
      if (htctRule?.mode === "small_sample_hybrid") {
        const minD = htctRule.minDenomForPct ?? 10;
        if (c.n < minD) {
          if (c.b >= (htctRule.smallSample?.red?.minCount ?? 5)) htctLvl = "red";
          else if (c.b >= (htctRule.smallSample?.yellow?.minCount ?? 3)) htctLvl = "yellow";
        } else {
          if (h >= (htctRule.red?.pct ?? 50)) htctLvl = "red";
          else if (h >= (htctRule.yellow?.pct ?? 25)) htctLvl = "yellow";
        }
      } else {
        const minDenom = htctRule?.minDenom ?? 20;
        const yPct = htctRule?.yellow?.pct ?? 30;
        const rPct = htctRule?.red?.pct ?? 60;
        if (c.n >= minDenom && h >= yPct) htctLvl = h >= rPct ? "red" : "yellow";
      }
      htctLvl &&
        t.push(
          Mt(
            "XA_HTCT",
            htctLvl,
            `${c.name}: ${h.toFixed(0)}% người còn sống có hiện trạng cư trú cần rà soát (${c.b}/${c.n}: không có thực tế, mất dấu, chưa xác định).`,
            c.rows,
            Vn(c.rows),
          ),
        );
    }
    const o = i.filter((c) => c.anyLogic),
      logicRule = getTierThreshold("LOI_LOGIC"),
      logicPct = $t(o.length, i.length);
    let logicLvl = null;
    if (logicRule?.mode === "small_sample_hybrid") {
      const minD = logicRule.minDenomForPct ?? 10;
      if (i.length < minD) {
        if (o.length >= (logicRule.smallSample?.red?.minCount ?? 3)) logicLvl = "red";
        else if (o.length >= (logicRule.smallSample?.yellow?.minCount ?? 1)) logicLvl = "yellow";
      } else {
        if (logicPct >= (logicRule.red?.pct ?? 10) && o.length >= (logicRule.red?.minCount ?? 3)) logicLvl = "red";
        else if (o.length >= (logicRule.yellow?.minCount ?? 1)) logicLvl = "yellow";
      }
    } else if (logicRule?.mode === "percent") {
      const minDenom = logicRule.minDenom ?? 100;
      if (i.length >= minDenom) {
        if (logicPct >= (logicRule.red?.pct ?? 8)) logicLvl = "red";
        else if (logicPct >= (logicRule.yellow?.pct ?? 2)) logicLvl = "yellow";
      }
    } else if (o.length >= (logicRule?.yellow?.minCount ?? 1)) {
      logicLvl = logicPct >= (logicRule?.red?.pct ?? 10) ? "red" : "yellow";
    }
    if (logicLvl) {
      t.push(
        Mt(
          "LOI_LOGIC",
          logicLvl,
          `${w(o.length)} hồ sơ dữ liệu thô còn sống có ít nhất 1 cờ logic cần xác minh (${R(logicPct)}%). Cờ là tín hiệu rà soát, không mặc nhiên là sai.`,
          o,
          Vn(o) + " " + Gt(o),
        ),
      );
    }
    const qBundle = mn().Q,
      l = qBundle.dup.reduce((c, h) => c + h, 0),
      dupRule = getTierThreshold("TRUNG");
    let dupLvl = null;
    if (dupRule?.mode === "percent") {
      const rawDenom = qBundle.n || 0;
      const dupPct = $t(l, rawDenom);
      if (rawDenom >= (dupRule.minDenom ?? 100)) {
        if (dupPct >= (dupRule.red?.pct ?? 5)) dupLvl = "red";
        else if (dupPct >= (dupRule.yellow?.pct ?? 1)) dupLvl = "yellow";
      }
    } else if (l >= (dupRule?.yellow?.minCount ?? 1)) {
      dupLvl = l >= (dupRule?.red?.minCount ?? 100) ? "red" : "yellow";
    }
    return (
      dupLvl &&
        t.push(
          Mt(
            "TRUNG",
            dupLvl,
            dupRule?.mode === "percent"
              ? `${w(l)} bản ghi (${R($t(l, qBundle.n || 0))}%) đã được gộp/loại qua gộp trùng 3 bước CCCD → CMND → Ngày XNKĐ.`
              : `${w(l)} bản ghi đã được gộp/loại qua gộp trùng 3 bước CCCD → CMND → Ngày XNKĐ.`,
            [],
            "Kiểm tra hồ sơ nghi trùng bằng CCCD, mã MPI và cơ sở khẳng định; hồ sơ master ưu tiên Ngày XNKĐ cũ nhất.",
          ),
        ),
      t.sort(
        (c, h) =>
          (c.level === "red" ? 0 : 1) - (h.level === "red" ? 0 : 1) ||
          h.weight - c.weight ||
          c.group.localeCompare(h.group),
      )
    );
  }
  const oa = [
    [
      "XU_HUONG_TONG",
      "Ca mới năm cuối kỳ so với năm trước (cùng khoảng tháng)",
      "Thay đổi ≥10%",
      "Thay đổi ≥20%",
    ],
    [
      "PHCR_XA",
      "Tổng ca mới 12 tháng [T−11…T] (X) so với 3 chu kỳ 12 tháng nền (A, B, C) theo xã/phường (dự thảo HD PHCR 01/12/2026 – chưa ban hành)",
      "Ca tháng T ≥ ngưỡng tháng của tỉnh (minMonthly, nếu nhập)",
      "X > μ + 2σ và X > μ + k (mặc định k = 2; đủ 48 tháng nền)",
    ],
    [
      "CHUA_ARV",
      "Ca mới 12 tháng gần nhất chưa có ngày ARV hoặc ARV >30 ngày sau XNKĐ (cần ≥20 ca mới và cột ngày ARV)",
      "≥20%",
      "≥50%",
    ],
    [
      "TV_SOM",
      "Chẩn đoán trong 24 tháng gần nhất và tử vong trong 12 tháng sau chẩn đoán",
      "≥10 người",
      "≥50 người",
    ],
    [
      "XA_HTCT",
      "Người còn sống có HTCT không thực tế/mất dấu/chưa xác định (xã ≥20 người còn sống)",
      "≥30%",
      "≥60%",
    ],
    ["LOI_LOGIC", "Hồ sơ dữ liệu thô còn sống có ≥1 cờ logic", "Có hồ sơ", "≥10%"],
    ["TRUNG", "Bản ghi đã gộp qua gộp trùng 3 bước", "≥1 bản ghi", "≥100 bản ghi"],
  ];
  function ra() {
    renderPhcrParamPanels();
    const t = sa(),
      e = t.filter((r) => r.level === "red").length,
      thMap = activeTier?.config?.thresholds || null,
      tierMeta = getTierMeta(),
      phcrInfo = lastPhcrResult,
      phcrSdText = phcrInfo ? phcrInfo.sdLabel : phcrState.sdMode === "population" ? "SD tổng thể (n)" : "SD mẫu (n−1)",
      n = `<details class="weights"><summary>Cách tính trọng số và ngưỡng cảnh báo (${M(tierMeta.shortLabel)})</summary><p style="margin:6px 0">Mỗi loại cảnh báo có một <b>trọng số cố định</b> theo mức quan trọng đối với giám sát (60 = xu hướng chung, 55 = cụm nhiễm mới, 50 = cảnh báo dịch xã/phường PHCR, 40 = chưa kết nối ARV/thay đổi cơ cấu, 35 = phát hiện muộn/tử vong sớm, 30 = điều trị, 25 = trễ nhập liệu, 20 = thiếu thông tin/HTCT/lỗi logic, 15 = trùng). Danh sách được sắp theo: mức Đỏ trước Vàng → trọng số cao trước → nhóm. Mức Đỏ/Vàng xác định theo ngưỡng của từng loại (${M(tierMeta.label)}); PHCR_XA đang áp dụng <b>${M(phcrSdText)}</b>, tháng T = <b>${M(phcrInfo?.evalMonthVi || "–")}</b>, điều kiện vượt TB <b>X &gt; μ + ${M(String(phcrState.minExcess))}</b> (theo dự thảo HD PHCR 01/12/2026 – chưa ban hành):</p><div class="tw"><table class="tbl"><thead><tr><th>Loại cảnh báo</th><th>Trọng số</th><th>Cách tính</th><th>Vàng</th><th>Đỏ</th></tr></thead><tbody>${oa
        .map(([r, o, l, c]) => {
          const rule = thMap?.[r];
          let yText = rule?.summaryYellow || l;
          let rText = rule?.summaryRed || c;
          let desc = o;
          if (r === "PHCR_XA") {
            desc = `${o}; đang dùng ${phcrSdText}, tháng T = ${phcrInfo?.evalMonthVi || "–"}`;
            rText = `X > μ + 2×${phcrSdText} và X > μ + ${phcrState.minExcess} (đủ 48 tháng nền)`;
          }
          return `<tr><td>${M(zzNm[r] || r)}</td><td>${_n[r].weight}</td><td>${M(desc)}</td><td>${M(yText)}</td><td>${M(rText)}</td></tr>`;
        })
        .join("")}</tbody></table></div></details>`;
    const baselineWarnHtml =
      phcrInfo && !phcrInfo.hasSufficientBaseline && phcrInfo.insufficientBaselineMessage
        ? `<div class="phcrWarnBox">⚠ ${M(phcrInfo.insufficientBaselineMessage)}. Không áp dụng tiêu chí chính (μ + 2σ); tiêu chí bổ sung theo tháng T vẫn áp dụng nếu tỉnh có nhập ngưỡng.</div>`
        : "";
    const provSummaryHtml =
      (activeTier?.id === "VIEN" || activeTier?.id === "TW") && phcrInfo
        ? renderPhcrProvinceSummaryHtml(phcrInfo)
        : "";
    let i = `<div class="pSummary">${[
      ["Vấn đề đang hiển thị", t.length, ""],
      ["Mức Đỏ", e, "lvRed"],
      ["Mức Vàng", t.length - e, "lvYellow"],
      ["Số cảnh báo" + zzTip(zzTipCntF()), Object.keys(_n).length, ""],
    ]
      .map(([r, o, l]) => `<div class="kpi ${l}"><div class="k">${r}</div><div class="kv">${o}</div></div>`)
      .join("")}</div>
  <div class="card pLegend"><div><b>Đỏ</b>: ưu tiên rà soát trước theo ngưỡng. <b>Vàng</b>: tín hiệu cần theo dõi/xác minh. Tín hiệu không đồng nghĩa nguyên nhân đã được xác định. Các vấn đề cần thông tin HTS, OPC sẽ không xác định được do HIV INFO không đủ trường.${n}</div>${t.length ? '<span class="pBtns"><button class="btn ghost sm" type="button" data-all="0">Thu gọn tất cả</button> <button class="btn ghost sm" type="button" data-all="1">Mở rộng tất cả</button></span>' : ""}</div>${baselineWarnHtml}${provSummaryHtml}`;
    (t.length ||
      (i +=
        '<div class="card empty">Không có vấn đề nào vượt ngưỡng cảnh báo trong dữ liệu/bộ lọc đang chọn.</div>'),
      t.forEach((r, o) => {
        i += `<article class="card issue ${r.level}"><div class="issueHead"><div class="rank">${o + 1}</div><div><div class="issueMeta">${M(r.group)}</div><div class="issueHeadline">${M(r.problem)}</div></div><div class="badges"><span class="lvl ${r.level}">${r.level === "red" ? "Đỏ" : "Vàng"}</span><span class="wt">Trọng số ${r.weight}</span><button class="btn ghost sm issueToggle" type="button" aria-expanded="true" title="Thu gọn chi tiết">▲ Thu gọn</button></div></div>
    <div class="issueGrid"><div class="issueBox"><div class="iLabel">Tập trung ở đâu — khoanh vùng tự động</div><div class="iText">${M(Vn(r.subset))}</div></div><div class="issueBox"><div class="iLabel">Kiểm tra trước khi kết luận — có phải do dữ liệu?</div><div class="iText">${M(r.check)}</div></div><div class="issueBox"><div class="iLabel">Câu hỏi cần tìm hiểu</div><div class="iText">${M(r.q)}</div></div><div class="issueBox"><div class="iLabel">Đối chiếu với</div><div class="iText">${M(r.src)}</div></div></div></article>`;
      }));
    const s = C("problemContent");
    s.innerHTML = i;
    const a = (r, o) => {
      r.classList.toggle("closed", !o);
      const l = r.querySelector(".issueToggle");
      ((l.textContent = o ? "▲ Thu gọn" : "▼ Mở rộng"),
        (l.title = o ? "Thu gọn chi tiết" : "Mở rộng chi tiết"),
        l.setAttribute("aria-expanded", o));
    };
    s.onclick = (r) => {
      const o = r.target.closest("button");
      if (o)
        if (o.classList.contains("issueToggle")) {
          const l = o.closest(".issue");
          a(l, l.classList.contains("closed"));
        } else o.dataset.all && s.querySelectorAll(".issue").forEach((l) => a(l, o.dataset.all === "1"));
    };
  }
  let Ht = null;
  function ca() {
    const { A: t, Q: e, bench } = mn(),
      n = En(bench, t);
    ((Ht = { epi: ci(t, n), q: pi(e, pn(), Rn(dt)) }),
      (C("reportTables").innerHTML =
        `<div class="band">I. TÌNH HÌNH DỊCH</div>${Ht.epi.map(he).join("")}<div class="band">II. CHẤT LƯỢNG DỮ LIỆU</div>${Ht.q.map(he).join("")}`));
  }
  function summarizeSuspectDuplicates(rawScope) {
    const dupSrcs = new Set();
    let dupMergedCount = 0;
    let dupConflictCount = 0;
    let dupHtnsgCount = 0;
    const dupHtnsgGroupIds = new Set();
    let dupFlagCount = 0;
    for (const r of rawScope || []) {
      if (nn.has(r._src)) {
        dupSrcs.add(r._src);
        dupMergedCount++;
      }
      if (Mn.has(r._src)) {
        dupSrcs.add(r._src);
        dupConflictCount++;
      }
      const suspH = zzSuspectHtnsg.bySrc.get(r._src);
      if (suspH) {
        dupSrcs.add(r._src);
        dupHtnsgCount++;
        dupHtnsgGroupIds.add(suspH.groupId);
      }
      if (E("suspectedDuplicate") && /có|nghi|yes|1|true/i.test(J(N(r, "suspectedDuplicate")))) {
        dupSrcs.add(r._src);
        dupFlagCount++;
      }
    }
    const dupNotes = [];
    if (dupMergedCount) dupNotes.push(`gộp 3 bước: ${w(dupMergedCount)}`);
    if (dupConflictCount) dupNotes.push(`xung đột CCCD: ${w(dupConflictCount)}`);
    if (dupHtnsgCount) dupNotes.push(`HT+NS+Giới: ${w(dupHtnsgCount)}`);
    if (dupFlagCount) dupNotes.push(`cờ HIV INFO: ${w(dupFlagCount)}`);
    return {
      total: dupSrcs.size,
      detail: dupNotes.length ? dupNotes.join("; ") : "Không có bản ghi nghi trùng",
      merged: dupMergedCount,
      conflict: dupConflictCount,
      htnsg: dupHtnsgCount,
      htnsgGroups: dupHtnsgGroupIds.size,
      hivFlag: dupFlagCount,
    };
  }
  function collectXaReportPayload() {
    if (!j.length) throw Error("Nạp và phân tích HIV INFO trước.");
    const { A: agg, Q: qAgg } = mn();
    const kpi = kn(agg);
    const dedup = At();
    const rawScope = dn();
    const end12 = reportLifeCutoff();
    const rawAlive = rawScope.filter((row) => aliveAtReportCutoff(row, end12));

    const communeName =
      activeTier?.area?.communeName ||
      dedup.find((r) => r.commune && r.commune !== X)?.commune ||
      "Không xác định";
    const provinceName =
      activeTier?.area?.provinceName ||
      dedup.find((r) => r.province && r.province !== X)?.province ||
      "Không xác định";

    let maxDx = null;
    for (const r of dedup) r.dxDate && (!maxDx || r.dxDate > maxDx) && (maxDx = r.dxDate);
    const start12 = priorYearDate(end12, 1);
    const end12End = new Date(end12.getFullYear(), end12.getMonth(), end12.getDate(), 23, 59, 59, 999);
    const new12 = dedup.filter((r) => yt(r.dxDate) && r.dxDate >= start12 && r.dxDate <= end12End).length;

    const endYear = end12.getFullYear();
    const isCutoffPartial = end12.getMonth() < 11 || end12.getDate() < 31;
    const yearly5 = [];
    for (let y = endYear - 4; y <= endYear; y++) {
      let male = 0,
        female = 0,
        unknown = 0,
        total = 0;
      for (const r of dedup) {
        if (Number(r.year) !== y) continue;
        if (yt(r.dxDate) && r.dxDate > end12End) continue;
        total++;
        if (/nam|male/i.test(r.sex)) male++;
        else if (/nữ|female/i.test(r.sex)) female++;
        else unknown++;
      }
      const isPartial = y === endYear && isCutoffPartial;
      yearly5.push({
        year: y,
        label: isPartial ? `${y}*` : String(y),
        male,
        female,
        unknown,
        total,
        isPartial,
      });
    }
    const yearly5Note = isCutoffPartial
      ? `*Năm ${endYear} tính đến ngày chốt số liệu ${sn(end12)}.`
      : `Tính theo năm chẩn đoán đến ngày chốt số liệu ${sn(end12)}.`;

    const phcrOpts = getPhcrOptions(z || maxDx);
    const phcrAll = HEADAlerts.evaluatePhcrAll(dedup, phcrOpts);
    lastPhcrResult = phcrAll;
    const phcrItem =
      phcrAll?.communes?.find((c) => c.commune === communeName) ||
      phcrAll?.communes?.[0] ||
      HEADAlerts.evaluatePhcrCommune(dedup, { ...phcrOpts, provinceName });
    const phcr = phcrItem
      ? {
          available: Boolean(phcrItem.windows),
          alert: Boolean(phcrItem.alert),
          level: phcrItem.level || null,
          evalMonthVi: phcrItem.evalMonthVi || phcrAll?.evalMonthVi || "—",
          A: Number(phcrItem.A || 0),
          B: Number(phcrItem.B || 0),
          C: Number(phcrItem.C || 0),
          X: Number(phcrItem.X || 0),
          mu: Number(phcrItem.mu ?? phcrItem.mean ?? 0),
          sd: Number(phcrItem.sd ?? phcrItem.sigma ?? 0),
          sdLabel: phcrItem.sdLabel || phcrAll?.sdLabel || "SD mẫu (n−1)",
          threshold: Number(phcrItem.threshold || 0),
          excessOverMean: Number(phcrItem.excessOverMean ?? phcrItem.minExcess ?? 2),
          meanPlusK: Number(phcrItem.meanPlusK || 0),
          monthT: Number(phcrItem.monthT || 0),
          minMonthly: phcrItem.minMonthly ?? null,
          hasSufficientBaseline: Boolean(phcrItem.hasSufficientBaseline),
          insufficientBaselineMessage: String(phcrItem.insufficientBaselineMessage || ""),
          criteriaStatus: String(phcrItem.criteriaStatus || "Không"),
        }
      : { available: false };

    const htctCount = rawAlive.filter(
      (r) => De(r) || /mất dấu|mat dau|không xác định|khong xac dinh/i.test(J(N(r, "resCurrent"))),
    ).length;
    const missingIdCount = qAgg.miss?.[0] || 0;
    const logicErrorCount = qAgg.lgAny || 0;

    const dupSum = summarizeSuspectDuplicates(rawScope);

    const hmedLoaded = Boolean(window.HEADData?.hmed);
    const hmedLinked = Boolean(linkedSnapshot && hmedLoaded && window.HEADData?.link && window.HEADData?.combined);
    const hivOnlyNoArtCount = hmedLinked
      ? dedup.filter((r) => aliveAtReportCutoff(r, end12) && linkedRows.get(r._src)?.group === hmedGroups[1]).length
      : null;

    return {
      communeName,
      provinceName,
      periodLabel: gn(),
      cutoffDate: reportDate(end12),
      cutoffIso: me(end12),
      exportDateObj: new Date(),
      hivSourceName: ve,
      hmedLoaded,
      hmedLinked,
      secondaryRemovedInScope: secInScope().length,
      kpis: {
        total: kpi.total,
        alive: kpi.alive,
        dead: kpi.dead,
        unknown: kpi.unknown,
        missingDx: kpi.missingDx,
        artUnknown: kpi.artUnknown,
        missingArvStart: kpi.missingArvStart,
        connected: kpi.connected,
        new12,
        new12Range: `${sn(start12)} – ${sn(end12)}`,
        artN: kpi.artN,
        artPct: kpi.artPct,
      },
      yearly5,
      yearly5Note,
      phcr,
      review: {
        htctCount,
        missingIdCount,
        logicErrorCount,
        dupCount: dupSum.total,
        dupDetail: dupSum.detail,
        rawAliveDenom: rawAlive.length,
        hmedLinked,
        hivOnlyNoArtCount,
      },
    };
  }
  async function exportXaWordReport() {
    try {
      if (!window.HEADReportXa) throw Error("Chưa tải module báo cáo tuyến xã.");
      st("Đang tạo báo cáo Word tuyến xã…");
      const res = await window.HEADReportXa.exportWord(collectXaReportPayload());
      if (!res.saved) {
        st("Đã hủy lưu báo cáo Word tuyến xã.");
      } else {
        st(`<span class="good">Đã lưu: ${M(res.filename)}</span>`);
      }
    } catch (t) {
      (console.error(t), st(`<span class="bad">Không thể xuất Word tuyến xã: ${M(t.message || t)}</span>`));
    }
  }
  const tierReportHeaderOverrides = Object.create(null);
  let tierReportPendingFormat = "docx";

  function resolveTierReportScopeInfo() {
    const tierId = activeTier?.id === "VIEN" ? "VIEN" : activeTier?.id === "TW" ? "TW" : "TINH";
    const dedup = At();
    const provinceName =
      activeTier?.area?.provinceName ||
      dedup.find((r) => r.province && r.province !== X)?.province ||
      "Không xác định";
    const inst =
      tierId === "VIEN"
        ? getSelectedInstitute(activeTier)
        : tierId === "TINH"
          ? getProvinceInstitute(activeTier)
          : null;
    return {
      tierId,
      provinceName,
      provinceCode: activeTier?.area?.provinceCode || "",
      institute: inst
        ? {
            id: inst.id,
            name: inst.name,
            shortName: inst.shortName || inst.name,
            regionLabel: inst.regionLabel || "",
            provinceCount: Array.isArray(inst.provinces) ? inst.provinces.length : 0,
          }
        : null,
    };
  }

  function resolveCascade959595ForReport(tierId, dedup, milestoneIso, scopeProvinces) {
    const live = window.HEADData?.cascade959595;
    if (live && live.available) {
      return { ...live };
    }
    const tt05Api = window.HEADTT05;
    const linkEngine = window.HEADLink;
    if (!tt05Api?.getTreatmentTotals || !linkEngine?.cascade959595) {
      return { available: false };
    }
    const unsupportedActive = ["communeKey", "sex", "age"].some((k) => selectedFilter(k));
    if (unsupportedActive) return { available: false };
    const periods = tt05Api.getAvailablePeriods?.() || tt05Api.engine?.getPeriods?.() || [];
    if (!periods.length) return { available: false };
    const qEndIso = (p) => {
      const m = /^(\d{4})Q([1-4])$/.exec(String(p || ""));
      if (!m) return "";
      const y = Number(m[1]);
      const month = Number(m[2]) * 3;
      const day = new Date(y, month, 0).getDate();
      return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    };
    const eligible = milestoneIso ? periods.filter((p) => qEndIso(p) && qEndIso(p) <= milestoneIso) : periods;
    const chosenPeriod = (eligible.length ? eligible[eligible.length - 1] : periods[periods.length - 1]) || "";
    if (!chosenPeriod) return { available: false };
    const totals = tt05Api.getTreatmentTotals({ provinces: scopeProvinces, period: chosenPeriod });
    if (!totals?.hasData) return { available: false };
    const endDate = qEndIso(chosenPeriod);
    const val = linkEngine.cascade959595({
      cutoffDate: milestoneIso,
      hivRecords: dedup.map((r) => r._raw),
      treatmentSource: {
        kind: "tt05",
        endDate,
        treated: totals.treated,
        viralTested: totals.viralTested,
        suppressed: totals.suppressed,
        period: totals.period || chosenPeriod,
        periodLabel: totals.periodLabel || chosenPeriod,
        provinces: totals.provinces || [],
        missingProvinces: totals.missingProvinces || [],
        units: totals.units || [],
      },
    });
    const fmtPct = (ratio) => (ratio == null ? "—" : (100 * ratio).toFixed(1).replace(".", ",") + "%");
    const periodLabel = fmtQuarterVi(totals.periodLabel || chosenPeriod, chosenPeriod);
    return {
      available: true,
      sourceKind: "tt05",
      sourceLabel: "Số báo cáo TT05 (Bảng 4)",
      sourceSummary: `Số báo cáo TT05 (Bảng 4) · Kỳ ${periodLabel} · Tỉnh: ${(totals.provinces || []).join(", ")}`,
      cutoffDate: reportDate(reportLifeCutoff()),
      periodLabel,
      estimate: val.estimate ?? null,
      aliveHivInfo: val.aliveHivInfo ?? null,
      treated: val.treated ?? null,
      viralTested: val.viralTested ?? null,
      suppressed: val.suppressed ?? null,
      first95: fmtPct(val.first95),
      second95: fmtPct(val.second95),
      coverage: fmtPct(val.coverage),
      third95: fmtPct(val.third95),
      notes: [
        "Số liệu điều trị lấy từ báo cáo tổng hợp TT05 (Bảng 4) của các cơ sở trong tỉnh; số còn sống lấy theo HIV INFO.",
      ],
    };
  }

  function collectTierReportPayload(headerOverride) {
    if (!j.length) throw Error("Nạp và phân tích HIV INFO trước.");
    const scopeInfo = resolveTierReportScopeInfo();
    const { tierId, provinceName, provinceCode, institute } = scopeInfo;
    const { A: agg, Q: qAgg, bench, actx } = mn();
    const ctx = En(bench, agg);
    const kpi = kn(agg);
    const dedup = At();
    const end12 = reportLifeCutoff();
    const start12 = priorYearDate(end12, 1);
    const end12End = new Date(end12.getFullYear(), end12.getMonth(), end12.getDate(), 23, 59, 59, 999);
    const new12 = dedup.filter((r) => yt(r.dxDate) && r.dxDate >= start12 && r.dxDate <= end12End).length;

    const popVal = ctx.pop && ctx.pop.val > 0 ? ctx.pop.val : null;
    const ratePer100k = popVal ? R((1e5 * kpi.alive) / popVal) : "—";
    const popSource = ctx.pop?.ov
      ? "dân số nhập tay"
      : ctx.pop?.miss?.length
        ? "dân số TB 2025 (thiếu một số tỉnh)"
        : "dân số TB 2025 (Cục Thống kê)";

    const hmedLoaded = Boolean(window.HEADData?.hmed);
    const hmedLinked = Boolean(linkedSnapshot && hmedLoaded && window.HEADData?.link && window.HEADData?.combined);
    const tt05Periods = window.HEADTT05?.getAvailablePeriods?.() || window.HEADTT05?.engine?.getPeriods?.() || [];
    const tt05Loaded = tt05Periods.length > 0;

    // Report tables from ci() & pi() (reuse existing calculations)
    const years5 = ctx.years.slice(-5);
    const epiTables = ci(agg, { ...ctx, years: years5 });
    const qTables = pi(qAgg, pn(), Rn(dt));
    const findTable = (list, prefix) => list.find((tbl) => String(tbl.title || "").startsWith(prefix)) || { headers: [], rows: [] };

    let yearly5 = null;
    let distribution = null;
    let provinceTable = null;
    let instituteTable = null;

    if (tierId === "TINH") {
      const t2 = findTable(epiTables, "2. ");
      const t3 = findTable(epiTables, "3. ");
      const t5 = findTable(epiTables, "5. ");
      const t6 = findTable(epiTables, "6. ");
      const t7 = findTable(epiTables, "7. ");
      yearly5 = {
        comparisonLabel: ctx.comparisonLabel,
        overview: { headers: t2.headers, rows: t2.rows },
        bySex: { headers: t3.headers, rows: t3.rows },
        byRoute: { headers: t5.headers, rows: t5.rows },
        byRisk: { headers: t6.headers, rows: t6.rows },
      };
      const regMap = agg.R || {};
      const regKeys = Object.keys(regMap).sort((a, b) => regMap[b][0] - regMap[a][0] || rt(a, b));
      distribution = {
        byRegion: regKeys.map((name) => {
          const cnt = regMap[name] || [0, 0, 0];
          return {
            name,
            total: cnt[0] || 0,
            alive: cnt[1] || 0,
            dead: cnt[2] || 0,
            pct: ut(cnt[0] || 0, kpi.total),
          };
        }),
        top5Communes: (t7.rows || []).slice(0, 5).map((r) => ({
          name: String(r[0] || "Không xác định"),
          total: Number(r[1] || 0),
          alive: Number(r[2] || 0),
          dead: Number(r[3] || 0),
        })),
      };
    } else {
      // VIEN & TW: per-province aggregates reusing classifyLifeAtCutoff & classifyArvAtCutoff
      const provMap = new Map();
      const ensureProv = (pName) => {
        const key = pName || X;
        let row = provMap.get(key);
        if (!row) {
          row = { province: key, total: 0, alive: 0, dead: 0, new12: 0, artN: 0 };
          provMap.set(key, row);
        }
        return row;
      };
      for (const r of dedup) {
        const pName = r.province || X;
        const life = classifyLifeAtCutoff(r, actx.lifeCutoff);
        const inNew12 = yt(r.dxDate) && r.dxDate >= start12 && r.dxDate <= end12End;
        if (life === "out" && !inNew12) continue;
        const entry = ensureProv(pName);
        if (life !== "out") {
          entry.total++;
          if (life === "alive") entry.alive++;
          else if (life === "dead") entry.dead++;
          const arv = classifyArvAtCutoff(r, actx.lifeCutoff, actx.cutoff, life);
          if (arv === "active") entry.artN++;
        }
        if (inNew12) entry.new12++;
      }
      const provRows = [...provMap.values()]
        .sort((a, b) => b.total - a.total || rt(a.province, b.province))
        .map((row) => {
          const pPop = zzPOP[G(row.province)] || 0;
          return {
            province: row.province,
            total: row.total,
            alive: row.alive,
            dead: row.dead,
            new12: row.new12,
            ratePer100k: pPop > 0 ? R((1e5 * row.alive) / pPop) : "—",
            artN: row.artN,
            artPct: row.alive ? ut(row.artN, row.alive) : "—",
          };
        });
      const assignedProvs =
        tierId === "VIEN"
          ? (getSelectedInstitute(activeTier)?.provinces || []).map((p) => p.name)
          : getAllInstitutes().flatMap((inst) => (inst.provinces || []).map((p) => p.name));
      const presentNorm = new Set(provRows.map((r) => G(r.province)));
      const missingProvinces = assignedProvs.filter((name) => !presentNorm.has(G(name)));
      provinceTable = {
        rows: provRows,
        totals: {
          total: kpi.total,
          alive: kpi.alive,
          dead: kpi.dead,
          new12,
          ratePer100k,
          artN: kpi.artN,
          artPct: kpi.artPct,
        },
        missingProvinces,
      };

      if (tierId === "TW") {
        const insts = getAllInstitutes();
        const provToInst = new Map();
        const byInst = new Map();
        for (const inst of insts) {
          byInst.set(inst.id, {
            id: inst.id,
            name: inst.name,
            assignedProvinces: (inst.provinces || []).length,
            activeProvinces: 0,
            total: 0,
            alive: 0,
            dead: 0,
            new12: 0,
            artN: 0,
            pop: 0,
          });
          for (const p of inst.provinces || []) provToInst.set(G(p.name), inst.id);
        }
        let unmappedInst = null;
        for (const pr of provRows) {
          const instId = pr.province && pr.province !== X ? provToInst.get(G(pr.province)) : null;
          let target = instId ? byInst.get(instId) : null;
          if (!target && pr.total > 0) {
            unmappedInst ||= {
              id: "OTHER",
              name: "Chưa xác định Viện / địa bàn",
              assignedProvinces: 0,
              activeProvinces: 0,
              total: 0,
              alive: 0,
              dead: 0,
              new12: 0,
              artN: 0,
              pop: 0,
            };
            target = unmappedInst;
          }
          if (!target) continue;
          target.total += pr.total;
          target.alive += pr.alive;
          target.dead += pr.dead;
          target.new12 += pr.new12;
          target.artN += pr.artN;
          target.pop += zzPOP[G(pr.province)] || 0;
          if (pr.total > 0) target.activeProvinces++;
        }
        const iRows = insts.map((inst) => byInst.get(inst.id));
        if (unmappedInst) iRows.push(unmappedInst);
        const totalAssigned = insts.reduce((s, inst) => s + (inst.provinces || []).length, 0);
        const totalActive = iRows.reduce((s, r) => s + r.activeProvinces, 0);
        instituteTable = {
          rows: iRows.map((r) => ({
            id: r.id,
            name: r.name,
            assignedProvinces: r.assignedProvinces,
            activeProvinces: r.activeProvinces,
            total: r.total,
            alive: r.alive,
            dead: r.dead,
            new12: r.new12,
            ratePer100k: r.pop > 0 ? R((1e5 * r.alive) / r.pop) : "—",
            artPct: r.alive ? ut(r.artN, r.alive) : "—",
            sharePct: ut(r.total, kpi.total),
          })),
          totals: {
            assignedProvinces: totalAssigned,
            activeProvinces: totalActive,
            total: kpi.total,
            alive: kpi.alive,
            dead: kpi.dead,
            new12,
            ratePer100k,
            artPct: kpi.artPct,
          },
        };
      }
    }

    // Section VI: 95-95-95
    const scopeProvinces =
      tierId === "TINH"
        ? [provinceName].filter((s) => s && s !== "Không xác định")
        : tierId === "VIEN"
          ? (getSelectedInstitute(activeTier)?.provinces || []).map((p) => p.name)
          : getAllInstitutes().flatMap((inst) => (inst.provinces || []).map((p) => p.name));
    const cascade959595 = resolveCascade959595ForReport(tierId, dedup, me(end12), scopeProvinces);

    // Section VII: PHCR
    const phcrAll = HEADAlerts.evaluatePhcrAll(dedup, getPhcrOptions(z || end12));
    lastPhcrResult = phcrAll;
    const phcr = {
      available: Boolean(phcrAll && phcrAll.windows),
      evalMonthVi: phcrAll?.evalMonthVi || "—",
      sdLabel: phcrAll?.sdLabel || "SD mẫu (n−1)",
      excessOverMean: Number(phcrAll?.excessOverMean ?? phcrAll?.minExcess ?? 2),
      hasSufficientBaseline: Boolean(phcrAll?.hasSufficientBaseline),
      insufficientBaselineMessage: String(phcrAll?.insufficientBaselineMessage || ""),
      alertedCommunes:
        tierId === "TINH"
          ? (phcrAll?.alerted || []).map((c) => ({
              commune: c.commune,
              level: c.level,
              X: c.X,
              mu: c.mu ?? c.mean ?? 0,
              sd: c.sd ?? c.sigma ?? 0,
              threshold: c.threshold ?? 0,
              monthT: c.monthT ?? 0,
            }))
          : [],
      provinceSummary:
        tierId === "VIEN" || tierId === "TW"
          ? (phcrAll?.provinceSummary || []).map((r) => ({
              province: r.province,
              alertCount: r.alertCount,
              totalCommunesWithCases: r.totalCommunesWithCases,
              redCount: r.redCount,
              yellowCount: r.yellowCount,
              pctAlerted: ut(r.alertCount, r.totalCommunesWithCases),
            }))
          : [],
      totalAlertedCommunes: phcrAll?.alerted?.length || 0,
      totalRed: phcrAll?.redCount || 0,
      totalYellow: phcrAll?.yellowCount || 0,
    };

    // Section VIII: Chất lượng dữ liệu A/B/C from pi()
    const dupSum = summarizeSuspectDuplicates(dn());
    const qA = findTable(qTables, "14. ");
    const qB = findTable(qTables, "15. ");
    const qC = findTable(qTables, "17. ");
    const qCRows = [
      ...(qC.rows || []),
      [`Số ca nghi trùng (${dupSum.detail})`, dupSum.total],
    ];
    const quality = {
      partA: { headers: qA.headers, rows: qA.rows },
      partB: { headers: qB.headers, rows: qB.rows },
      partC: { headers: qC.headers, rows: qCRows },
      dupSummary: dupSum,
    };

    // Section IX: Nhận xét, kiến nghị from tab Vấn đề (sa())
    const rawIssues = sa();
    const problems = [];
    if (tierId === "TINH") {
      for (const item of rawIssues) {
        problems.push({
          code: item.code,
          level: item.level,
          group: item.group,
          fact: item.problem,
          question: item.q,
        });
      }
    } else {
      // VIEN & TW: aggregate PHCR_XA so no commune names appear anywhere in the report
      let phcrInserted = false;
      for (const item of rawIssues) {
        if (item.code === "PHCR_XA") {
          if (!phcrInserted && phcr.totalAlertedCommunes > 0) {
            phcrInserted = true;
            const provAlerted = (phcr.provinceSummary || []).filter((r) => r.alertCount > 0).length;
            problems.push({
              code: "PHCR_XA",
              level: phcr.totalRed > 0 ? "red" : "yellow",
              group: _n.PHCR_XA.group,
              fact: `Phát hiện ${w(phcr.totalAlertedCommunes)} xã/phường vượt ngưỡng cảnh báo dịch PHCR tại ${w(provAlerted)} tỉnh/thành phố (Đỏ: ${w(phcr.totalRed)}, Vàng: ${w(phcr.totalYellow)}; tháng T = ${phcr.evalMonthVi}). Chi tiết số xã cảnh báo theo từng tỉnh xem tại mục Cảnh báo dịch PHCR.`,
              question: _n.PHCR_XA.q,
            });
          }
          continue;
        }
        problems.push({
          code: item.code,
          level: item.level,
          group: item.group,
          fact: item.problem,
          question: item.q,
        });
      }
    }

    const tierKey = getTierKey(activeTier) || tierId;
    const effectiveOverride = headerOverride || tierReportHeaderOverrides[tierKey] || null;

    return {
      tier: tierId,
      provinceName,
      provinceCode,
      institute,
      headerOverride: effectiveOverride ? { ...effectiveOverride } : null,
      exportDateObj: new Date(),
      info: {
        hivSourceName: ve,
        hmedLoaded,
        hmedLinked,
        tt05Loaded,
        dataCutoffDate: sn(z),
        dataCutoffIso: me(z),
        periodLabel: gn(),
        comparisonLabel: comparisonLabel(),
        milestoneDate: reportDate(end12),
        milestoneIso: me(end12),
        filters: un(false),
        secondaryRemovedInScope: secInScope().length,
        secondaryRemovedTotal: secRemovedTotal,
        dupTotal: kpi.dup.t,
        dupCCCD: kpi.dup.CCCD,
        dupCMND: kpi.dup.CMND,
        dupXNKD: kpi.dup.XNKD,
        dupSuspectTotal: dupSum.total,
        dupSuspectDetail: dupSum.detail,
        dupHtnsg: dupSum.htnsg,
        dupHtnsgGroups: dupSum.htnsgGroups,
        dedupUnmergedCount,
      },
      kpis: {
        total: kpi.total,
        alive: kpi.alive,
        dead: kpi.dead,
        unknown: kpi.unknown,
        new12,
        new12Range: `${sn(start12)} – ${sn(end12)}`,
        popVal,
        popSource,
        ratePer100k,
        artN: kpi.artN,
        artPct: kpi.artPct,
        connected: kpi.connected,
        missingDx: kpi.missingDx,
        missingArvStart: kpi.missingArvStart,
        artUnknown: kpi.artUnknown,
        notes: reportKpiNotes(kpi),
      },
      comparison: {
        mode: tierId,
        title: ctx.kvpn?.title || "",
        localLabel: ctx.kvpn?.localName || provinceName,
        localAlive: kpi.alive,
        localDead: kpi.dead,
        milestoneDate: ctx.lifeDate,
        national: ctx.kvpn?.national || null,
        region: tierId === "TINH" ? ctx.kvpn?.region || null : null,
        missing: Boolean(ctx.kvpn?.missing),
        missingNote: ctx.kvpn?.missingNote || "",
        periodNote: ctx.kvpn?.periodNote || "",
        warnNote: ctx.kvpn?.warnNote || "",
      },
      yearly5,
      distribution,
      provinceTable,
      instituteTable,
      cascade959595,
      phcr,
      quality,
      problems,
    };
  }

  function ensureTierReportModal() {
    let modal = C("tierReportModal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.className = "modal";
    modal.id = "tierReportModal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "trModalTitle");
    modal.innerHTML =
      '<div class="modalBox" style="max-width:540px">' +
      '<h2 id="trModalTitle">Thông tin thể thức NĐ30</h2>' +
      '<div class="note" style="margin-bottom:12px">Kiểm tra hoặc điền tên địa phương thay cho "......", tên cơ quan và chức danh ký trước khi xuất (chỉ giữ trong bộ nhớ phiên làm việc; họ tên người ký để trống theo NĐ30).</div>' +
      '<label class="note" style="display:block;margin-bottom:10px"><b>Cơ quan chủ quản</b><input id="trParentAgency" type="text" style="width:100%;padding:7px 9px;border:1px solid var(--line2);border-radius:7px;margin-top:4px"></label>' +
      '<label class="note" style="display:block;margin-bottom:10px"><b>Cơ quan ban hành</b><input id="trIssuingAgency" type="text" style="width:100%;padding:7px 9px;border:1px solid var(--line2);border-radius:7px;margin-top:4px"></label>' +
      '<label class="note" style="display:block;margin-bottom:12px"><b>Chức danh ký</b><input id="trSignerTitle" type="text" style="width:100%;padding:7px 9px;border:1px solid var(--line2);border-radius:7px;margin-top:4px"></label>' +
      '<div class="mActions">' +
      '<button class="btn ghost" type="button" id="trModalReset">Khôi phục mặc định</button>' +
      '<button class="btn ghost" type="button" id="trModalCancel">Hủy</button>' +
      '<button class="btn navy" type="button" id="trModalConfirm">Xuất báo cáo</button>' +
      "</div>" +
      "</div>";
    document.body.appendChild(modal);
    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) modal.classList.remove("on");
    });
    C("trModalCancel").onclick = () => modal.classList.remove("on");
    C("trModalReset").onclick = () => {
      const info = resolveTierReportScopeInfo();
      const defs = window.HEADReportTier?.defaultHeaderConfig(info.tierId, {
        provinceName: info.provinceName,
        institute: info.institute,
      });
      if (!defs) return;
      C("trParentAgency").value = defs.parentAgency;
      C("trIssuingAgency").value = defs.issuingAgency;
      C("trSignerTitle").value = defs.signerTitle;
      const key = getTierKey(activeTier) || info.tierId;
      delete tierReportHeaderOverrides[key];
    };
    C("trModalConfirm").onclick = async () => {
      const info = resolveTierReportScopeInfo();
      const key = getTierKey(activeTier) || info.tierId;
      const override = {
        parentAgency: String(C("trParentAgency").value || "").trim(),
        issuingAgency: String(C("trIssuingAgency").value || "").trim(),
        signerTitle: String(C("trSignerTitle").value || "").trim(),
      };
      tierReportHeaderOverrides[key] = override;
      modal.classList.remove("on");
      await exportTierReport(tierReportPendingFormat, override);
    };
    return modal;
  }

  function openTierReportDialog(format) {
    try {
      if (!j.length) throw Error("Nạp và phân tích HIV INFO trước.");
      if (!window.HEADReportTier) throw Error("Chưa tải module báo cáo tuyến.");
      tierReportPendingFormat = format === "xlsx" ? "xlsx" : "docx";
      const modal = ensureTierReportModal();
      const info = resolveTierReportScopeInfo();
      const defs = window.HEADReportTier.defaultHeaderConfig(info.tierId, {
        provinceName: info.provinceName,
        institute: info.institute,
      });
      const key = getTierKey(activeTier) || info.tierId;
      const saved = tierReportHeaderOverrides[key] || {};
      C("trModalTitle").textContent =
        tierReportPendingFormat === "xlsx"
          ? "Thể thức NĐ30 — Xuất báo cáo Excel (.xlsx)"
          : "Thể thức NĐ30 — Xuất báo cáo Word (.docx)";
      C("trParentAgency").value = saved.parentAgency || defs.parentAgency;
      C("trIssuingAgency").value = saved.issuingAgency || defs.issuingAgency;
      C("trSignerTitle").value = saved.signerTitle || defs.signerTitle;
      modal.classList.add("on");
    } catch (t) {
      (console.error(t), st(`<span class="bad">Không thể mở hộp thoại báo cáo: ${M(t.message || t)}</span>`));
    }
  }

  async function exportTierReport(format, headerOverride) {
    const isXlsx = format === "xlsx";
    const kindLabel = isXlsx ? "Excel" : "Word";
    try {
      if (!window.HEADReportTier) throw Error("Chưa tải module báo cáo tuyến.");
      st(`Đang tạo báo cáo ${kindLabel} theo NĐ30…`);
      const payload = collectTierReportPayload(headerOverride);
      const res = isXlsx
        ? await window.HEADReportTier.exportExcel(payload)
        : await window.HEADReportTier.exportWord(payload);
      if (!res.saved) {
        st(`Đã hủy lưu báo cáo ${kindLabel}.`);
      } else {
        st(`<span class="good">Đã lưu: ${M(res.filename)}</span>`);
      }
      return res;
    } catch (t) {
      (console.error(t), st(`<span class="bad">Không thể xuất báo cáo ${kindLabel}: ${M(t.message || t)}</span>`));
      return { saved: false, error: t.message || String(t) };
    }
  }
  async function la() {
    try {
      if (activeTier?.id === "XA" && window.HEADReportXa) {
        st("Đang tạo báo cáo Excel tuyến xã…");
        const res = await window.HEADReportXa.exportExcel(collectXaReportPayload());
        if (!res.saved) {
          st("Đã hủy lưu báo cáo Excel tuyến xã.");
        } else {
          st(`<span class="good">Đã lưu: ${M(res.filename)}</span>`);
        }
        return;
      }
      (st("Đang tạo file Excel…"), await rn("xlsx"), (Ct.report || !Ht) && It("report", !0));
      const meta = getTierMeta();
      const kvpnInfo = En().kvpn;
      const kvpnExportNote = kvpnInfo
        ? kvpnInfo.missing
          ? kvpnInfo.missingNote
          : [kvpnInfo.periodNote, kvpnInfo.warnNote].filter(Boolean).join(" · ")
        : "";
      const kvpnFilterRows = [];
      if (kvpnInfo) {
        if (kvpnInfo.missing) {
          kvpnFilterRows.push(["Ghi chú đối chiếu (" + kvpnInfo.name + ")", kvpnInfo.missingNote]);
        } else {
          for (const lv of kvpnInfo.activeLevels || []) {
            kvpnFilterRows.push([
              "Số đối chiếu — " + lv.label,
              `Còn sống: ${w(lv.alive)} · Tử vong: ${w(lv.dead)} · Ngày tham chiếu: ${lv.refDateLabel}` +
                (lv.diffDays > 0 ? ` (lệch ${lv.diffDays} ngày)` : ""),
            ]);
          }
          if (kvpnExportNote) {
            kvpnFilterRows.push(["Ghi chú đối chiếu (" + kvpnInfo.name + ")", kvpnExportNote]);
          }
        }
      }
      const t = XLSX.utils.book_new(),
        e = new Set(),
        n = (r, o) => {
          let l =
            (r || "Bang_" + (o + 1))
              .replace(/[\\\/\?\*\[\]:]/g, " ")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 31) || "Bang_" + (o + 1);
          const c = l;
          let h = 2;
          for (; e.has(l);) {
            const d = "_" + h++;
            l = c.slice(0, 31 - d.length) + d;
          }
          return (e.add(l), l);
        },
        i = [
          ["BÁO CÁO SỐ LIỆU HIV — " + meta.fullLabel],
          [],
          ["Tuyến công tác", meta.label],
          ...(meta.areaLabel ? [["Đơn vị / Địa bàn", meta.areaLabel]] : []),
          ...(meta.compareLabel ? [["Phạm vi so sánh", meta.compareLabel]] : []),
          ...kvpnFilterRows,
          ["Nguồn", ve],
          ["Mốc kỳ báo cáo (tính tại)", excelDateCell(reportLifeCutoff()) || reportDate(reportLifeCutoff())],
          ["Ngày chốt dữ liệu", excelDateCell(z) || sn(z)],
          ["Ngày tạo", excelDateCell(new Date(), !0)],
          [],
          ["BỘ LỌC ĐANG ÁP DỤNG"],
          ...un(),
          ...(dedupUnmergedCount > 0 ? [["Ghi chú gộp trùng", dedupUnmergeLabel()]] : []),
        ];
      (XLSX.utils.book_append_sheet(t, aoaToSheetVi(XLSX, i), n("Bo loc", 0)),
        [...Ht.epi, ...Ht.q].forEach((r, o) => {
          const l = [[r.title], [], r.headers, ...r.rows],
            c = aoaToSheetVi(XLSX, l),
            h = [];
          (l
            .slice(2)
            .forEach((d) =>
              d.forEach((u, g) => {
                const len = u && typeof u === "object" && u.t === "d" ? (u.z && u.z.includes("hh") ? 18 : 12) : String(u ?? "").length;
                h[g] = Math.min(45, Math.max(h[g] || 10, len + 2));
              }),
            ),
            (c["!cols"] = h.map((d) => ({ wch: d }))),
            XLSX.utils.book_append_sheet(t, c, n(r.title, o + 1)));
        }));
      const s = new Date(),
        a = `${s.getFullYear()}${String(s.getMonth() + 1).padStart(2, "0")}${String(s.getDate()).padStart(2, "0")}`,
        fname = `Bao_cao_HIV_${a}.xlsx`,
        rawBytes = XLSX.write(t, { bookType: "xlsx", type: "array", compression: !0 }),
        saved = await saveExportFile(fname, rawBytes);
      if (saved.canceled) {
        st("Đã hủy lưu file Excel.");
      } else {
        st(
          saved.viaIpc
            ? `<span class="good">Đã lưu: ${M(saved.filePath)}</span>`
            : '<span class="good">✓ Đã xuất Excel (kèm trang “Bộ lọc”).</span>',
        );
      }
    } catch (t) {
      (console.error(t), st(`<span class="bad">Không thể xuất Excel: ${M(t.message || t)}</span>`));
    }
  }
  function ha() {
    if (!isIdentifiedExportAllowed() || !isReportAvailable("bien_ban_v29")) {
      st('<span class="bad">Mẫu biên bản V29 không bật ở tuyến hiện tại.</span>');
      return;
    }
    if (!dt.length) {
      alert("Nạp và phân tích HIV INFO trước.");
      return;
    }
    const meta = getTierMeta();
    const s = selectedFilter("province"),
      a = selectedFilter("region"),
      r = selectedFilter("communeKey"),
      scopeRows = activeTier ? j.filter((o) => isInTierScope(o, activeTier)) : j,
      c = {
        province:
          s && s.size === 1
            ? [...s][0]
            : !s && new Set(scopeRows.map((o) => o.province)).size === 1
              ? scopeRows[0].province
              : activeTier?.area?.provinceName || "",
        region: a && a.size === 1 ? [...a][0] : "",
        communes: r
          ? [...r].map((o) => {
              const l = o.indexOf("|");
              return [o.slice(0, l), o.slice(l + 1)];
            })
          : [],
        cutoff: me(reportLifeCutoff()),
        dataCutoff: me(z),
        periodStart: me(new Date(A.y2 - Number(A.m1 > A.m2), A.m1 - 1, 1)),
        tierId: meta.id,
        tierLabel: meta.label,
        areaLabel: meta.areaLabel,
      };
    const hasNonGeo = ln.some(({ key }) => !Xi.has(key) && selectedFilter(key)),
      filterSig = JSON.stringify([
        getTierKey(activeTier),
        hasNonGeo
          ? [
              ln.map(({ key }) => [key, selectedFilter(key) ? [...selectedFilter(key)] : null]),
              reportLifeCutoff()?.getTime() || null,
            ]
          : null,
      ]);
    let n = C("v28Modal");
    if (n && n._ver === zzDataVer && n._filterSig === filterSig && n._ready) {
      ((n.style.display = ""), n._ifr.contentWindow.postMessage({ type: "HIV_V28_SCOPE", ...c }, "*"));
      return;
    }
    n && n.remove();
    const sourceRecords = hasNonGeo ? dn() : activeTier ? dt.filter((o) => isInTierScope(o, activeTier)) : dt,
      t = sourceRecords.map((o) => o._raw),
      e = [...new Set((t.length ? t : dt.slice(0, 1).map((o) => o._raw)).flatMap((o) => Object.keys(o)))];
    ((n = document.createElement("div")),
      (n.id = "v28Modal"),
      (n.innerHTML =
        `<div class="bar"><b>Biên bản hỗ trợ kỹ thuật V29 — ${M(meta.fullLabel)}</b><button class="btn ghost" type="button">Đóng biên bản — quay lại dashboard</button></div>`),
      (n.querySelector("button").onclick = () => {
        n.style.display = "none";
      }));
    const i = document.createElement("iframe");
    ((i.src = "bien_ban_v29.html"),
      n.append(i),
      document.body.append(n),
      (n._ifr = i),
      (n._ver = zzDataVer),
      (n._filterSig = filterSig),
      (i.onload = () => {
        (i.contentWindow.postMessage(
          {
            type: "HIV_V28_IMPORT",
            name: "HIV INFO đã nạp trong dashboard (" + meta.fullLabel + ")",
            ...c,
            rows: [e, ...t.map((o) => e.map((l) => o[l] ?? ""))],
          },
          "*",
        ),
          (n._ready = 1));
      }));
  }
  const da =
    '.mT{font:700 14px Aptos,"Segoe UI",Arial,sans-serif;fill:#1b2733}.mS{font:12px Aptos,"Segoe UI",Arial,sans-serif;fill:#46556a}.mL{font:11px Aptos,"Segoe UI",Arial,sans-serif;fill:#6b7889}.mA{font:700 11px Aptos,"Segoe UI",Arial,sans-serif;fill:#b42318}.mapUnit{stroke:#fff;stroke-width:.9}';
  async function ga(t, e = 1800) {
    const n = (t.match(/viewBox="([^"]+)"/) || [])[1];
    if (!n) throw Error("SVG thiếu viewBox");
    const [, , i, s] = n.split(/\s+/).map(Number),
      a = Math.round((e * s) / i);
    let r = t
      .replace(/<svg([^>]*?)\swidth="[^"]*"/, "<svg$1")
      .replace("<svg", `<svg width="${e}" height="${a}"`);
    /xmlns=/.test(r) || (r = r.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"'));
    const o = new Image();
    ((o.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(r)), await o.decode());
    const l = document.createElement("canvas");
    ((l.width = e), (l.height = a));
    const c = l.getContext("2d");
    return (
      (c.fillStyle = "#fff"),
      c.fillRect(0, 0, e, a),
      c.drawImage(o, 0, 0, e, a),
      { data: l.toDataURL("image/png"), ratio: a / e }
    );
  }
  function addPptChartSlide(presentation, { title, footer, warn, spec, image }) {
    const slide = presentation.addSlide();
    const text = chartExportText(title);
    slide.addText(text, { x: 0.5, y: 0.25, w: 12.3, h: 0.6, fontFace: "Aptos", lang: "vi-VN",
      fontSize: text.length > 78 ? 17 : 22, bold: true, color: "0F2A4A" });
    if (warn) {
      slide.addText(chartExportText(warn), { x: 0.5, y: 0.85, w: 12.3, h: 0.3,
        fontFace: "Aptos", lang: "vi-VN", fontSize: 11, bold: true, color: "9A5A00" });
    }
    const y = warn ? 1.18 : 1;
    const height = warn ? 5.55 : 5.75;
    if (image) {
      const width = Math.min(12.3, height / image.ratio);
      slide.addImage({ data: image.data, x: 0.5 + (12.3 - width) / 2, y, w: width, h: width * image.ratio });
    } else {
      addPptNativeChart(slide, spec, y, height);
    }
    slide.addText(chartExportText(footer), { x: 0.5, y: 6.9, w: 12.3, h: 0.35,
      fontFace: "Aptos", lang: "vi-VN", fontSize: 10, color: "6B7889" });
  }

  function addPptNativeChart(slide, spec, y, height) {
    const pyramid = spec.type === "pyramid";
    const horizontal = pyramid || spec.type === "hbar";
    const percentStack = spec.type === "stack100" || spec.type === "area100";
    const stacked = pyramid || percentStack || ["stack", "stacked"].includes(spec.type);
    const pie = ["pie", "doughnut"].includes(spec.type);
    const format = pyramid ? chartExportPyramidFormat : spec.pct || percentStack
      ? chartExportPercentFormat : chartExportCountFormat;
    const noGrid = { style: "none" };
    const options = {
      x: 0.5, y, w: 12.3, h: height,
      lang: "vi-VN",
      catAxisLabelFontFace: "Aptos", catAxisLabelFontSize: 10,
      valAxisLabelFontFace: "Aptos", valAxisLabelFontSize: 10,
      valAxisTitleFontFace: "Aptos", valAxisTitleFontSize: 10,
      legendFontFace: "Aptos", legendFontSize: 10,
      dataLabelFontFace: "Aptos", dataLabelFontSize: 9, dataLabelColor: "33404F",
      catGridLine: noGrid, valGridLine: noGrid,
      catAxisLabelPos: horizontal ? "low" : undefined,
      catAxisOrientation: horizontal ? "maxMin" : "minMax",
      catAxisCrossesAt: horizontal ? "max" : undefined,
      catAxisLabelRotate: !horizontal && spec.labels.length > 12 ? -35 : 0,
      catAxisMajorTickMark: "none", valAxisMajorTickMark: "none",
      valAxisMinVal: pyramid ? -chartExportPyramidLimit(spec.series) : 0,
      valAxisMaxVal: pyramid ? chartExportPyramidLimit(spec.series) : percentStack ? 1 : undefined,
      valAxisLabelFormatCode: format,
      showValAxisTitle: Boolean(spec.yTitle), valAxisTitle: spec.yTitle,
      barDir: horizontal ? "bar" : "col", barGrouping: stacked ? "stacked" : "clustered",
      barGapWidthPct: 60, displayBlanksAs: "gap",
      showLegend: pie || spec.series.length > 1, legendPos: "b",
      showValue: spec.labels.length * spec.series.length <= 48,
      showPercent: false, dataLabelFormatCode: format,
      dataLabelPosition: stacked || pie ? "ctr" : "outEnd",
    };
    const groups = new Map();
    const labels = spec.labels.length ? spec.labels : [spec.note || "Không có số liệu."];
    const series = spec.series.length ? spec.series : [{ name: "Giá trị", data: [] }];
    for (const item of series) {
      const type = pie ? spec.type : spec.type === "area100" ? "area" :
        spec.type === "line" || item.line || item.y2 ? "line" : "bar";
      const key = item.y2 ? "secondary" : type;
      if (!groups.has(key)) groups.set(key, { type, data: [], colors: [] });
      const group = groups.get(key);
      group.data.push({ name: item.name, labels, values: labels.map((_, index) => {
        const value = item.data[index];
        return Number.isFinite(value) ? value / (item.y2 || spec.pct || percentStack ? 100 : 1) : null;
      }) });
      const colors = item.colors && (pie || series.length === 1) ? item.colors : [item.color || "2A78D6"];
      group.colors.push(...colors.map((color) => color.replace(/^#/, "")));
    }
    const secondary = groups.has("secondary");
    if (secondary) {
      options.valAxes = [{}, {
        valAxisLabelFormatCode: chartExportPercentFormat, valAxisTitle: spec.y2Title,
        showValAxisTitle: Boolean(spec.y2Title), valAxisMaxVal: chartExportSecondaryLimit(series),
      }];
      options.catAxes = [{}, { catAxisHidden: true }];
    }
    const chartGroups = Array.from(groups, ([key, group]) => ({
      type: group.type,
      data: group.data,
      options: {
        chartColors: group.colors.length ? group.colors : ["2A78D6"],
        ...(group.type === "line" ? { dataLabelPosition: "t", showValue: key === "secondary" || spec.type === "line" } : {}),
        ...(key === "secondary" ? {
          secondaryValAxis: true, secondaryCatAxis: true,
          lineSize: series.some((item) => item.y2 && item.line) ? 2 : 0,
          dataLabelFormatCode: chartExportPercentFormat,
        } : {}),
      },
    }));
    if (chartGroups.length === 1 && !secondary) {
      const group = chartGroups[0];
      slide.addChart(group.type, group.data, { ...options, ...group.options });
    } else {
      slide.addChart(chartGroups, options);
    }
  }

  async function writeChartPptx(presentation, JSZip, specs) {
    const zip = await JSZip.loadAsync(await presentation.write({ outputType: "uint8array" }));
    const parts = Object.keys(zip.files).filter((name) => /^ppt\/charts\/chart\d+\.xml$/.test(name))
      .sort((first, second) => Number(first.match(/\d+/)[0]) - Number(second.match(/\d+/)[0]));
    for (const [index, name] of parts.entries()) {
      const spec = specs[index];
      const xml = await zip.file(name).async("string");
      const corrected = xml
        .replace(/<c:date1904 val="0"\/>/, '$&<c:lang val="vi-VN"/>')
        .replace(/lang="en-US"/g, 'lang="vi-VN"')
        .replace(/<c:(bar|line|area)Chart>[\s\S]*?<\/c:\1Chart>/g, (group, kind) => {
          // PptxGenJS also writes the 3D series-axis reference on its 2D groups.
          let axisCount = 0;
          let fixed = group.replace(/<c:axId val="\d+"\/>/g, (axis) => ++axisCount <= 2 ? axis : "");
          if (kind === "line") fixed = fixed.replace("<c:lineChart>", '<c:lineChart><c:grouping val="standard"/>');
          return fixed.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (series) => {
            const seriesIndex = Number(series.match(/<c:idx val="(\d+)"\/>/)[1]);
            const labels = spec?.series[seriesIndex]?.labels || [];
            const custom = kind === "bar" && !["stack", "stacked", "stack100", "pyramid"].includes(spec?.type)
              ? labels.map((label, point) => label ? chartExportLabelXml(label, point, "outEnd") : "").join("")
              : "";
            const dataLabels = series.match(/<c:dLbls>[\s\S]*?<\/c:dLbls>/)?.[0] || "";
            const withLabels = series.replace(dataLabels, "").replace("<c:cat>",
              dataLabels.replace("<c:dLbls>", "<c:dLbls>" + custom) + "<c:cat>");
            return kind === "bar" ? withLabels : withLabels.replace(/<c:invertIfNegative val="0"\/>/g, "");
          });
        })
        .replace(/<c:numCache>[\s\S]*?<\/c:numCache>/g, (cache) =>
          cache.replace(/<c:pt idx="\d+"><c:v><\/c:v><\/c:pt>/g, ""),
        );
      zip.file(name, corrected);
    }
    return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  }

  async function ua() {
    var e;
    const t = C("pptBtn");
    t.disabled = !0;
    try {
      (st("Đang tạo file trình chiếu…"),
        await rn("pptx"),
        It("dash", !0),
        (Ct.dash = Vt !== "dash" ? 1 : 0),
        await St());
      const meta = getTierMeta();
      const r = new PptxGenJS();
      r.layout = "LAYOUT_WIDE";
      r.title = chartExportText("Tình hình dịch HIV — " + meta.fullLabel);
      r.theme = { headFontFace: "Aptos", bodyFontFace: "Aptos", lang: "vi-VN" };
      const o = "0F2A4A",
        l = "Aptos",
        c = un()
          .map(([b, T]) => chartExportText(`${b}: ${T}`))
          .join(" · "),
        h = `${meta.fullLabel} · Tính tại ${reportDate(reportLifeCutoff())} · Ngày chốt dữ liệu ${reportDate(z)} · ${c}`,
        d = r.addSlide();
      ((d.background = { color: o }),
        d.addText("Tình hình dịch HIV", {
          x: 0.7,
          y: 2.0,
          w: 12,
          h: 0.95,
          fontFace: l,
          fontSize: 40,
          bold: !0,
          color: "FFFFFF",
        }),
        d.addText(chartExportText(meta.fullLabel), {
          x: 0.7,
          y: 2.95,
          w: 12,
          h: 0.55,
          fontFace: l,
          fontSize: 20,
          color: "E8EEF6",
        }),
        d.addText(chartExportText(h), {
          x: 0.7,
          y: 3.6,
          w: 12,
          h: 1.2,
          fontFace: l,
          fontSize: 15,
          color: "C9D6E6",
          valign: "top",
        }),
        d.addText(
          `Nguồn: HIV INFO · HIV Surveillance Dashboard v${pe} (${meta.shortLabel}) · ${reportDate(new Date())}`,
          { x: 0.7, y: 6.6, w: 12, h: 0.4, fontFace: l, fontSize: 11, color: "9FB3CC" },
        ));
      const u = Oe,
        g = r.addSlide();
      (g.addText("Tổng quan", {
        x: 0.5,
        y: 0.3,
        w: 12.3,
        h: 0.6,
        fontFace: l,
        fontSize: 24,
        bold: !0,
        color: o,
      }),
        [
          ["Lũy tích", w(u.total), "2A78D6"],
          ["Còn sống", w(u.alive), "1BAF7A"],
          ["Tử vong", w(u.dead), "EB6834"],
          ["Tỷ số còn sống/tử vong", u.ratio, "8795A6"],
          ["Tỷ lệ kết nối điều trị", u.artPct, "173D66"],
          [
            "Tỷ lệ nhiễm HIV/100.000 dân",
            (() => {
              const P = zzPopVal();
              return P.val > 0 ? R((1e5 * (u.alive || 0)) / P.val) : "—";
            })(),
            "6250D6",
          ],
          ["Số xã/phường", w(u.ncomm), "8795A6"],
          ["Số bản ghi trùng đã gộp", w(((e = u.dup) == null ? void 0 : e.t) || 0), "8795A6"],
        ].forEach(([b, T, f], m) => {
          const x = 0.5 + (m % 4) * 3.1,
            k = 1.4 + Math.floor(m / 4) * 2.4;
          (g.addShape(r.ShapeType.rect, {
            x,
            y: k,
            w: 2.95,
            h: 2,
            fill: { color: "FFFFFF" },
            line: { color: "DDE3EA" },
          }),
            g.addShape(r.ShapeType.rect, { x, y: k, w: 0.12, h: 2, fill: { color: f }, line: { color: f } }),
            g.addText(b, {
              x: x + 0.3,
              y: k + 0.25,
              w: 2.55,
              h: 0.5,
              fontFace: l,
              fontSize: 14,
              color: "46556A",
            }),
            g.addText(T, {
              x: x + 0.3,
              y: k + 0.8,
              w: 2.55,
              h: 0.9,
              fontFace: l,
              fontSize: 32,
              bold: !0,
              color: "1B2733",
            }));
        }),
        g.addText(chartExportText([`Tính tại ${reportDate(reportLifeCutoff())}`, reportKpiNotes(u)].filter(Boolean).join(" · ")), { x: 0.5, y: 6.45, w: 12.3, h: 0.4, fontFace: l, fontSize: 10, color: "6B7889" }));
      const pptIsDark = document.documentElement.getAttribute("data-theme") === "dark";
      let mapSvg = C("mapSvg");
      if (pptIsDark && mapSvg?.childNodes.length) {
        mapSvg = U("svg", { viewBox: "0 0 1040 720" });
        await themeWithLightAsync(() => St(void 0, mapSvg));
      }
      if (mapSvg?.childNodes.length) {
        const clone = mapSvg.cloneNode(true);
        clone.insertAdjacentHTML("afterbegin", `<style>${da}</style>`);
        addPptChartSlide(r, {
          title: "Bản đồ chỉ số HIV theo xã/phường — " + (C("mapMetric").selectedOptions[0]?.text || ""),
          footer: h,
          image: await ga(clone.outerHTML),
        });
      }
      const pptSpecs = pptIsDark ? themeWithLight(() => {
        const { A: aggregate, bench } = mn();
        return { ...ri(aggregate, { ...En(bench, aggregate), bench }), monthlyPeriod: monthlyPeriodSpec() };
      }) : Ke;
      const chartSpecs = [];
      const years = jt();
      for (const [, ids] of Yn) {
        for (const id of ids) {
          const source = pptSpecs[id];
          if (!source || !(source.type === "treemap" ? source.items.some(([, count]) => count > 0) : source.labels.length)) continue;
          const spec = chartExportSpec(source, years);
          const title = spec.title || C(id)?.closest("section")?.querySelector("h3")?.textContent || id;
          const periodNote = chartExportPeriodText(source.periodNote, years, z);
          addPptChartSlide(r, {
            title: title + (periodNote ? " • " + periodNote : ""),
            warn: source.warnNote,
            footer: h,
            spec,
          });
          chartSpecs.push(spec);
        }
      }
      const $ = new Date(),
        pptName = `Trinh_chieu_HIV_${$.getFullYear()}${String($.getMonth() + 1).padStart(2, "0")}${String($.getDate()).padStart(2, "0")}.pptx`,
        pptBlob = new Blob([await writeChartPptx(r, window.JSZip, chartSpecs)], {
          type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        }),
        pptSaved = await saveExportFile(
          pptName,
          pptBlob,
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        );
      if (pptSaved.canceled) {
        st("Đã hủy lưu file trình chiếu.");
      } else {
        st(
          pptSaved.viaIpc
            ? `<span class="good">Đã lưu: ${M(pptSaved.filePath)}</span>`
            : '<span class="good">✓ Đã xuất file trình chiếu (.pptx): mỗi bản đồ/biểu đồ một slide.</span>',
        );
      }
    } catch (r) {
      (console.error(r),
        st(`<span class="bad">Không thể xuất file trình chiếu: ${M(r.message || r)}</span>`));
    } finally {
      t.disabled = !1;
    }
  }
  function embeddedPeriod(period, cutoff) {
    const includesCutoff = period.y1 <= cutoff.cy && cutoff.cy <= period.y2;
    const full = period.comparison === "full";
    const limit = includesCutoff ? cutoff.cm : 12;
    const yearLabel = (year) => full && String(cutoff.cy) === year && cutoff.partial
      ? year + " (đến " + cutoff.date + ")" : year;
    const months = periodMonths(period, limit);
    return {
      yearLabel,
      annualMonth: (month) => full || (month <= limit && monthInPeriod(month, period)),
      label: full ? (includesCutoff && cutoff.partial ? "Cả năm • " + yearLabel(String(cutoff.cy)) : "Cả năm")
        : months.length ? "So sánh cùng kỳ " + monthLabel(months) + " các năm" +
          (includesCutoff && cutoff.partialMonth && months.includes(cutoff.cm) ? " (đến ngày " + cutoff.day + "/" + cutoff.cm + ")" : "") : "So sánh cùng kỳ • Không có tháng trước ngày chốt",
    };
  }
  const pa =
      '(()=>{"use strict";' + [monthInPeriod, periodMonths, monthLabel, embeddedPeriod].map((fn) => fn.toString()).join("\n") + '\nconst zzTip=t=>` <span class="tipI" title="${q(t)}">ⓘ<\/span>`,zzTipRR="Gắn cờ khi giá trị gốc cột Đối tượng mâu thuẫn với nhóm Đường lây: (1) MSM/Người có quan hệ tình dục đồng giới nhưng Đường lây không thuộc nhóm Tình dục (Mã 2); (2) Đối tượng là Con của người nhiễm HIV nhưng Đường lây không phải Mẹ truyền sang con (Mã 3); (3) NCMT/Người tiêm chích ma túy nhưng Đường lây không thuộc nhóm Đường máu (Mã 1). Đường lây trống/không rõ ở 3 nhóm này cũng bị gắn cờ. Mẫu số: hồ sơ thô còn sống.",zzTipTB="Tính trên dữ liệu ĐÃ LỌC TRÙNG 3 bước, theo Bộ lọc chung. Mẫu số: hồ sơ có Kết quả XN bằng sinh phẩm nhanh là Nhiễm mới hoặc Nhiễm lâu (được làm XNNM). Tử số: trong mẫu số, hồ sơ có Đối tượng là Bệnh nhân lao hoặc Người có triệu chứng lâm sàng nghi ngờ AIDS (cột Đối tượng chứa “lao”, “nghi ngờ … AIDS” hoặc “triệu chứng … AIDS”).",zzTipRB="Tính trên dữ liệu ĐÃ LỌC TRÙNG 3 bước, theo Bộ lọc chung. Mẫu số: hồ sơ có Kết quả XN bằng sinh phẩm nhanh là Nhiễm mới (RTRI +). Tử số: trong mẫu số, hồ sơ có cột Kết luận chẩn đoán nhiễm mới để trống (Blanks).",zzTipRoute="Đường lây trống/“Không có”/“Không rõ”/không xếp được vào Mã 1–3, cộng hồ sơ có đường lây không hợp lý với Đối tượng (lỗi logic số 2); mỗi hồ sơ đếm 1 lần.",zzAll=new Set([5,12,13,14]),zzPop=(n,o)=>{if(!n.pop)return 0;const P=o.p.active(),ps=[...new Set(P?[...P]:n.units.map(x=>x.p))].filter(p=>p!==Y).sort(),k=ps.join("|");return n.pop.ov&&n.pop.ov[k]!=null?n.pop.ov[k]:ps.reduce((a,p)=>a+(n.pop.d[p]||0),0)};const Y="Không xác định",q=t=>String(t??"").replace(/[&<>"\']/g,n=>({"&":"&amp;","<":"&lt;",">":"&gt;",\'"\':"&quot;","\'":"&#39;"})[n]),M=t=>Number(t||0).toLocaleString("vi-VN"),I=t=>Number(t).toFixed(1).replace(".",","),J=(t,n,e=1)=>n?(100*t/n).toFixed(e).replace(".",",")+"%":"—",z=(t,n)=>String(t).localeCompare(String(n),"vi",{numeric:!0});function it(t){return String(t??"").replace(/[\uFEFF​-‍]/g,"").replace(/ /g," ").trim()}function Z(t){return it(t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/đ/g,"d").replace(/^thanh pho\\s+/,"").replace(/^tp\\.?\\s*/,"").replace(/^tinh\\s+/,"").replace(/\\s+/g," ")}function wn(t){return it(t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/đ/g,"d").replace(/[^a-z0-9]/g,"")}const ht=["<15","15–19","20–24","25–49","50+"],ot=["<18","18–29","30–44","45–59","60–74","75+"],qt=["Tình dục","Đường máu","Mẹ truyền sang con","Không rõ"],Lt=["MSM","NCMT","Tình dục khác giới","Bạn tình/vợ chồng NN HIV","Người bán dâm","Người mua dâm","PNMT","Con của NN HIV","Bệnh nhân lao","Nghi ngờ AIDS","Người mắc STI","Phạm nhân/trại viên","Người cho máu","Khám tuyển NVQS","Khác","Không rõ"],en=[["không rõ","Không rõ"],["chưa rõ","Không rõ"],["mang thai","PNMT"],["pnmt","PNMT"],["chích","NCMT"],["ncmt","NCMT"],["đồng giới","MSM"],["msm","MSM"],["bán dâm","Người bán dâm"],["mại dâm","Người bán dâm"],["mua dâm","Người mua dâm"],["con của người nhiễm","Con của NN HIV"],["với người nhiễm","Bạn tình/vợ chồng NN HIV"],["vợ, chồng","Bạn tình/vợ chồng NN HIV"],["vợ/chồng","Bạn tình/vợ chồng NN HIV"],["bạn tình","Bạn tình/vợ chồng NN HIV"],["bệnh nhân lao","Bệnh nhân lao"],["nghi ngờ","Nghi ngờ AIDS"],["nghi aids","Nghi ngờ AIDS"],["nhiễm trùng","Người mắc STI"],["phạm nhân","Phạm nhân/trại viên"],["trại viên","Phạm nhân/trại viên"],["trại giam","Phạm nhân/trại viên"],["tạm giam","Phạm nhân/trại viên"],["giáo dưỡng","Phạm nhân/trại viên"],["cai nghiện","Phạm nhân/trại viên"],["máu","Người cho máu"],["quân sự","Khám tuyển NVQS"],["nvqs","Khám tuyển NVQS"],["tình dục khác giới","Tình dục khác giới"],["khác","Khác"]];function sn(t){const n=it(t).toLowerCase();if(!n)return"Không rõ";if(Lt.some(e=>e.toLowerCase()===n))return Lt.find(e=>e.toLowerCase()===n);for(const[e,i]of en)if(n.includes(e))return i;return"Khác"}const st=t=>sn(t),Xt=t=>{const n=Lt.indexOf(t);return n<0?99:n},bt=t=>String(t??"").replace(/^(Tỉnh|Thành phố|TP\\.?)\\s+/i,""),Gt={"Các đối tượng khác":["Các đối tượng","khác"],"Tình dục khác giới":["Tình dục","khác giới"]};function an(t,n=16){if(t=String(t??""),t.length<=n)return[t];if(Gt[t])return Gt[t];const e=t.indexOf("/");if(e>0&&e+1<=n+3&&t.length-e-1<=n+3)return[t.slice(0,e+1),t.slice(e+1)];{const g=t.split(/\\s+/);let v=null;for(let u=1;u<g.length;u++){const y=g.slice(0,u).join(" "),o=g.slice(u).join(" "),p=Math.max(y.length,o.length);p<=n+3&&(!v||p<v[2])&&(v=[y,o,p])}if(v)return[v[0],v[1]]}const i=t.split(/(?<=\\/)|\\s+/).filter(Boolean),s=[];let a="";for(const g of i){const v=a&&!a.endsWith("/")?" ":"",u=a+v+g;u.length>n&&a?(s.push(a),a=g):a=u}return a&&s.push(a),s.length>3?[...s.slice(0,2),s.slice(2).join(" ")]:s}const cn=/[\\u0300\\u0301\\u0303\\u0309\\u0323]/g,on=/^(xã|xa|phường|phuong|thị trấn|thi tran|đặc khu|dac khu)\\s+/;function Vt(t){return it(t).toLowerCase().normalize("NFD").split(/\\s+/).filter(Boolean).map(n=>{let e="";return(n.replace(cn,s=>(e=s,""))+e).normalize("NFC")}).join(" ")}function Wt(t){const n=it(t).toLowerCase().normalize("NFC"),e=n.replace(on,"");return[Vt(n),Vt(e),Z(e)]}class Ct{constructor(){this.m=[new Map,new Map,new Map]}add(n,e,i){Wt(e).forEach((s,a)=>{const g=n+"|"+s,v=this.m[a];v.set(g,v.has(g)&&v.get(g)!==i?Ct.AMB:i)})}get(n,e){const i=Wt(e);for(let s=0;s<3;s++){const a=this.m[s].get(n+"|"+i[s]);if(a!==void 0&&a!==Ct.AMB)return a}return null}}Ct.AMB={};const qn=t=>/^(đang điều trị|chuyển đi)/i.test(it(t).normalize("NFC")),Ht={0:"Mã 7 - Không rõ",1:"Mã 1 - Giai đoạn cuối của AIDS",2:"Hay sốt về buổi chiều tối",3:"Mã 3 - Sốc do sử dụng ma túy quá liều",4:"Tiêu chảy kéo dài",5:"Ho kéo dài > 1 tháng",6:"Viêm phổi",7:"Lao",8:"Mã 6 - Khác (Ghi rõ)",9:"Zona",10:"Hạch toàn thân",11:"Sút cân > 10%",12:"Mã 2 - Do mắc bệnh khác",13:"Mã 4 - Tự tử",14:"Mã 5 - Tai nạn"},rn=new Map(Object.values(Ht).map(t=>[Z(t),t]));function Ln(t){const n=it(t).split(/\\s*[;,|]\\s*/).filter(Boolean).map(e=>/^\\d+(\\.0+)?$/.test(e)?Ht[parseInt(e,10)]||"Mã khác: "+e:rn.get(Z(e))||e);return n.length?n.find(e=>/^Mã [1-7]\\b/.test(e))||n[0]:Ht[0]}const Q=t=>Object.entries(t).sort((n,e)=>e[1]-n[1]||z(n[0],e[0])),U=t=>{const n=String(t).indexOf("|");return n<0?t:t.slice(n+1)},Hn=t=>{const n=String(t).indexOf("|");return n<0?"":t.slice(0,n)},O={blue:"#2a78d6",orange:"#eb6834",aqua:"#1baf7a",yellow:"#eda100",magenta:"#e87ba4",green:"#008300",violet:"#6250d6",red:"#e34948",grey:"#c3cad3",slate:"#8795a6",pale:"#b7d3f6",navy:"#173d66",cmpNational:"#6f7e91",cmpRegion:"#157f8c",cmpLocal:"#2a78d6"},V={total:O.blue,alive:O.aqua,dead:O.orange},ln={"Tình dục":O.blue,"Đường máu":O.orange,"Mẹ truyền sang con":O.aqua,"Không rõ":O.grey},at=["#9ec5f4","#6da7ec","#3987e5","#256abf","#184f95","#0d366b"];function Pt(t){const n=parseInt(t.slice(1,7),16);return[n>>16&255,n>>8&255,n&255]}function hn(t,n,e){const i=Pt(t),s=Pt(n);return"#"+i.map((a,g)=>Math.round(a+(s[g]-a)*e).toString(16).padStart(2,"0")).join("")}function dt(t){if(t<=1)return[O.blue];const n=[];if(t<=at.length){for(let e=0;e<t;e++)n.push(at[Math.round(e*(at.length-1)/(t-1))]);return n}for(let e=0;e<t;e++){const i=e/(t-1)*(at.length-1),s=Math.min(at.length-2,Math.floor(i));n.push(hn(at[s],at[s+1],i-s))}return n}function Ft(t){const[n,e,i]=Pt(t);return .299*n+.587*e+.114*i>165?"#0f2a4a":"#fff"}const dn=(t,n)=>t==null||!isFinite(t)?"":n?I(t)+"%":M(t),gn=["#cde2fb","#86b6ef","#3987e5","#1c5cab","#0d366b"],Pn=["#e8f3ec","#fff1c2","#ffd27a","#f59e5b","#d9534f"];function un(t){const e=[1,2,5,10,20,25,50,100,200,250,500,1e3,2e3,2500,5e3,1e4,2e4,25e3,5e4].find(a=>Math.ceil(t/a)<=5)||Math.ceil(t/5),i=Math.max(1,Math.ceil(Math.max(t,1)/e)),s=Array.from({length:i},(a,g)=>gn[i===1?2:Math.round(g*4/(i-1))]);return{st:e,n:i,cols:s,color:a=>s[Math.min(i-1,Math.max(0,Math.ceil(a/e)-1))],label:a=>e===1?`${a+1} ca`:`${M(a*e+1)}–${M((a+1)*e)} ca`}}const Fn=t=>"Tháng "+t,Kt=(t,n)=>`Tháng ${t} – Tháng ${n}`;function rt(t,n,e,i,s){if(!t.length)return[];if(t.length===1)return[{item:t[0],x:n,y:e,w:i,h:s}];const a=t.reduce((l,c)=>l+c[1],0);let g=0,v=1,u=1/0;for(let l=1;l<t.length;l++){g+=t[l-1][1];const c=Math.abs(g-a/2);c<u&&(u=c,v=l)}const y=t.slice(0,v),o=t.slice(v),p=y.reduce((l,c)=>l+c[1],0)/a;return i>=s?rt(y,n,e,i*p,s).concat(rt(o,n+i*p,e,i*(1-p),s)):rt(y,n,e,i,s*p).concat(rt(o,n,e+s*p,i,s*(1-p)))}function At(t,n){return dt(Math.max(n,2)).reverse()[t]}function Kn(t){const n=t.reduce((e,i)=>e+i[1],0);return n?rt(t,0,0,100,100).map((e,i)=>{const[s,a]=e.item,g=At(i,t.length);return`<div class="tmBox" title="${q(s)}: ${M(a)} (${I(100*a/n)}%)" style="left:${e.x}%;top:${e.y}%;width:${e.w}%;height:${e.h}%;background:${g};color:${Ft(g)}"><span>${q(s)}<\/span><strong>${M(a)} (${I(100*a/n)}%)<\/strong><\/div>`}).join(""):\'<div class="note" style="padding:20px">Không có ca mới trong kỳ/bộ lọc đang chọn.<\/div>\'}function pn(t){if(t<=0)return 1;const n=Math.pow(10,Math.floor(Math.log10(t))),e=t/n;return(e<=1?1:e<=2?2:e<=2.5?2.5:e<=5?5:10)*n}function Dt(t){if(t<=1)return 1;const n=Math.pow(10,Math.floor(Math.log10(t))),e=t/n;return Math.max(1,(e<=1?1:e<=2?2:e<=5?5:10)*n)}function _t(t){const n=Dt(Math.max(t,1)/4);return Math.max(n,Math.ceil(Math.max(t,1)/n)*n)}function Yt(t,n){if(n)return[0,25,50,75,100].filter(s=>s<=t);const e=Dt(t/4),i=[];for(let s=0;s<=t+1e-9;s+=e)i.push(s);return i}function gt(t){let n=0;for(const e of t)e>n&&(n=e);return n}function xt(t){const e=t.type,i=\'font-family="Aptos,Segoe UI,Arial,sans-serif"\',s=(l,c,r,C={})=>`<text x="${(+l).toFixed(1)}" y="${(+c).toFixed(1)}"${C.anchor?` text-anchor="${C.anchor}"`:""} font-size="${C.size||10.5}"${C.weight?` font-weight="${C.weight}"`:""} fill="${C.fill||"#46556a"}"${C.halo?\' stroke="#fff" stroke-width="3" paint-order="stroke"\':""}${C.rot?` transform="rotate(${C.rot} ${(+l).toFixed(1)} ${(+c).toFixed(1)})"`:""}>${q(r)}<\/text>`;if(e==="treemap"){const c=t.items.reduce((r,C)=>r+C[1],0);return c?`<svg viewBox="0 0 640 380" width="100%" role="img" ${i}>`+rt(t.items,0,0,640,380).map((r,C)=>{const[x,w]=r.item,R=At(C,t.items.length),K=Ft(R),k=r.w>70&&r.h>34,S=Math.floor(r.w/6.3);return`<g><title>${q(x)}: ${M(w)} (${I(100*w/c)}%)<\/title><rect x="${r.x.toFixed(1)}" y="${r.y.toFixed(1)}" width="${r.w.toFixed(1)}" height="${r.h.toFixed(1)}" fill="${R}" stroke="#fff" stroke-width="2"/>${k?s(r.x+r.w/2,r.y+r.h/2-3,x.length>S?x.slice(0,Math.max(3,S-1))+"…":x,{anchor:"middle",size:11,weight:600,fill:K})+s(r.x+r.w/2,r.y+r.h/2+12,`${M(w)} (${I(100*w/c)}%)`,{anchor:"middle",size:11,weight:700,fill:K}):""}<\/g>`}).join("")+"<\/svg>":\'<div class="note">Không có số liệu.<\/div>\'}const a=t.series,g=t.labels.map(String),v=g.length;if(!v)return`<div class="note">${q(t.note||"Không có số liệu.")}<\/div>`;const u=(l,c)=>l.labels?l.labels[c]:dn(l.data[c],t.pct||l.y2);let y="",o;if(e==="hbar"||e==="pyramid"){const l=Math.max(18,13*a.length+8),c=8;if(e==="pyramid"){const w=Math.max(1,gt(a[0].data),gt(a[1].data)),R=(568/2-52)/w;y+=`<line x1="340" y1="${c}" x2="340" y2="${c+v*l}" stroke="#c9d2dd"/>`,g.forEach((K,k)=>{const S=c+k*l+3,P=l-6,G=a[0].data[k]||0,W=a[1].data[k]||0;y+=s(48,S+P/2+4,K,{anchor:"end"}),y+=`<rect x="${(340-G*R).toFixed(1)}" y="${S}" width="${(G*R).toFixed(1)}" height="${P}" fill="${a[0].color}"><title>${q(K)} · ${q(a[0].name)}: ${M(G)}<\/title><\/rect><rect x="340" y="${S}" width="${(W*R).toFixed(1)}" height="${P}" fill="${a[1].color}"><title>${q(K)} · ${q(a[1].name)}: ${M(W)}<\/title><\/rect>`,G&&(y+=s(340-G*R-4,S+P/2+4,M(G),{anchor:"end",fill:"#33404f",weight:600})),W&&(y+=s(340+W*R+4,S+P/2+4,M(W),{fill:"#33404f",weight:600}))})}else{const r=Math.min(260,14+6.2*Math.max(...g.map(K=>K.length))),C=640-r-(a.some(K=>K.labels)?92:58),x=_t(Math.max(...a.map(K=>gt(K.data)))),w=C/x,R=(l-4)/a.length;for(const K of Yt(x)){const k=r+K*w;y+=s(k,c+v*l+14,M(K),{anchor:"middle",size:10})}g.forEach((K,k)=>{const S=c+k*l+2;y+=s(r-8,S+(l-4)/2+4,K,{anchor:"end"}),a.forEach((P,G)=>{const W=P.data[k]||0,ct=S+G*R;y+=`<rect x="${r}" y="${ct.toFixed(1)}" width="${(W*w).toFixed(1)}" height="${Math.max(1,R-1).toFixed(1)}" rx="2" fill="${P.colors?P.colors[k]:P.color}"><title>${q(K)} · ${q(P.name)}: ${u(P,k)}<\/title><\/rect>`,W&&(y+=s(r+W*w+4,ct+R/2+3.5,u(P,k),{fill:"#33404f",weight:600,size:10}))})})}o=c+v*l+24}else{const l=a.some(d=>d.y2),c=60,r=l?54:14,C=640-c-r,x=C/v,w=Math.max(...g.map(d=>d.length)),R=g.map(d=>an(d,t.wrap||(v>6?13:18))),K=v>12&&w*6>x-4?-35:0,k=Math.max(...R.map(d=>d.length)),S=t.id==="kvpnChart"?46:24,P=250,G=K?16+Math.min(150,w*5.4):10+k*13;o=S+P+G;const W=e==="stack100"||e==="area100",ct=t.pct&&W?100:_t(Math.max(...a.filter(d=>!d.y2).map(d=>gt(d.data)))),mt=l?Math.max(100,pn(Math.max(...a.filter(d=>d.y2).map(d=>gt(d.data))))):1,_=d=>S+P-d/ct*P,ft=d=>S+P-d/mt*P;if(Yt(ct,t.pct&&W).forEach((d,$)=>{const b=_(d);y+=($?"":`<line x1="${c}" y1="${b.toFixed(1)}" x2="${640-r}" y2="${b.toFixed(1)}" stroke="#c9d2dd"/>`)+s(c-6,b+3.5,t.pct?Math.round(d)+"%":M(d),{anchor:"end",size:10})}),l)for(let d=0;d<=4;d++)y+=s(640-r+6,ft(mt*d/4)+3.5,Math.round(mt*d/4)+"%",{size:10});t.yTitle&&(y+=s(11,S+P/2,t.yTitle,{anchor:"middle",size:10,rot:-90})),l&&t.y2Title&&(y+=s(632,S+P/2,t.y2Title,{anchor:"middle",size:10,rot:90}));const vt=a.filter(d=>!d.line&&!d.y2),h=a.filter(d=>d.line&&!d.y2),f=a.filter(d=>d.y2);g.forEach((d,$)=>{const b=c+x*($+.5);if(y+=K?s(b+4,S+P+12,d,{anchor:"end",size:10,rot:K}):R[$].map((m,N)=>s(b,S+P+15+N*13,m,{anchor:"middle",size:10})).join(""),W){const m=x*.8;let N=0;a.forEach(H=>{const B=H.data[$]||0;if(!B)return;const L=_(N+B),E=_(N);y+=`<rect x="${(b-m/2).toFixed(1)}" y="${L.toFixed(1)}" width="${m.toFixed(1)}" height="${Math.max(0,E-L-1).toFixed(1)}" fill="${H.color}"><title>${q(d)} · ${q(H.name)}: ${I(B)}%<\/title><\/rect>`,B>=5&&(y+=s(b,(E+L)/2+3.5,I(B)+"%",{anchor:"middle",fill:Ft(H.color),weight:600,size:9.5})),N+=B})}else if(vt.length){const m=x*.84,N=m/vt.length;vt.forEach((H,B)=>{const L=H.data[$]||0,E=b-m/2+B*N,A=_(L);y+=`<rect x="${(E+.5).toFixed(1)}" y="${A.toFixed(1)}" width="${Math.max(1,N-1).toFixed(1)}" height="${(S+P-A).toFixed(1)}" rx="2" fill="${H.colors?H.colors[$]:H.color}"><title>${q(d)} · ${q(H.name)}: ${u(H,$)}<\/title><\/rect>`;if(L&&N>=14){const lb=u(H,$),ix=t.id==="kvpnChart"?lb.indexOf(" ("):-1,ls=ix>0&&lb.length>16?(lb.slice(ix+1).includes(" · ")?[lb.slice(0,ix),...lb.slice(ix+1).split(" · ").map((p,pi)=>pi?"· "+p:p)]:[lb.slice(0,ix),lb.slice(ix+1)]):[lb],sz=t.id==="kvpnChart"?9:N<26?8.5:10,lh=sz+2;ls.forEach((ln,li)=>{y+=s(E+N/2,A-4-(ls.length-1-li)*lh,ln,{anchor:"middle",fill:"#33404f",weight:li===0?700:600,size:li===0?sz:Math.max(8,sz-.5)})})}})}}),h.forEach(d=>{const $=g.map((b,m)=>[c+x*(m+.5),_(d.data[m]||0)]);y+=`<polyline points="${$.map(b=>b[0].toFixed(1)+","+b[1].toFixed(1)).join(" ")}" fill="none" stroke="${d.color}" stroke-width="2"/>`+$.map((b,m)=>`<circle cx="${b[0].toFixed(1)}" cy="${b[1].toFixed(1)}" r="4" fill="${d.color}" stroke="#fff" stroke-width="1.5"><title>${q(g[m])} · ${q(d.name)}: ${u(d,m)}<\/title><\/circle>`).join("")}),f.forEach(d=>g.forEach(($,b)=>{const m=d.data[b];if(m==null)return;const N=c+x*(b+.5),H=ft(m);y+=`<circle cx="${N.toFixed(1)}" cy="${H.toFixed(1)}" r="6" fill="${d.color}" stroke="#fff" stroke-width="2"><title>${q(g[b])} · ${q(d.name)}: ${I(m)}%<\/title><\/circle>`+s(N,H-10,I(m)+"%",{anchor:"middle",weight:700,size:10,fill:"#33404f",halo:1})}))}const p=a.length>1?a:[];if(p.length){let l=20,c=o+6;for(const r of p){const C=32+r.name.length*6.6;l+C>630&&(l=20,c+=20),y+=(r.y2?`<circle cx="${l+6}" cy="${c+6}" r="5" fill="${r.color}"/>`:r.line?`<line x1="${l}" y1="${c+6}" x2="${l+14}" y2="${c+6}" stroke="${r.color}" stroke-width="2"/><circle cx="${l+7}" cy="${c+6}" r="3.5" fill="${r.color}"/>`:`<rect x="${l}" y="${c}" width="12" height="12" rx="2" fill="${r.color}"/>`)+s(l+18,c+10,r.name,{size:11}),l+=C}o=c+22}return`<svg viewBox="0 0 640 ${Math.ceil(o)}" width="100%" role="img" ${i}>${y}<\/svg>`}function ut(t,n){for(const e in n){const i=n[e];if(typeof i=="number")t[e]=(t[e]||0)+i;else if(Array.isArray(i)){const s=t[e]||(t[e]=i.map(()=>0));i.forEach((a,g)=>s[g]=(s[g]||0)+(a||0))}else i&&typeof i=="object"&&ut(t[e]||(t[e]={}),i)}return t}const j=(t,n)=>t&&t[n]||0,zt=(t,n,e)=>t&&t[n]&&t[n][e]||0;function Ut(t,n){const e={};for(const i of n)if(t&&t[i])for(const s in t[i])e[s]=(e[s]||0)+t[i][s];return e}function Rt(t){const n=t.C||{};return{total:t.t||0,alive:t.a||0,dead:t.d||0,unknown:t.unknown||0,missingDx:t.missingDx||0,artUnknown:t.artUnknown||0,connected:t.connected||0,missingArvStart:t.missingArvStart||0,ratio:t.d?(t.a/t.d).toFixed(2).replace(".",","):"–",ncomm:Object.keys(n).filter(e=>U(e)!==Y&&n[e][0]>0).length,unmapped:t.unm||0,dup:{t:(t.dup||[0,0,0]).reduce((e,i)=>e+i,0),CCCD:j(t.dup,0),CMND:j(t.dup,1),XNKD:j(t.dup,2)},raw:t.raw||0,artN:t.art||0,artPct:t.a?J(t.art||0,t.a):"—"}}const Et=t=>{const n=t.reduce((e,i)=>e+(i||0),0);return t.map(e=>`${M(e)} (${n?I(100*e/n):"0,0"}%)`)},Ot=t=>t.length?t[0]===t[t.length-1]?String(t[0]):`${t[0]}–${t[t.length-1]}`:"";function kt(t,n,e){return{id:t,type:"bar",yTitle:"Số ca",labels:n.map(i=>i.label??i),series:[{name:"Lũy tích",color:V.total,data:n.map(i=>e(i)[0])},{name:"Còn sống",color:V.alive,data:n.map(i=>e(i)[1])},{name:"Tử vong",color:V.dead,data:n.map(i=>e(i)[2]||0)}]}}function Tt(t,n,e,i,s){return{id:t,type:"stack100",pct:!0,yTitle:"Tỷ trọng (%)",labels:e,series:i.map((a,g)=>({name:a,color:s[g],data:e.map(v=>{const u=n&&n[v]||{},y=Object.values(u).reduce((o,p)=>o+p,0);return y?100*(u[a]||0)/y:0})}))}}function mn(t,n){var v,u,y;const e={},i=n.years,s=Rt(t),a=t.C||{};e.kvpnChart=(()=>{const kv=n.kvpn;if(!kv||kv.missing)return{id:"kvpnChart",type:"bar",...(kv&&kv.title?{title:kv.title}:{}),note:(kv&&kv.missingNote)||"Nhập số còn sống và số tử vong của cả nước hoặc khu vực để so sánh",periodNote:"Tính tại "+n.lifeDate,labels:[],series:[]};const md=kv.mode||(n.vien?"VIEN":"TINH"),sr=[],ld=[s.alive,s.dead];if(md==="TINH"&&(kv.national||kv.region)){const hN=Boolean(kv.national&&kv.national.hasData),hR=Boolean(kv.region&&kv.region.hasData);hN&&sr.push({name:kv.national.label||"Cả nước",color:O.cmpNational,data:[kv.national.alive,kv.national.dead]});if(hR){const rd=[kv.region.alive,kv.region.dead],rs={name:kv.region.label||"Khu vực",color:O.cmpRegion,data:rd};hN&&(rs.labels=rd.map((o,p)=>{const nv=p?kv.national.dead:kv.national.alive;return M(o)+(nv?` (${I(100*o/nv)}% cả nước)`:"")}));sr.push(rs)}sr.push({name:kv.localName||"Tỉnh (theo bộ lọc)",color:O.cmpLocal,data:ld,labels:ld.map((o,p)=>{const ps=[];if(hR){const rv=p?kv.region.dead:kv.region.alive;rv&&ps.push(`${I(100*o/rv)}% khu vực`)}if(hN){const nv=p?kv.national.dead:kv.national.alive;nv&&ps.push(`${I(100*o/nv)}% cả nước`)}return M(o)+(ps.length?` (${ps.join(" · ")})`:"")})})}else if(md==="VIEN"&&kv.national){sr.push({name:kv.national.label||"Cả nước",color:O.cmpNational,data:[kv.national.alive,kv.national.dead]}),sr.push({name:kv.localName||"Khu vực của Viện (theo bộ lọc)",color:O.cmpLocal,data:ld,labels:ld.map((o,p)=>{const nv=p?kv.national.dead:kv.national.alive;return M(o)+(nv?` (${I(100*o/nv)}% cả nước)`:"")})})}else{const ref=kv.region||kv.national||{label:kv.name,alive:kv.ka,dead:kv.kd};sr.push({name:ref.label||kv.name,color:O.cmpNational,data:[ref.alive,ref.dead]}),sr.push({name:kv.localName||"Địa phương (theo bộ lọc)",color:O.cmpLocal,data:ld,labels:ld.map((o,p)=>{const rv=p?ref.dead:ref.alive;return M(o)+(rv?` (${I(100*o/rv)}%)`:"")})})}return{id:"kvpnChart",type:"bar",...(kv.title?{title:kv.title}:{}),yTitle:"Số ca",periodNote:kv.periodNote||("Tính tại "+n.lifeDate),warnNote:kv.warnNote||"",labels:["Còn sống","Tử vong"],series:sr}})(),e.overviewChart={id:"overviewChart",type:"bar",labels:["Lũy tích","Còn sống","Tử vong"],series:[{name:"Số ca",color:V.total,colors:[V.total,V.alive,V.dead],data:[s.total,s.alive,s.dead]}]};{const o=n.vien?t.P||{}:t.R||{},p=Object.keys(o).filter(l=>!n.vien||l!==Y).sort((l,c)=>o[c][0]-o[l][0]||z(l,c));e.regionChart=kt("regionChart",p.map(l=>({k:l,label:n.vien?bt(l):l})),l=>o[l.k])}{const years=i.slice(-2),pairs=years.map(year=>[j(t.ny,year),j(t.dy,year)]);e.periodCompare={id:"periodCompare",type:"bar",yTitle:"Số ca",labels:["Số HIV mới phát hiện","Tử vong"],series:years.map((year,index)=>({name:n.period.yearLabel(year),color:index===years.length-1?O.blue:O.pale,data:pairs[index],...(index===1&&n.period.yearLabel(year)===year?{labels:pairs[index].map((value,metric)=>{const previous=pairs[0][metric];return M(value)+(previous?" ("+(value>=previous?"+":"")+I(100*(value-previous)/previous)+"%)":"")})}:{})}))}}{const o=i.map(l=>j(t.ny,l)),p=i.map(l=>j(t.dy,l));e.trend={id:"trend",type:"bar",yTitle:"Số ca",y2Title:"TV/MPH (%)",labels:i,series:[{name:"Mới phát hiện",color:V.total,data:o},{name:"Tử vong",color:V.dead,data:p},{name:"Tỷ lệ tử vong/mới phát hiện (%)",color:O.violet,y2:1,data:o.map((l,c)=>l?100*p[c]/l:null)}]}}{const o=i.map(c=>j(t.ny,c)),p=i.map(c=>j(t.het,c)),l=i.map(c=>j(t.msm,c));e.riskTrend={id:"riskTrend",type:"combo",yTitle:"Số ca",labels:i,series:[{name:"Tổng số MPH",color:O.pale,data:o},{name:"Tình dục khác giới",color:O.orange,line:1,data:p},{name:"MSM",color:O.aqua,line:1,data:l},{name:"Các nhóm còn lại",color:O.violet,line:1,data:o.map((c,r)=>Math.max(0,c-p[r]-l[r]))}]}}if(n.vien){const o=n.bench||t,p=o.P||{},l=(c,r)=>{const C=r.map(x=>Object.keys(p).find(w=>Z(w)===Z(x))).filter(Boolean);return kt(c,C.map(x=>({k:x,label:bt(x)})),x=>p[x.k])};e.topHigh=l("topHigh",["TP. Hồ Chí Minh","Đồng Nai","Tây Ninh"]),e.topLow=l("topLow",["Cần Thơ","An Giang","Cà Mau","Đồng Tháp","Vĩnh Long"])}else{const o=Object.keys(a).filter(c=>U(c)!==Y&&a[c][0]>0),p=[...o].sort((c,r)=>a[r][0]-a[c][0]||z(c,r)).slice(0,5),l=[...o].sort((c,r)=>a[c][0]-a[r][0]||z(c,r)).slice(0,5);e.topHigh=kt("topHigh",p.map(c=>({k:c,label:U(c)})),c=>a[c.k]),e.topLow=kt("topLow",l.map(c=>({k:c,label:U(c)})),c=>a[c.k])}{const o=n.vien?t.nyP||{}:t.nyC||{},p={};for(const r in o)U(r)===Y||r===Y||(p[r]=(n.vien?(u=(v=t.P)==null?void 0:v[r])==null?void 0:u[0]:(y=a[r])==null?void 0:y[0])||0);const l=Q(p).map(r=>r[0]).slice(0,n.vien?99:5),c=dt(i.length);e.communeTrend={id:"communeTrend",type:"bar",yTitle:"Số ca",labels:l.map(r=>n.vien?bt(r):U(r)),series:i.map((r,C)=>({name:r,color:c[C],data:l.map(x=>zt(o,x,r))}))}}e.sexNew=Tt("sexNew",t.sx,i,["Nam","Nữ"],[O.blue,O.magenta]),e.ageChart=Tt("ageChart",t.ag,i,ht,dt(ht.length));{const o=Tt("routeChart",t.rt,i,qt,qt.map(p=>ln[p]));o.type="area100",e.routeChart=o}const g=Ut(t.rk,i);e.riskChart={id:"riskChart",type:"treemap",title:`Số HIV mới phát hiện theo nhóm đối tượng${i.length?` (${Ot(i)})`:""}`,items:Q(g).filter(o=>o[1]>0).map(([o,p])=>[st(o),p]),labels:[],series:[]};{const o=Q(g).slice(0,5).map(c=>c[0]),p=[...o,"Các đối tượng khác"],l=dt(i.length);e.riskTrend2={id:"riskTrend2",type:"bar",yTitle:"Số ca",wrap:12,labels:p.map(c=>c==="Các đối tượng khác"?c:st(c)),series:i.map((c,r)=>({name:c,color:l[r],data:p.map(C=>C==="Các đối tượng khác"?Object.entries((t.rk||{})[c]||{}).filter(([x])=>!o.includes(x)).reduce((x,[,w])=>x+w,0):zt(t.rk,c,C))}))}}e.aliveAgeSex={id:"aliveAgeSex",type:"pyramid",labels:ot,series:[{name:"Nữ",color:O.magenta,data:ot.map(o=>j(t.py,o+"|F"))},{name:"Nam",color:O.blue,data:ot.map(o=>j(t.py,o+"|M"))}]};{const o=Q(t.eth||{}).slice(0,12);e.aliveEthnicity={id:"aliveEthnicity",type:"bar",labels:o.map(p=>p[0]),series:[{name:"Còn sống",color:V.alive,data:o.map(p=>p[1])}]}}{const o=Q(t.ar||{});e.aliveRisk={id:"aliveRisk",type:"hbar",labels:o.map(p=>st(p[0])),series:[{name:"Còn sống",color:V.alive,data:o.map(p=>p[1]),labels:Et(o.map(p=>p[1]))}]}}e.deadAge=Tt("deadAge",t.da,i,ot,dt(ot.length));{const o=Q(t.dr||{});e.deadRisk={id:"deadRisk",type:"hbar",labels:o.map(p=>st(p[0])),series:[{name:"Tử vong",color:V.dead,data:o.map(p=>p[1]),labels:Et(o.map(p=>p[1]))}]}}{let o=Q(t.dc||{});if(o.length>10){const l=o.slice(9).reduce((c,r)=>c+r[1],0);o=[...o.slice(0,9),["Nguyên nhân khác",l]]}const p=!n.has||n.has.deathCause;e.deadCause={id:"deadCause",type:"hbar",note:p?"":"Không có trường Nguyên nhân tử vong trong file HIV INFO",labels:p?o.map(l=>l[0]):[],series:[{name:"Tử vong",color:V.dead,data:p?o.map(l=>l[1]):[],labels:p?Et(o.map(l=>l[1])):[]}]}}return e}function Rn(t,n){const e=n.years,i=Rt(t),s=[],a=t.C||{};s.push({title:"1. Tổng quan",headers:["Chỉ số","Giá trị"],rows:[["HIV lũy tích",i.total],["Còn sống",i.alive],["Tử vong",i.dead],["Tỷ số còn sống/tử vong",i.ratio],["Số xã/phường",i.ncomm],["Chưa xác định địa bàn",Object.keys(a).filter(c=>U(c)===Y).reduce((c,r)=>c+a[r][0],0)],["Số bản ghi trùng đã gộp",i.dup.t],["Còn sống đang điều trị/chuyển đi",i.artN],["Tỷ lệ đang điều trị ARV",i.artPct]]}),s.push({title:"2. HIV mới phát hiện và tử vong theo năm (kỳ: "+n.mText+")",headers:["Năm","Mới phát hiện","Tử vong","TV/MPH"],rows:e.map(c=>{const r=j(t.ny,c),C=j(t.dy,c);return[c,r,C,r?(C/r).toFixed(3).replace(".",","):"—"]})});const g=(c,r,C,x=w=>w)=>s.push({title:c,headers:["Nhóm",...e.flatMap(w=>[w+" n",w+" %"])],rows:C.map(w=>[x(w),...e.flatMap(R=>{const K=(r||{})[R]||{},k=Object.values(K).reduce((P,G)=>P+G,0),S=K[w]||0;return[S,k?I(100*S/k)+"%":"0,0%"]})])}),v=c=>[...new Set(e.flatMap(r=>Object.keys((c||{})[r]||{})))];g("3. Ca mới theo giới tính",t.sx,v(t.sx).sort(z)),g("4. Ca mới theo nhóm tuổi",t.ag,ht),g("5. Ca mới theo đường lây",t.rt,qt),g("6. Ca mới theo nhóm đối tượng",t.rk,Q(Ut(t.rk,e)).map(c=>c[0]),st);const u=n.vien?"Tỉnh/TP":"Xã/Phường",y=n.vien?t.P||{}:a,o=Object.keys(y).filter(c=>U(c)!==Y&&c!==Y),p=c=>[n.vien?c:U(c),y[c][0],y[c][1],y[c][2]||0];s.push({title:`7. Top 5 ${u.toLowerCase()} cao nhất`,headers:[u,"Lũy tích","Còn sống","Tử vong"],rows:[...o].sort((c,r)=>y[r][0]-y[c][0]).slice(0,5).map(p)}),s.push({title:`8. 5 ${u.toLowerCase()} thấp nhất`,headers:[u,"Lũy tích","Còn sống","Tử vong"],rows:[...o].sort((c,r)=>y[c][0]-y[r][0]).slice(0,5).map(p)});const l=c=>{const r=Q(c||{}),C=r.reduce((x,w)=>x+w[1],0);return r.map(([x,w])=>[x,w,J(w,C)])};return s.push({title:"9. Người còn sống theo nhóm đối tượng",headers:["Nhóm đối tượng","Số ca","Tỷ lệ"],rows:l(t.ar).map(([c,r,C])=>[st(c),r,C])}),g("10. Tử vong theo nhóm tuổi (năm tử vong)",t.da,ot),s.push({title:"11. Tử vong theo nhóm đối tượng",headers:["Nhóm đối tượng","Số ca","Tỷ lệ"],rows:l(t.dr).map(([c,r,C])=>[st(c),r,C])}),s.push({title:"12. Tử vong theo nguyên nhân tử vong",headers:["Nguyên nhân tử vong","Số ca","Tỷ lệ"],rows:n.has&&!n.has.deathCause?[]:l(t.dc)}),s}const fn=t=>typeof t=="number"?M(t):q(t??""),En=t=>`<section class="card reportCard"><h3>${q(t.title)}<\/h3><div class="tw"><table class="tbl"><thead><tr>${t.headers.map(n=>`<th>${q(n)}<\/th>`).join("")}<\/tr><\/thead><tbody>${t.rows.length?t.rows.map(n=>`<tr>${n.map(e=>`<td>${fn(e)}<\/td>`).join("")}<\/tr>`).join(""):`<tr><td colspan="${t.headers.length}" class="note">Không có số liệu<\/td><\/tr>`}<\/tbody><\/table><\/div><\/section>`,St=["Thiếu cả CMND/CCCD","Thiếu Xã/Phường hiện tại","Thiếu Hiện trạng cư trú – Tỉnh hiện tại","Thiếu Hiện trạng cư trú – Tỉnh thường trú","Thiếu thông tin dân tộc","Thiếu/Không rõ đối tượng","Thiếu/không có/không rõ đường lây hoặc đường lây không hợp lý"],Jt=["Không có thực tế nhưng có số CCCD/CMND/BHYT","Đối tượng nguy cơ không phù hợp với đường lây truyền","Ngày bắt đầu điều trị ARV trước ngày XN khẳng định","Tình trạng AIDS nhưng thiếu ngày chẩn đoán AIDS","Ngày tử vong trước ngày XN khẳng định","Có ngày tử vong nhưng trạng thái vẫn còn sống","Phụ nữ mang thai nhưng giới tính không phải nữ","MSM nhưng giới tính không phải nam","Thiếu ngày XN khẳng định hoặc có ngày sau ngày xuất dữ liệu","Năm sinh không hợp lệ","HTCT “Đang điều trị không yêu cầu rà soát” nhưng trạng thái điều trị hiện tại không phải Đang điều trị/Chuyển đi","Trạng thái điều trị hiện tại là Tử vong nhưng người nhiễm còn sống","HTCT “Đang điều trị” (tỉnh hiện tại/thường trú) nhưng người nhiễm đã tử vong","HTCT “Không có thực tế” nhưng người nhiễm đã tử vong (có ngày tử vong)"],vn=t=>t==null||!isFinite(t)?"":t>=20?" qHeat4":t>=10?" qHeat3":t>=5?" qHeat2":t>0?" qHeat1":"",Mt=t=>!isFinite(t)||t<=0?"":t>=20?"c4":t>=10?"c3":t>=5?"c2":"c1";function X(t,n,e,i){if(n===null)return`<div class="qCard"><div class="qLabel">${t}<\/div><div class="qNA">Không có trường dữ liệu<\/div><\/div>`;if(e){const s=100*n/e;return`<div class="qCard${vn(s)}"><div class="qLabel">${t}<\/div><div class="qPct">${I(s)}%<\/div><div class="qCount">${M(n)} trên ${M(e)} hồ sơ<\/div><\/div>`}return`<div class="qCard"><div class="qLabel">${t}<\/div><div class="qValue">${M(n)}<\/div>${i?`<div class="qSub">${i}<\/div>`:""}<\/div>`}const lt=(t,n)=>`<section class="card qSection"><div class="qTitle">${t}<\/div>${n}<\/section>`;function Zt(t){return Object.entries(t.sites||{}).map(([n,e])=>{const[i,s]=n.split("");return{site:i,year:s,n:e}}).sort((n,e)=>{const i=Number(n.year),s=Number(e.year);return isFinite(i)&&isFinite(s)&&s!==i?s-i:e.n-n.n||z(n.site,e.site)}).slice(0,10)}function Qt(t,n){return Object.entries(t.cq||{}).filter(([,e])=>e[4]>0).sort((e,i)=>i[1][4]-e[1][4]||i[1][0]-e[1][0]).slice(0,10).map(([e,i])=>({commune:U(e),region:n&&n[e]||"Chưa mapping",alive:i[0],missId:i[1],missRoute:i[2],resReview:i[3],flag:i[4]}))}function jt(t,n,e){const i=e?e.reduce((a,g)=>{var v;return(((v=t.casY)==null?void 0:v[g])||[]).forEach((u,y)=>a[y]+=u||0),a},[0,0,0,0,0]):t.cas||[0,0,0,0,0],s=[!0,n.consentRecent,n.rapidRecent,n.rapidRecent,n.recent];return{id:"qualityRecentChart",type:"bar",labels:["Mới phát hiện","Đồng ý làm XNNM","Được làm XNNM","RTRI (+)","RITA (+)"],series:[{name:"Số ca",color:O.navy,data:i.map((a,g)=>s[g]?a:0),labels:i.map((a,g)=>s[g]?M(a):"Không có trường")}]}}const yn=t=>Object.keys(t.casY||{}).filter(n=>/^\\d{4}$/.test(n)).sort();function $n(t,n,e,i){const s=t.querySelector(".qCasYear");if(!s)return;const a=new pt(s,"Năm phát hiện",()=>{e.sel=a.isAll()?null:new Set(a.sel),i(a.isAll()?null:[...a.sel])}),g=yn(n);if(a.setOptions(g.slice().reverse().map(v=>({v,t:v}))),e.sel){const v=g.filter(u=>e.sel.has(u));v.length&&v.length<g.length?(a.sel=new Set(v),a.draw()):e.sel=null}return e.sel?[...e.sel]:null}function bn(t,n,e,i,s,a){const g=t.n||0,v=t.al||0,u=t.dup||[0,0,0],y=u[0]+u[1]+u[2];let o=lt("Gộp trùng 3 bước — loại trước khi tạo dữ liệu đã lọc trùng",`<div class="qGrid">${[X("Tổng số bản ghi trùng đã loại",y,null,`Dữ liệu thô ${M(g)} → đã lọc trùng ${M(n.t||0)}`),X("1. Loại trùng bước CCCD",u[0],null,"Họ tên + Giới tính + Năm sinh + CCCD"),X("2. Loại trùng bước CMND",u[1],null,"Họ tên + Giới tính + Năm sinh + CMND"),X("3. Loại trùng bước XNKĐ",u[2],null,"Họ tên + Giới tính + Năm sinh + Ngày XNKĐ"),X("Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh",t.conf||0,g),X("Nghi trùng (cờ HIV INFO)",e.suspectedDuplicate?t.susp||0:null,g),X("Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)",t.anyF||0,g),X("Hồ sơ còn sống có ít nhất 1 cờ (lỗi logic hoặc trùng)",t.alAnyF||0,v)].join("")}<\/div>`);const p=[e.cmnd||e.cccd,e.communeCurrent,e.resCurrent,e.resPermanent,e.ethnicity,e.risk,e.route],l=t.miss||[],c=[X("1. "+St[0],p[0]?j(l,0):null,v),e.cccd?X("2. Sai định dạng CCCD",t.cin||0,t.cpres||0):X("2. Sai định dạng CCCD",null)];for(let k=1;k<7;k++)c.push(X(`${k+2}. ${St[k]}`+(k===6?zzTip(zzTipRoute):""),p[k]?j(l,k):null,v));o+=lt("A. Thiếu thông tin (trong số còn sống)",`<div class="qGrid">${c.join("")}<\/div>`);const r=e.rapidRecent&&e.risk?`<div class="qCard"><div class="qLabel">1. Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM${zzTip(zzTipTB)}<\/div><div class="qValue">${J((t.xn||[])[1]||0,(t.xn||[])[0]||0)}<\/div><div class="qSub">${M((t.xn||[])[1]||0)} / ${M((t.xn||[])[0]||0)} hồ sơ được làm XNNM (đã lọc trùng)<\/div><\/div>`:X("1. Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM"+zzTip(zzTipTB),null),C=jt(n,e,a);let x;if(!e.bloodSite||!e.consentRecent)x=\'<div class="qTableWrap"><div class="qNA">Không có trường Nơi lấy máu / Đồng ý XNNM<\/div><\/div>\';else{const k=Zt(t);x=`<div class="qTableWrap"><div class="miniTitle">3. Những nơi thực hiện XNNM ở BN Lao/nghi ngờ AIDS<\/div>${k.length?`<table class="tbl"><thead><tr><th>Nơi lấy máu<\/th><th>Năm phát hiện<\/th><th>Số ca được XNNM<\/th><\/tr><\/thead><tbody>${k.map(S=>`<tr><td>${q(S.site)}<\/td><td>${q(S.year)}<\/td><td>${M(S.n)}<\/td><\/tr>`).join("")}<\/tbody><\/table>`:\'<div class="note">Không có ca phù hợp.<\/div>\'}<\/div>`}o+=lt("B. Tình hình thực hiện xét nghiệm nhiễm mới",`<div class="qPair">${r}<div class="qCard"><div class="qLabel">2. Tình hình thực hiện XNNM (ca mới sau loại trùng)<\/div><div class="qYearRow"><span>Năm phát hiện (năm XNKĐ)<\/span><div class="qCasYear"><\/div><\/div>${s(C)}<\/div><\/div>${x}<div class="qGrid">${e.rapidRecent&&e.recent?X("4. Số RTRI (+) thiếu kết luận nhiễm mới"+zzTip(zzTipRB),(t.xn||[])[3]||0,(t.xn||[])[2]||0):X("4. Số RTRI (+) thiếu kết luận nhiễm mới",null)}<\/div>`);const w=[e.resCurrent||e.resPermanent,e.risk&&e.route,e.arv&&e.dx,e.aidsStatus&&e.aidsDate,e.death&&e.dx,e.death&&e.status,e.risk&&e.sex,e.risk&&e.sex,e.dx,e.birth,e.artStatus&&(e.resCurrent||e.resPermanent),e.artStatus&&e.status,e.status&&(e.resCurrent||e.resPermanent),e.status&&e.death&&(e.resCurrent||e.resPermanent)];o+=lt("C. Lỗi logic (mẫu số: hồ sơ thô còn sống; riêng mục 13–14 liên quan tử vong: toàn bộ hồ sơ thô)",`<div class="qGrid">${Jt.map((k,S)=>X(`${S+1}. ${k}`+(S===1?zzTip(zzTipRR):""),w[S]?j(zzAll.has(S)?t.lgT:t.lg,S):null,zzAll.has(S)?g:v)).join("")}${X("Hồ sơ có ít nhất 1 lỗi logic",t.lgAny||0,v)}<\/div>`);const R=Qt(t,i);return o+=lt("C1. Top 10 xã/phường có vấn đề chất lượng dữ liệu",e.communeCurrent?R.length?`<div class="qTableWrap"><table class="tbl"><thead><tr><th>Xã/Phường<\/th><th>Khu vực<\/th><th>Còn sống<\/th><th>% thiếu CMND/CCCD<\/th><th>% thiếu/không rõ/không hợp lý đường lây<\/th><th>% HTCT cần rà soát<\/th><th>Hồ sơ có cờ<\/th><th>% có cờ<\/th><\/tr><\/thead><tbody>${R.map(k=>{const S=[k.missId,k.missRoute,k.resReview,k.flag].map(P=>100*P/k.alive);return`<tr><td>${q(k.commune)}<\/td><td>${q(k.region)}<\/td><td>${M(k.alive)}<\/td><td class="${Mt(S[0])}">${I(S[0])}%<\/td><td class="${Mt(S[1])}">${I(S[1])}%<\/td><td class="${Mt(S[2])}">${I(S[2])}%<\/td><td>${M(k.flag)}<\/td><td class="${Mt(S[3])}"><b>${I(S[3])}%<\/b><\/td><\/tr>`}).join("")}<\/tbody><\/table><\/div>`:\'<div class="qTableWrap"><div class="note">Không có xã/phường có cờ lỗi trong dữ liệu đang đánh giá.<\/div><\/div>\':\'<div class="qTableWrap"><div class="qNA">Không có trường Xã/Phường hiện tại<\/div><\/div>\'),o+=lt("D. Thời gian chuyển GSCB — ca mới 12 tháng gần nhất",`<div class="qGrid">${["≤7 ngày","8–30 ngày","31–90 ngày",">90 ngày"].map((k,S)=>e.transferSurveillanceDate&&e.dx?X(k,j(t.dl,S),t.dln||0):X(k,null)).join("")}<\/div>`),o}function On(t,n,e){const i=[],s=t.al||0,a=t.dup||[0,0,0];i.push({title:"13. Gộp trùng 3 bước",headers:["Chỉ số","Số hồ sơ"],rows:[["Tổng số bản ghi trùng đã loại",a[0]+a[1]+a[2]],["Bước 1: CCCD",a[0]],["Bước 2: CMND",a[1]],["Bước 3: Ngày XNKĐ",a[2]],["Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh",t.conf||0]]});const g=[n.cmnd||n.cccd,n.communeCurrent,n.resCurrent,n.resPermanent,n.ethnicity,n.risk,n.route],v=[[St[0],g[0]?j(t.miss,0):null,s],["Sai định dạng CCCD",n.cccd?t.cin||0:null,t.cpres||0],...St.slice(1).map((u,y)=>[u,g[y+1]?j(t.miss,y+1):null,s])];return i.push({title:"14. Thiếu thông tin trong số còn sống",headers:["Chỉ số","Số hồ sơ","Mẫu số","Tỷ lệ"],rows:v.map(([u,y,o])=>y===null?[u,"Không có trường","—","—"]:[u,y,o,J(y,o)])}),i.push({title:"15. Xét nghiệm nhiễm mới – Lao/nghi ngờ AIDS (chẩn đoán từ 2017)",headers:["Chỉ số","Số hồ sơ"],rows:[["Lao/nghi ngờ AIDS còn sống",t.tb||0],["Đồng ý XNNM = Có",n.consentRecent?t.tbc||0:"Không có trường"],["Tỷ lệ đồng ý XNNM",n.consentRecent?J(t.tbc||0,t.tb||0):"—"]]}),n.bloodSite&&n.consentRecent&&i.push({title:"16. Top 10 nơi lấy máu – Lao/nghi ngờ AIDS đồng ý XNNM",headers:["Nơi lấy máu","Năm phát hiện","Số ca"],rows:Zt(t).map(u=>[u.site,u.year,u.n])}),i.push({title:"17. Lỗi logic và cờ chất lượng (dữ liệu thô; mục 1–12 trong số còn sống, mục 13–14 trên toàn bộ hồ sơ)",headers:["Chỉ số","Số hồ sơ"],rows:[...Jt.map((u,y)=>[`${y+1}. ${u}`+(zzAll.has(y)?" (toàn bộ hồ sơ thô)":""),j(zzAll.has(y)?t.lgT:t.lg,y)]),["Hồ sơ có ít nhất 1 lỗi logic",t.lgAny||0],["Hồ sơ dữ liệu thô có ít nhất 1 cờ (lỗi logic hoặc trùng)",t.anyF||0]]}),n.communeCurrent&&i.push({title:"18. Top 10 xã/phường có vấn đề chất lượng dữ liệu",headers:["Xã/Phường","Khu vực","Còn sống","% thiếu CMND/CCCD","% thiếu/không rõ/không hợp lý đường lây","% HTCT cần rà soát","Hồ sơ có cờ","% có cờ"],rows:Qt(t,e).map(u=>[u.commune,u.region,u.alive,J(u.missId,u.alive),J(u.missRoute,u.alive),J(u.resReview,u.alive),u.flag,J(u.flag,u.alive)])}),n.transferSurveillanceDate&&n.dx&&i.push({title:"19. Thời gian chuyển GSCB – ca mới 12 tháng gần nhất",headers:["Thời gian chuyển GSCB","Số ca","Tỷ lệ"],rows:["≤7 ngày","8–30 ngày","31–90 ngày",">90 ngày"].map((u,y)=>[u,j(t.dl,y),J(j(t.dl,y),t.dln||0)])}),i}function Cn(t,n){if(!n||n.isAll())return null;const e=n.selectedTexts(),i=n.opts.filter(s=>!n.sel.has(s.v)).map(s=>s.t);return i.length&&i.length<=2&&i.length<e.length?[t,"Loại ca "+i.join(", ")]:[t,e.length<=3?e.join(", "):`${e.slice(0,3).join(", ")} và ${e.length-3} mục khác`]}function xn(t,n,e){return`Số liệu chốt đến <b>${q(t)}<\/b> · ${n.map(([i,s])=>`${q(i)}: <b>${q(s)}<\/b>`).join(" · ")} · Số bản ghi trùng: <b>${M(e.t)}<\/b> (CCCD ${M(e.CCCD)}, CMND ${M(e.CMND)}, Ngày XNKĐ ${M(e.XNKD)})`}class pt{constructor(n,e,i){this.host=n,this.name=e,this.onChange=i,this.opts=[],this.sel=new Set,this.q="",n.classList.add("ms"),n.innerHTML=\'<button type="button" class="msBtn"><span class="t"><\/span><span class="c">▼<\/span><\/button><div class="msMenu"><input class="msSearch" placeholder="Tìm…" hidden><div class="msList"><\/div><\/div>\',this.btn=n.querySelector(".msBtn"),this.list=n.querySelector(".msList"),this.search=n.querySelector(".msSearch"),this.btn.onclick=s=>{s.stopPropagation();const a=!n.classList.contains("open");document.querySelectorAll(".ms.open").forEach(g=>g.classList.remove("open")),a&&(n.classList.add("open"),this.search.hidden||this.search.focus())},n.querySelector(".msMenu").onclick=s=>s.stopPropagation(),this.search.oninput=()=>{this.q=Z(this.search.value),this.draw()},this.list.onchange=s=>{const a=s.target;if(a.tagName!=="INPUT")return;const g=this.visible();a.dataset.all?a.checked?g.forEach(v=>this.sel.add(v.v)):g.forEach(v=>this.sel.delete(v.v)):a.checked?this.sel.add(this.opts[+a.dataset.i].v):this.sel.delete(this.opts[+a.dataset.i].v),this.draw(),this.onChange()},pt.bound||(pt.bound=1,document.addEventListener("click",()=>document.querySelectorAll(".ms.open").forEach(s=>s.classList.remove("open"))),document.addEventListener("keydown",s=>{s.key==="Escape"&&document.querySelectorAll(".ms.open").forEach(a=>a.classList.remove("open"))}))}visible(){return this.q?this.opts.filter(n=>n.k.includes(this.q)):this.opts}setOptions(n){const e=this.isFullSel(),i=this.sel;this.opts=n.map(a=>({...a,k:Z(a.t+" "+(a.s||""))}));const s=new Set(n.map(a=>a.v));e?this.sel=new Set(s):(this.sel=new Set([...i].filter(a=>s.has(a))),!this.sel.size&&i.size&&(this.sel=new Set(s))),this.search.hidden=n.length<=8,this.draw()}isFullSel(){return!this.opts.length||this.sel.size===this.opts.length}isAll(){return this.sel.size===0||this.sel.size===this.opts.length}active(){return this.isAll()?null:this.sel}reset(){this.sel=new Set(this.opts.map(n=>n.v)),this.q="",this.search.value="",this.draw()}label(){const n=this.sel.size,e=this.opts.length;if(!e)return"(Không có dữ liệu)";if(n===e)return`Tất cả (${e})`;if(!n)return"Chưa chọn — hiển thị tất cả";const i=this.opts.filter(s=>!this.sel.has(s.v));if(i.length<=2&&i.length<n)return"Loại "+i.map(s=>s.t).join(", ");if(n===1){const s=this.opts.find(a=>this.sel.has(a.v));return s?s.t:"1 mục"}return`${n}/${e} mục đã chọn`}selectedTexts(){return this.opts.filter(n=>this.sel.has(n.v)).map(n=>n.t)}draw(){const n=this.visible(),e=n.filter(g=>this.sel.has(g.v)).length;let i=`<label class="all"><input type="checkbox" data-all="1" ${n.length&&e===n.length?"checked":""}> ${this.q?"Tất cả kết quả tìm":"Tất cả"}<\/label>`;for(const g of n)i+=`<label><input type="checkbox" data-i="${this.opts.indexOf(g)}" ${this.sel.has(g.v)?"checked":""}> <span>${q(g.t)}${g.s?` <span class="sub">${q(g.s)}<\/span>`:""}<\/span><\/label>`;this.list.innerHTML=i;const s=this.list.querySelector("[data-all]");s&&(s.indeterminate=e>0&&e<n.length);const a=this.label();this.btn.querySelector(".t").textContent=a,this.btn.title=a,this.host.classList.toggle("part",!this.isAll())}}function tn(t,n,e,i,s,a,g,wrap=false){t.querySelector(".ra")||(t.innerHTML=\'<div class="track"><\/div><div class="fill"><\/div><span class="val a"><\/span><span class="val b"><\/span><input type="range" step="1" class="ra"><input type="range" step="1" class="rb">\');const v=t.querySelector(".ra"),u=t.querySelector(".rb"),y=t.querySelector(".fill"),o=t.querySelector(".val.a"),p=t.querySelector(".val.b");v.min=u.min=n,v.max=u.max=e,[v.value,u.value]=i();const l=()=>{const[r,C]=i(),x=Math.max(1,e-n),w=(r-n)/x*100,R=(C-n)/x*100;y.style.left=(r>C?0:w)+"%",y.style.width=(r>C?100:R-w)+"%",y.style.background=r>C?"linear-gradient(to right,var(--acc) 0 "+R+"%,transparent "+R+"% "+w+"%,var(--acc) "+w+"% 100%)":"",v.style.transform=r===C?"translateY(-6px)":"",u.style.transform=r===C?"translateY(6px)":"",o.style.left=w+"%",p.style.left=R+"%",o.textContent=a(r),p.textContent=r===C?"":a(C)},c=r=>{let C=+v.value,x=+u.value;!wrap&&C>x&&(r==="a"?(x=C,u.value=x):(C=x,v.value=C)),s(C,x),l(),g()};v.oninput=()=>c("a"),u.oninput=()=>c("b"),t._paint=()=>{[v.value,u.value]=i(),l()},l()}async function kn(t){if(t.dataset.ready)return;t.dataset.ready=1;const n=t.querySelector("script.hivx-data");if(n)return nn(t,JSON.parse(n.textContent));const e=t.querySelector("script.hivx-gz"),i=t.querySelector(".hx-body");try{if(typeof DecompressionStream>"u")throw Error("Trình duyệt quá cũ: cần Chrome/Edge 80+, Firefox 113+ hoặc Safari 16.4+.");i.innerHTML=\'<div class="note">Đang tải số liệu…<\/div>\';const s=atob(e.textContent.trim()),a=new Uint8Array(s.length);for(let v=0;v<s.length;v++)a[v]=s.charCodeAt(v);const g=await new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream("gzip"))).text();nn(t,JSON.parse(g))}catch(s){i.innerHTML=`<div class="note">Không mở được số liệu: ${q(s.message||s)}<\/div>`}}function nn(t,n){const e=n.opt,i=h=>t.querySelector(h),s={y1:n.y1,y2:n.y2,m1:n.m1||1,m2:n.m2||12,comparison:n.comparison||"same"},a=[["p","Tỉnh/TP","Tỉnh/TP hiện tại"],["rg","Khu vực","Khu vực (tỉnh cũ)"],["k","Xã/Phường","Xã/Phường hiện tại"],["r","Cư trú","Hiện trạng cư trú"],["s","Giới tính","Giới tính"],["a","Nhóm tuổi","Nhóm tuổi"],["o","Đối tượng","Đối tượng"]],g=["p","rg","k"],v=["r","s","a","o"];for(const h of n.units){const f=n.cm[h.c];h.k=f.k,h.p=f.p,h.rg=f.rg,h.rk=f.rk,v.forEach((m,N)=>h[m]=n.dims[m][h.d[N]]);for(const d of [h.A,h.same].filter(Boolean)){const $=d.ny||{},b=m=>{const N={};for(const H in $)N[H]={[m]:$[H]};return N};d.sx=b(h.s),d.ag=b(h.a),d.rk=b(h.o),/tình dục khác giới/i.test(h.o)&&(d.het={...$}),h.o==="MSM"&&(d.msm={...$})}}const u=Object.fromEntries(n.fixedAll||[]);let y=`<h2 class="hx-title">${q(n.title)}<\/h2><div class="hx-meta"><\/div>\n  <div class="hx-filters"><div class="hx-fh"><b>Bộ lọc<\/b><button type="button" class="hx-reset">Đặt lại bộ lọc<\/button><\/div><div class="hx-frow">${a.map(([h,,f])=>`<div><label>${f}<\/label><div class="hx-f" data-k="${h}"><\/div><\/div>`).join("")}<\/div>\n  <div class="hx-period"><div class="hx-yr"><label>Kỳ báo cáo — khoảng năm phát hiện<\/label><div class="hx-ends"><span class="y0"><\/span><span class="y1"><\/span><\/div><div class="dualRange yr"><\/div><\/div><div class="hx-yr"><label>Kỳ báo cáo — khoảng tháng<\/label><div class="hx-ends"><span>Tháng 1<\/span><span>Tháng 12<\/span><\/div><div class="dualRange mr"><\/div><label>So sánh theo năm <select class="hx-comparison"><option value="same">Cùng kỳ (theo tháng đã chọn)<\/option><option value="full">Cả năm (năm chốt chỉ đến tháng chốt)<\/option><\/select><\/label><\/div><\/div><\/div>`;e.kpi&&(y+=\'<div class="hx-kpis"><\/div>\'),e.map&&n.map&&(y+=\'<div class="hx-sec">Bản đồ theo xã/phường<\/div><div class="hx-mapwrap"><div class="hx-maptop"><label>Chỉ số <select class="hx-metric"><option value="t">Lũy tích<\/option><option value="a">Còn sống<\/option><option value="d">Tử vong<\/option><option value="art">Đang điều trị ARV<\/option><option value="n">Ca mới trong khoảng năm đã chọn<\/option><\/select><\/label><span class="hx-mapnote"><\/span><\/div><div class="hx-mapgrid"><svg class="hx-map" viewBox="0 0 780 720"><\/svg><div class="hx-rail"><\/div><\/div><\/div>\'),e.charts&&(y+=\'<div class="hx-charts"><\/div>\'),e.quality&&(y+=\'<div class="hx-sec">Chất lượng dữ liệu<\/div><div class="hx-quality"><\/div>\'),y+=`<div class="hx-foot">${q(n.foot)}<\/div>`,t.querySelector(".hx-body").innerHTML=y;const o={},p=()=>{r(),_()},l=(h,f)=>g.every(d=>d===f||!o[d].active()||o[d].active().has(h[d])),c=h=>v.every(f=>!o[f].active()||o[f].active().has(h[f])),r=()=>{const h=o.p.active(),f=n.units.filter(m=>!h||h.has(m.p));o.rg.setOptions([...new Set(f.map(m=>m.rg))].sort((m,N)=>(m==="Chưa mapping")-(N==="Chưa mapping")||z(m,N)).map(m=>({v:m,t:m})));const d=o.rg.active(),$=f.filter(m=>!d||d.has(m.rg)),b=new Set($.map(m=>m.p)).size>1;o.k.setOptions([...new Map($.map(m=>[m.k,m])).values()].map(m=>({v:m.k,t:U(m.k),s:b?m.p:""})).sort((m,N)=>(m.t===Y)-(N.t===Y)||z(m.t,N.t)))};t.querySelectorAll(".hx-f").forEach(h=>{const f=h.dataset.k;o[f]=new pt(h,f,f==="p"||f==="rg"?p:_)}),o.p.setOptions([...new Set(n.units.map(h=>h.p))].sort((h,f)=>(h===Y)-(f===Y)||z(h,f)).map(h=>({v:h,t:h})));const C={a:(h,f)=>ht.indexOf(h)-ht.indexOf(f)||z(h,f),o:(h,f)=>Xt(h)-Xt(f)||z(h,f)};for(const h of v)o[h].setOptions([...new Set(n.units.map(f=>f[h]))].sort(C[h]||z).map(f=>({v:f,t:f})));r();const x=i(".dualRange.yr"),w=i(".dualRange.mr"),R=n.years[0],K=n.years[n.years.length-1];i(".hx-ends .y0").textContent=R,i(".hx-ends .y1").textContent=K,tn(x,R,K,()=>[s.y1,s.y2],(h,f)=>{s.y1=h,s.y2=f},h=>h,()=>_()),tn(w,1,12,()=>[s.m1,s.m2],(h,f)=>{s.m1=h,s.m2=f},h=>"Tháng "+h,()=>_(),true),i(".hx-comparison").value=s.comparison,i(".hx-comparison").onchange=ev=>{s.comparison=ev.target.value;_()},i(".hx-reset").onclick=()=>{for(const h in o)o[h].reset();r(),s.y1=n.y1,s.y2=n.y2,s.m1=n.m1||1,s.m2=n.m2||12,s.comparison=n.comparison||"same",i(".hx-comparison").value=s.comparison,x._paint(),w._paint(),_()};const k=h=>s.m1<=s.m2?h>=s.m1&&h<=s.m2:h>=s.m1||h<=s.m2,S=(h,f)=>{const[d,$]=h.split("-");return f.includes(d)&&k(+$)};function P(h,annual){const period=embeddedPeriod(s,n.pc),f=b=>{const m={};for(const N in b||{}){const[H,B]=N.split("-");period.annualMonth(+B)&&(m[H]=(m[H]||0)+b[N])}return m},d=(b,match=period.annualMonth)=>{const m={};for(const N in b||{}){const[H,B]=N.split("-");if(!match(+B,+H))continue;const L=m[H]||(m[H]={});for(const E in b[N])L[E]=(L[E]||0)+b[N][E]}return m},$={...h};for(const b of["ny","dy","het","msm"])$[b]=f(annual[b]);for(const b of["sx","ag","rt","rk","da"])$[b]=d(annual[b]);$.nyC={};for(const b in annual.nyC)$.nyC[b]=f(annual.nyC[b]);$.nyP={};for(const b in annual.nyP)$.nyP[b]=f(annual.nyP[b]);$.periodRisk=Ut(d(h.rk,(month,year)=>k(month)&&year>=s.y1&&year<=s.y2),n.years.map(String));$.monthCounts=["ny","dy"].map(key=>{const counts={};for(const [bucket,value] of Object.entries(h[key]||{})){const [year,month]=bucket.split("-").map(Number);if(year>=s.y1&&year<=s.y2&&k(month))counts[month]=(counts[month]||0)+value}return counts});return $}const G=(h,f,t,a,d)=>{const b=h[f]||(h[f]=[0,0,0]);b[0]+=t,b[1]+=a,b[2]+=d};function W(h){const f={C:{},P:{},R:{},nyC:{},nyP:{}},d={cq:{}},annual={nyC:{},nyP:{}};for(const $ of h){const series=s.comparison==="same"&&s.y1<=n.pc.cy&&n.pc.cy<=s.y2&&$.same?$.same:$.A;ut(annual,series);if(series.ny){ut(annual.nyC[$.k]||(annual.nyC[$.k]={}),series.ny);ut(annual.nyP[$.p]||(annual.nyP[$.p]={}),series.ny)}ut(f,$.A),ut(d,$.Q);const b=$.A.t||0,m=$.A.a||0;if(G(f.C,$.k,b,m,$.A.d||0),G(f.P,$.p,b,m,$.A.d||0),G(f.R,$.rk,b,m,$.A.d||0),$.A.ny&&(ut(f.nyC[$.k]||(f.nyC[$.k]={}),$.A.ny),ut(f.nyP[$.p]||(f.nyP[$.p]={}),$.A.ny)),$.cq){const N=d.cq[$.k]||(d.cq[$.k]=[0,0,0,0,0]);$.cq.forEach((H,B)=>N[B]+=H||0)}}return f.dup=d.dup||[0,0,0],f.raw=d.n||0,d.cas=f.cas||[0,0,0,0,0],d.xn=f.xn||[0,0,0,0],{A:P(f,annual),Q:d}}function ct(){if(!n.bench)return null;const h={};for(const f of n.bench.cells)v.every(($,b)=>!o[$].active()||o[$].active().has(n.dims[$][f[1+b]]))&&G(h,f[0],f[5],f[6],f[7]);return{P:h}}const mt={sel:null};function _(){const h=n.units.filter(L=>l(L)),f=h.filter(c),d=new Set(h.map(L=>L.k)),{A:$,Q:b}=W(f),m=Rt($),N=n.years.filter(L=>L>=s.y1&&L<=s.y2&&L<=n.pc.cy).map(String),H=a.map(([L,E])=>Cn(E,o[L])||(u[E]?[E,u[E]]:null)).filter(Boolean);i(".hx-meta").innerHTML=xn(n.cutoff,[...H,["Lũy tích, ARV và chất lượng tính tại",n.lifeDate],["Kỳ báo cáo sự kiện",`${Ot(N)||"—"}, ${Kt(s.m1,s.m2)}`],["So sánh theo năm",embeddedPeriod(s,n.pc).label],...(n.dedupUnmerged>0?[["Gỡ trùng thủ công","Đã gỡ "+M(n.dedupUnmerged)+" bản ghi khỏi gộp trùng theo quyết định người dùng"]]:[])],m.dup),e.kpi&&(i(".hx-kpis").innerHTML=[["Lũy tích",M(m.total),V.total],["Còn sống",M(m.alive),V.alive],["Tử vong",M(m.dead),V.dead],["Tỷ số còn sống/tử vong",m.ratio,""],["Tỷ lệ đang điều trị ARV",m.artPct,O.navy,`${M(m.artN)}/${M(m.alive)} còn sống`],(Z=>["Tỷ lệ nhiễm HIV/100.000 dân",Z>0?I(1e5*m.alive/Z):"—","#6250d6",Z>0?`${M(m.alive)} còn sống / ${M(Z)} dân`:"Chưa có dân số"])(zzPop(n,o)),["Số xã/phường",M(m.ncomm),""],["Số bản ghi trùng đã gộp",M(m.dup.t),""]] .map(([L,E,A,tt],index)=>`<div class="hx-kpi"${A?` style="border-left-color:${A}"`:""}${L==="Tỷ lệ nhiễm HIV/100.000 dân"?\' title="Tử số: người nhiễm HIV còn sống (sau gộp trùng, theo bộ lọc). Mẫu số: dân số các Tỉnh/TP đang chọn — dân số trung bình 2025 (Cục Thống kê) hoặc số đã nhập tay trong phần mềm khi xuất. Tỷ lệ = còn sống ÷ dân số × 100.000."\':L==="Tỷ lệ kết nối điều trị"?\' title="Tử số: còn sống đang điều trị ARV tại mốc xuất. Mẫu số: còn sống tại cùng mốc."\':""}><span>${L}<\/span><b>${E}<\/b>${index<6?`<small>Tính tại ${q(n.lifeDate)}<\/small>`:""}${tt?`<small>${tt}<\/small>`:""}<\/div>`).join("")+`<p>${["Từng kết nối điều trị (theo hồ sơ) tại "+q(n.lifeDate)+": "+M(m.connected)+" ca còn sống",m.missingArvStart&&M(m.missingArvStart)+" ca có ghi nhận điều trị nhưng thiếu/sai ngày bắt đầu ARV",m.unknown&&M(m.unknown)+" ca tử vong không rõ ngày – chưa tính vào còn sống/tử vong",m.missingDx&&M(m.missingDx)+" hồ sơ thiếu/sai ngày XNKĐ",m.artUnknown&&M(m.artUnknown)+" ca chưa xác định ARV"].filter(Boolean).join(" · ")}<\/p>`),e.map&&n.map&&vt(d,f,N);const B={vien:n.vien,has:n.has,years:N,kvpn:n.kvpn,lifeDate:n.lifeDate,period:embeddedPeriod(s,n.pc),bench:ct()};if(e.charts){const L=mn($,B),period=B.period,months=periodMonths(s);L.monthlyPeriod={id:"monthlyPeriod",type:"bar",yTitle:"Số ca",labels:months.map(Fn),series:[{name:"Mới phát hiện",color:V.total,data:months.map(month=>j($.monthCounts[0],month))},{name:"Tử vong",color:V.dead,data:months.map(month=>j($.monthCounts[1],month))}]};for(const id of ["trend","riskTrend","sexNew","ageChart","routeChart","deadAge"])L[id].labels=L[id].labels.map(period.yearLabel);for(const id of ["communeTrend","riskTrend2"])L[id].series.forEach(series=>{series.name=period.yearLabel(series.name)});L.riskChart.items=Q($.periodRisk).map(([group,count])=>[st(group),count]);t.hxSpecs=L,i(".hx-charts").innerHTML=n.sections.map(([E,A])=>{const tt=A.filter(([nt])=>L[nt]).map(([nt,yt])=>`<figure><figcaption>${q(L[nt].title||yt)}<\/figcaption>${L[nt].periodNote?`<div class="hx-pnote">${q(L[nt].periodNote)}<\/div>`:""}${L[nt].warnNote?`<div class="hx-wnote">${q(L[nt].warnNote)}<\/div>`:""}${xt(L[nt])}<\/figure>`).join("");return tt?`<div class="hx-sec">${q(E)}<\/div><div class="hx-grid">${tt}<\/div>`:""}).join("")}if(e.quality){const L=i(".hx-quality");L.innerHTML=bn(b,$,n.has,n.nm,A=>`<div class="qCasChart">${xt(A)}<\/div>`,null);const E=$n(L,$,mt,A=>{L.querySelector(".qCasChart").innerHTML=xt(jt($,n.has,A))});E&&(L.querySelector(".qCasChart").innerHTML=xt(jt($,n.has,E)))}}let ft=!1;function vt(h,f,d){const $=i(".hx-map"),b=i(".hx-metric").value,m=new Map;for(const T of f){const F=m.get(T.k)||{t:0,a:0,d:0,art:0,n:0};F.t+=T.A.t||0,F.a+=T.A.a||0,F.d+=T.A.d||0,F.art+=T.A.art||0;for(const D in T.A.ny||{})S(D,d)&&(F.n+=T.A.ny[D]);m.set(T.k,F)}ft||(ft=!0,i(".hx-metric").onchange=_,$.innerHTML=\'<defs><pattern id="hxh" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#eef1f4"/><line x1="0" y1="0" x2="0" y2="6" stroke="#d5dbe2" stroke-width="2"/><\/pattern><\/defs>\'+n.map.units.map((T,F)=>`<path data-i="${F}" d="${T.d}" fill-rule="evenodd" class="hx-unit"><title><\/title><\/path>`).join("")+(n.map.island?\'<rect x="590" y="535" width="160" height="140" fill="none" stroke="#c9d2dd" rx="4"/><text x="600" y="552" font-size="11" fill="#6b7889">Côn Đảo*<\/text>\':""));const N=T=>T?b==="t"?T.t:b==="a"?T.a:b==="d"?T.d:b==="art"?T.art:T.n:0,H=o.p.active(),B=o.rg.active(),L=o.k.active(),E=H?new Set([...H].map(Z)):null,A=T=>!L&&(!E||E.has(Z(T.p)))&&(!B||B.has(T.rg));let tt=0;const nt=n.map.units.map(T=>{const F=T.k.filter(It=>h.has(It)),D=T.k.length?F.length>0||!L&&A(T):A(T),et=F.reduce((It,Nn)=>It+N(m.get(Nn)),0);return et>tt&&(tt=et),{inF:D,v:et}}),yt=un(tt);let $t=1e9,Nt=1e9,wt=-1e9,Bt=-1e9;if($.querySelectorAll(".hx-unit").forEach(T=>{const F=n.map.units[+T.dataset.i],D=nt[+T.dataset.i];T.setAttribute("fill",D.inF?D.v===0?"#f1f3f5":yt.color(D.v):"url(#hxh)"),T.querySelector("title").textContent=`${F.p} • ${F.n}: ${D.inF?M(D.v):"ngoài bộ lọc"}`,D.inF&&F.b&&($t=Math.min($t,F.b[0]),Nt=Math.min(Nt,F.b[1]),wt=Math.max(wt,F.b[2]),Bt=Math.max(Bt,F.b[3]))}),wt>$t){const F=wt-$t+32,D=Bt-Nt+32,et=Math.max(F/780,D/720);$.setAttribute("viewBox",`${($t-16-(780*et-F)/2).toFixed(0)} ${(Nt-16-(720*et-D)/2).toFixed(0)} ${(780*et).toFixed(0)} ${(720*et).toFixed(0)}`)}const Tn=n.map.units.map((T,F)=>[T,nt[F]]).filter(([,T])=>T.inF&&T.v>0).sort((T,F)=>F[1].v-T[1].v).slice(0,10),Sn=new Set(n.map.units.filter((T,F)=>nt[F].inF).map(T=>T.p)).size>1,Mn=i(".hx-metric").selectedOptions[0].text;i(".hx-rail").innerHTML=`<b>10 xã/phường cao nhất<\/b><ol>${Tn.map(([T,F])=>`<li><span>${q(T.s)}${Sn?` <small>(${q(bt(T.p))})<\/small>`:""}<\/span><b>${M(F.v)}<\/b><\/li>`).join("")||"<li>Không có số liệu<\/li>"}<\/ol><b>Chú giải<\/b><ul class="hx-leg">${yt.cols.map((T,F)=>`<li><i style="background:${T}"><\/i>${yt.label(F)}<\/li>`).join("")}<li><i style="background:#f1f3f5"><\/i>0 ca<\/li><li><i class="hx-hatch"><\/i>Ngoài bộ lọc<\/li><\/ul>`,i(".hx-mapnote").textContent=Mn+(b==="n"?` (${Ot(d)}, ${Kt(s.m1,s.m2)})`:" · tính tại "+n.lifeDate)}_()}document.querySelectorAll(".hivx[data-hivx]").forEach(kn)})();\n',
    ma = `.hivx .tipI{cursor:help;color:#2a78d6;font-weight:700;margin-left:2px}.hivx{--ink:#1b2733;--ink2:#46556a;--mut:#6b7889;--line:#dde3ea;--line2:#c9d2dd;--acc:#2a78d6;--accInk:#1c5cab;--accSoft:#eaf2fc;font-family:Aptos,Segoe UI,Roboto,Arial,sans-serif;color:var(--ink);max-width:1180px;margin:0 auto;line-height:1.45;font-size:14px;text-align:left}.hivx *{box-sizing:border-box}.hivx h2,.hivx h3{margin:0}.hivx .hx-title{font-size:22px;margin-bottom:4px}.hivx .hx-meta{color:var(--mut);font-size:12.5px;margin-bottom:12px}.hivx .hx-meta b{color:var(--ink)}.hivx .hx-filters{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:14px}.hivx .hx-fh{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:13px}.hivx .hx-frow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 14px}.hivx .hx-period{display:grid;grid-template-columns:1fr 1fr;gap:8px 28px;margin-top:12px;padding-top:10px;border-top:1px dashed var(--line)}.hivx .hx-ends{display:flex;justify-content:space-between;font-size:11px;color:var(--mut);margin:0 2px}.hivx .hx-filters label{display:block;font-size:12px;font-weight:600;color:var(--ink2);margin-bottom:4px}.hivx .hx-reset{border:1px solid var(--line2);background:#fff;border-radius:7px;padding:7px 12px;cursor:pointer;font:inherit;font-size:13px}.hivx .ms{position:relative}.hivx .msBtn{width:100%;min-height:36px;display:flex;align-items:center;justify-content:space-between;gap:6px;text-align:left;background:#fff;border:1px solid var(--line2);border-radius:7px;padding:6px 9px;cursor:pointer;font:inherit;font-size:13px;color:var(--ink)}.hivx .msBtn .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hivx .msBtn .c{color:var(--mut);font-size:10px}.hivx .ms.part .msBtn{border-color:var(--acc);background:var(--accSoft)}.hivx .msMenu{display:none;position:absolute;z-index:80;top:calc(100% + 4px);left:0;min-width:100%;width:max-content;max-width:360px;background:#fff;border:1px solid var(--line2);border-radius:8px;box-shadow:0 10px 28px #1020382e;padding:6px}.hivx .ms.open .msMenu{display:block}.hivx .msSearch{width:100%;padding:6px 8px;border:1px solid var(--line2);border-radius:6px;margin-bottom:4px;font:inherit;font-size:13px}.hivx .msList{max-height:280px;overflow:auto}.hivx .msMenu label{display:flex;align-items:center;gap:8px;padding:5px 7px;border-radius:5px;cursor:pointer;font-size:13px;font-weight:400;text-transform:none;letter-spacing:0;color:var(--ink);margin:0}.hivx .msMenu label:hover{background:#f2f6fb}.hivx .msMenu label.all{font-weight:700;border-bottom:1px solid var(--line);border-radius:0}.hivx .msMenu input{accent-color:var(--acc);margin:0}.hivx .msMenu .sub{color:var(--mut);font-size:11.5px}.hivx .dualRange{position:relative;height:40px;margin:0 10px}.hivx .dualRange .track,.hivx .dualRange .fill{position:absolute;left:0;right:0;top:22px;height:4px;border-radius:4px;background:#dbe2ea}.hivx .dualRange .fill{right:auto;background:var(--acc)}.hivx .dualRange input[type=range]{position:absolute;left:-9px;width:calc(100% + 18px);top:13px;height:22px;background:transparent;pointer-events:none;-webkit-appearance:none;appearance:none;margin:0}.hivx .dualRange input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;border-radius:50%;background:#fff;border:2px solid var(--acc);pointer-events:auto;cursor:pointer}.hivx .dualRange input[type=range]::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:#fff;border:2px solid var(--acc);pointer-events:auto;cursor:pointer}.hivx .dualRange .val{position:absolute;top:-2px;transform:translate(-50%);font-weight:700;font-size:12px;color:var(--accInk)}.hivx .hx-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 14px}.hivx .hx-kpi{border:1px solid var(--line);border-radius:10px;padding:10px 12px;border-left:4px solid #c3cad3;background:#fff}.hivx .hx-kpi span{display:block;font-size:12.5px;font-weight:600;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hivx .hx-kpi b{font-size:22px;font-variant-numeric:tabular-nums}.hivx .hx-sec{font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#173d66;border-bottom:2px solid var(--acc);padding-bottom:4px;margin:22px 0 12px}.hivx .hx-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr));gap:14px}.hivx figure{margin:0;border:1px solid var(--line);border-radius:10px;padding:12px 14px;background:#fff;min-width:0}.hivx figure svg{display:block;max-width:100%;height:auto}.hivx figcaption{font-weight:650;font-size:14px;margin-bottom:6px}.hivx .hx-pnote{font-size:12px;color:var(--mut);margin:-2px 0 6px}.hivx .hx-wnote{font-size:12px;font-weight:600;color:#7a4b00;background:#fff7e6;border:1px solid #f0cf85;border-radius:6px;padding:5px 9px;margin:0 0 8px}.hivx .hx-mapwrap{border:1px solid var(--line);border-radius:10px;background:#fff;overflow:hidden}.hivx .hx-maptop{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid var(--line);font-size:13px}.hivx .hx-maptop select{padding:6px 8px;border:1px solid var(--line2);border-radius:7px;font:inherit;font-size:13px;margin-left:6px}.hivx .hx-mapnote{color:var(--mut);font-size:12px}.hivx .hx-mapgrid{display:grid;grid-template-columns:minmax(0,1fr) 260px}.hivx .hx-map{width:100%;height:auto;max-height:640px;background:#f8fafc;display:block}.hivx .hx-unit{stroke:#fff;stroke-width:.9;vector-effect:non-scaling-stroke}.hivx .hx-unit:hover{stroke:#0f2a4a;stroke-width:2}.hivx .hx-rail{padding:12px 14px;border-left:1px solid var(--line);font-size:12.5px}.hivx .hx-rail ol{padding-left:20px;margin:6px 0 14px}.hivx .hx-rail li{margin:3px 0}.hivx .hx-rail ol li{display:list-item}.hivx .hx-rail ol li span{display:inline-block;width:calc(100% - 60px)}.hivx .hx-rail ol li b{float:right}.hivx .hx-rail small{color:var(--mut)}.hivx .hx-leg{list-style:none;padding:0;margin:6px 0 0}.hivx .hx-leg li{display:flex;align-items:center;gap:8px;color:var(--ink2)}.hivx .hx-leg i{width:16px;height:14px;border:1px solid var(--line2);border-radius:2px;display:inline-block}.hivx .hx-hatch{background:repeating-linear-gradient(45deg,#eef1f4 0 3px,#d5dbe2 3px 5px)}.hivx .card{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:12px}.hivx .card h3{font-size:14px;margin-bottom:8px;font-weight:650}.hivx .tw{overflow-x:auto}.hivx .tbl{border-collapse:collapse;width:100%;font-size:12.5px}.hivx .tbl th{background:#f3f6f9;text-align:right;padding:7px 10px;border-bottom:1px solid var(--line2);white-space:nowrap;color:var(--ink2)}.hivx .tbl td{padding:6px 10px;border-bottom:1px solid #edf0f3;text-align:right;font-variant-numeric:tabular-nums}.hivx .tbl th:first-child,.hivx .tbl td:first-child{text-align:left}.hivx .tbl td.c1{background:#fff7e0}.hivx .tbl td.c2{background:#ffe9b3}.hivx .tbl td.c3{background:#ffd3ad}.hivx .tbl td.c4{background:#fbc2bc;font-weight:700}.hivx .qSection{padding:0;overflow:hidden}.hivx .qTitle{padding:10px 14px;font-weight:700;font-size:13px;letter-spacing:.4px;text-transform:uppercase;color:#173d66;background:#f6f8fb;border-bottom:1px solid var(--line)}.hivx .qGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;padding:12px 14px}.hivx .qCard{border:1px solid var(--line);border-radius:9px;padding:10px 12px;min-height:100px;background:#fff}.hivx .qLabel{font-size:12px;font-weight:600;color:var(--ink2)}.hivx .qPct,.hivx .qValue{font-size:22px;font-weight:700;margin-top:6px}.hivx .qCount,.hivx .qSub,.hivx .note{font-size:12px;color:var(--mut);margin-top:4px}.hivx .qNA{font-size:12.5px;color:#b26a00;font-weight:600;margin-top:10px}.hivx .qHeat1{background:#fffaeb;border-color:#f6e2a6}.hivx .qHeat2{background:#fff1cc;border-color:#f1cf7a}.hivx .qHeat3{background:#ffe2c7;border-color:#efb27e}.hivx .qHeat4{background:#fdd8d5;border-color:#e99a93}.hivx .qPair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:10px;padding:12px 14px 0}.hivx .qTableWrap{padding:12px 14px;overflow:auto}.hivx .miniTitle{font-size:13px;font-weight:650;color:var(--ink2);padding-bottom:8px}.hivx .hx-foot{color:var(--mut);font-size:11.5px;margin-top:16px;border-top:1px solid var(--line);padding-top:8px}.hivx .hx-band{padding:9px 14px;border-radius:8px;background:#173d66;color:#fff;font-weight:700;margin:6px 0 12px}@media(max-width:860px){.hivx .hx-frow,.hivx .hx-period,.hivx .hx-mapgrid,.hivx .qPair{grid-template-columns:1fr}.hivx .hx-rail{border-left:0;border-top:1px solid var(--line)}}.hivx .hx-kpi small{display:block;font-size:11.5px;color:var(--mut);margin-top:2px}.hivx .qYearRow{display:flex;align-items:center;gap:10px;margin:8px 0 4px;font-size:12px;color:var(--ink2)}.hivx .qYearRow .qCasYear{min-width:190px}@media(max-width:1100px){.hivx .hx-frow{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:860px){.hivx .hx-frow{grid-template-columns:1fr}}.hivx .hx-kpis{grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}.hivx .hx-kpi span{white-space:normal;line-height:1.3}
`;
  function zn(t) {
    if (Array.isArray(t)) return t.some((e) => e) ? t : void 0;
    if (t && typeof t == "object") {
      const e = {};
      for (const n in t) {
        const i = zn(t[n]);
        i !== void 0 && i !== 0 && (e[n] = i);
      }
      return Object.keys(e).length ? e : void 0;
    }
    return t === 0 ? void 0 : t;
  }
  const Yn = [
      [
        "Tình hình chung",
        [
          "overviewChart",
          "kvpnChart",
          "regionChart",
          "periodCompare",
          "trend",
          "monthlyPeriod",
          "riskTrend",
          "topHigh",
          "topLow",
        ],
      ],
      [
        "Đặc điểm ca nhiễm HIV mới phát hiện",
        ["communeTrend", "sexNew", "ageChart", "riskTrend2", "routeChart", "riskChart"],
      ],
      ["Đặc điểm ca nhiễm HIV còn sống", ["aliveAgeSex", "aliveEthnicity", "aliveRisk"]],
      ["Đặc điểm ca nhiễm HIV tử vong", ["deadAge", "deadRisk", "deadCause"]],
    ],
    Gn = [
      ["r", "residence"],
      ["s", "sex"],
      ["a", "age"],
      ["o", "risk"],
    ];
  async function fa() {
    var b, T, f;
    const t = (m) => C(m).checked,
      e = Ee(),
      n = At(),
      i = dn(),
      s = {},
      a = {};
    for (const [m] of Gn) ((s[m] = []), (a[m] = new Map()));
    const r = (m, x) => {
        let k = a[m].get(x);
        return (k === void 0 && ((k = s[m].length), s[m].push(x), a[m].set(x, k)), k);
      },
      o = new Map(),
      l = [],
      c = new Map(),
      h = [],
      d = (m) => {
        let x = o.get(m.communeKey);
        x === void 0 &&
          ((x = l.length),
          o.set(m.communeKey, x),
          l.push({
            k: m.communeKey,
            p: m.province,
            rg: m.region,
            rk: ht ? m.region : m.commune === X ? X : m.region,
          }));
        const k = Gn.map(([F, Z]) => r(F, m[Z])),
          D = x + ":" + k.join(",");
        let L = c.get(D);
        return (L || c.set(D, (L = h[h.length] = { c: x, d: k, rows: [], raw: [] })), L);
      };
    for (const m of n) d(m).rows.push(m);
    for (const m of i) d(m).raw.push(m);
    const u = h.map((m) => {
        const x = Kn(m.rows, e, !0),
          same = e.cutoff && e.cutoff.getDate() < new Date(e.cutoff.getFullYear(), e.cutoff.getMonth() + 1, 0).getDate()
            ? Kn(m.rows, { ...e, exportSameDay: true }, true) : null,
          k = Re(m.raw, e),
          D = k.cq[l[m.c].k];
        for (const L of ["C", "P", "R", "nyC", "nyP", "sx", "ag", "rk", "het", "msm"]) delete x[L];
        const annual = same && Object.fromEntries(["ny", "dy", "rt", "da"].map((key) => [key, same[key]]));
        return (delete k.cq, { c: m.c, d: m.d, A: zn(x) || {}, same: annual, Q: zn(k) || {}, cq: D });
      }),
      g = En(),
      p = {};
    for (const [, m] of Yn)
      for (const x of m)
        p[x] =
          ((f =
            (T = (b = C(x)) == null ? void 0 : b.closest("section")) == null
              ? void 0
              : T.querySelector("h3")) == null
            ? void 0
            : f.textContent) || x;
    let v = null;
    t("eo_map") && ((v = await ea(n)), v && (v.multi = new Set(v.units.map((m) => m.p)).size > 1));
    let $ = null;
    if (ht) {
      const m = new Map(),
        lifeCutoff = reportLifeCutoff();
      for (const x of Le()) {
        const k = Gn.map(([F, Z]) => r(F, x[Z])),
          D = x.province + "" + k.join(",");
        let L = m.get(D);
        const life = classifyLifeAtCutoff(x, lifeCutoff);
        if (life === "out") continue;
        (L || m.set(D, (L = [x.province, ...k, 0, 0, 0])), L[5]++, L[6] += Number(life === "alive"), L[7] += Number(life === "dead"));
      }
      $ = { cells: [...m.values()] };
    }
    return {
      title: C("eo_title").value.trim() || "Tình hình dịch HIV",
      vien: ht,
      cutoff: sn(z),
      lifeDate: g.lifeDate,
      opt: { kpi: t("eo_kpi"), map: t("eo_map"), charts: t("eo_charts"), quality: t("eo_quality") },
      years: A.years.length ? Array.from({ length: Math.max(A.y2, A.years.at(-1)) - A.years[0] + 1 }, (_, index) => A.years[0] + index) : jt().map(Number),
      comparison: A.comparison,
      y1: A.y1,
      y2: A.y2,
      m1: A.m1,
      m2: A.m2,
      fixedAll: un(!1),
      dims: s,
      cm: l,
      has: pn(),
      kvpn: g.kvpn,
      pop: zzPopExport(),
      pc: g.pc,
      bench: $,
      nm: Rn(n),
      sections: Yn.map(([m, x]) => [m, x.map((k) => [k, p[k]])]),
      units: u,
      map: v,
      ...(dedupUnmergedCount > 0 ? { dedupUnmerged: dedupUnmergedCount } : {}),
      foot: `Nguồn: HIV INFO, xử lý bằng HIV Surveillance Dashboard v${pe} (${getTierMeta().fullLabel}). Chỉ chứa số liệu tổng hợp theo xã/phường × cư trú × giới × nhóm tuổi × đối tượng; không chứa dữ liệu từng ca bệnh hay thông tin định danh.${dedupUnmergedCount > 0 ? ` ${dedupUnmergeLabel()}.` : ""} Tạo lúc ${fmtDateTimeVi(new Date())}.`,
    };
  }
  const va =
    /^(không|chưa|ko|k)\s*(rõ|ro|xác định|xac dinh|có|co|tên|ten)|^(n\/?a|null|undefined|vô danh|ẩn danh|bệnh nhân|bn)\b/i;
  function ya(t, e) {
    const n = new Set(),
      i = new Set(),
      s = (c) => {
        const h = H(c).toLowerCase();
        if (h) {
          n.add(h);
          for (const d of h.split(/[^0-9a-z]+/)) d.length >= 6 && i.add(d);
        }
      },
      a = (c, skipGeoUnit = !1) => {
        if (typeof c == "string") s(c);
        else if (Array.isArray(c)) c.forEach((x) => a(x, skipGeoUnit));
        else if (c && typeof c == "object")
          for (const h in c) {
            if (skipGeoUnit && (h === "d" || h === "n" || h === "s" || h === "p" || h === "rg")) continue;
            (s(h), a(c[h], h === "units" && c === t.map));
          }
      };
    (a(t), s(e));
    const r = H(e).toLowerCase(),
      o = new Map();
    for (const c of dt) {
      const h = H(N(c, "name")).toLowerCase();
      h && o.set(h, (o.get(h) || 0) + 1);
    }
    const l = (c) =>
      c.length >= 5 &&
      /\s/.test(c) &&
      new RegExp("\\p{L}", "u").test(c) &&
      !va.test(c) &&
      (o.get(c) || 0) <= 2;
    for (const c of dt) {
      for (const d of ["cccd", "cmnd", "bhyt"]) {
        const u = H(N(c, d)).toLowerCase().replace(/\s+/g, "");
        if (u.length >= 9 && /\d{6,}/.test(u) && i.has(u)) return [d.toUpperCase()];
      }
      const h = H(N(c, "name")).toLowerCase();
      if (l(h) && (n.has(h) || r.includes(h))) return ["họ tên"];
    }
    return [];
  }
  let ft = "";
  async function xa(t) {
    const e = new Uint8Array(
      await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer(),
    );
    let n = "";
    for (let i = 0; i < e.length; i += 32768) n += String.fromCharCode.apply(null, e.subarray(i, i + 32768));
    return btoa(n);
  }
  async function Un() {
    C("embedInfo").textContent = "Đang tạo…";
    try {
      Ct.dash && It("dash", !0);
      const t = await fa(),
        e = ya(t, C("eo_title").value);
      if (e.length)
        return (
          (ft = ""),
          (C("embedCode").value = ""),
          (C("embedInfo").innerHTML =
            `<span class="bad">Đã chặn xuất: phát hiện dữ liệu định danh (${M(e.join(", "))}).</span>`),
          !1
        );
      const n = await xa(JSON.stringify(t));
      return (
        (ft = `<div class="hivx" data-hivx><style>${ma}</style><div class="hx-body"></div><script type="application/octet-stream" class="hivx-gz">${n}<\/script><script>${pa}<\/script></div>`),
        (C("embedCode").value = ft),
        (C("embedInfo").innerHTML =
          `<div class="okBox">✓ Đã kiểm tra: không chứa họ tên, CCCD/CMND, BHYT hay dòng dữ liệu từng ca. File gồm số tổng hợp của ${w(t.cm.length)} xã/phường (${w(t.units.length)} ô xã × cư trú × giới × tuổi × đối tượng); người xem lọc được đủ các bộ lọc như phần mềm: Tỉnh/TP, Khu vực, Xã/Phường, Hiện trạng cư trú, Giới tính, Nhóm tuổi, Đối tượng, khoảng năm và khoảng tháng. Dung lượng ${(new Blob([ft]).size / 1024).toFixed(0)} KB.<br>• <b>Tải file .html</b>: mở trực tiếp hoặc nhúng bằng <code>&lt;iframe src="…"&gt;</code> (khuyến nghị).<br>• <b>Sao chép mã nhúng</b>: dán vào khối HTML của trang web; trang web phải cho phép JavaScript (WordPress: khối “HTML tùy chỉnh”, quyền quản trị).</div>`),
        !0
      );
    } catch (t) {
      return (console.error(t), (C("embedInfo").innerHTML = `<span class="bad">${M(t.message)}</span>`), !1);
    }
  }
  async function ba() {
    if (!ft && !(await Un())) return;
    const t = C("eo_title").value.trim() || "Tình hình dịch HIV",
      e = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${M(t)}</title><style>body{margin:0;padding:20px 16px;background:#f6f8fa}</style></head><body>
${ft}
</body></html>`,
      n = new Date(),
      i = `HIV_Dashboard_Nhung_Web_${n.getFullYear()}${String(n.getMonth() + 1).padStart(2, "0")}${String(n.getDate()).padStart(2, "0")}.html`;
    try {
      const saved = await saveExportFile(i, e, "text/html;charset=utf-8");
      if (saved.canceled) return;
      if (saved.viaIpc) {
        C("embedInfo").insertAdjacentHTML("beforeend", `<div class="good">Đã lưu: ${M(saved.filePath)}</div>`);
      }
    } catch (err) {
      C("embedInfo").insertAdjacentHTML("beforeend", `<div class="bad">${M(err?.message || "Không lưu được")}</div>`);
    }
  }
  async function Ca() {
    if (!(!ft && !(await Un()))) {
      try {
        await navigator.clipboard.writeText(ft);
      } catch {
        (C("embedCode").select(), document.execCommand("copy"));
      }
      C("embedInfo").insertAdjacentHTML("beforeend", '<div class="good">Đã sao chép mã nhúng.</div>');
    }
  }
  /* @feature:chart-excel:start */
  async function buildChartXlsx(XLSX, JSZip, { charts, filters, cutoff, exportedAt }) {
    const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const officeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const packageRel = "http://schemas.openxmlformats.org/package/2006/relationships";
    const drawingNs = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
    const mainNs = "http://schemas.openxmlformats.org/drawingml/2006/main";
    const chartNs = "http://schemas.openxmlformats.org/drawingml/2006/chart";
    const contentPrefix = "application/vnd.openxmlformats-officedocument.";
    const percentFormat = chartExportPercentFormat;
    const escapeXml = chartExportXml;
    const sheetRef = (name) => "'" + name.replace(/'/g, "''") + "'";
    const tag = (name, value) => `<c:${name} val="${escapeXml(value)}"/>`;
    const noFill = "<a:noFill/>";
    const fill = (color) => {
      const hex = String(color ?? "").replace(/^#/, "");
      return /^[\da-f]{6}$/i.test(hex) ? `<a:solidFill><a:srgbClr val="${hex.toUpperCase()}"/></a:solidFill>` : "";
    };
    const shape = (inner) => inner ? `<c:spPr>${inner}</c:spPr>` : "";
    const number = (value) => Number.isFinite(value) ? value : null;

    function nativeTable(spec) {
      const labels = (spec.labels || []).map(String);
      const plotted = spec.series.length ? spec.series : [{ name: "Giá trị", data: [] }];
      const stackedPercent = spec.type === "stack100" || spec.type === "area100";
      const remainder = stackedPercent ? labels.map((_, row) => {
        const total = plotted.reduce((sum, item) => sum + (number(item.data[row]) ?? 0), 0);
        return total > 0 && total < 100 - 1e-8 ? 100 - total : 0;
      }) : [];
      // Excel renormalizes percent-stacked groups. A transparent series preserves HEAD's
      // visible shares when the denominator includes categories absent from the plot.
      const series = remainder.some(Boolean)
        ? [...plotted, { name: "Phần ngoài nhóm hiển thị", data: remainder, invisible: true }]
        : plotted;
      const percentages = series.flatMap((item, index) => (
        spec.pct || item.y2 || stackedPercent ? [index + 1] : []
      ));
      return {
        series,
        headers: ["Nhóm", ...series.map((item) => item.name)],
        rows: labels.map((label, row) => [label, ...series.map((item, index) => {
          const value = number(item.data[row]);
          return value !== null && percentages.includes(index + 1) ? value / 100 : value;
        })]),
        percentages,
      };
    }

    function textTitle(text) {
      if (!text) return "";
      return `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t xml:space="preserve">${escapeXml(text)}</a:t></a:r></a:p></c:rich></c:tx><c:layout/>${tag("overlay", 0)}</c:title>`;
    }

    function cache(values, isNumber, format = "General") {
      const kind = isNumber ? "num" : "str";
      const points = values.map((value, index) => value == null ? "" :
        `<c:pt idx="${index}"><c:v>${escapeXml(value)}</c:v></c:pt>`).join("");
      const numberFormat = isNumber ? `<c:formatCode>${format}</c:formatCode>` : "";
      return `<c:${kind}Cache>${numberFormat}${tag("ptCount", values.length)}${points}</c:${kind}Cache>`;
    }

    function seriesXml(sheet, table, index, kind, grouped = "clustered") {
      const series = table.series[index];
      const column = XLSX.utils.encode_col(index + 1);
      const dataEnd = Math.max(4, table.rows.length + 3);
      const ref = (letter) => `${sheet}!$${letter}$4:$${letter}$${dataEnd}`;
      const color = series.invisible ? noFill : fill(series.color);
      const marker = kind === "line"
        ? `<c:marker>${tag("symbol", "circle")}${tag("size", series.y2 ? 7 : 5)}${shape(color + `<a:ln>${fill("#ffffff")}</a:ln>`)}</c:marker>`
        : "";
      const line = series.y2 && !series.line ? noFill : color;
      const styling = kind === "line" ? shape(line && `<a:ln w="25400">${line}</a:ln>`) : shape(color);
      const points = (series.colors || []).slice(0, table.rows.length).map((pointColor, point) => (
        `<c:dPt>${tag("idx", point)}${shape(fill(pointColor))}</c:dPt>`
      )).join("");
      const annotated = kind === "bar" && grouped === "clustered" && series.labels?.length;
      const dLbls = annotated
        ? '<c:dLbls>' + series.labels.slice(0, table.rows.length).map((label, idx) =>
            label ? chartExportLabelXml(chartExportText(label), idx, "outEnd") : "",
          ).join("") + tag("dLblPos", "outEnd") + tag("showVal", 0) + '</c:dLbls>'
        : "";
      const name = `<c:tx><c:strRef><c:f>${escapeXml(`${sheet}!$${column}$3`)}</c:f>${cache([table.headers[index + 1]], false)}</c:strRef></c:tx>`;
      const categories = `<c:cat><c:strRef><c:f>${escapeXml(ref("A"))}</c:f>${cache(table.rows.map((row) => row[0]), false)}</c:strRef></c:cat>`;
      const values = `<c:val><c:numRef><c:f>${escapeXml(ref(column))}</c:f>${cache(table.rows.map((row) => row[index + 1]), true, table.percentages.includes(index + 1) ? percentFormat : "General")}</c:numRef></c:val>`;
      return `<c:ser>${tag("idx", index)}${tag("order", index)}${name}${styling}${marker}${points}${dLbls}${categories}${values}${kind === "line" ? tag("smooth", 1) : ""}</c:ser>`;
    }

    function axes(spec, ids, secondary, horizontal, maximum) {
      const [category, value] = ids;
      const categoryScale = `<c:scaling>${tag("orientation", horizontal ? "maxMin" : "minMax")}</c:scaling>`;
      const categoryAxis = `<c:catAx>${tag("axId", category)}${categoryScale}${tag("delete", secondary ? 1 : 0)}${tag("axPos", horizontal ? "l" : "b")}${tag("tickLblPos", secondary ? "none" : spec.type === "pyramid" ? "low" : "nextTo")}${tag("crossAx", value)}${tag("crosses", spec.type === "pyramid" ? "autoZero" : "min")}${tag("auto", 1)}${tag("lblAlgn", "ctr")}${tag("lblOffset", 100)}</c:catAx>`;
      const pct = secondary || spec.pct || spec.type === "stack100" || spec.type === "area100";
      const limit = pct ? tag("max", secondary ? maximum : 1) : "";
      const pyramid = spec.type === "pyramid";
      const bounds = pyramid ? tag("max", maximum) + tag("min", -maximum) : limit + tag("min", 0);
      const valueScale = `<c:scaling>${tag("orientation", "minMax")}${bounds}</c:scaling>`;
      const format = `<c:numFmt formatCode="${pyramid ? chartExportPyramidFormat : pct ? percentFormat : chartExportCountFormat}" sourceLinked="0"/>`;
      const valuePosition = horizontal ? "b" : secondary ? "r" : "l";
      const valueAxis = `<c:valAx>${tag("axId", value)}${valueScale}${tag("delete", 0)}${tag("axPos", valuePosition)}${textTitle(secondary ? spec.y2Title : spec.yTitle)}${format}${tag("tickLblPos", "nextTo")}${tag("crossAx", category)}${tag("crosses", secondary || horizontal ? "max" : "min")}${tag("crossBetween", "between")}</c:valAx>`;
      return categoryAxis + valueAxis;
    }

    function chartXml(spec, name, table) {
      const primaryIds = [100, 200];
      const secondaryIds = [300, 400];
      const horizontal = spec.type === "hbar" || spec.type === "pyramid";
      const pie = spec.type === "pie" || spec.type === "doughnut";
      const area = spec.type === "area100";
      const stacked = ["stack", "stacked", "pyramid"].includes(spec.type);
      const grouped = spec.type === "stack100" || area ? "percentStacked" : stacked ? "stacked" : "clustered";
      const groups = { bar: [], line: [], secondary: [], area: [], pie: [] };
      table.series.forEach((series, index) => {
        const group = pie ? "pie" : area ? "area" : series.y2 ? "secondary" :
          (series.line || spec.type === "line") ? "line" : "bar";
        groups[group].push(seriesXml(sheetRef(name), table, index, group === "secondary" ? "line" : group, grouped));
      });
      const axisIds = (ids) => ids.map((id) => tag("axId", id)).join("");
      const groupXml = (type, data, settings, end = "") => data.length
        ? `<c:${type}Chart>${settings}${data.join("")}${end}</c:${type}Chart>` : "";
      const lineGroup = (data, ids) => groupXml(
        "line", data, tag("grouping", "standard"), tag("marker", 1) + axisIds(ids),
      );
      const bar = groupXml(
        "bar", groups.bar, tag("barDir", horizontal ? "bar" : "col") + tag("grouping", grouped),
        tag("gapWidth", 60) + tag("overlap", grouped === "clustered" ? 0 : 100) + axisIds(primaryIds),
      );
      const areaXml = groupXml("area", groups.area, tag("grouping", grouped), axisIds(primaryIds));
      const pieXml = groupXml(
        spec.type, groups.pie, tag("varyColors", 1),
        tag("firstSliceAng", 0) + (spec.type === "doughnut" ? tag("holeSize", 50) : ""),
      );
      const maximum = spec.type === "pyramid" ? chartExportPyramidLimit(table.series) : 1;
      const axisXml = (bar || areaXml || groups.line.length ? axes(spec, primaryIds, false, horizontal, maximum) : "") +
        (groups.secondary.length ? axes(spec, secondaryIds, true, false, chartExportSecondaryLimit(table.series)) : "");
      const plot = `<c:plotArea><c:layout/>${bar}${areaXml}${lineGroup(groups.line, primaryIds)}${lineGroup(groups.secondary, secondaryIds)}${pieXml}${axisXml}</c:plotArea>`;
      const legendEntries = table.series.map((series, index) => series.invisible
        ? `<c:legendEntry>${tag("idx", index)}${tag("delete", 1)}</c:legendEntry>` : "").join("");
      const legend = table.series.length > 1 || pie
        ? `<c:legend>${tag("legendPos", "b")}${legendEntries}<c:layout/>${tag("overlay", 0)}</c:legend>` : "";
      return xmlHeader + `<c:chartSpace xmlns:c="${chartNs}" xmlns:a="${mainNs}">` +
        `${tag("lang", "vi-VN")}<c:chart>${textTitle(spec.title)}${plot}${legend}${tag("plotVisOnly", 1)}${tag("dispBlanksAs", "gap")}</c:chart></c:chartSpace>`;
    }

    function drawingXml(spec, table) {
      const label = escapeXml(spec.title);
      const ratio = spec.image?.ratio ?? 0.62;
      const width = Math.min(960, Math.round(730 / ratio));
      const height = Math.round(width * ratio);
      const properties = `<xdr:cNvPr id="2" name="${label}"/>`;
      const graphic = spec.image
        ? `<xdr:pic><xdr:nvPicPr>${properties}<xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>`
        : `<xdr:graphicFrame><xdr:nvGraphicFramePr>${properties}<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${chartNs}"><c:chart xmlns:c="${chartNs}" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame>`;
      return xmlHeader + `<xdr:wsDr xmlns:xdr="${drawingNs}" xmlns:a="${mainNs}" xmlns:r="${officeRel}">` +
        `<xdr:oneCellAnchor><xdr:from><xdr:col>${table.headers.length + 1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
        `<xdr:ext cx="${width * 9525}" cy="${height * 9525}"/>${graphic}<xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;
    }

    const zipRel = (type, target) => xmlHeader + `<Relationships xmlns="${packageRel}">` +
      `<Relationship Id="rId1" Type="${officeRel}/${type}" Target="${target}"/></Relationships>`;
    const book = XLSX.utils.book_new();
    const indexName = "Mục lục";
    const usedNames = new Set([indexName.toLowerCase(), "history"]);
    function makeName(title) {
      const clean = title.replace(/[\\/:?*[\]\u0000-\u001F]/g, " ").trim().replace(/\s+/g, " ");
      const base = clean.replace(/^'+|'+$/g, "").trim() || "Biểu đồ";
      const safeSlice = (length) => base.slice(0, length).replace(/[\uD800-\uDBFF'\s]+$/g, "");
      let name = safeSlice(31);
      for (let i = 2; usedNames.has(name.toLowerCase()); i++) {
        const suffix = "_" + i;
        name = safeSlice(31 - suffix.length) + suffix;
      }
      usedNames.add(name.toLowerCase());
      return name;
    }
    const items = charts.map((chart) => {
      const spec = { ...chart, title: chartExportText(chart.title), note: chartExportText(chart.note),
        tab: chartExportText(chart.tab), yTitle: chartExportText(chart.yTitle), y2Title: chartExportText(chart.y2Title) };
      const table = spec.table || nativeTable(spec);
      const localizeCell = (cell) => typeof cell === "string" ? chartExportText(cell) : cell;
      return { spec, name: makeName(spec.title), table: {
        ...table, headers: table.headers.map(localizeCell), rows: table.rows.map((row) => row.map(localizeCell)),
      } };
    });
    const heading = [
      ["BIỂU ĐỒ HIV"],
      ["Nguồn: HIV INFO · HEAD"],
      ["Ngày chốt báo cáo", chartExportText(cutoff)],
      ["Thời điểm xuất", chartExportText(exportedAt)],
      [],
      ["Bộ lọc đang áp dụng"],
      ...filters.map((row) => row.map(chartExportText)),
      [],
      ["STT", "Tên biểu đồ", "Tab", "Sheet"],
    ];
    const index = XLSX.utils.aoa_to_sheet([...heading, ...items.map(({ spec, name }, i) => (
      [i + 1, spec.title, spec.tab, name]
    ))]);
    index["!cols"] = [25, 72, 24, 34].map((wch) => ({ wch }));
    items.forEach(({ name }, i) => {
      index["D" + (heading.length + i + 1)].l = { Target: "#" + sheetRef(name) + "!A1" };
    });
    XLSX.utils.book_append_sheet(book, index, indexName);
    for (const { spec, name, table } of items) {
      const note = spec.note || (!table.rows.length ? "Không có số liệu theo bộ lọc đang chọn." : "");
      const sheet = XLSX.utils.aoa_to_sheet([[spec.title], note ? [note] : [], table.headers, ...table.rows]);
      sheet["!cols"] = table.headers.map((header, column) => ({
        wch: table.rows.reduce((width, row) => typeof row[column] === "string"
          ? Math.max(width, Math.min(46, row[column].length + 2)) : width,
        Math.min(46, Math.max(column === 0 ? 20 : 13, String(header).length + 2))),
      }));
      for (const column of table.percentages || []) {
        for (let row = 0; row < table.rows.length; row++) {
          const cell = sheet[XLSX.utils.encode_cell({ r: row + 3, c: column })];
          if (cell?.t === "n") cell.z = percentFormat;
        }
      }
      XLSX.utils.book_append_sheet(book, sheet, name);
    }

    // SheetJS assigns sheetN.xml in workbook order. Each chart sheet has one drawing and no prior relationships.
    const zip = await JSZip.loadAsync(XLSX.write(book, { bookType: "xlsx", type: "array" }));
    const overrides = [];
    const addType = (part, kind) => overrides.push(`<Override PartName="/${part}" ContentType="${contentPrefix}${kind}+xml"/>`);
    for (const [index, { spec, name, table }] of items.entries()) {
      const id = index + 1;
      const sheet = "sheet" + (id + 1) + ".xml";
      const path = "xl/worksheets/" + sheet;
      const drawing = "drawing" + id + ".xml";
      const target = spec.image ? "media/image" + id + ".png" : "charts/chart" + id + ".xml";
      const source = await zip.file(path).async("string");
      const withoutGrid = source.replace(/<sheetView(?=\s|\/?>)([^>]*?)(\/?)>/g, (_, attrs, close) =>
        '<sheetView' + attrs.replace(/\s+showGridLines="[^"]*"/g, "") + ' showGridLines="0"' + close + '>',
      );
      zip.file(path, withoutGrid.replace("</worksheet>", `<drawing xmlns:r="${officeRel}" r:id="rId1"/></worksheet>`));
      zip.file("xl/worksheets/_rels/" + sheet + ".rels", zipRel("drawing", "../drawings/" + drawing));
      zip.file("xl/drawings/" + drawing, drawingXml(spec, table));
      zip.file("xl/drawings/_rels/" + drawing + ".rels", zipRel(spec.image ? "image" : "chart", "../" + target));
      zip.file("xl/" + target, spec.image ? spec.image.bytes : chartXml(spec, name, table));
      addType("xl/drawings/" + drawing, "drawing");
      if (!spec.image) addType("xl/" + target, "drawingml.chart");
    }
    const typesFile = "[Content_Types].xml";
    const contentTypes = await zip.file(typesFile).async("string");
    if (items.some(({ spec }) => spec.image)) overrides.unshift('<Default Extension="png" ContentType="image/png"/>');
    zip.file(typesFile, contentTypes.replace("</Types>", overrides.join("") + "</Types>"));
    return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  }

  function chartExportYears(years) {
    return years.length > 1 ? years[0] + "–" + years.at(-1) : years[0] || "";
  }

  function chartExportMonths(ranges, years) {
    return ranges.split(" và ").map((range) => range.split("–").map((month) =>
      "T" + month + "/" + years,
    ).join("–")).join(" và ");
  }

  function chartExportPeriodText(value, years, cutoff) {
    const text = chartExportText(value);
    const span = chartExportYears(years);
    if (!span) return text;
    const local = text.replace(/tháng ((?:\d{1,2}(?:–\d{1,2})?)(?: và \d{1,2}(?:–\d{1,2})?)*) các năm/g,
      (_, ranges) => chartExportMonths(ranges, span));
    return cutoff ? local.replace(/ngày \d{1,2}\/\d{1,2}(?![\d/])/g, "ngày " + reportDate(cutoff)) : local;
  }

  function chartExportText(value) {
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const monthPattern = months.map((month) => month.length > 3
      ? month.slice(0, 3) + "(?:" + month.slice(3) + ")?" : month).join("|");
    const monthNumber = (name) => months.findIndex((month) => month.toLowerCase().startsWith(name.slice(0, 3).toLowerCase())) + 1;
    const pad = (part) => String(part).padStart(2, "0");
    const day = (d, m, y) => pad(d) + "/" + pad(m) + "/" + y;
    return String(value ?? "")
      .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
      .replace(/\b(\d{4})-(\d{2})-(\d{2})(?!\d)/g, (_, y, m, d) => day(d, m, y))
      .replace(new RegExp("\\b(" + monthPattern + ")\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})\\b", "gi"), (_, m, d, y) => day(d, monthNumber(m), y))
      .replace(new RegExp("\\b(\\d{1,2})\\s+(" + monthPattern + ")\\.?\\s+(\\d{4})\\b", "gi"), (_, d, m, y) => day(d, monthNumber(m), y))
      .replace(new RegExp("\\b(" + monthPattern + ")\\.?[ /-]+(\\d{4})\\b", "gi"), (_, m, y) => "T" + monthNumber(m) + "/" + y)
      .replace(/\b(\d{4}(?:–\d{4})?), tháng ((?:\d{1,2}(?:–\d{1,2})?)(?: và \d{1,2}(?:–\d{1,2})?)*)/g,
        (_, years, ranges) => chartExportMonths(ranges, years))
      .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (_, d, m, y) => day(d, m, y));
  }

  function chartExportSpec(spec, years = []) {
    const yearLabel = chartExportYears(years);
    let labels = spec.labels || [];
    let series = spec.series || [];
    let type = spec.type;
    if (type === "treemap") {
      const ranked = spec.items
        .map(([label, value], index) => ({ label, value, color: se(index, spec.items.length) }))
        .filter(({ value }) => value > 0)
        .sort((first, second) => second.value - first.value);
      type = "hbar";
      labels = ranked.map(({ label }) => label);
      series = [{
        name: "Số ca",
        data: ranked.map(({ value }) => value),
        colors: ranked.map(({ color }) => color),
      }];
    } else if (type === "pyramid") {
      // Put one sex to the left of zero and keep each age group's two bars aligned.
      series = series.map((item, index) => index === 0
        ? { ...item, data: item.data.map((value) => Number.isFinite(value) ? -Math.abs(value) : null) }
        : item);
    } else if (spec.id === "monthlyPeriod" && yearLabel) {
      labels = labels.map((label) => String(label).replace(/^Tháng (\d{1,2})$/i, "T$1/" + yearLabel));
    }
    return {
      ...spec, type,
      title: chartExportText(spec.title),
      note: chartExportText(spec.note),
      yTitle: chartExportText(spec.yTitle),
      y2Title: chartExportText(spec.y2Title),
      labels: labels.map(chartExportText),
      series: series.map((item) => ({
        ...item,
        name: chartExportText(item.name),
        labels: item.labels?.map(chartExportText),
      })),
    };
  }

  const chartExportCountFormat = "[$-42A]#,##0";
  const chartExportPercentFormat = "[$-42A]0.0%";
  const chartExportPyramidFormat = chartExportCountFormat + ";" + chartExportCountFormat;

  function chartExportPyramidLimit(series) {
    const maximum = Math.max(1, ...series.flatMap((item) => item.data.map((value) => Math.abs(value || 0))));
    return Math.ceil(maximum * 1.15);
  }

  function chartExportSecondaryLimit(series) {
    return series.reduce((maximum, item) => item.y2
      ? item.data.reduce((limit, value) => Number.isFinite(value) ? Math.max(limit, Math.ceil(value / 10) / 10) : limit, maximum)
      : maximum, 1);
  }

  function chartExportXml(value) {
    return String(value ?? "").replace(
      /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,
      "",
    ).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
    })[char]);
  }

  function chartExportLabelXml(label, index, position) {
    return '<c:dLbl><c:idx val="' + index + '"/><c:tx><c:rich><a:bodyPr/><a:lstStyle/>' +
      '<a:p><a:r><a:rPr lang="vi-VN"><a:latin typeface="Aptos"/></a:rPr><a:t xml:space="preserve">' +
      chartExportXml(label) + '</a:t></a:r></a:p></c:rich></c:tx>' +
      '<c:dLblPos val="' + position + '"/><c:showLegendKey val="0"/><c:showVal val="0"/>' +
      '<c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbl>';
  }
  /* @feature:chart-excel:end */

  /* @feature:chart-excel:start */
  const chartExcelMaps = new WeakMap();
  const chartExcelEpi = "Tình hình dịch";
  const chartExcelQuality = "Chất lượng dữ liệu";
  const chartExcelKinds = ["mapSvg", "qmapSvg"];
  let chartExcelBusy = false;

  function chartExcelRememberMap(svg, units, metric, outbreak) {
    const quality = metric.kind === "qpercent";
    const percent = quality || metric.kind === "percent";
    const headers = outbreak
      ? ["Tỉnh", "Xã", "A", "B", "C", "μ", "σ", "Ngưỡng", "X", "X−μ", "Ca tháng T", "Tiêu chí đạt"]
      : ["Tỉnh/TP", "Xã/Phường"];
    if (!outbreak) {
      if (quality) headers.push("Tỷ lệ", "Hồ sơ có vấn đề", "Mẫu số");
      else headers.push(metric.label);
    }
    const rows = units.filter((unit) => unit.inF).map((unit) => {
      const row = [unit.p.name, unit.c.name];
      if (outbreak) {
        const st = unit.st || {};
        const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
        return [
          ...row,
          st.A ?? 0,
          st.B ?? 0,
          st.C ?? 0,
          st.hasSufficientBaseline ? round2(st.mean) : null,
          st.hasSufficientBaseline ? round2(st.sd) : null,
          st.hasSufficientBaseline ? round2(st.threshold) : null,
          st.X ?? 0,
          st.hasSufficientBaseline ? round2(st.excess) : null,
          st.monthT ?? 0,
          st.criteriaStatus || "Không",
        ];
      }
      const value = percent && unit.value != null ? unit.value / 100 : unit.value;
      return quality ? [...row, value, value == null ? null : unit.qbad, unit.qden] : [...row, value];
    });
    chartExcelMaps.set(svg, { headers, rows, percentages: percent && !outbreak ? [2] : [] });
  }

  const chartExcelMessageSvg = (message) => (
    `<svg viewBox="0 0 640 120"><text x="320" y="65" text-anchor="middle" fill="#46556a" font-family="Segoe UI, Arial, sans-serif" font-size="14">${M(message)}</text></svg>`
  );

  function chartExcelMap(id, overrideSvg = null) {
    const svg = overrideSvg || C(id);
    const quality = id === "qmapSvg";
    const tab = quality ? chartExcelQuality : chartExcelEpi;
    const selector = C(quality ? "qualityMapField" : "mapMetric");
    const heading = C(id).closest(".mapCard").querySelector("h2").textContent;
    const metric = !quality && Yt.on ? "Cảnh báo dịch" : selector.selectedOptions[0]?.text;
    const title = metric ? heading + " — " + metric : heading;
    const note = C(quality ? "qmapStatus" : "mapStatus").textContent;
    const table = chartExcelMaps.get(svg) || { headers: ["Tỉnh/TP", "Xã/Phường"], rows: [] };
    if (!svg.childElementCount) return { title, tab, note, table, svg: chartExcelMessageSvg(note) };
    const clone = svg.cloneNode(true);
    clone.insertAdjacentHTML("afterbegin", `<style>${da}</style>`);
    return { title, tab, note, table, svg: clone.outerHTML };
  }

  function chartExcelFromSpec(spec, tab, title, note = spec.note) {
    // A cause can be HIV INFO free text. Preserve each plotted count without copying that text.
    if (spec.id === "deadCause") {
      const standard = new Set(["Nguyên nhân khác", ...Object.values(yn).map((label) => zzDC[label] || label)]);
      let other = 0;
      spec = { ...spec, labels: spec.labels.map((label) => standard.has(label)
        ? label : "Nguyên nhân khác (" + (++other) + ")") };
      if (other) note = "Các nguyên nhân ghi tự do được thay bằng nhãn nhóm.";
    }
    return chartExportSpec({ ...spec, title, tab, note }, jt());
  }

  function chartExcelSpecs(only) {
    const { A: aggregate, bench } = mn();
    const specs = [];
    const reportYears = jt();
    if (only !== "qualityRecentChart" && !chartExcelKinds.includes(only)) {
      // The same aggregate and factory populate Ke, used by the slideshow export.
      const epi = { ...ri(aggregate, { ...En(bench, aggregate), bench }), monthlyPeriod: monthlyPeriodSpec() };
      for (const [, ids] of Yn) {
        for (const id of ids) {
          if (!epi[id] || (only && id !== only)) continue;
          const title = epi[id].title || C(id).closest("section").querySelector("h3").textContent;
          const note = ht && (id === "topHigh" || id === "topLow")
            ? C(id).closest("section").querySelector(".sub")?.textContent
            : [chartExportPeriodText(epi[id].periodNote, reportYears, z), epi[id].warnNote, epi[id].note].filter(Boolean).join(" · ");
          specs.push(chartExcelFromSpec(epi[id], chartExcelEpi, title, note));
        }
      }
    }
    if (!only || only === "qualityRecentChart") {
      const available = di(aggregate);
      const selected = ia.sel ? available.filter((year) => ia.sel.has(year)) : [];
      const years = selected.length && selected.length < available.length ? selected : null;
      const spec = Sn(aggregate, pn(), years);
      const missing = spec.labels.filter((_, i) => spec.series[0].labels[i] === "Không có trường");
      // Keep the plotted values and identify the columns missing from the imported file.
      const note = "Năm phát hiện dùng trong cascade XNNM: " + (years ? years.join(", ") : "Tất cả") +
        (missing.length ? ". Không có trường cho: " + missing.join(", ") + "." : ".");
      specs.push(chartExcelFromSpec(spec, chartExcelQuality,
        "Tình hình thực hiện XNNM (ca mới sau loại trùng)", note));
    }
    return specs;
  }

  async function chartExcelExport(button, only) {
    if (chartExcelBusy) return;
    if (!j.length) {
      st('<span class="bad">Nạp và phân tích tệp HIV INFO trước khi xuất biểu đồ.</span>');
      return;
    }
    chartExcelBusy = button.disabled = true;
    try {
      st("Đang tạo file Excel biểu đồ…");
      await Promise.all([rn("xlsx"), rn("pptx")]);
      const maps = chartExcelKinds.filter((id) => !only || only === id);
      // Resolve cached geometry before taking the snapshot of the applied filters.
      if (maps.length) await Be();
      const now = new Date();
      const filters = ln.flatMap(({ key, label }) => {
        const labels = appliedFilters[key]?.labels;
        if (!labels) return [];
        const rows = [[label, ""]];
        for (const text of labels) {
          const current = rows[rows.length - 1];
          if (!current[1]) current[1] = text;
          else if (current[1].length + text.length > 12000) rows.push([label + " (tiếp)", text]);
          else current[1] += ", " + text;
        }
        return rows;
      });
      const tierMeta = getTierMeta();
      filters.unshift(["Tuyến / Địa bàn", tierMeta.fullLabel]);
      filters.push(["Kỳ báo cáo", gn()], ["So sánh theo năm", chartExportPeriodText(comparisonLabel(), jt(), z)]);
      const cutoff = reportDate(reportLifeCutoff());
      filters.push(["Ngày chốt dữ liệu", reportDate(z)]);
      const specs = themeWithLight(() => chartExcelSpecs(only));
      const ceIsDark = document.documentElement.getAttribute("data-theme") === "dark";
      const ceMapSvgs = new Map();
      if (ceIsDark) {
        await themeWithLightAsync(() =>
          Promise.all(
            maps.map((id) => {
              const tmp = U("svg", { viewBox: "0 0 1040 720" });
              ceMapSvgs.set(id, tmp);
              return St(id === "qmapSvg" ? "quality" : undefined, tmp);
            }),
          ),
        );
      } else {
        await Promise.all(maps.map((id) => St(id === "qmapSvg" ? "quality" : undefined)));
      }
      const [epiMap, qualityMap] = chartExcelKinds.map((id) =>
        maps.includes(id) ? chartExcelMap(id, ceMapSvgs.get(id) || null) : null,
      );
      if (qualityMap) {
        const qualityIndex = specs.findIndex(({ tab }) => tab === chartExcelQuality);
        specs.splice(qualityIndex < 0 ? specs.length : qualityIndex, 0, qualityMap);
      }
      if (epiMap) specs.unshift(epiMap);
      for (const spec of specs) {
        if (!spec.svg) continue;
        const png = await ga(spec.svg);
        const encoded = png.data.slice(png.data.indexOf(",") + 1);
        spec.image = { bytes: Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)), ratio: png.ratio };
      }
      if (!specs.length) throw Error("Không có biểu đồ để xuất.");
      const bytes = await buildChartXlsx(window.XLSX, window.JSZip, {
        charts: specs, filters, cutoff, exportedAt: now.toLocaleString("vi-VN"),
      });
      const day = me(now).replace(/-/g, "");
      const fname = `HEAD_BieuDo_${tierMeta.id || fi}_${day}.xlsx`;
      const saved = await saveExportFile(
        fname,
        bytes,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      if (saved.canceled) {
        st("Đã hủy lưu file Excel biểu đồ.");
      } else {
        st(
          saved.viaIpc
            ? `<span class="good">Đã lưu: ${M(saved.filePath)}</span> (${specs.length} biểu đồ).`
            : `<span class="good">✓ Đã xuất ${specs.length} biểu đồ ra Excel.</span>`,
        );
      }
    } catch (error) {
      console.error(error);
      st(`<span class="bad">Không thể xuất biểu đồ ra Excel: ${M(error.message || error)}</span>`);
    } finally {
      chartExcelBusy = button.disabled = false;
    }
  }

  function chartExcelButton(host, id, heading) {
    if (!host || host.querySelector(".chartExcelButton")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn ghost sm chartExcelButton";
    button.textContent = "⤓ Excel";
    button.title = "Xuất riêng biểu đồ này ra Excel";
    button.onclick = () => chartExcelExport(button, id);
    if (heading) {
      host.style.position = "relative";
      heading.style.paddingRight = "76px";
      Object.assign(button.style, { position: "absolute", top: "8px", right: "8px", zIndex: "1" });
    }
    host.append(button);
  }

  const chartExcelReportButton = C("chartExcelBtn");
  chartExcelReportButton.onclick = () => chartExcelExport(chartExcelReportButton);
  for (const id of chartExcelKinds) chartExcelButton(C(id).closest(".mapCard").querySelector(".mapControls"), id);
  /* @feature:chart-excel:end */

  /* @feature:bridge:start */
  Object.defineProperty(window, "HEADBridge", { value: Object.freeze({
    getHivRecords: () => j,
    getHivSourceName: () => ve,
    getColumns: () => Object.freeze({ ...Xt }),
    getCutoffDate: () => me(z),
    getReportCutoffDate: () => me(reportLifeCutoff()),
    getVariant: () => fi,
    getTier: () => getTier(),
    getTierMeta: () => Object.freeze(getTierMeta()),
    getPhcrParams: () => Object.freeze(sanitizePhcrStateForPref()),
    getLastPhcrResult: () => lastPhcrResult,
    getSecondaryRemovedCount: () => Object.freeze({ inScope: secInScope().length, total: secRemovedTotal, keepMode: secKeepMode }),
    getDedupUnmergedCount: () => dedupUnmergedCount,
    getDateFormatWarnings: () => dateFormatWarnings.slice(),
    getFilterState: () => Object.freeze({
      ...Object.fromEntries(ln.map(({ key }) => {
        const values = selectedFilter(key);
        return [key, values ? Object.freeze([...values]) : null];
      })),
      period: Object.freeze({ yearFrom: A.y1, yearTo: A.y2, monthFrom: A.m1, monthTo: A.m2, comparison: A.comparison }),
    }),
    filterHivRecords: () => At().slice(),
    async ensureLib(name, { source = false } = {}) {
      if (!["xlsx", "chart", "pptx"].includes(name)) throw new Error("Gói dữ liệu không được hỗ trợ.");
      if (source) return on(name, "text");
      await rn(name);
      return { xlsx: window.XLSX, chart: window.Chart, pptx: window.PptxGenJS }[name];
    },
    async saveFile(name, bytes) {
      const saved = await saveExportFile(name, bytes);
      return Boolean(saved && saved.saved);
    },
  }) });
  /* @feature:bridge:end */

  document.addEventListener("head:tier-selected", (ev) => {
    const selected = ev?.detail || getTier();
    if (!isIdentifiedExportAllowed(selected)) dedupRevealAllowed = !1;
    applyTierUiToShell(selected);
    renderPhcrParamPanels();
    const key = getTierKey(selected);
    const reBanner = C("tierReanalyzeBanner");
    const reText = C("tierReanalyzeText");
    if (j.length && analyzedTierKey && key !== analyzedTierKey) {
      const meta = getTierMeta(selected);
      if (reText) {
        reText.textContent =
          "Đã chuyển sang " +
          meta.fullLabel +
          ". Hãy bấm “Phân tích lại ngay” để áp dụng phạm vi địa bàn, biểu đồ so sánh và ngưỡng cảnh báo mới" +
          (en ? " (giữ nguyên tệp " + en.name + ")." : ".");
      }
      if (reBanner) reBanner.hidden = !1;
      if (en) C("analyze").disabled = !1;
      st(
        `<span class="warn">Đã đổi tuyến sang ${M(meta.fullLabel)} — vui lòng bấm “2. Phân tích dữ liệu” để phân tích lại.</span>`,
      );
    } else if (reBanner) {
      reBanner.hidden = !0;
    }
  });
  const tierReBtn = C("tierReanalyzeBtn");
  if (tierReBtn) {
    tierReBtn.onclick = () => {
      if (en) Bi();
      else {
        const reBanner = C("tierReanalyzeBanner");
        if (reBanner) reBanner.hidden = !0;
        C("file").click();
      }
    };
  }
  applyTierUiToShell(getTier());
  renderPhcrParamPanels();
  loadPhcrPreference();

  ((C("pickBtn").onclick = () => {
      if (!getTier()) {
        st('<span class="bad">Vui lòng chọn tuyến công tác và địa bàn trước khi chọn file HIV INFO.</span>');
        const changeBtn = C("wlcChangeTierBtn");
        if (changeBtn) changeBtn.click();
        return;
      }
      C("file").click();
    }),
    (C("file").onchange = (t) => {
      ((en = t.target.files[0] || null),
        en &&
          ((C("analyze").disabled = !1),
          st(`<span class="good">✓ Đã chọn ${M(en.name)}</span> • Bấm “Phân tích dữ liệu” để xử lý.`)));
    }),
    (C("analyze").onclick = Bi),
    (C("cutoffInput").onchange = (t) => {
      const e = t.target.value;
      z = e ? new Date(e + "T00:00:00") : Nn;
      if (!e) t.target.value = me(Nn);
      refreshAppliedFilters();
    }),
    (C("yearComparison").onchange = (event) => {
      pendingPeriod.comparison = event.target.value;
      Pt();
    }),
    (C("applyFilters").onclick = () => applyFilters()),
    C("filterPanel").addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing || event.target.closest("#reset, #fToggle")) return;
      if (C("applyFilters").disabled) return;
      event.preventDefault();
      applyFilters();
    }),
    (C("reset").onclick = ji),
    (C("fToggle").onclick = () => {
      const t = C("filterPanel").classList.toggle("collapsed");
      C("fToggle").textContent = t ? "Mở rộng" : "Thu gọn";
    }),
    document.querySelectorAll(".tab").forEach((t) => (t.onclick = () => Fe(t.dataset.tab))),
    (C("excelBtn").onclick = la),
    (C("minutesBtn").onclick = ha),
    (C("qListExportBtn").onclick = () => zzQExport(zzQItems())),
    (C("pptBtn").onclick = ua),
    ["natAlive", "natDead", "natDate", "kvpnAlive", "kvpnDead", "kvpnDate"].forEach((t) => {
      const e = C(t);
      if (!e) return;
      const isDate = t === "natDate" || t === "kvpnDate";
      e.oninput = () => {
        if (isDate && String(e.value ?? "").trim()) {
          if (t === "natDate") natAutoDate = "";
          else kvpnAutoDate = "";
        }
        ((Ct.dash = 1), clearTimeout(hn), (hn = setTimeout(() => It(Vt), 150)));
      };
      if (isDate) {
        e.onblur = () => {
          if (!String(e.value ?? "").trim()) {
            const cutoff = reportLifeCutoff();
            const cutoffIso = cutoff ? me(cutoff) : "";
            if (cutoffIso) {
              e.value = cutoffIso;
              if (t === "natDate") natAutoDate = cutoffIso;
              else kvpnAutoDate = cutoffIso;
            }
            ((Ct.dash = 1), clearTimeout(hn), It(Vt));
          }
        };
      }
    }));
  for (const t of ["notReviewed", "needReview", "reviewedCases"]) {
    const e = C(t),
      n = "hiv_dashboard_manual_" + t;
    try {
      const i = localStorage.getItem(n);
      i !== null && (e.value = i);
    } catch {}
    e.addEventListener("input", () => {
      try {
        localStorage.setItem(n, e.value);
      } catch {}
    });
  }
  ((C("embedBtn").onclick = () => {
    const meta = getTierMeta();
    ((ft = ""),
      (C("embedCode").value = ""),
      (C("embedInfo").textContent = ""),
      (C("eo_title").value = meta.areaLabel ? "Tình hình dịch HIV — " + meta.areaLabel : "Tình hình dịch HIV"),
      C("embedModal").classList.add("on"));
  }),
    (C("embedClose").onclick = () => C("embedModal").classList.remove("on")),
    (C("embedModal").onclick = (t) => {
      t.target.id === "embedModal" && C("embedModal").classList.remove("on");
    }),
    document.querySelectorAll("#embedModal input").forEach((t) =>
      t.addEventListener("change", () => {
        ft = "";
      }),
    ),
    (C("embedMake").onclick = Un),
    (C("embedSave").onclick = ba),
    (C("embedCopy").onclick = Ca),
    (window.requestIdleCallback || ((t) => setTimeout(t, 800)))(() => {
      (Te().catch(() => {}), Me().catch((t) => st(`<span class="bad">${M(t.message)}</span>`)));
    }));
  /* @feature:theme:start */
  (() => {
    const KEY = "head.theme";
    const VALID = new Set(["system", "light", "dark"]);
    const mq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const readSaved = () => {
      try {
        const v = localStorage.getItem(KEY);
        return VALID.has(v) ? v : "system";
      } catch {
        return "system";
      }
    };
    const resolveTheme = (mode) => (mode === "system" ? (mq && mq.matches ? "dark" : "light") : mode);
    let currentMode = readSaved();
    let currentTheme = resolveTheme(currentMode);

    function syncButtons() {
      document.querySelectorAll("[data-theme-mode]").forEach((btn) => {
        const on = btn.getAttribute("data-theme-mode") === currentMode;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }

    function applyTheme(mode, { persist = true, redraw = true } = {}) {
      const nextMode = VALID.has(mode) ? mode : "system";
      const nextTheme = resolveTheme(nextMode);
      const changed = nextTheme !== currentTheme || document.documentElement.getAttribute("data-theme") !== nextTheme;
      currentMode = nextMode;
      currentTheme = nextTheme;
      if (persist) {
        try {
          localStorage.setItem(KEY, nextMode);
        } catch {}
      }
      document.documentElement.setAttribute("data-theme", nextTheme);
      document.documentElement.setAttribute("data-theme-mode", nextMode);
      document.documentElement.style.colorScheme = nextTheme;
      syncButtons();
      themeSyncPalette(false);
      themeSyncChartDefaults();
      if (redraw && changed) {
        Ct.dash = Ct.quality = Ct.problem = Ct.report = 1;
        if (j.length && (Vt === "dash" || Vt === "quality" || Vt === "problem" || Vt === "report")) {
          It(Vt, true);
        }
        document.dispatchEvent(new CustomEvent("head:theme-changed", { detail: { theme: nextTheme, mode: nextMode } }));
      }
    }

    document.addEventListener("click", (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest("[data-theme-mode]") : null;
      if (!btn) return;
      applyTheme(btn.getAttribute("data-theme-mode"), { persist: true, redraw: true });
    });

    if (mq) {
      const onSystemChange = () => {
        if (currentMode === "system") applyTheme("system", { persist: false, redraw: true });
      };
      if (typeof mq.addEventListener === "function") mq.addEventListener("change", onSystemChange);
      else if (typeof mq.addListener === "function") mq.addListener(onSystemChange);
    }

    let printRestoreDark = false;
    window.addEventListener("beforeprint", () => {
      if (currentTheme !== "dark") return;
      printRestoreDark = true;
      themeForceLight = true;
      themeSyncPalette(true);
      themeSyncChartDefaults();
      if (j.length && (Vt === "dash" || Vt === "quality" || Vt === "problem" || Vt === "report")) {
        It(Vt, true);
      }
    });
    window.addEventListener("afterprint", () => {
      if (!printRestoreDark) return;
      printRestoreDark = false;
      themeForceLight = false;
      themeSyncPalette(false);
      themeSyncChartDefaults();
      if (j.length && (Vt === "dash" || Vt === "quality" || Vt === "problem" || Vt === "report")) {
        It(Vt, true);
      }
    });

    applyTheme(currentMode, { persist: false, redraw: false });
    window.HEADTheme = Object.freeze({
      getMode: () => currentMode,
      getTheme: () => currentTheme,
      setMode: (mode) => applyTheme(mode, { persist: true, redraw: true }),
      syncButtons,
    });
  })();
  /* @feature:theme:end */
})();

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const XLSX = require("../src/vendor/xlsx.js");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "testdata", "synth");

function loadMeta() {
  const sb = {};
  sb.window = sb;
  sb.globalThis = sb;
  vm.runInNewContext(fs.readFileSync(path.join(root, "src/modules/tt05/tt05-meta.js"), "utf8"), sb);
  return {
    META: sb.HEADTT05._meta,
    KEYS: sb.HEADTT05._raw.DATA.keys,
  };
}

function loadProvincesFromMaprows() {
  const maprows = JSON.parse(fs.readFileSync(path.join(root, "src/data/maprows.json"), "utf8"));
  const clean = (x) =>
    String(x || "")
      .normalize("NFC")
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^(?:(?:thành\s+phố|tỉnh)\s+|tp\.\s*|tp\s+)/i, "")
      .replace(/\s*[-–—]\s*/g, " - ");
  const old2new = new Map();
  for (const r of maprows) {
    const nw = clean(r[0]);
    const old = clean(String(r[2] || "").replace(/^KV\s+/i, ""));
    old2new.set(old, nw);
  }
  const old63 = [...old2new.keys()].sort((a, b) => a.localeCompare(b, "vi"));
  const new34 = [...new Set(old2new.values())].sort((a, b) => a.localeCompare(b, "vi"));
  return { old63, new34, old2new };
}

const CITIES_NEW = new Set(["Hà Nội", "Hải Phòng", "Huế", "Đà Nẵng", "Cần Thơ", "Hồ Chí Minh"]);
const CITIES_OLD = new Set(["Hà Nội", "Hải Phòng", "Đà Nẵng", "Cần Thơ", "Hồ Chí Minh"]);

function formatAdminName(name, isOld) {
  if (isOld && name === "Huế") return "Tỉnh Thừa Thiên Huế";
  const cities = isOld ? CITIES_OLD : CITIES_NEW;
  return (cities.has(name) ? "Thành phố " : "Tỉnh ") + name;
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function scaleForProvince(name, isOld) {
  const base = name === "Hồ Chí Minh" ? 12 : name === "Hà Nội" ? 9 : ["Đồng Nai", "Hải Phòng", "Cần Thơ", "An Giang", "Đà Nẵng", "Nghệ An", "Thanh Hóa"].includes(name) ? 4 : 1.5;
  const jitter = 0.75 + hashSeed(name) * 0.5;
  return (isOld ? base * 0.58 : base) * jitter;
}

function makeQuarterIndicators(name, qIdx, prevState, isOld) {
  const s = scaleForProvince(name, isOld);
  const qFactor = 1 + qIdx * 0.03;
  const ri = (n) => Math.max(0, Math.round(n));
  const v = {};

  // Bảng 1 (lũy tích từ đầu năm)
  const cumMult = qIdx + 1;
  v.b1_ma_tuy_bkt = ri(180 * s * cumMult);
  v.b1_ma_tuy_bcs = ri(140 * s * cumMult);
  v.b1_ma_tuy_cbt = ri(25 * s * cumMult);
  v.b1_ban_dam_bkt = ri(10 * s * cumMult);
  v.b1_ban_dam_bcs = ri(160 * s * cumMult);
  v.b1_ban_dam_cbt = ri(60 * s * cumMult);
  v.b1_msm_bkt = ri(12 * s * cumMult);
  v.b1_msm_bcs = ri(240 * s * cumMult);
  v.b1_msm_cbt = ri(220 * s * cumMult);
  v.b1_tg_bkt = ri(2 * s * cumMult);
  v.b1_tg_bcs = ri(20 * s * cumMult);
  v.b1_tg_cbt = ri(18 * s * cumMult);
  v.b1_ban_tinh_bkt = ri(8 * s * cumMult);
  v.b1_ban_tinh_bcs = ri(85 * s * cumMult);
  v.b1_ban_tinh_cbt = ri(30 * s * cumMult);
  v.b1_khac_bkt = ri(5 * s * cumMult);
  v.b1_khac_bcs = ri(45 * s * cumMult);
  v.b1_khac_cbt = ri(15 * s * cumMult);

  // Bảng 2 (Tư vấn, xét nghiệm HIV)
  const b2Groups = [
    ["ma_tuy", 140, 0.028],
    ["ban_dam", 110, 0.014],
    ["msm", 260, 0.045],
    ["tg", 22, 0.035],
    ["ban_tinh", 95, 0.032],
    ["pnmt", 1600, 0.0012],
    ["pnmt_mt", 1200, 0.001],
    ["pnmt_cd", 400, 0.0018],
    ["lao", 280, 0.022],
    ["pham_nhan", 180, 0.015],
    ["sti", 150, 0.016],
    ["nvqs", 190, 0.002],
    ["khac", 620, 0.008],
    ["tre", 45, 0.02],
  ];
  let sumLuotXn = 0;
  let sumLuotDuong = 0;
  let sumXn = 0;
  let sumDuong = 0;
  for (const [gk, baseXn, posRate] of b2Groups) {
    const xn = ri(baseXn * s * qFactor);
    const luotXn = ri(xn * 1.08);
    const duong = Math.min(xn, ri(xn * posRate));
    const luotDuong = Math.min(luotXn, duong + (duong > 0 ? 1 : 0));
    v[`b2_${gk}_luot_xn`] = luotXn;
    v[`b2_${gk}_luot_duong`] = luotDuong;
    v[`b2_${gk}_xn`] = xn;
    v[`b2_${gk}_duong`] = duong;
    if (gk !== "pnmt_mt" && gk !== "pnmt_cd") {
      sumLuotXn += luotXn;
      sumLuotDuong += luotDuong;
      sumXn += xn;
      sumDuong += duong;
    }
  }
  v.b2_luot_xn = sumLuotXn;
  v.b2_luot_duong = sumLuotDuong;
  v.b2_xn = sumXn;
  v.b2_duong = sumDuong;

  // Bảng 3 (Methadone)
  v.b3_dang_dt = ri(340 * s * (1 + qIdx * 0.01));
  v.b3_tren6 = ri(v.b3_dang_dt * 0.84);
  v.b3_tren12 = ri(v.b3_dang_dt * 0.72);
  v.b3_hiv = ri(v.b3_dang_dt * 0.14);
  v.b3_bo_tri = ri(v.b3_dang_dt * 0.025);

  // Bảng 4 (ARV — cân đối tuyệt đối)
  const cuoiKyTruoc = prevState ? prevState.b4_dang_dt : ri(2100 * s);
  const moi = Math.max(1, ri(v.b2_duong * 0.94));
  const dtLai = ri(12 * s);
  const chuyenDen = ri(18 * s);
  const chuyenDi = ri(15 * s);
  const boTri = ri(14 * s);
  const tuVong = ri(9 * s);
  const dangDt = Math.max(0, cuoiKyTruoc + moi + dtLai + chuyenDen - chuyenDi - boTri - tuVong);
  v.b4_cuoi_ky_truoc = cuoiKyTruoc;
  v.b4_moi = moi;
  v.b4_dt_lai = dtLai;
  v.b4_chuyen_den = chuyenDen;
  v.b4_chuyen_di = chuyenDi;
  v.b4_bo_tri = boTri;
  v.b4_tu_vong = tuVong;
  v.b4_dang_dt = dangDt;
  v.b4_tlvr6_xn = Math.max(1, ri(moi * 0.85));
  v.b4_tlvr6_ucche = Math.min(v.b4_tlvr6_xn, ri(v.b4_tlvr6_xn * 0.96));
  v.b4_tlvr12_xn = Math.max(1, ri(dangDt * 0.24));
  v.b4_tlvr12_ucche = Math.min(v.b4_tlvr12_xn, ri(v.b4_tlvr12_xn * 0.975));

  // Bảng 5 (Lao/HIV)
  v.b5_ltta = Math.min(moi, ri(moi * 0.92));
  v.b5_ltta_ht = ri(v.b5_ltta * 0.86);
  v.b5_ltta_dang = ri(dangDt * 0.91);
  v.b5_ltta_dang_ht = ri(v.b5_ltta_dang * 0.88);
  v.b5_arv_mac_lao = Math.max(1, ri(dangDt * 0.012));
  v.b5_arv_dt_lao = Math.min(v.b5_arv_mac_lao, ri(v.b5_arv_mac_lao * 0.96));
  v.b5_dt_lao = Math.min(v.b2_lao_duong, ri(v.b2_lao_duong * 0.92));

  // Bảng 6–7 (Mẹ con)
  const pnmtPos = Math.max(1, v.b2_pnmt_duong);
  v.b6_arv_mang_thai = ri(pnmtPos * 0.82);
  v.b6_arv_chuyen_da = Math.max(0, pnmtPos - v.b6_arv_mang_thai);
  v.b6_pnmt_arv = v.b6_arv_mang_thai + v.b6_arv_chuyen_da;
  v.b6_tre_de_song = v.b6_pnmt_arv;
  v.b6_tre_arv = v.b6_tre_de_song;
  v.b7_pcr = v.b6_tre_de_song;
  v.b7_pcr_duong = Math.min(v.b2_tre_duong, ri(v.b7_pcr * 0.02));

  // Bảng 8 (PrEP)
  const prevPrep = prevState ? prevState.b8_dang_dt : ri(260 * s);
  v.b8_moi = ri(45 * s * qFactor);
  v.b8_it_nhat_1 = prevPrep + v.b8_moi + ri(12 * s);
  v.b8_dang_dt = Math.max(0, v.b8_it_nhat_1 - ri(24 * s));
  v.b8_msm_dang = ri(v.b8_dang_dt * 0.78);

  // Bảng 9 (Truyền thông)
  v.b9_luot_tt = ri(120 * s * qFactor);
  v.b9_nguoi_tt = ri(v.b9_luot_tt * 38);

  return v;
}

function buildWorkbook(periodLabel, rowsData, META) {
  const wb = XLSX.utils.book_new();
  const bySheet = {};
  for (const [k, [sh, ci]] of Object.entries(META.cols)) {
    (bySheet[sh] || (bySheet[sh] = [])).push([k, ci]);
  }
  const sheetOrder = ["Bảng 1", "Bảng 2", "Bảng 3", "Bảng 4", "Bảng 5", "Bảng 6", "Bảng 7", "Bảng 8", "Bảng 9"];
  for (const sh of sheetOrder) {
    const items = (bySheet[sh] || []).sort((a, b) => a[1] - b[1]);
    const maxCol = items.length ? Math.max(...items.map((x) => x[1])) : 2;
    const width = maxCol + 1;
    const mkRow = (entries) => {
      const r = new Array(width).fill(null);
      for (const [ci, val] of entries) r[ci] = val;
      return r;
    };

    const hdrEntries = [
      [0, "STT"],
      [1, "Đơn vị"],
    ];
    for (const [k, ci] of items) {
      if (sh === "Bảng 6" && META.b6h[k]) {
        hdrEntries.push([ci, META.b6h[k]]);
      } else {
        const info = META.info[k];
        hdrEntries.push([ci, info ? `${info[1]} ${info[2]}` : k]);
      }
    }

    const aoa = [
      mkRow([[0, "BÁO CÁO HOẠT ĐỘNG PHÒNG, CHỐNG HIV/AIDS THEO THÔNG TƯ 05"]]),
      mkRow([[0, sh]]),
      mkRow(hdrEntries),
      mkRow([[1, periodLabel]]),
      ...rowsData.map((row, idx) => {
        const entries = [
          [0, idx + 1],
          [1, row.displayName],
        ];
        for (const [k, ci] of items) {
          entries.push([ci, row.values[k] ?? null]);
        }
        return mkRow(entries);
      }),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), sh);
  }
  return wb;
}

function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const { META } = loadMeta();
  const { old63, new34, old2new } = loadProvincesFromMaprows();

  const expected = {
    generatedNote: "Synthetic TT05 quarterly workbooks for offline E2E/unit testing (no real data)",
    files: {},
    periods: {},
  };

  // 1. Q4/2024 — 63 old provinces
  {
    const rowsData = old63.map((oldName) => ({
      oldName,
      newName: old2new.get(oldName),
      displayName: formatAdminName(oldName, true),
      values: makeQuarterIndicators(oldName, 3, null, true),
    }));
    const wb = buildWorkbook("Quý 4 - Năm 2024", rowsData, META);
    const fname = "tt05_Q4_2024_63tinh.xlsx";
    fs.writeFileSync(path.join(outDir, fname), XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true }));
    const byNew = {};
    for (const r of rowsData) {
      const o = byNew[r.newName] || (byNew[r.newName] = { b4_dang_dt: 0, b4_tlvr12_xn: 0, b4_tlvr12_ucche: 0, b2_xn: 0, b2_duong: 0, oldCount: 0 });
      o.b4_dang_dt += r.values.b4_dang_dt;
      o.b4_tlvr12_xn += r.values.b4_tlvr12_xn;
      o.b4_tlvr12_ucche += r.values.b4_tlvr12_ucche;
      o.b2_xn += r.values.b2_xn;
      o.b2_duong += r.values.b2_duong;
      o.oldCount++;
    }
    expected.files["2024-4"] = fname;
    expected.periods["2024-4"] = { provinceCount: 63, mergedCount: Object.keys(byNew).length, byNew };
  }

  // 2. Q1/2026 – Q3/2026 — 34 new provinces (continuous ARV & PrEP stock)
  const prevByProv = new Map();
  for (const [q, qIdx] of [
    [1, 0],
    [2, 1],
    [3, 2],
  ]) {
    const periodKey = `2026-${q}`;
    const periodLabel = `Quý ${q} - Năm 2026`;
    const rowsData = new34.map((nw) => {
      const vals = makeQuarterIndicators(nw, qIdx, prevByProv.get(nw) || null, false);
      prevByProv.set(nw, vals);
      return {
        newName: nw,
        displayName: formatAdminName(nw, false),
        values: vals,
      };
    });
    const wb = buildWorkbook(periodLabel, rowsData, META);
    const fname = `tt05_Q${q}_2026_34tinh.xlsx`;
    fs.writeFileSync(path.join(outDir, fname), XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true }));
    const byNew = {};
    let natDangDt = 0;
    let natXn = 0;
    for (const r of rowsData) {
      byNew[r.newName] = {
        b4_dang_dt: r.values.b4_dang_dt,
        b4_tlvr12_xn: r.values.b4_tlvr12_xn,
        b4_tlvr12_ucche: r.values.b4_tlvr12_ucche,
        b2_xn: r.values.b2_xn,
        b2_duong: r.values.b2_duong,
      };
      natDangDt += r.values.b4_dang_dt;
      natXn += r.values.b2_xn;
    }
    expected.files[periodKey] = fname;
    expected.periods[periodKey] = { provinceCount: 34, national: { b4_dang_dt: natDangDt, b2_xn: natXn }, byNew };
  }

  fs.writeFileSync(path.join(outDir, "tt05_expected.json"), JSON.stringify(expected, null, 2) + "\n", "utf8");
  console.log("Generated synth TT05 workbooks in testdata/synth/:", Object.values(expected.files).join(", "));
}

if (require.main === module) {
  main();
}

module.exports = { main };

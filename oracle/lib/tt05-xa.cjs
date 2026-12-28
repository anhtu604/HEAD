"use strict";

// Tệp TT05 giả của tài khoản xã (G10b), gọi từ make-synth-tt05.cjs. Tên xã, đơn vị và số đều là giả; cùng seed cho cùng tệp.
//
//   xa-1.xlsx         kiểu 1, mỗi quý một dòng tên xã
//   xa-2.xlsx         kiểu 2: dòng xã giống hệt xa-1, thêm trạm y tế, bệnh viện (chỉ Bảng 2), dòng thứ hai trùng tên xã (Bảng 1, 2 và
//                     biểu truyền thông). Có đủ: xã bằng tổng đơn vị; xã có số mà đơn vị trống hoặc bằng 0; đơn vị có số mà xã bằng 0
//   xa-1-khac-so.xlsx như xa-1 nhưng khác số ở quý 2
//   xa-ba-dong.xlsx   như xa-2, tên xã có ba dòng ở Bảng 2 quý 2
//   xa-khac.xlsx      xã khác, tên chỉ khác dấu
//   xa-trang-thai.xlsx quý 1/2026 để trống 5 bảng, quý 2 có 6 bảng toàn số 0, quý 3 số người nhận bơm kim tiêm thấp hơn quý 2 một người
//   xa-don-vi-khac.xlsx như xa-2, khác hai số ở dòng trạm quý 2
//   xa-tong-trong.xlsx Bảng 1 như tệp thật, ô Tổng là chuỗi rỗng. Quý 1: sáu nhóm ghi 0 ở cả xã và trạm. Quý 2: bơm kim tiêm có 8,
//                     bao cao su có một nhóm trống, chất bôi trơn sáu nhóm ghi 0. Quý 3: có nhóm khác 0 mà Tổng vẫn trống
//   xa-khong-nam-truoc.xlsx chỉ có quý 1 và 2 của 2026
//   tinh-thieu-7.xlsx tệp tỉnh thiếu Bảng 7, hai biểu cuối đánh số lùi như tệp xã
//   xa-quy-trong.xlsx quý 3 có dòng xã và trạm nhưng để trống mọi bảng
//   manifest.json     số đúng của dòng xã theo quý và biểu của mẫu, các phát hiện mong đợi (tính thẳng từ số đã sinh, không đọc tệp)

const fs = require("node:fs");
const path = require("node:path");
const { XLSX } = require("./read-table.cjs");

const COMMUNE = "Xã Giả Định";
const OTHER = "Xã Giả Đinh";
const STATION = "Trạm Y tế Giả Định";
const HOSPITAL = "Bệnh viện Giả 01";
// Tệp xã không có biểu chẩn đoán sớm (Bảng 7 của mẫu), hai biểu cuối đánh số lùi.
const LAYOUT_OPTS = { dropSheet: "Bảng 7", rename: { "Bảng 8": "Bảng 7", "Bảng 9": "Bảng 8" } };
const fileSheet = (name) => LAYOUT_OPTS.rename[name] ?? name;
const EMPTY = ["Bảng 3", "Bảng 4", "Bảng 5", "Bảng 6"];
const TWICE = ["Bảng 1", "Bảng 2", "Bảng 9"];
const col = (c) => XLSX.utils.encode_col(c - 1);

function make({ seed, out, province, order, tools }) {
  const { facilityModel, sumModels, buildWorkbook, writeWorkbook, provinceBlocks, clone, label, rng } = tools;
  const services = { arv: false, mmt: false, prep: true };
  const station = facilityModel(seed ^ 0x5a17, 0.4, services);
  const hospital = facilityModel(seed ^ 0x5b17, 0.3, services);
  const total = sumModels([station, hospital]);
  const commune = {};
  for (const q of order) {
    // Bệnh viện chỉ có dòng ở Bảng 2, nên các biểu khác của xã là số của trạm.
    commune[q] = clone(station[q]);
    commune[q]["Bảng 2"] = total[q]["Bảng 2"];
    for (const s of EMPTY) commune[q][s] = commune[q][s].map(() => null);
  }
  const units = clone(station);
  for (const q of order) for (const s of EMPTY) units[q][s] = units[q][s].map(() => null);
  const media = (a, b) => [0, 0, 0, a, b];
  commune[2]["Bảng 9"] = media(4, 60);
  units[2]["Bảng 9"] = media(0, 0); // xã có số, đơn vị bằng 0
  commune[1]["Bảng 9"] = media(0, 0);
  units[1]["Bảng 9"] = media(3, 45); // đơn vị có số, xã bằng 0
  commune[3]["Bảng 9"] = media(5, 80);
  for (const s of Object.keys(units[3])) units[3][s] = units[3][s].map(() => null); // trạm trống cả quý 3

  // Dòng thứ hai trùng tên xã: quý 2 có số ở Bảng 2, quý 1 toàn số 0, quý 3 trống.
  const r = rng(seed ^ 0x5c17);
  const second = {};
  for (const q of order) {
    second[q] = {};
    for (const s of TWICE) second[q][s] = commune[q][s].map(() => (q === 3 ? null : 0));
  }
  for (const c of [15, 16, 171, 172]) second[2]["Bảng 2"][c] = 3 + Math.floor(r() * 9);

  const only = (name, model) => order.map((q) => ({ label: label(q), rows: [{ name, values: clone(model[q]) }] }));
  const full = (extra = 1) =>
    order.map((q) => ({
      label: label(q),
      rows: [
        { name: COMMUNE, values: clone(commune[q]) },
        { name: STATION, values: clone(units[q]) },
        { name: HOSPITAL, values: { "Bảng 2": clone(hospital[q]["Bảng 2"]) } },
        ...Array.from({ length: q === 2 ? extra : 1 }, (_, i) => ({
          name: COMMUNE,
          values: i === 0 ? clone(second[q]) : { "Bảng 2": second[q]["Bảng 2"].map(() => 0) },
        })),
      ],
    }));

  const manifest = { commune: COMMUNE, other: OTHER, station: STATION, hospital: HOSPITAL, files: [] };
  const save = (file, blocks, expect, opts = LAYOUT_OPTS) => {
    writeWorkbook(buildWorkbook(blocks, opts), path.join(out, file));
    const values = {};
    for (const b of blocks) values[b.label] = Object.fromEntries(Object.entries(b.rows[0].values).filter(([s]) => s !== opts.dropSheet).map(([s, v]) => [s, v.slice(3).map((x) => x ?? null)]));
    manifest.files.push({ file, name: blocks[0].rows[0].name, periods: blocks.map((b) => b.label), values, expect: expect === null ? null : expect ? expect(blocks) : [] });
  };

  // Phát hiện mong đợi của tệp kiểu 2, tính thẳng trên số đã sinh.
  const expected = (blocks) => {
    const list = [];
    for (const sheet of Object.keys(commune[2]).filter((s) => s !== "Bảng 7")) {
      let row = 9;
      for (const b of blocks) {
        const rows = b.rows.filter((u) => u.values[sheet]);
        const at = row + 1;
        row += rows.length + 1;
        const sum = [], twice = [], pairs = [];
        const names = rows.filter((u) => u.name === COMMUNE);
        const parts = rows.filter((u) => u.name !== COMMUNE);
        for (let c = 3; c < rows[0].values[sheet].length; c++) {
          const own = rows[0].values[sheet][c];
          const got = parts.map((u) => u.values[sheet][c]).filter((v) => typeof v === "number");
          if ((own ?? 0) !== got.reduce((a, v) => a + v, 0)) {
            sum.push(`${col(c)}${at}`);
            pairs.push(`${fileSheet(sheet)}!${col(c)}${at} = ${parts.map((u) => `${fileSheet(sheet)}!${col(c)}${at + rows.indexOf(u)}`).sort().join(" ")}`);
          }
          names.slice(1).forEach((u) => u.values[sheet][c] && twice.push(`${col(c)}${at + rows.indexOf(u)}`));
        }
        const base = { sheet: fileSheet(sheet), period: b.label, unit: COMMUNE };
        if (sum.length) list.push({ rule: "XA-01", ...base, cells: sum, pairs });
        if (twice.length) list.push({ rule: "XA-02", ...base, cells: twice });
        if (names.length > 2) list.push({ rule: "S-03", ...base, sheet: "*", cells: [] });
      }
    }
    list.push({ rule: "S-07", sheet: "*", period: label(3), unit: `${STATION} (${COMMUNE})`, cells: [] });
    return list;
  };

  save("xa-1.xlsx", only(COMMUNE, commune));
  save("xa-2.xlsx", full(), expected);
  const changed = clone(commune);
  changed[2]["Bảng 9"] = media(4, 61);
  save("xa-1-khac-so.xlsx", only(COMMUNE, changed));
  save("xa-ba-dong.xlsx", full(2), expected);
  save("xa-khac.xlsx", only(OTHER, commune));

  // Ba trạng thái của một bảng: có số khác 0, toàn số 0, để trống. Cả bảng đầu và bảng cuối của tệp đều có mặt ở mỗi trạng thái.
  const states = clone(commune), stationStates = clone(units);
  const all = Object.keys(states[2]).filter((s) => s !== "Bảng 7");
  for (const s of all) for (const m of [states, stationStates]) {
    if (!["Bảng 1", "Bảng 2", "Bảng 9"].includes(s)) m[1][s] = m[1][s].map(() => null);
    m[2][s] = ["Bảng 1", "Bảng 9"].includes(s) ? m[2][s] : m[2][s].map((_, c) => (c < 3 ? null : 0));
  }
  states[3]["Bảng 1"] = states[2]["Bảng 1"].map((v, c) => (c === 21 ? v - 1 : v));
  save("xa-trang-thai.xlsx", order.map((q) => ({ label: label(q), rows: [{ name: COMMUNE, values: clone(states[q]) }, { name: STATION, values: clone(stationStates[q]) }] })), null);
  // Ô null được ghi thành chuỗi rỗng, đúng kiểu ô của HIV-INFO.
  const nothing = (m) => Object.fromEntries(Object.entries(m).map(([s, v]) => [s, v.map(() => null)]));
  save("xa-quy-trong.xlsx", order.map((q) => ({ label: label(q), rows: [[COMMUNE, commune], [STATION, units]].map(([name, m]) => ({ name, values: q === 3 ? nothing(m[q]) : clone(m[q]) })) })), null);
  const harm = (edit) => { const v = commune[1]["Bảng 1"].map((_, c) => (c < 3 || c > 20 ? null : 0)); edit?.(v); return v; };
  const blankTotal = clone(commune), blankUnit = clone(units);
  for (const m of [blankTotal, blankUnit]) {
    m[1]["Bảng 1"] = harm();
    m[2]["Bảng 1"] = harm((v) => { v[3] = v[21] = 8; v[7] = null; });
    m[3]["Bảng 1"] = harm((v) => { v[3] = 8; });
  }
  save("xa-tong-trong.xlsx", order.map((q) => ({ label: label(q), rows: [{ name: COMMUNE, values: clone(blankTotal[q]) }, { name: STATION, values: clone(blankUnit[q]) }] })), null);
  const unitChanged = full();
  unitChanged.find((b) => b.label === label(2)).rows[1].values["Bảng 9"] = media(2, 10);
  save("xa-don-vi-khac.xlsx", unitChanged, expected);
  save("xa-khong-nam-truoc.xlsx", only(COMMUNE, commune).filter((b) => b.label !== label(3)));
  const missing = provinceBlocks(province, order);
  save("tinh-thieu-7.xlsx", missing, () => [{ rule: "S-01", sheet: "Bảng 7", period: null, unit: null, cells: [] }]);
  fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  console.log(`make-synth-tt05: ${manifest.files.length} tệp xã → ${out}`);
}

module.exports = { make };

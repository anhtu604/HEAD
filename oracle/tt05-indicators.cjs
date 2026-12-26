"use strict";

// Bộ tính đối chứng cho phần cộng dồn kỳ (G05), báo cáo năm (G05a) và chỉ số (G07) của HEAD 2.1.0. Sinh tệp giả nhiều quý, đọc
// lại từ tệp .xlsx rồi tính theo KE_HOACH.md mục 1a. Cách cộng dồn, số cột và công thức viết riêng ở đây, không đọc các tệp
// tt05-periods.json, tt05-indicators.json, tt05-annual.json của C#. Head.Parity.Tests so từng giá trị.
//
//   node oracle/tt05-indicators.cjs [--seed 20261223]
//
// Ghi ra oracle/out/tt05/indicators/: tệp giả theo từng tình huống và expected.json.
process.env.TZ = "Asia/Ho_Chi_Minh";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { XLSX } = require("./lib/read-table.cjs");
const { LEGACY } = require("./lib/legacy-app.cjs");
const { readWorkbook, LAYOUT } = require("./lib/tt05-check.cjs");
const { provinceUnits, buildWorkbook, writeWorkbook, clone } = require("./make-synth-tt05.cjs");

const seedArg = process.argv.indexOf("--seed");
const SEED = seedArg > 0 ? Number(process.argv[seedArg + 1]) : 20261223;
const OUT = path.join(__dirname, "out", "tt05", "indicators");
fs.rmSync(OUT, { recursive: true, force: true });

// ---- Địa giới -------------------------------------------------------------------------------------------------
const key = (s) => {
  const k = String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase()
    .replace(/^\s*(tinh|thanh pho|tp\.?|kv)\s+/, "").replace(/[^a-z0-9]/g, "");
  return k === "thuathienhue" ? "hue" : k;
};
const plain = (s) => s.replace(/^(Tỉnh|Thành phố|KV)\s+/, "");
const PARTS = new Map(); // tỉnh hiện nay → các tỉnh cũ
for (const [now, , old] of JSON.parse(fs.readFileSync(path.join(LEGACY, "src", "data", "maprows.json"), "utf8"))) {
  if (!PARTS.has(plain(now))) PARTS.set(plain(now), new Set());
  PARTS.get(plain(now)).add(plain(old));
}
const NOW = [...PARTS.keys()].sort((a, b) => (key(a) < key(b) ? -1 : 1));
const OLD = NOW.flatMap((n) => [...PARTS.get(n)]);
assert.equal(NOW.length, 34);
assert.equal(OLD.length, 63);
const nowKeys = new Set(NOW.map(key));
const oldKeys = new Set(OLD.map(key));
const isProvince = (n) => nowKeys.has(key(n)) || oldKeys.has(key(n));

// ---- Số liệu giả: 12 quý 2024–2026 (quý thứ i, từ 1) -------------------------------------------------------------
const ALL = Array.from({ length: 12 }, (_, i) => i + 1);
const yq = (i) => ({ y: 2024 + Math.floor((i - 1) / 4), q: ((((i - 1) % 4) + 4) % 4) + 1 });
const at = (y, q) => (y - 2024) * 4 + q;
const label = (i) => `Quý ${yq(i).q} - Năm ${yq(i).y}`;
const model = new Map(OLD.map((name, i) => [name, provinceUnits(SEED, i, { name }, ALL)]));
const add = (list) => {
  const out = clone(list[0]);
  for (const m of list.slice(1)) for (const s of Object.keys(out)) out[s] = out[s].map((v, c) => (v === null ? null : v + (m[s][c] ?? 0)));
  return out;
};
const nowRow = (name, i) => ({ name, values: add([...PARTS.get(name)].map((p) => model.get(p).model[i])) });
const oldRow = (name, i) => ({ name, values: clone(model.get(name).model[i]) });
const edit = (row, changes) => {
  for (const [ref, v] of Object.entries(changes)) {
    const [t, c] = ref.split(".").map(Number);
    row.values[`Bảng ${t}`][c] = v;
  }
  return row;
};

const scenarios = [];
// typed: số ước tính người dùng nhập tay, theo [tỉnh hiện nay, năm, nhóm, số].
function scenario(id, files, units, annual, typed = []) {
  const names = files.map((blocks, n) => {
    const file = `${id}-${n + 1}.xlsx`;
    writeWorkbook(buildWorkbook(blocks), path.join(OUT, file));
    return file;
  });
  const yearly = [annual ?? []].flat().map((book, n) => {
    const file = `${id}-nam${n ? n + 1 : ""}.xlsx`;
    writeWorkbook(book, path.join(OUT, file));
    return file;
  });
  scenarios.push({ id, files: names, annual: yearly, units, typed });
}

// Báo cáo năm Phụ lục 5. Cột "Tổng" đặt như tệp hệ thống xuất: không nằm dưới tiêu đề nhóm. Bảng 1 đứng trước nhóm (cột 3, 9, 15),
// Bảng 6 đứng sau nhóm (cột 9, 16, 23), Bảng 2 chỉ có một cột 15 cộng cả số đồng nhiễm và số đã điều trị.
const SEXES = ["Tổng", "Nam", "Nữ"];
const ages = (t) => [...SEXES.map((s) => [t, "Dưới 15 tuổi", s]), ...SEXES.map((s) => [t, "Từ 15 tuổi trở lên", s])];
const ANNUAL = [
  ["Duy trì điều trị dự phòng trước phơi nhiễm HIV (PrEP)", [
    "Số khách hàng bắt đầu điều trị PrEP trong năm (số khách hàng điều trị lần đầu và số khách hàng đã điều trị của các năm trước điều trị lại)",
    "Số khách hàng bắt đầu điều trị PrEP trong năm duy trì điều trị trong 3 tháng liên tục",
    "Số khách hàng bắt đầu điều trị PrEP trong năm bỏ trị",
  ].flatMap((t) => [["Tổng"], ...["NCMT", "MSM", "PNBD", "TG", "Khác"].map((g) => [t, g])])],
  ["Điều trị đồng nhiễm HIV và viêm gan C", [
    "Số bệnh nhân nhiễm HIV đồng nhiễm viêm gan C trong kỳ báo cáo",
    "Số bệnh nhân nhiễm HIV đồng nhiễm viêm gan C được bắt đầu điều trị viêm gan C trong kỳ báo cáo",
  ].flatMap(ages).concat([["Tổng"]])],
  ["Số lượng đối tượng nguy cơ cao", ["Nghiện chích ma túy", "Phụ nữ bán dâm", "Nam có quan hệ tình dục với nam", "Người chuyển đổi giới tính (TG)"]
    .flatMap((g) => ["Số quản lý (1)", "Số ước tính (2)", "Phương pháp ước tính"].map((t) => [g, t]))],
  ["Điểm cung cấp dịch vụ", ["Số phòng khám ngoại trú (OPC)", "Số cơ sở điều trị Methadone", "Số cơ sở cấp phát thuốc Methadone",
    "Số cơ sở tư vấn xét nghiệm tự nguyện", "Số cơ sở điều trị PrEP"].map((t) => [t])],
  ["Kinh phí triển khai các dịch vụ phòng, chống HIV/AIDS", ["Ngân sách địa phương", "Viện trợ", "Khu vực tư nhân", "Xã hội hóa", "Đồng chi trả ARV", "Thu phí dịch vụ"]
    .flatMap((t) => ["Dự phòng", "Điều trị", "Xét nghiệm", "Theo dõi đánh giá", "Nâng cao năng lực"].map((p) => [t, p]))],
  ["Bảo hiểm y tế", [100, 95, 80].flatMap((p) => [...ages(`Số người đang điều trị ARV đến cuối kỳ báo cáo có thẻ BHYT được chi trả ${p}% chi phí khám, chữa bệnh`), ["Tổng"]])],
];
// Cột "Tổng" ghi trong tệp: [biểu, cột, các cột cộng].
const WRITTEN = [[1, 3, [4, 5, 6, 7, 8]], [1, 9, [10, 11, 12, 13, 14]], [1, 15, [16, 17, 18, 19, 20]], [2, 15, [3, 6, 9, 12]], [6, 9, [3, 6]], [6, 16, [10, 13]], [6, 23, [17, 20]]];
// Khóa của C# → [biểu, các cột cộng], viết riêng ở đây. Tổng Bảng 2 không lấy cột 15.
const FIELDS = {};
["start", "kept", "quit"].forEach((g, i) => {
  FIELDS[`${g}.all`] = [1, WRITTEN[i][2]];
  ["NCMT", "MSM", "PNBD", "TG", "KHAC"].forEach((x, k) => (FIELDS[`${g}.${x}`] = [1, [4 + 6 * i + k]]));
});
["hcv", "hcvTreated"].forEach((g, i) => (FIELDS[`${g}.all`] = [2, [3 + 6 * i, 6 + 6 * i]]));
[100, 95, 80].forEach((g, i) => (FIELDS[`bhyt${g}.all`] = [6, [3 + 7 * i, 6 + 7 * i]]));
for (const [t, first, groups] of [[2, 3, ["hcv", "hcvTreated"]], [6, 3, ["bhyt100", "bhyt95", "bhyt80"]]])
  groups.forEach((g, i) => ["u15.t", "u15.m", "u15.f", "a15.t", "a15.m", "a15.f"].forEach((x, k) => (FIELDS[`${g}.${x}`] = [t, [first + (t === 2 ? 6 : 7) * i + k]])));
["opc", "mmt", "dispense", "vct", "prep"].forEach((x, k) => (FIELDS[`site.${x}`] = [4, [3 + k]]));
["local", "aid", "private", "social", "copay", "fee"].forEach((g, i) => ["prevent", "treat", "test", "me", "train"].forEach((x, k) => (FIELDS[`fund.${g}.${x}`] = [5, [3 + 5 * i + k]])));
// Vị trí nhóm trong biểu nguy cơ cao: [số quản lý, số ước tính] theo cột tệp. PNBD và MSM: cột ước tính của
// năm 2025, vì bản gộp năm đó ghi ngược; các năm khác chưa xác nhận nên không dùng (QĐ-T62).
const RISK = { NCMT: [3, 4], PNBD: [6, 10], MSM: [9, 7], TG: [12, 13] };
for (const [g, [managed, estimate]] of Object.entries(RISK)) (FIELDS[`managed.${g}`] = [3, [managed]]), (FIELDS[`estimate.${g}`] = [3, [estimate]]);
function annualBook(years, units, tweak = () => {}) {
  const wb = XLSX.utils.book_new();
  ANNUAL.forEach(([title, cols], t) => {
    const grid = [[title], [], ...[0, 1, 2].map((d) => (d === 0 ? ["TT", "Đơn vị"] : [null, null]).concat(cols.map((c) => c[d] ?? null)))];
    for (const y of years) {
      grid.push([null, `Năm - ${y}`]);
      units.forEach((u, n) => {
        const values = cols.map((c, k) => (c[1] === "Phương pháp ước tính" ? "Vẽ bản đồ" : 100 + ((y * 7 + t * 131 + k * 53 + (key(u).length + n) * 17) % 900)));
        const row = [n + 1, u, ...values];
        const sums = () => WRITTEN.filter((w) => w[0] === t + 1).forEach(([, c, of]) => (row[c - 1] = of.some((k) => row[k - 1] === null) ? null : of.reduce((a, k) => a + row[k - 1], 0)));
        sums();
        if (tweak(row, t + 1, y, u) === "cộng lại") sums();
        grid.push(row);
      });
    }
    const ws = XLSX.utils.aoa_to_sheet(grid);
    // Gộp ô tiêu đề giống nhau ở dòng 3, 4 như tệp quý; cột "Tổng" riêng gộp dọc 3 dòng.
    ws["!merges"] = cols.flatMap((c, k) => (c.length === 1 && c[0] === "Tổng" ? [{ s: { r: 2, c: k + 2 }, e: { r: 4, c: k + 2 } }] : []));
    for (const r of [2, 3]) for (let c = 2; c < grid[r].length; ) {
      let e = c;
      while (e + 1 < grid[r].length && grid[r][e + 1] !== null && grid[r][e + 1] === grid[r][c] && (r === 2 || grid[2][e + 1] === grid[2][c])) e++;
      if (e > c) ws["!merges"].push({ s: { r, c }, e: { r, c: e } });
      c = e + 1;
    }
    XLSX.utils.book_append_sheet(wb, ws, `Bảng ${t + 1}`);
  });
  return wb;
}

const one = "Hà Tĩnh";
const block = (i, rows) => ({ label: label(i), rows });
const withFacilities = (name, i) => [nowRow(name, i), ...[...PARTS.get(name)].flatMap((p) => model.get(p).facilities.map((f) => ({ name: `${f.name} ${p}`, values: clone(f.model[i]) })))];

// 1. Một tỉnh, đủ 2024–2025 và 9 tháng 2026. Năm 2026 có thêm tệp liệt kê: dòng tỉnh và cơ sở không được cộng chồng.
scenario("tinh", [
  ALL.slice(0, 11).reverse().map((i) => block(i, [nowRow(one, i)])),
  [9, 10, 11].map((i) => block(i, withFacilities(one, i))),
], { provinces: [one], facilities: model.get(one).facilities.map((f) => [one, `${f.name} ${one}`]) },
annualBook([2024, 2025], [one], (row, t, y) => {
  // Viêm gan C, mạng lưới và kinh phí (đồng) cỡ một tỉnh, để duyệt được cách trình bày trong báo cáo Word.
  const put = (first, values) => values.forEach((v, k) => (row[first - 1 + k] = v));
  if (t === 2) return put(3, y === 2024 ? [2, 1, 1, 169, 127, 42, 1, 1, 0, 96, 71, 25] : [2, 1, 1, 186, 138, 48, 1, 0, 1, 121, 90, 31]), "cộng lại";
  if (t === 4) return put(3, [4, 3, 5, 14, 3]);
  if (t === 5) return row.forEach((v, k) => { if (k > 1) row[k] = v * (k < 7 ? 612_500 : k < 12 ? 487_300 : 95_400); });
  if (t !== 3) return;
  row[RISK.NCMT[1] - 1] = y === 2024 ? 900 : 1100;
  row[RISK.NCMT[0] - 1] = 5000;
  row[RISK.TG[1] - 1] = 0; // không làm ước tính (Thông tư 05: ghi 0)
  if (y === 2025) row[RISK.PNBD[1] - 1] = null;
}));

// 2. Thiếu quý: 2024 thiếu Quý 2, 2025 thiếu Quý 4, 2026 thiếu Quý 1.
scenario("thieu-quy", [[1, 3, 4, 5, 6, 7, 10].map((i) => block(i, [nowRow("Lạng Sơn", i)]))], { provinces: ["Lạng Sơn"] }, annualBook([2024, 2025], ["Lạng Sơn"]));

// 3. Ô trống, mẫu số 0, tỷ lệ trên 100%.
const odd = { 1: { "4.72": null, "5.9": 90, "4.23": 60 }, 2: { "4.93": null, "5.44": 40, "5.37": 25, "3.24": null }, 3: { "4.65": null, "6.8": null, "8.15": null },
  4: { "4.86": null, "7.3": null, "4.58": null }, 5: { "4.23": 0, "5.9": 0, "6.7": 0, "6.8": 0 }, 6: { "4.51": 0, "4.30": 5, "5.37": 0, "5.44": 3 }, 7: { "4.9": null, "9.4": null },
  8: { "4.65": 0, "3.3": 0, "1.3": 99999 } };
scenario("o-trong", [ALL.slice(0, 8).map((i) => block(i, [edit(nowRow("Cao Bằng", i), odd[i])]))], { provinces: ["Cao Bằng"] },
  annualBook([2024, 2025], ["Cao Bằng"]));

// 4. Toàn quốc 8 quý 2025–2026: hai quý đầu theo 63 tỉnh cũ, sau đó 34 tỉnh. Tệp nạp sau sửa số của một tỉnh. Vài tỉnh thiếu ô, thiếu quý.
const shuffle = (list) => list.map((v, i) => [((i * 37 + 11) % 101), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const nationRows = (i) => i <= 6 ? shuffle(OLD).map((n) => oldRow(n, i)) : shuffle(NOW).filter((n) => !(n === "Sơn La" && i >= 11)).map((n) => {
  const row = nowRow(n, i);
  if (n === "Điện Biên" && i === 8) edit(row, { "4.72": null, "4.86": null, "4.23": null });
  if (n === "Lai Châu") edit(row, { "5.9": null, "4.79": null });
  return row;
});
scenario("toan-quoc", [
  [5, 6, 7, 8, 9, 10, 11, 12].map((i) => block(i, nationRows(i))),
  [block(8, [edit(nowRow("Nghệ An", 8), { "4.65": 7777, "2.171": 8888, "4.23": 50, "5.9": 45 })])],
], { provinces: NOW }, annualBook([2025, 2026], NOW, (row, t, y, u) => {
  if (t === 3 && ["Lai Châu", "Sơn La"].includes(u)) row[RISK.MSM[1] - 1] = null;
}));

// 5. Sáp nhập: quý có cả số tỉnh cũ và dòng tỉnh mới (không cộng chồng); quý thiếu một tỉnh cũ; quý chỉ ghi tên dùng chung.
const merged = "Cần Thơ";
const parts = [...PARTS.get(merged)];
scenario("sap-nhap", [
  [block(5, [...parts.map((n) => oldRow(n, 5)), oldRow("Hà Giang", 5)]), block(6, parts.filter((n) => n !== "Hậu Giang").map((n) => oldRow(n, 6))), block(7, [nowRow(merged, 7)])],
  [block(5, NOW.map((n) => nowRow(n, 5))), block(8, [nowRow(merged, 8)])],
  [block(4, [nowRow(merged, 4)]), block(3, parts.map((n) => oldRow(n, 3)))],
], { provinces: [merged] });

// 6. Báo cáo năm theo tỉnh cũ (năm 2024) và tỉnh mới (năm 2025). Số viết tay để tính nhẩm được, xem kiểm thử C#.
{
  const names = ["Phú Thọ", "Cần Thơ", "An Giang", "Lào Cai", "Cao Bằng"];
  const olds = names.flatMap((n) => [...PARTS.get(n)]);
  // [bơm kim tiêm NCMT Quý 4, số ước tính NCMT] theo tỉnh cũ. Cần Thơ có tỉnh ghi 0, An Giang có tỉnh để trống.
  const hand = (n) => written[key(n)];
  const written = Object.fromEntries(Object.entries({ "Phú Thọ": [120, 400], "Vĩnh Phúc": [90, 350], "Hòa Bình": [40, 250], "Cần Thơ": [50, 300], "Sóc Trăng": [60, 0], "Hậu Giang": [30, 200],
    "An Giang": [70, 500], "Kiên Giang": [80, null], "Lào Cai": [30, 100], "Yên Bái": [45, 150], "Cao Bằng": [20, 80] }).map(([n, v]) => [key(n), v]));
  const est = (row, v) => (row[RISK.NCMT[1] - 1] = v);
  const quarters = [1, 2, 3, 4, 5, 6].map((i) => block(i, olds.map((n) => edit(oldRow(n, i), i === 4 ? { "1.3": hand(n)[0] } : {}))));
  const byYear = [[...quarters, ...[7, 8].map((i) => block(i, names.map((n) => edit(nowRow(n, i), i === 8 && n === "Phú Thọ" ? { "1.3": 330 } : {}))))]];
  scenario("nam-tinh-cu", byYear,
    { provinces: names }, yearFiles());
  function yearFiles() { return [
      // Tệp nạp trước: tỉnh cũ, cả năm 2024 và 2025. Tệp nạp sau: tỉnh mới, năm 2025; Lào Cai ghi 0.
      annualBook([2024, 2025], olds, (row, t, y, u) => {
        if (t === 3) est(row, y === 2024 ? hand(u)[1] : 11);
        if (t === 1 && y === 2024 && u === "Vĩnh Phúc") return (row[5] = null), "cộng lại"; // thành phần trống
        if (t === 1 && y === 2024 && u === "Yên Bái") row[2] += 7; // cột Tổng ghi sai
        if (t === 6 && y === 2024 && u === "Cao Bằng") row[8] -= 5;
        if (t === 2 && y === 2024 && u === "Cao Bằng") Object.assign(row, { 2: 10, 5: 40, 8: 6, 11: 14, 14: 70 });
      }),
      annualBook([2025], names.slice(0, 4), (row, t, y, u) => {
        if (t === 3) est(row, u === "Phú Thọ" ? 1100 : u === "Lào Cai" ? 0 : 700);
      }),
    ]; }
  // 7. Năm 2024 chỉ có một dòng "Phú Thọ": không biết là tỉnh cũ hay tỉnh hiện nay.
  scenario("nam-chua-ro", [[1, 2, 3, 4].map((i) => block(i, [nowRow("Phú Thọ", i)]))], { provinces: ["Phú Thọ"] }, annualBook([2024], ["Phú Thọ"]));
  // 8. Cùng tệp với tình huống 6, thêm số nhập tay: thay số của tệp, thay phép cộng tỉnh cũ, bù chỗ tệp thiếu một tỉnh cũ, năm chưa xác nhận cột.
  scenario("nhap-tay", byYear, { provinces: names }, yearFiles(), [["Phú Thọ", 2024, "NCMT", 500], ["Phú Thọ", 2024, "MSM", 640], ["Cần Thơ", 2024, "NCMT", 700],
    ["Phú Thọ", 2025, "PNBD", 432], ["Lào Cai", 2025, "NCMT", 90]]);
  // 9. Chỉ có tệp quý và số nhập tay, không có báo cáo năm.
  scenario("nhap-tay-khong-tep", byYear, { provinces: names }, null, [["Phú Thọ", 2025, "NCMT", 660], ["Cao Bằng", 2024, "TG", 75], ["An Giang", 2024, "NCMT", 600]]);
}

// ---- Đọc lại tệp và tra số ---------------------------------------------------------------------------------------
function load(s) {
  const slices = []; // tệp nạp sau đứng trước
  for (const file of s.files) {
    const { sheets } = readWorkbook(path.join(OUT, file));
    const book = {};
    for (const [name, sheet] of Object.entries(sheets)) for (const b of sheet.blocks) {
      const m = /^Quý (\d) - Năm (\d{4})$/.exec(b.label);
      const i = at(Number(m[2]), Number(m[1]));
      const tops = b.rows.filter((r) => isProvince(r.name));
      const era = tops.some((r) => !nowKeys.has(key(r.name))) ? "old" : i >= at(2025, 3) || new Set(tops.map((r) => key(r.name))).size === 34 ? "new" : "?";
      const rows = new Map();
      let parent = null;
      for (const r of b.rows) {
        if (isProvince(r.name)) parent = key(r.name);
        rows.set(isProvince(r.name) ? parent : `${parent}|${r.name}`, r.values);
      }
      book[`${name}|${i}`] = { era, rows };
    }
    slices.unshift(book);
  }
  return slices;
}
function rowsOf(slices, unit, table, i) {
  const views = slices.map((b) => b[`Bảng ${table}|${i}`]).filter(Boolean);
  const old = [...PARTS.get(unit[0])].map(key);
  if (unit[1]) {
    for (const v of views) for (const p of new Set([key(unit[0]), ...old])) if (v.rows.has(`${p}|${unit[1]}`)) return [v.rows.get(`${p}|${unit[1]}`)];
    return null;
  }
  const direct = views.find((v) => v.rows.has(key(unit[0])) && !(old.length > 1 && v.era === "old"));
  if (direct) return [direct.rows.get(key(unit[0]))];
  const list = old.map((p) => views.find((v) => v.era === "old" && v.rows.has(p))?.rows.get(p));
  return old.length > 1 && list.every(Boolean) ? list : null;
}
const isNum = (v) => typeof v === "number";

// ---- Cách tính theo KE_HOACH.md mục 1a -----------------------------------------------------------------------------
function yearly(table, col) {
  if (table === 1) return "last";
  if (table === 3) return col >= 24 ? "sum" : "last";
  if (table === 4) return col <= 9 ? "first" : col <= 16 ? null : col >= 59 && col <= 65 ? "last" : "sum";
  if (table === 5) return col >= 17 && col <= 23 ? "last" : "sum";
  if (table === 8) return col <= 8 ? "sum" : "last";
  return "sum";
}
const B = (t, ...cols) => ({ t, cols });
const out = (name) => ({ out: name });
const b2 = { NSDMT: 3, NBD: 15, MSM: 27, TG: 39, BTBC: 51, PNMT: 63, PNMT_THAIKY: 75, PNMT_DE: 87, LAO: 99, PHAMNHAN: 111, STI: 123, NVQS: 135, KHAC: 147, TREEM: 159, all: 171 };
const INDICATORS = [
  ...Object.entries({ NCMT: 3, PNBD: 6, MSM: 9, TG: 12 }).flatMap(([g, c]) => ["BKT", "BCS", "CBT"].map((s, k) => ["CS-03", `${g}.${s}`, B(1, c + k), out(`estimate.${g}`), "q4"])),
  ["CS-06", "all", B(4, 79, 93), B(4, 72, 86)],
  ["CS-07", "all", B(4, 86), B(4, 65), "last4"],
  ["CS-08", "all", B(5, 9), B(4, 23)],
  ["CS-09a", "all", B(6, 8), B(6, 7)],
  ["CS-09b", "all", B(7, 5), B(7, 3)],
  ...["all", "NCMT", "MSM", "PNBD", "TG", "KHAC"].map((g, k) => ["CS-10", g, B(8, 15 + k), B(8, 9 + k)]),
  ["CS-11a", "all", B(3, 9), B(3, 3)],
  ["CS-11b", "all", B(3, 12), B(3, 3)],
  ["CS-11c", "all", B(3, 24), B(3, 3)],
  ["CS-12b", "all", B(4, 65), out("hivKnown"), "province"],
  ["CS-13", "all", B(9, 4), out("population"), "province"],
  ["QD-T43", "all", B(4, 30), B(4, 51)],
  ["QD-T57", "all", B(5, 44), B(5, 37), "cap"],
  ...Object.entries(b2).flatMap(([g, c]) => [["CS-01", g, B(2, c + 3), B(2, c)], ["CS-02", g, B(2, c), B(2, 171)]]),
  ["CS-05", "all", B(4, 51, 58), B(4, 9)],
];

function calculator(s, outside) {
  const slices = load(s);
  const memo = new Map();
  const rows = (u, t, i) => {
    const k = `${u.join("|")}|${t}|${i}`;
    if (!memo.has(k)) memo.set(k, rowsOf(slices, u, t, i));
    return memo.get(k);
  };
  const side = (spec, u, i) => {
    if (spec.out) return outside(spec.out, u, yq(i).y);
    const list = rows(u, spec.t, i);
    if (!list) return null;
    const cells = list.flatMap((r) => spec.cols.map((c) => r[c]));
    return cells.every(isNum) ? cells.reduce((a, b) => a + b, 0) : null;
  };
  const how = (spec) => (spec.out ? "once" : yearly(spec.t, spec.cols[0]));
  const plus = (list) => list.reduce((a, b) => a + b, 0);

  return function compute(num, den, mode, units, [y, from, to]) {
    if (mode === "q4" && !(from === 1 && to === 4)) return { value: null };
    if (["q4", "cap", "province"].includes(mode) && units.some((u) => u[1])) return { value: null };
    const end = at(y, to);
    const span = mode === "last4" ? [end - 3, end - 2, end - 1, end] : Array.from({ length: to - from + 1 }, (_, k) => at(y, from + k));
    const per = units.map((u) => span.map((i) => {
      let n = side(num, u, i);
      const d = den ? side(den, u, i) : 0;
      if (mode === "cap" && n !== null && d !== null) n = plus(rows(u, 5, i).map((r) => Math.min(r[44], r[37])));
      return { i, n, d };
    }));
    const good = per.map((list) => list.filter((x) => x.n !== null && (x.d !== null || (mode === "last4" && x.i !== end))));
    const seen = [...new Set(good.flat().map((x) => x.i))].sort((a, b) => a - b);
    const kinds = [how(num), den && how(den)];
    const last = mode === "q4" || mode === "last4" ? end : seen[seen.length - 1];
    const first = seen[0];
    const ok = good.map((list) => list.length > 0 &&
      (!kinds.includes("last") || list.some((x) => x.i === last)) &&
      (!kinds.includes("first") || list.some((x) => x.i === first)) &&
      (mode !== "last4" || list.length === 4));
    const pick = (list, kind, f) => kind === "sum" ? plus(list.map(f)) : f(list.find((x) => x.i === (kind === "last" ? last : kind === "first" ? first : list[list.length - 1].i)));
    const kept = good.filter((_, k) => ok[k]);
    const n = kept.length ? plus(kept.map((l) => pick(l, kinds[0], (x) => x.n))) : null;
    const d = den && kept.length ? plus(kept.map((l) => pick(l, kinds[1], (x) => x.d))) : null;
    const need = kinds.includes("sum") ? span : span.filter((i) => (kinds.includes("last") && i === end) || (kinds.includes("first") && i === span[0]));
    const missing = need.filter((i) => !seen.includes(i));
    const oneSided = den ? per.filter((l, k) => !ok[k] && !good[k].length && l.some((x) => x.n !== null) !== l.some((x) => x.d !== null)).length : 0;
    return {
      value: n === null || (den && !(d > 0)) ? null : den ? n / d : n, num: n, den: d, used: kept.length, oneSided,
      missing: missing.map((i) => [yq(i).y, yq(i).q]),
      complete: kept.length > 0 && !missing.length && kept.every((l) => need.every((i) => l.some((x) => x.i === i))),
    };
  };
}

// ---- Kết quả chuẩn -----------------------------------------------------------------------------------------------
const spans = [2024, 2025, 2026].flatMap((y) => [[y, 1, 1], [y, 2, 2], [y, 3, 3], [y, 4, 4], [y, 1, 2], [y, 1, 3], [y, 1, 4]]);
const columns = LAYOUT.sheets.flatMap((s, n) => Array.from({ length: s.cols - 2 }, (_, c) => [n + 1, c + 3])).filter(([t, c]) => yearly(t, c));
const kpis = [[4, 65], [4, 23], [2, 171], [2, 174], [3, 3], [8, 15], [4, 9], [1, 3], [5, 23]];
const result = { seed: SEED, scenarios: [] };
let total = 0;
for (const s of scenarios) {
  const provinces = s.units.provinces.map((p) => [p]);
  // Tra báo cáo năm theo tỉnh hiện nay: tệp nạp sau trước; dòng tỉnh hiện nay chỉ dùng khi biết chắc theo địa giới mới.
  const books = [...s.annual].reverse().map((file) => {
    const wb = XLSX.read(fs.readFileSync(path.join(OUT, file)), { type: "buffer" });
    const years = {};
    for (let t = 1; t <= 6; t++) {
      let now = null;
      for (const r of XLSX.utils.sheet_to_json(wb.Sheets[`Bảng ${t}`], { header: 1, defval: null })) {
        const m = /^Năm - (\d{4})$/.exec(r[1] ?? "");
        if (m) now = years[m[1]] ??= { names: new Set(), rows: {} };
        else if (now && isNum(r[0])) now.names.add(key(r[1])), (now.rows[`${t}|${key(r[1])}`] = r);
      }
    }
    for (const [y, v] of Object.entries(years)) {
      const all = [...v.names];
      v.era = all.some((n) => !nowKeys.has(n)) ? "old" : Number(y) >= 2025 || all.length === 34 ? "new" : "?";
    }
    return years;
  });
  const annualOf = (y, province, field) => {
    if (/^estimate\.(PNBD|MSM)$/.test(field) && y !== 2025) return null;
    const [t, cols] = FIELDS[field];
    const old = [...PARTS.get(province)].map(key);
    const cell = (r) => {
      const vals = cols.map((c) => r?.[c - 1]);
      const v = vals.every(isNum) ? vals.reduce((a, b) => a + b, 0) : null;
      return field.startsWith("estimate.") && !(v > 0) ? null : v; // 0: không làm ước tính
    };
    const views = books.map((b) => b[y]).filter(Boolean);
    const direct = views.find((v) => v.rows[`${t}|${key(province)}`] && (old.length === 1 || v.era === "new"));
    if (direct) return cell(direct.rows[`${t}|${key(province)}`]);
    if (old.length === 1) return null;
    const list = old.map((p) => cell(views.find((v) => v.era === "old" && v.rows[`${t}|${p}`])?.rows[`${t}|${p}`]));
    return list.every(isNum) ? list.reduce((a, b) => a + b, 0) : null;
  };
  const annual = {};
  if (s.annual.length) for (const [p] of provinces) for (const y of [2024, 2025, 2026]) for (const f of Object.keys(FIELDS)) annual[`${y}|${p}|${f}`] = annualOf(y, p, f);
  const external = {};
  for (const [p] of provinces) for (const y of [2024, 2025, 2026]) {
    external[`${y}|${p}|population`] = 900000 + key(p).length * 50000 + (y - 2024) * 9000;
    if (!(p === "Lai Châu")) external[`${y}|${p}|hivKnown`] = 300 + key(p).length * 60 + (y - 2024) * 25;
  }
  const outside = (name, u, y) => {
    if (u[1]) return null;
    const own = s.typed.find(([p, year, g]) => p === u[0] && year === y && name === `estimate.${g}`);
    if (own) return own[3];
    if (name.startsWith("estimate.")) return annual[`${y}|${u[0]}|${name}`] ?? null;
    return external[`${y}|${u[0]}|${name}`] ?? null;
  };
  const compute = calculator(s, outside);
  const cases = [];
  const push = (unit, id, variant, span, r) => (cases.push([unit, id, variant, span, r.value, r.num ?? null, r.den ?? null, r.used ?? 0, r.oneSided ?? 0, r.missing ?? [], r.complete ?? false]), total++);
  const groups = [["*", provinces], ...(provinces.length > 1 ? provinces.map((p) => [p[0], [p]]) : []), ...(s.units.facilities ?? []).map((f) => [f.join("|"), [f]])];
  if (s.units.facilities) groups.push(["cs", s.units.facilities]);
  for (const [name, units] of groups) for (const span of spans) {
    for (const [t, c] of name === "*" || name === "cs" ? columns : kpis) push(name, `${t}.${c}`, null, span, compute(B(t, c), null, null, units, span));
    for (const [id, variant, num, den, mode] of INDICATORS) push(name, id, variant, span, compute(num, den, mode, units, span));
  }
  result.scenarios.push({ ...s, external, annualValues: annual, cases });
}

// ---- Tự kiểm bằng số viết tay --------------------------------------------------------------------------------------
{
  const pick = (id, unit, code, span, variant = "all") => {
    const c = result.scenarios.find((s) => s.id === id).cases.find((x) => x[0] === unit && x[1] === code && (x[2] ?? "all") === variant && String(x[3]) === String(span));
    return { value: c[4], num: c[5], den: c[6], used: c[7], missing: c[9], complete: c[10] };
  };
  const m = (i, t, c) => model.get(one).model[i][`Bảng ${t}`][c];
  assert.equal(pick("tinh", "*", "2.171", [2025, 1, 4]).value, m(5, 2, 171) + m(6, 2, 171) + m(7, 2, 171) + m(8, 2, 171));
  assert.equal(pick("tinh", "*", "4.65", [2026, 1, 3]).value, m(11, 4, 65));
  assert.equal(pick("tinh", "*", "4.9", [2025, 1, 4]).value, m(5, 4, 9));
  assert.deepEqual(pick("tinh", "*", "2.171", [2026, 1, 4]).missing, [[2026, 4]]);
  assert.equal(pick("tinh", "*", "CS-03", [2025, 1, 4], "NCMT.BKT").den, 1100);
  assert.equal(pick("tinh", "*", "CS-03", [2025, 1, 4], "TG.BCS").value, null);
  assert.equal(pick("tinh", "*", "CS-03", [2026, 1, 4], "NCMT.BKT").value, null);
  assert.equal(pick("o-trong", "*", "CS-08", [2024, 1, 1]).value, 1.5);
  assert.equal(pick("o-trong", "*", "CS-08", [2025, 1, 1]).value, null);
  assert.equal(pick("o-trong", "*", "QD-T57", [2024, 2, 2]).value, 1);
  assert.equal(pick("toan-quoc", "Nghệ An", "4.65", [2025, 4, 4]).value, 7777);
  assert.equal(pick("sap-nhap", "*", "4.65", [2025, 2, 2]).value, null);
  assert.equal(pick("sap-nhap", "*", "4.65", [2025, 1, 1]).value, parts.reduce((a, p) => a + model.get(p).model[5]["Bảng 4"][65], 0));
  assert.equal(pick("sap-nhap", "*", "CS-07", [2025, 4, 4]).value, null);
  assert.deepEqual([pick("nam-tinh-cu", "Phú Thọ", "CS-03", [2024, 1, 4], "NCMT.BKT")].map((x) => [x.num, x.den]), [[250, 1000]]);
  assert.equal(pick("nam-tinh-cu", "Cần Thơ", "CS-03", [2024, 1, 4], "NCMT.BKT").value, null);
  const typed = (id, unit, y, variant = "NCMT.BKT") => { const c = pick(id, unit, "CS-03", [y, 1, 4], variant); return [c.num, c.den]; };
  assert.deepEqual(typed("nhap-tay", "Phú Thọ", 2024), [250, 500]);
  assert.deepEqual(typed("nhap-tay", "Cần Thơ", 2024), [140, 700]);
  assert.deepEqual(typed("nhap-tay", "Phú Thọ", 2025), [330, 1100]);
  assert.deepEqual(typed("nhap-tay-khong-tep", "Phú Thọ", 2025), [330, 660]);
  assert.equal(pick("nhap-tay-khong-tep", "Phú Thọ", "CS-03", [2024, 1, 4], "NCMT.BKT").value, null);
  assert.equal(pick("nam-chua-ro", "*", "CS-03", [2024, 1, 4], "NCMT.BKT").value, null);
}
fs.writeFileSync(path.join(OUT, "expected.json"), JSON.stringify(result));
console.log(`tt05-indicators: ${scenarios.length} tình huống, ${total} kết quả → ${OUT}`);
require("./tt05-word.cjs");
require("./tt05-region.cjs");

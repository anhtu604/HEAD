"use strict";

// Bộ tính đối chứng cho báo cáo Word của Viện và Trung ương (4a). Chạy ở cuối tt05-indicators.cjs. Sinh tệp giả cả nước 7 quý, đọc lại
// từng ô rồi tự tính, tự xếp thứ tự và tự viết chữ. Số cột, cách cộng kỳ, điều kiện xếp viết riêng ở đây, không lấy từ mã C#.
//
// Ghi oracle/out/tt05/region/: tệp giả và expected.json gồm đầu vào, mọi bảng và biểu đồ mong đợi của từng trường hợp.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { LEGACY } = require("./lib/legacy-app.cjs");
const { readWorkbook, checkFile } = require("./lib/tt05-check.cjs");
const { provinceUnits, buildWorkbook, writeWorkbook, clone } = require("./make-synth-tt05.cjs");
const OUT = path.join(__dirname, "out", "tt05", "region"), SEED = 20261224, Y = 2026;
fs.rmSync(OUT, { recursive: true, force: true });

// ---- Địa giới và danh mục Viện ---------------------------------------------------------------------------------------
const DATA = path.join(__dirname, "..", "src", "Head.Engine", "Data");
const INST = JSON.parse(fs.readFileSync(path.join(DATA, "tiers.json"), "utf8")).institutes.list.map((i) => ({ id: i.id, name: i.shortName, provinces: i.provinces.map((p) => p.name) }));
const plain = (s) => s.replace(/^(Tỉnh|Thành phố|KV|TP\.)\s+/, "");
const OLD = new Map(); // tỉnh hiện nay → tỉnh cũ
for (const [now, , old] of JSON.parse(fs.readFileSync(path.join(LEGACY, "src", "data", "maprows.json"), "utf8"))) {
  if (!OLD.has(plain(now))) OLD.set(plain(now), new Set());
  OLD.get(plain(now)).add(plain(old));
}
const short = (n) => (n === "TP. Hồ Chí Minh" ? "Hồ Chí Minh" : n);
const NATION = INST.flatMap((i) => i.provinces);
assert.equal(NATION.length, 34);
for (const n of NATION) assert.ok(OLD.has(short(n)), n);

// ---- Tệp giả: quý 5–11 (Quý I/2025 đến Quý III/2026), hai quý đầu theo 63 tỉnh cũ ---------------------------------------------------
const at = (y, q) => (y - 2024) * 4 + q, QS = [5, 6, 7, 8, 9, 10, 11];
const label = (i) => `Quý ${((i - 1) % 4) + 1} - Năm ${2024 + Math.floor((i - 1) / 4)}`;
const olds = NATION.flatMap((n) => [...OLD.get(short(n))]);
const model = new Map(olds.map((name, i) => [name, provinceUnits(SEED, i, { name }, Array.from({ length: 12 }, (_, k) => k + 1))]));
const total = (n, i) => {
  const parts = [...OLD.get(short(n))].map((p) => model.get(p).model[i]), out = clone(parts[0]);
  for (const m of parts.slice(1)) for (const s of Object.keys(out)) out[s] = out[s].map((v, c) => (v === null ? null : v + (m[s][c] ?? 0)));
  return out;
};
const edits = {
  // Mẫu số cộng cả kỳ là 19 (không xếp) và 20 (xếp).
  Huế: { 9: { "4.23": 6, "5.9": 5 }, 10: { "4.23": 6, "5.9": 5 }, 11: { "4.23": 7, "5.9": 5 } },
  "Đà Nẵng": { 9: { "4.23": 6, "5.9": 6 }, 10: { "4.23": 7, "5.9": 6 }, 11: { "4.23": 7, "5.9": 7 } },
  "Cà Mau": { 9: { "4.23": 0, "5.9": 0 }, 10: { "4.23": 0, "5.9": 0 }, 11: { "4.23": 0, "5.9": 0 } },
  // Không có trẻ đẻ sống từ mẹ nhiễm HIV cả kỳ.
  "Lạng Sơn": { 9: { "6.7": 0, "6.8": 0 }, 10: { "6.7": 0, "6.8": 0 }, 11: { "6.7": 0, "6.8": 0 } },
};
const rowsNow = (i) => NATION.map((n) => {
  const values = total(n, i);
  for (const [ref, v] of Object.entries(edits[n]?.[i] ?? {})) { const [t, c] = ref.split("."); values[`Bảng ${t}`][Number(c)] = v; }
  return { name: short(n), values };
});
const blocks = new Map(QS.map((i) => [i, i <= 6 ? olds.map((name) => ({ name, values: clone(model.get(name).model[i]) })) : rowsNow(i)]));
// Hai tỉnh có tỷ lệ còn dùng PrEP bằng nhau (khác tử số, mẫu số) ngay hai bên vị trí 5 và hai bên chỗ cắt bảng thấp nhất.
{
  const list = blocks.get(11).map((r) => r.values["Bảng 8"]).sort((a, b) => b[15] * a[9] - a[15] * b[9]);
  for (const k of [4, list.length - 6]) for (const [t, c] of [[15, 9]]) (list[k + 1][t] = 2 * list[k][t]), (list[k + 1][c] = 2 * list[k][c]);
}
const FILES = ["ca-nuoc.xlsx", "co-so.xlsx"];
writeWorkbook(buildWorkbook(QS.map((i) => ({ label: label(i), rows: blocks.get(i) }))), path.join(OUT, FILES[0]));
// Tệp liệt kê cơ sở của hai tỉnh, nạp sau; vài ô sai để có phát hiện.
const listed = ["Sơn La", "Nghệ An"];
writeWorkbook(buildWorkbook([{ label: label(11), rows: listed.flatMap((n) => [clone(blocks.get(11).find((r) => r.name === n)),
  ...[...OLD.get(n)].flatMap((p) => model.get(p).facilities.map((f, k) => {
    const values = clone(f.model[11]);
    if (k === 1) values["Bảng 4"][65] += 9;
    if (k === 2 && n === "Nghệ An") values["Bảng 8"][15] = values["Bảng 8"][9] + 3;
    return { name: `${f.name} ${p}`, values };
  }))]) }]), path.join(OUT, FILES[1]));

// ---- Người nhiễm giả: [tỉnh, ngày phát hiện, ngày tử vong, số người] -----------------------------------------------------------------
const cell = (n, i, t, c) => blocks.get(i).find((r) => r.name === short(n)).values[`Bảng ${t}`][c];
const people = NATION.flatMap((n, k) => {
  const arv = cell(n, 11, 4, 65), alive = n === "Thái Nguyên" ? Math.round(arv / 1.032) : Math.round(arv / (0.8 + ((k * 7) % 17) / 100)), found = 40 + ((k * 53) % 160), before = 35 + ((k * 37) % 170);
  return [
    [n, "2015-03-10", null, alive - found - before + 6], [n, "2016-06-01", "2020-01-05", 30 + k], [n, "2018-02-02", "2026-11-20", 2], // mất sau ngày chốt: còn sống
    [n, `${Y}-01-01`, null, 3], [n, `${Y}-05-17`, null, found - 5], [n, `${Y}-09-30`, null, 1], [n, `${Y}-04-02`, "2026-08-01", 1], [n, `${Y}-10-01`, null, 4], // sau ngày chốt: không tính
    [n, `${Y - 1}-01-01`, null, 2], [n, `${Y - 1}-07-12`, null, before - 10], [n, `${Y - 1}-09-30`, null, 5], [n, `${Y - 1}-10-01`, null, 3], [n, `${Y - 1}-12-31`, null, 2],
  ].map((r) => (assert.ok(r[3] > 0, n), r));
});
const CUT = `${Y}-09-30`;
const sumOf = (list) => list.reduce((a, b) => a + b, 0);
const heads = (n, test) => sumOf(people.filter((p) => p[0] === n && test(p)).map((p) => p[3]));
const living = Object.fromEntries(NATION.map((n) => [n, {
  alive: heads(n, (p) => p[1] <= CUT && !(p[2] && p[2] <= CUT)), now: heads(n, (p) => p[1] >= `${Y}-01-01` && p[1] <= CUT), before: heads(n, (p) => p[1] >= `${Y - 1}-01-01` && p[1] <= `${Y - 1}-09-30`),
}]));
const estimates = Object.fromEntries(NATION.map((n, k) => [n, Math.round(living[n].alive / (0.86 + ((k * 11) % 13) / 100))]));

// ---- Đọc lại tệp -----------------------------------------------------------------------------------------------------------
const books = FILES.map((f) => readWorkbook(path.join(OUT, f)));
const raw = {}; // `${tên dòng}|${biểu}|${quý}`; tệp nạp sau thắng
const known = new Set([...olds, ...NATION.map(short)]);
for (const { sheets } of books) for (const [sheet, { blocks: list }] of Object.entries(sheets)) for (const b of list) {
  const [, q, y] = /^Quý (\d) - Năm (\d{4})$/.exec(b.label);
  for (const r of b.rows) if (known.has(r.name)) raw[`${r.name}|${sheet.slice(5)}|${at(Number(y), Number(q))}`] = r.values;
}

const SITE = {}; // `${tên cơ sở}|${biểu}` ở quý cuối
for (const [sheet, { blocks: list }] of Object.entries(books[1].sheets)) for (const b of list) for (const r of b.rows) if (!known.has(r.name)) SITE[`${r.name}|${sheet.slice(5)}`] = r.values;

// ---- Phát hiện của bộ kiểm tra JS --------------------------------------------------------------------------------------------------
const GROUP = {}, TITLE = {};
for (const r of JSON.parse(fs.readFileSync(path.join(DATA, "tt05-rules.json"), "utf8")).rules) (GROUP[r.code] = r.explain?.group), (TITLE[r.code] = r.explain?.name);
const found = { vien: [], tw: [] };
for (const kind of ["vien", "tw"]) books.forEach((wb, k) => {
  for (const f of checkFile(wb, kind, books.slice(0, k))) {
    const m = /^Quý (\d) - Năm (\d{4})$/.exec(f.period ?? "");
    if (!m || !f.unit || !["fix", "review"].includes(GROUP[f.rule])) continue;
    const i = at(Number(m[2]), Number(m[1])), top = known.has(f.unit);
    if (top && k === 0 && i === 11 && listed.includes(f.unit)) continue; // số của hai tỉnh này lấy ở tệp liệt kê
    found[kind].push({ code: f.rule, sheet: f.sheet, i, unit: f.unit, top });
  }
});

// ---- Cách viết số ------------------------------------------------------------------------------------------------------------
const N = (v) => (v === null ? "" : v.toLocaleString("vi-VN", { maximumFractionDigits: 0 }));
const tenths = (n, d) => { const a = n < 0n ? -n : n, t = a / d + ((a % d) * 2n >= d ? 1n : 0n); return n < 0n ? -t : t; };
const dec = (t) => { const a = t < 0n ? -t : t; return `${N(Number(a / 10n))},${a % 10n}`; };
const pct = (a, b) => dec(tenths(BigInt(a) * 1000n, BigInt(b))) + "%";
const signed = (t) => (t > 0n ? "+" : t < 0n ? "−" : "") + dec(t);
const ROMAN = ["", "I", "II", "III", "IV"];
const quarter = (i) => `quý ${ROMAN[((i - 1) % 4) + 1]}/${2024 + Math.floor((i - 1) / 4)}`;

// ---- Một báo cáo ----------------------------------------------------------------------------------------------------------------
function report({ area, hiv = true, tt05 = true, drop = [], blank = [], estimate = {}, noHiv = [] }) {
  // Khu vực là mã Viện, "TW", hoặc tên một tỉnh: Excel và PowerPoint tuyến Tỉnh.
  const tw = area === "TW", province = NATION.includes(area), names = tw ? NATION : province ? [area] : INST.find((i) => i.id === area).provinces, n = names.length;
  const gone = (p, i) => !tt05 || drop.some(([d, k]) => k === i && (d === "*" || d === p));
  const parts = (p, i) => (i <= 6 ? [...OLD.get(short(p))] : [short(p)]);
  const one = (p, i, t, c) => {
    if (gone(p, i) || blank.some(([b, k, ref]) => b === p && k === i && ref === `${t}.${c}`)) return null;
    const v = parts(p, i).map((x) => raw[`${x}|${t}|${i}`]?.[c] ?? null);
    return v.includes(null) ? null : sumOf(v);
  };
  const many = (p, i, t, cols) => { const v = cols.map((c) => one(p, i, t, c)); return v.includes(null) ? null : sumOf(v); };
  const has = (p, i) => !gone(p, i);
  // Cộng cả kỳ: chỉ các quý có đủ tử số và mẫu số. miss: quý không cộng được.
  const span = (p, y, num, den) => {
    const list = [1, 2, 3].map((q) => at(y, q)).map((i) => ({ i, a: many(p, i, ...num), b: den ? many(p, i, ...den) : 0 }));
    const ok = list.filter((x) => x.a !== null && x.b !== null), miss = list.filter((x) => !ok.includes(x)).map((x) => x.i);
    return ok.length ? { a: sumOf(ok.map((x) => x.a)), b: den ? sumOf(ok.map((x) => x.b)) : null, miss } : { a: null, b: null, miss };
  };
  const end = (p, y, num, den) => { const i = at(y, 3), a = many(p, i, ...num), b = den ? many(p, i, ...den) : null; return a === null || (den && b === null) ? { a: null, b: null, miss: [i] } : { a, b, miss: [] }; };
  const cover = (p) => {
    const list = [8, 9, 10, 11].map((i) => ({ i, a: one(p, i, 4, 86) })), b = one(p, 11, 4, 65), miss = list.filter((x) => x.a === null || (x.i === 11 && b === null)).map((x) => x.i);
    return miss.length ? { a: null, b: null, miss } : { a: sumOf(list.map((x) => x.a)), b, miss };
  };
  const people = (p) => (hiv && !noHiv.includes(p) ? living[p] : null), est = (p) => (p in estimate ? estimate[p] : estimates[p]);
  const number = (p) => (typeof est(p) === "number" ? est(p) : null);
  const M = {
    dx: (p, y = Y) => ({ a: people(p) ? (y === Y ? people(p).now : people(p).before) : null, b: null, miss: [] }),
    tests: (p, y = Y) => span(p, y, [2, [171]]), mmt: (p, y = Y) => end(p, y, [3, [3]]), prep: (p, y = Y) => end(p, y, [8, [9]]), start: (p, y = Y) => span(p, y, [4, [23]]), arv: (p, y = Y) => end(p, y, [4, [65]]),
    k1: (p) => (people(p) && number(p) !== null ? { a: people(p).alive, b: number(p), miss: [] } : { a: null, b: null, miss: [] }),
    k2: (p) => { const x = end(p, Y, [4, [65]]); return x.a === null || !people(p) ? { a: null, b: null, miss: x.miss } : { ...x, b: people(p).alive }; },
    low: (p) => span(p, Y, [4, [79, 93]], [4, [72, 86]]), cover, tb: (p) => span(p, Y, [5, [9]], [4, [23]]), baby: (p) => span(p, Y, [6, [8]], [6, [7]]), kept: (p) => end(p, Y, [8, [15]], [8, [9]]),
  };
  const COUNT = ["dx", "tests", "mmt", "prep", "start", "arv"], RATE = ["k2", "low", "cover", "tb", "baby", "kept"], GOAL = ["k1", "k2", "low"];
  const text = ({ a, b }, star, rate) => (a === null ? "" : !rate ? N(a) + star : !b ? "" : (b < 20 ? `${N(a)}/${N(b)}` : pct(a, b)) + star + (a > b ? "†" : ""));
  const at1 = (p, m) => { const x = M[m](p); return text(x, x.a !== null && x.miss.length ? "*" : "", !COUNT.includes(m)); };
  const gather = (m, list = names) => {
    const all = list.map((p) => M[m](p)), ok = all.filter((x) => x.a !== null), full = ok.filter((x) => !x.miss.length).length;
    const empty = !ok.length || (m === "k1" && list.some((p) => number(p) === null));
    return { a: empty ? null : sumOf(ok.map((x) => x.a)), b: empty || COUNT.includes(m) ? null : sumOf(ok.map((x) => x.b)), full, of: list.length };
  };
  const sumText = (m, list) => { const t = gather(m, list); return text(t, t.full < t.of ? "*" : "", !COUNT.includes(m)); };
  const tables = {}, charts = [], notes = [], X = "Chưa có số", P9 = "9 tháng/2026", where = tw ? "toàn quốc" : "khu vực", Where = tw ? "Toàn quốc" : "Toàn khu vực";

  // I
  const both = Object.fromEntries(COUNT.map((m) => [m, names.filter((p) => [M[m](p, Y), M[m](p, Y - 1)].every((x) => x.a !== null && !x.miss.length))]));
  const TITLES = ["Người mới phát hiện HIV", "Lượt xét nghiệm HIV", "Người đang điều trị Methadone", "Người dùng PrEP ít nhất một lần", "Người bắt đầu điều trị ARV", "Người đang điều trị ARV"];
  tables[`Số liệu chính ${where}`] = COUNT.map((m, k) => {
    const now = sumOf(both[m].map((p) => M[m](p, Y).a)), was = sumOf(both[m].map((p) => M[m](p, Y - 1).a)), t = gather(m);
    return [TITLES[k], sumText(m) || X, both[m].length && was ? signed(tenths(BigInt(now - was) * 1000n, BigInt(was))) + "%" : "", `${t.full}/${n}`];
  });
  const same = [...new Set(COUNT.map((m) => both[m].length).filter(Boolean))];
  if (same.length === 1) notes.push(`chỉ tính trên ${same[0]} tỉnh đủ số ở cả hai kỳ.`);
  for (const k of same.length > 1 ? same : []) notes.push(`${k} tỉnh với`);
  const groups = [...INST.map((i) => [i.name, i.provinces]), ["Toàn quốc", names]];
  if (tw) tables["Số liệu chính theo Viện khu vực"] = groups.map(([g, l]) => [g, N(l.length), ...["dx", "tests", "mmt", "prep", "arv"].map((m) => sumText(m, l))]);

  // Biểu đồ năm quý: chỉ tỉnh đủ cả năm quý ở mọi cột.
  const line = (title, ...cols) => {
    const five = [7, 8, 9, 10, 11], ok = names.filter((p) => cols.every(([, t, c]) => five.every((i) => one(p, i, t, c) !== null)));
    if (!ok.length) return notes.push(`${title}`);
    charts.push({ title, categories: ["Q3/2025", "Q4/2025", "Q1/2026", "Q2/2026", "Q3/2026"], series: cols.map(([name, t, c]) => ({ name, values: five.map((i) => sumOf(ok.map((p) => one(p, i, t, c)))) })) });
    notes.push(ok.length < n ? `Chỉ cộng ${ok.length}/${n} tỉnh có đủ cả 5 quý` : `Đủ ${n} tỉnh ở cả 5 quý.`);
  };
  const arvLine = () => line(`Người đang điều trị ARV qua các quý, ${where}`, ["Đang điều trị ARV", 4, 65]);
  if (!tw) arvLine();

  // II
  const goals = GOAL.map((m) => gather(m)), GN = ["Biết tình trạng nhiễm HIV", "Đang điều trị ARV", "Tải lượng dưới 1.000 bản sao/ml"];
  tables[`Kết quả thực hiện mục tiêu 95 – 95 – 95 ${where}`] = goals.map((g, k) => g.b
    ? [GN[k], N(g.a), N(g.b), sumText(GOAL[k]), signed(tenths(BigInt(g.a) * 1000n - BigInt(g.b) * 950n, BigInt(g.b))), `${g.full}/${n}`] : [GN[k], "", "", X, "", `${g.full}/${n}`]);
  if (goals.some((g) => g.b)) charts.push({ title: `Ba mục tiêu 95 ${where}, ${P9}`, categories: GN.map((g, k) => (goals[k].b ? g : g + " (chưa có số)")), series: [{ name: "Kết quả", values: goals.map((g) => (g.b ? g.a / g.b : null)) }], marks: ["Mục tiêu 95%"] });
  if (hiv) for (const p of names.filter((x) => number(x) === null)) notes.push(p);
  if (tw) {
    tables["Ba mục tiêu 95 theo Viện khu vực"] = groups.map(([g, l]) => [g, ...GOAL.map((m) => sumText(m, l))]);
    arvLine();
  } else line("Người đang điều trị Methadone và dùng PrEP cuối quý", ["Đang điều trị Methadone", 3, 3], ["Đang dùng PrEP", 8, 15]);

  // III
  const grid = (list) => [...(tw ? INST.flatMap((i) => [[i.name], ...i.provinces.map((p) => [p, ...list.map((m) => at1(p, m))])]) : names.map((p) => [p, ...list.map((m) => at1(p, m))])), [Where, ...list.map((m) => sumText(m))]];
  tables[`Số người và số lượt theo tỉnh, ${P9}`] = grid(COUNT);
  tables[`Tỷ lệ chính theo tỉnh, ${P9}`] = grid(RATE);

  // IV. Sắp xếp chèn, so bằng phép nhân số nguyên; bằng nhau thì tỉnh đứng trước trong danh mục đứng trước.
  const ranks = {};
  for (const [m, title, goal] of [["k2", "95 thứ hai: đang điều trị ARV trên số còn sống", 95], ["low", "Tải lượng dưới 1.000 bản sao/ml", 95], ["tb", "Mới ARV được điều trị lao tiềm ẩn", 90], ["kept", "Còn dùng PrEP cuối kỳ", null]]) {
    const order = [], out = [];
    for (const p of names) {
      const x = M[m](p);
      const absent = x.miss.filter((i) => !has(p, i)), empty = x.miss.filter((i) => has(p, i));
      const why = x.miss.length ? [absent.length && "thiếu", empty.length && "có ô trống"].filter(Boolean) : x.a === null ? [m === "k2" ? "HIV INFO chưa có ca của tỉnh" : "chưa có số"] : !x.b ? ["mẫu số bằng 0"] : x.b < 20 ? ["mẫu số dưới 20"] : x.a > x.b ? ["vượt 100%"] : [];
      if (why.length) { out.push({ province: p, text: at1(p, m), why, quarters: x.miss.map(quarter) }); continue; }
      let k = 0;
      while (k < order.length && order[k].a * x.b >= x.a * order[k].b) k++;
      order.splice(k, 0, { province: p, a: x.a, b: x.b });
    }
    ranks[m] = { order: order.map((x) => [x.province, x.a, x.b]), out };
    const heading = `${title}, ${P9}`;
    if (!order.length) { notes.push(heading); continue; }
    if (!tw) charts.push({ title: heading, categories: order.map((x) => x.province), series: [{ name: "Kết quả", values: order.map((x) => x.a / x.b) }], marks: [`Khu vực ${sumText(m)}`, ...(goal ? [`Mục tiêu ${goal}%`] : [])] });
    else {
      const top = order.length >= 10 ? 5 : Math.ceil(order.length / 2), low = Math.min(5, Math.floor(order.length / 2));
      tables[heading] = Array.from({ length: top }, (_, k) => {
        const r = (j) => (j < order.length ? [N(j + 1), order[j].province, pct(order[j].a, order[j].b)] : ["", "", ""]);
        return [...r(k), ...r(k < low ? order.length - low + k : order.length)];
      });
      notes.push(`Toàn quốc ${sumText(m)}${goal ? `, mục tiêu ${goal}%` : ""}. Xếp ${order.length}/${n} tỉnh`);
    }
    for (const o of out) notes.push(o.text ? `${o.province} ${o.text}` : o.province);
  }

  // V. Đếm trên số của cả tỉnh trong ba quý của kỳ, bỏ quý không có tệp.
  // Excel (4b). Ô số là [giá trị chưa làm tròn, dạng]: N số lượng, P tỷ lệ, C tăng giảm, G mục tiêu; kèm * và † nếu có dấu. Chữ thường là
  // chữ phải có, "~" là phải có lý do, "?" là không so, null là ô trống.
  function sheets() {
    const ratio = (a, b) => (b !== null && b >= 20 ? a / b : null), num = (v, star) => (v === null ? null : [v, star ? "N*" : "N"]);
    const three = ({ a, b }, star) => { const r = a === null ? null : ratio(a, b); return [num(a, star && r === null), num(b), r === null ? null : [r, "P" + (star ? "*" : "") + (a > b ? "†" : "")]]; };
    const lone = (p, m) => { const x = M[m](p); return COUNT.includes(m) ? [num(x.a, x.miss.length)] : three(x, x.miss.length); };
    const whole = (m, l) => { const t = gather(m, l), star = t.full < t.of; return COUNT.includes(m) ? [num(t.a, star)] : three(t, star); };
    const LONG = { ...Object.fromEntries(COUNT.map((m, k) => [m, TITLES[k]])), k1: "95 thứ nhất: biết tình trạng nhiễm HIV", k2: "95 thứ hai: đang điều trị ARV", low: "95 thứ ba: tải lượng dưới 1.000 bản sao/ml",
      cover: "Độ phủ xét nghiệm tải lượng", tb: "Mới ARV được điều trị lao tiềm ẩn", baby: "Trẻ được dự phòng ARV", kept: "Còn dùng PrEP cuối kỳ" };
    const SEVEN = ["k1", ...RATE], every = province ? "Toàn tỉnh" : Where, out = {};
    out["Tổng hợp"] = [...COUNT, ...SEVEN].map((m) => {
      const cells = whole(m), value = cells.at(-1);
      let change = null;
      if (COUNT.includes(m)) {
        const now = sumOf(both[m].map((p) => M[m](p, Y).a)), was = sumOf(both[m].map((p) => M[m](p, Y - 1).a));
        if (both[m].length && was) change = [(now - was) / was, "C"];
      }
      return [LONG[m], ...(COUNT.includes(m) ? [...cells, null, null, change] : [...cells, null]), ...(province ? [] : [`${gather(m).full}/${n}`]), value === null || (COUNT.includes(m) && !change) ? "~" : "?"];
    });
    if (tw) out["Theo Viện"] = [...INST.map((i) => [i.name, i.provinces]), [every, names]].map(([g, l]) => { const v = [...COUNT, ...SEVEN].map((m) => whole(m, l).at(-1)); return [g, [l.length, "N"], ...v, v.includes(null) ? "~" : null]; });
    if (!province) {
      const head = (p) => (tw ? [p, INST.find((i) => i.provinces.includes(p)).name] : [p]), last = tw ? [every, null] : [every];
      const flawed = (p, m) => { const x = M[m](p); return x.a === null || x.miss.length || (!COUNT.includes(m) && (ratio(x.a, x.b) === null || x.a > x.b)); };
      const grid = (list, tail) => [...names.map((p) => [...head(p), ...list.flatMap((m) => lone(p, m)), list.some((m) => flawed(p, m)) ? "~" : null]), [...last, ...list.flatMap((m) => whole(m)), tail]];
      out["Số theo tỉnh"] = grid(COUNT, null);
      out["Tỷ lệ theo tỉnh"] = grid(SEVEN, SEVEN.some((m) => whole(m)[2] === null) ? "~" : null);
      out["Xếp thứ tự"] = [["k2", 95], ["low", 95], ["tb", 90], ["kept", null]].flatMap(([m, goal]) => {
        const tail = [whole(m)[2], goal && [goal / 100, "G"]];
        return [...ranks[m].order.map(([p, a, b], k) => [LONG[m], [k + 1, "N"], p, [a, "N"], [b, "N"], [a / b, "P"], ...tail, null]), ...ranks[m].out.map((o) => [LONG[m], null, o.province, ...lone(o.province, m), ...tail, "~"])];
      });
      const seen = (p) => [9, 10, 11].some((i) => has(p, i)), list = names.filter(seen).map((p) => [p, ...issues[p]]).sort((a, b) => b[1] - a[1] || b[2] - a[2]);
      out["Số phát hiện"] = [...list.map(([p, a, b]) => [p, [a, "N"], [b, "N"], [9, 10, 11].every((i) => has(p, i)) ? null : "~"]), ...names.filter((p) => !seen(p)).map((p) => [p, null, null, "~"]),
        [every, list.length ? [sumOf(list.map((x) => x[1])), "N"] : null, list.length ? [sumOf(list.map((x) => x[2])), "N"] : null, null]];
    } else {
      const sites = [...OLD.get(area)].flatMap((o) => model.get(o).facilities.map((x) => `${x.name} ${o}`));
      const at9 = (u, t, c) => (gone(area, 11) ? null : SITE[`${u}|${t}`]?.[c] ?? null), add = (...v) => (v.includes(null) ? null : sumOf(v));
      const row = (name, arv, start, low) => { const c = three(low, low.miss.length); return [name, num(arv), num(start.a, start.miss.length), ...c, arv === null || start.a === null || start.miss.length || low.miss.length || c[2] === null ? "~" : null]; };
      const listedOnly = [9, 10]; // tệp liệt kê chỉ có quý cuối
      out["Theo cơ sở"] = [...sites.map((u) => {
        const s = at9(u, 4, 23), a = add(at9(u, 4, 79), at9(u, 4, 93)), b = add(at9(u, 4, 72), at9(u, 4, 86));
        return row(u, at9(u, 4, 65), { a: s, miss: listedOnly }, { a: b === null ? null : a, b, miss: listedOnly });
      }).filter((r) => r.slice(1, 6).some(Boolean)), row(every, M.arv(area).a, M.start(area), M.low(area))];
      const E = (t, c) => end(area, Y, [t, [c]]), SP = (t, c) => span(area, Y, [t, [c]]);
      out["Tiến độ chỉ tiêu"] = [E(1, 3), E(1, 7), E(1, 10), E(3, 3), E(8, 9), M.dx(area), SP(2, 171), E(4, 65), SP(4, 86), SP(4, 93), { a: null, miss: [] }].map((x, k) => {
        const goal = TARGETS[k], done = x.a !== null && !x.miss.length;
        return ["?", num(goal), num(x.a, x.miss.length), done && goal ? [x.a / goal, "P"] : null, done && goal ? "?" : "~"];
      });
    }
    const SERIES = [["Lượt xét nghiệm HIV", 2, [171]], ["Đang điều trị Methadone", 3, [3]], ["Đang dùng PrEP", 8, [15]], ["Bắt đầu điều trị ARV", 4, [23]], ["Đang điều trị ARV", 4, [65]], ["Tải lượng: có kết quả", 4, [72, 86]], ["Tải lượng: dưới 1.000 bản sao/ml", 4, [79, 93]]];
    out["Theo quý"] = names.flatMap((p) => SERIES.map(([name, t, cols]) => [p, name, ...QS.map((i) => num(many(p, i, t, cols)))]));
    out["Cần rà soát"] = !tt05 ? [] : names.flatMap((p) => found[tw ? "tw" : "vien"].filter((x) => x.i >= 9 && !gone(p, x.i) && (x.top ? x.unit === short(p) : !tw && [...OLD.get(short(p))].some((o) => x.unit.endsWith(` (${o})`))))
      .map((x) => [p, ...(tw ? [] : [x.top ? "Số cả tỉnh" : x.unit.replace(/ \([^()]+\)$/, "")]), GROUP[x.code] === "fix" ? "Cần sửa" : "Nên xem lại", quarter(x.i).replace("quý", "Quý"), x.sheet === "*" ? "Mọi bảng" : x.sheet, x.code].join("|"))).sort();
    return out;
  }
  const issues = Object.fromEntries(names.map((p) => {
    const mine = found[tw ? "tw" : "vien"].filter((f) => f.top && f.unit === short(p) && f.i >= 9 && !gone(p, f.i));
    return [p, [mine.filter((f) => GROUP[f.code] === "fix").length, mine.filter((f) => GROUP[f.code] === "review").length]];
  }));
  const lacking = names.filter((p) => [9, 10, 11].some((i) => !has(p, i)));
  if (tt05 && lacking.length) tables["Tỉnh chưa đủ báo cáo quý trong kỳ"] = lacking.map((p) => [p, ...[9, 10, 11].map((i) => (has(p, i) ? "Có" : "Chưa có"))]);
  // PowerPoint (4b): mỗi trang là tiêu đề, bảng (bỏ cột chữ giải thích) và biểu đồ. Tiêu đề nêu tăng, giảm tính lại ở đây.
  function slides() {
    const every = province ? "Toàn tỉnh" : Where, out = [], bar = (x, star) => (x.a === null || !x.b || x.b < 20 ? null : { v: x.a / x.b, mark: (star ? "*" : "") + (x.a > x.b ? "†" : "") });
    const chart = (cats, bars, marks, overall) => ({ positions: [0.95, overall?.v].filter((v) => v != null), categories: cats, values: bars.map((b) => b && b.v), marks: marks.filter(Boolean), suffixes: bars.map((b) => (b ? b.mark : "")) });
    out.push({ title: `Kết quả phòng, chống HIV/AIDS ${province ? (OLD.has(short(area)) && ["Hà Nội", "Huế", "Hải Phòng", "Đà Nẵng", "TP. Hồ Chí Minh", "Cần Thơ"].includes(area) ? "thành phố " : "tỉnh ") + area : tw ? "toàn quốc" : "khu vực"}` });
    const arv = gather("arv"), used = names.filter((p) => M.arv(p).a !== null).length;
    const cards = ["dx", "tests", "start", "arv", "mmt", "prep"].map((m) => {
      const now = sumOf(both[m].map((p) => M[m](p, Y).a)), was = sumOf(both[m].map((p) => M[m](p, Y - 1).a));
      return [sumText(m) || X, both[m].length && was ? (now === was ? "Không đổi" : signed(tenths(BigInt(now - was) * 1000n, BigInt(was))) + "%") + " so cùng kỳ" : null];
    });
    out.push({ title: arv.a === null ? "Số liệu chính" : `${N(arv.a)} người đang điều trị ARV${province ? "" : ` tại ${used}/${n} tỉnh`}`, cards });
    const g = GOAL.map((m) => gather(m)), good = g.map((x) => bar(x, x.full < x.of));
    out.push({ title: good.includes(null) || g.some((x) => x.a > x.b) ? "Mục tiêu 95 – 95 – 95" : `${g.filter((x) => x.a * 100 >= x.b * 95).length}/3 mục tiêu đạt 95%`,
      table: g.map((x, k) => [GN[k], x.b ? N(x.a) : "", x.b ? N(x.b) : "", x.b ? sumText(GOAL[k]) : X, ...(province ? [] : [`${x.full}/${n}`])]),
      charts: good.some(Boolean) ? [chart(GN.map((t, k) => (good[k] ? t : `${t} (${g[k].b ? "mẫu số dưới 20" : "chưa có số"})`)), good, ["Mục tiêu 95%"])] : [] });
    const five = (first, second, name) => {
      const at5 = [7, 8, 9, 10, 11], ok = names.filter((p) => [first, second].every(([t, c]) => at5.every((i) => one(p, i, t, c) !== null)));
      if (!ok.length) return out.push({ title: name(null), charts: [], missing: at5.filter((i) => names.every((p) => one(p, i, ...first) === null || one(p, i, ...second) === null)).map((i) => `${ROMAN[((i - 1) % 4) + 1]}`) });
      const sums = [first, second].map(([t, c]) => at5.map((i) => sumOf(ok.map((p) => one(p, i, t, c)))));
      out.push({ title: name(...sums.map((v) => (v[4] > v[0] ? "tăng" : v[4] < v[0] ? "giảm" : "không đổi"))), used: province || ok.length === n ? null : `Cộng ${ok.length}/${n} tỉnh có đủ cả 5 quý`,
        charts: sums.map((values) => ({ categories: ["Q3/2025", "Q4/2025", "Q1/2026", "Q2/2026", "Q3/2026"], values, marks: [] })) });
    };
    five([8, 15], [3, 3], (a, b) => (a === null ? "PrEP và Methadone theo quý" : `${a !== b ? `PrEP ${a}, Methadone ${b}` : a === "không đổi" ? "PrEP và Methadone không đổi" : `PrEP và Methadone đều ${a}`} so với quý III/2025`));
    five([4, 65], [4, 23], (a) => (a === null ? "Điều trị ARV theo quý" : `Người đang điều trị ARV ${a} so với quý III/2025`));
    if (province) {
      const E = excel["Theo cơ sở"].map((r) => [r[0], ...r.slice(1, 3).map((c) => (c ? N(c[0]) + c[1].slice(1) : "")), !r[3] || !r[4] || !r[4][0] ? "" : r[5] ? pct(r[3][0], r[4][0]) + r[5][1].slice(1) : `${N(r[3][0])}/${N(r[4][0])}${r[3][1].slice(1)}${r[3][0] > r[4][0] ? "†" : ""}`]);
      if (E.length > 1) out.push({ title: "Kết quả điều trị ARV theo cơ sở", table: E });
      const T = excel["Tiến độ chỉ tiêu"].map((r) => [r[1] ? N(r[1][0]) : "", r[2] ? N(r[2][0]) + r[2][1].slice(1) : "", r[3] ? pct(r[2][0], r[1][0]) : ""]);
      out.push({ title: "Tiến độ chỉ tiêu năm 2026 (1/2)", goals: T.slice(0, 6) }, { title: "Tiến độ chỉ tiêu năm 2026 (2/2)", goals: T.slice(6) });
    } else {
      if (tw) {
        const panel = (m) => { const l = INST.map((i) => gather(m, i.provinces)), b = l.map((x) => bar(x, x.full < x.of)), all = gather(m); return b.some(Boolean) ? [chart(INST.map((i, k) => i.name + (b[k] ? "" : " (chưa có số)")), b, ["Mục tiêu 95%", bar(all) && `Cả nước ${sumText(m)}`], bar(all))] : []; };
        out.push({ title: "So sánh 4 Viện khu vực", charts: [...panel("k2"), ...panel("low")] });
      }
      const o = ranks.k2.order, most = tw ? 10 : 99, high = Math.min(most, Math.ceil(o.length / 2)), low = Math.min(most, Math.floor(o.length / 2)), all = gather("k2");
      const part = (l) => (l.length ? [chart(l.map((x) => x[0]), l.map((x) => bar({ a: x[1], b: x[2] })), ["Mục tiêu 95%", bar(all) && `${tw ? "Cả nước" : "Khu vực"} ${sumText("k2")}`], bar(all))] : []);
      out.push({ title: "Kết quả 95 thứ hai theo tỉnh", charts: [...part(o.slice(0, high)), ...part(o.slice(o.length - low))], skipped: hiv && tt05 ? ranks.k2.out.map((x) => [x.province, x.text]) : [] });
    }
    const rank = (l) => l.filter((x) => x[1] + x[2] > 0).sort((a, b) => b[1] - a[1] || b[2] - a[2]);
    const site = {};
    if (province) for (const r of excel["Cần rà soát"].map((x) => x.split("|")).filter((x) => x[1] !== "Số cả tỉnh")) (site[r[1]] ??= [r[1], 0, 0])[r[2] === "Cần sửa" ? 1 : 2]++;
    const rows = !tt05 ? [] : province ? [["Số cả tỉnh", ...issues[area]], ...rank(Object.values(site))] : rank(names.map((p) => [p, ...issues[p]])).slice(0, 5);
    out.push({ title: "Số liệu cần rà soát", counts: rows.map((x) => x.map(String)), lacking: tt05 ? lacking : [] });
    return out;
  }
  const excel = sheets(), deck = slides();
  return { deck, excel, area, hiv, tt05, drop, blank, noHiv, estimates: Object.fromEntries(names.map((p) => [p, est(p) ?? null])), tables, charts, notes, ranks, issues };
}

const TARGETS = [900, 700, 800, 400, 400, 120, 10000, 1080, null, 600, 1000];
const gaps = { drop: [["Cao Bằng", 10], ["Lai Châu", 11], ["Gia Lai", 8]], blank: [["Điện Biên", 9, "4.86"], ["An Giang", 10, "2.171"]] };
const cases = Object.fromEntries(Object.entries({
  vien: { area: "NIHE", ...gaps }, vienChuaCoHiv: { area: "NIHE", hiv: false, ...gaps }, trungUong: { area: "TW", ...gaps }, trungUongChuaCoHiv: { area: "TW", hiv: false, ...gaps },
  chiCoHiv: { area: "NIHE", tt05: false }, trungUongChiCoHiv: { area: "TW", tt05: false }, thieuQuy: { area: "NIHE", drop: [["*", 10]] },
  thieuTinh: { area: "TW", drop: ["Sơn La", "Phú Thọ", "Nghệ An", "Huế", "Đắk Lắk", "Đồng Nai", "Tây Ninh", "Cần Thơ"].flatMap((p) => [5, 6, 7, 8, 9, 10, 11].map((i) => [p, i])), noHiv: ["Cần Thơ"] },
  thieuUocTinh: { area: "NIHE", estimate: { "Quảng Ninh": null, "Hà Tĩnh": [5000, 5200] } }, trungUongThieuUocTinh: { area: "TW", estimate: { "Cà Mau": null } },
  vienDu: { area: "NIHE" }, vienNamTrungBo: { area: "IPNT" }, vienTayNguyen: { area: "TIHE", ...gaps }, vienMienNam: { area: "IPHCM", ...gaps }, trungUongDu: { area: "TW" },
  // So cùng kỳ: Lào Cai thiếu quý II năm trước, Sơn La để trống lượt xét nghiệm quý I năm trước. Kỳ này cả hai đều đủ.
  thieuCungKy: { area: "NIHE", drop: [["Lào Cai", 6]], blank: [["Sơn La", 7, "2.171"]] },
  // Chỉ còn 7 tỉnh có số quý III: hai bảng cao nhất, thấp nhất không trùng tỉnh.
  tinh: { area: "Nghệ An" }, tinhThieuCuoi: { area: "Nghệ An", drop: [["Nghệ An", 11]] }, tinhThieuGiua: { area: "Nghệ An", drop: [["Nghệ An", 10]] }, tinhChuaCoHiv: { area: "Nghệ An", hiv: false },
  tinhChiCoHiv: { area: "Nghệ An", tt05: false }, tinhThieuUocTinh: { area: "Nghệ An", estimate: { "Nghệ An": null } }, tinhHaiSo: { area: "Nghệ An", estimate: { "Nghệ An": [9000, 9400] } },
  // Mẫu số nhỏ ở cả tỉnh; tỉnh chưa có tệp liệt kê cơ sở.
  tinhMauNho: { area: "Huế" }, tinhVuot: { area: "Thái Nguyên" },
  thieuCuoi: { area: "NIHE", drop: [["*", 11]] }, trungUongThieuCuoi: { area: "TW", drop: [["*", 11]] }, trungUongThieuQuy: { area: "TW", drop: [["*", 10]] }, trungUongHaiSo: { area: "TW", estimate: { "Hà Tĩnh": [5000, 5200] } },
  itTinh: { area: "TW", drop: NATION.slice(7).map((p) => [p, 11]) },
}).map(([id, c]) => [id, report(c)]));

// ---- Tự kiểm: các bẫy có mặt trong dữ liệu ----------------------------------------------------------------------------------------------
{
  const why = (id, m, p) => cases[id].ranks[m].out.find((o) => o.province === p)?.why[0];
  assert.equal(why("trungUong", "k2", "Thái Nguyên"), "vượt 100%");
  assert.equal(why("trungUong", "tb", "Huế"), "mẫu số dưới 20");
  assert.equal(cases.trungUong.tables["Tỷ lệ chính theo tỉnh, 9 tháng/2026"].find((r) => r[0] === "Huế")[4], "15/19");
  assert.ok(cases.trungUong.ranks.tb.order.some((r) => r[0] === "Đà Nẵng" && r[2] === 20));
  assert.equal(why("trungUong", "tb", "Cà Mau"), "mẫu số bằng 0");
  assert.equal(why("trungUong", "low", "Điện Biên"), "có ô trống");
  const o = cases.trungUongDu.ranks.kept.order, same = (a, b) => a[1] * b[2] === b[1] * a[2] && a[1] !== b[1];
  assert.ok(same(o[4], o[5]) && same(o.at(-6), o.at(-5)));
  assert.equal(cases.itTinh.ranks.kept.order.length, 7);
  const seven = cases.itTinh.tables["Còn dùng PrEP cuối kỳ, 9 tháng/2026"].flatMap((r) => [r[1], r[4]]).filter(Boolean);
  assert.equal(new Set(seven).size, 7);
  assert.ok(Object.values(cases.trungUong.issues).filter(([fix, review]) => fix + review > 0).length > 3);
  assert.equal(cases.thieuUocTinh.tables["Kết quả thực hiện mục tiêu 95 – 95 – 95 khu vực"][0][3], "Chưa có số");
}
fs.writeFileSync(path.join(OUT, "expected.json"), JSON.stringify({ files: FILES, targets: TARGETS, people, names: TITLE, cases }));
console.log("tt05-region: " + Object.entries(cases).map(([id, c]) => `${id} ${Object.keys(c.tables).length} bảng, ${c.charts.length} biểu đồ`).join("; "));

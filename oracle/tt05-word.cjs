"use strict";

// Bộ tính đối chứng cho báo cáo Word tuyến Tỉnh (bản duyệt 3A). Chạy ở cuối tt05-indicators.cjs, sau khi các tệp giả đã ghi xong.
// Đọc thẳng ô của tệp giả "tinh", tự tính và tự viết chữ như màn hình hiện (toLocaleString vi-VN). Số cột, cách cộng kỳ và công thức
// viết riêng ở đây, không lấy từ mã C#, expected.json hay các tệp cấu hình chỉ số.
//
// Ghi oracle/out/tt05/indicators/word.json: đầu vào giả (người nhiễm, chỉ tiêu, số ước tính) và mọi bảng, biểu đồ mong đợi của từng
// trường hợp thiếu nguồn, thiếu quý, tỉnh sáp nhập và không sáp nhập.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { XLSX } = require("./lib/read-table.cjs");
const { readWorkbook } = require("./lib/tt05-check.cjs");
const DIR = path.join(__dirname, "out", "tt05", "indicators");
const KEY = "Hà Tĩnh", SHOWN = "An Hòa", Y = 2026, PREV = 2025, CUT = "2026-09-30";

// ---- Đầu vào giả -------------------------------------------------------------------------------------------------
// Bộ sinh số có hạt giống của .NET (System.Random), để số người giữ như các bản duyệt trước.
function random(seed) {
  const M = 2147483647, a = new Array(56).fill(0);
  let mj = 161803398 - seed, mk = 1, ii = 0;
  a[55] = mj;
  for (let i = 1; i < 55; i++) { ii = (21 * i) % 55; a[ii] = mk; mk = mj - mk; if (mk < 0) mk += M; mj = a[ii]; }
  for (let k = 1; k < 5; k++) for (let i = 1; i < 56; i++) { let n = i + 30; if (n >= 55) n -= 55; a[i] = (a[i] - a[1 + n]) | 0; if (a[i] < 0) a[i] += M; }
  let p = 0, q = 21;
  return (max, min = 0) => {
    if (++p >= 56) p = 1;
    if (++q >= 56) q = 1;
    let r = a[p] - a[q];
    if (r === M) r--;
    if (r < 0) r += M;
    a[p] = r;
    return Math.trunc(r * (1 / M) * (max - min)) + min;
  };
}
const DAY = 86400000, day = (iso) => Date.parse(iso) / DAY, iso = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const vi = (s) => (s ? s.split("-").reverse().join("/") : null);
const COMMUNES = ["An Bình", "Bình Minh", "Hoà Lạc", "Phú Lâm", "Tân Thành", "Minh Tâm", "Xuân An", "Hải Sơn", "Trung An", "Nam Hà", "Hòa Phú", "Đông Hải"];
const next = random(20261223), start = day("2010-01-01"), end = day(CUT);
const people = Array.from({ length: 3150 }, (_, i) => {
  const dx = start + next(end - start), death = next(6) === 0 ? dx + next(end - dx) : null, route = next(10);
  const commune = next(12), sex = next(4) === 0 ? "Nữ" : "Nam", born = Number(iso(dx).slice(0, 4)) - next(61, 17);
  return { dx: iso(dx), death: death === null ? null : iso(death), area: commune < 6 ? "Bắc An" : "Nam Hòa", commune: "Xã " + COMMUNES[commune], sex,
    born: i % 150 === 7 ? null : born, // một số hồ sơ thiếu năm sinh, để có nhóm "Không rõ"
    risk: route < 2 ? "NCMT" : route < 6 ? "MSM" : "Khác", route: route < 2 ? "Đường máu" : route < 9 ? "Tình dục" : "Không rõ" };
});
const RISK = { NCMT: "Nghiện chích ma túy", MSM: "Nam quan hệ tình dục đồng giới", Khác: "Đối tượng khác" };
const ROUTE = { "Đường máu": "Lây qua đường máu", "Tình dục": "Lây qua đường tình dục", "Không rõ": "Không rõ" };
const inputs = {
  columns: ["Tỉnh HT", "Xã HT", "Ngày XNKĐ", "Giới", "Năm sinh", "Đối tượng", "Đường lây", "Ngày tử vong", "Trạng thái người nhiễm"],
  people: people.map((p) => [SHOWN, p.commune, vi(p.dx), p.sex, p.born === null ? null : String(p.born), RISK[p.risk], ROUTE[p.route], vi(p.death), p.death ? "Tử vong" : "Còn sống"]),
  population: 1218000,
  plhiv: 2960,
  targets: { 2026: [4250, 3100, 3650, 525, 1050, 205, 24500, 2400, 1860, 1750, 2300], 2025: [0, 0, 0, 0, 950], 2024: [0, 0, 0, 0, 800] },
  typed: [[PREV, "PNBD", 980, "2026-02-15"], [PREV, "TG", 420, "2026-02-15"], [Y, "NCMT", 1190, "2026-08-20"], [Y, "PNBD", 1060, "2026-08-20"], [Y, "MSM", 730, "2026-08-20"], [Y, "TG", 515, "2026-08-20"]],
};

// ---- Đọc tệp ------------------------------------------------------------------------------------------------------
const cells = {}; // `${đơn vị}|${biểu}|${năm}|${quý}` → các ô theo số cột
const units = [];
for (const file of ["tinh-1.xlsx", "tinh-2.xlsx"]) for (const [sheet, { blocks }] of Object.entries(readWorkbook(path.join(DIR, file)).sheets)) for (const b of blocks) {
  const [, q, y] = /^Quý (\d) - Năm (\d{4})$/.exec(b.label);
  for (const r of b.rows) {
    if (r.name !== KEY && !units.includes(r.name)) units.push(r.name);
    cells[`${r.name}|${sheet.slice(5)}|${y}|${q}`] = r.values;
  }
}
let src = null; // trường hợp đang tính
const q = (t, c, y, n, u = KEY) => !src.tt05 || src.drop === `${y}|${n}` ? null : cells[`${u}|${t}|${y}|${n}`]?.[c] ?? null;
const quarters = (y) => (y === Y ? [1, 2, 3] : [1, 2, 3, 4]);
const last = (t, c, y, u) => q(t, c, y, quarters(y).at(-1), u);
const plus = (list) => (list.some((v) => v === null) ? null : list.reduce((a, b) => a + b, 0));
// Quý bị bỏ thì cộng các quý còn lại, báo cáo đánh dấu * và ghi thiếu quý nào.
const kept = (y) => quarters(y).filter((n) => src.drop !== `${y}|${n}`);
const sum = (t, c, y, u) => plus(kept(y).map((n) => q(t, c, y, n, u)));
const yearly = {};
{
  const wb = XLSX.read(fs.readFileSync(path.join(DIR, "tinh-nam.xlsx")), { type: "buffer" });
  for (let t = 1; t <= 6; t++) {
    let y = null;
    for (const r of XLSX.utils.sheet_to_json(wb.Sheets[`Bảng ${t}`], { header: 1, defval: null })) {
      const m = /^Năm - (\d{4})$/.exec(r[1] ?? "");
      if (m) y = m[1]; else if (y && r[1] === KEY) yearly[`${t}|${y}`] = r;
    }
  }
}
const year = (t, ...cols) => !src.annual ? null : plus(cols.map((c) => yearly[`${t}|${PREV}`][c - 1]));

// ---- Cách viết số ------------------------------------------------------------------------------------------------------
const N = (v) => (v === null || v === undefined ? "" : v.toLocaleString("vi-VN", { maximumFractionDigits: 0 }));
const D1 = (v) => v.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// QĐ-T68: một chữ số thập phân, đúng nửa thì ra xa số 0. Tính bằng số nguyên từ tử số và mẫu số, làm tròn một lần.
function tenths(num, den) {
  const n = BigInt(num), d = BigInt(den), abs = n < 0n ? -n : n;
  let t = abs / d;
  if ((abs % d) * 2n >= d) t += 1n;
  return n < 0n ? -t : t;
}
const show = (t, plusSign = false) => { const abs = t < 0n ? -t : t; return `${t < 0n ? "-" : plusSign && t > 0n ? "+" : ""}${N(Number(abs / 10n))},${abs % 10n}`; };
const P = (a, b) => (a === null || !(b > 0) ? "" : show(tenths(BigInt(a) * 1000n, b)) + "%");
const R = (a, b) => (a !== null && b > 0 && b < 20 ? `${N(a)}/${N(b)}` : P(a, b)); // mẫu số dưới 20: ghi tử số/mẫu số
const money = (v) => (v > 0 && v < 100000 ? `${N(v)} đồng` : (v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 }));
const count = (list, key) => { const m = new Map(); for (const p of list) m.set(key(p), (m.get(key(p)) ?? 0) + 1); return [...m]; };

const GROUPS = [["NCMT", "Nghiện chích ma túy"], ["PNBD", "Phụ nữ bán dâm"], ["MSM", "Nam quan hệ tình dục đồng giới"], ["TG", "Người chuyển đổi giới tính"]];
const TESTED = [["Người sử dụng ma túy", 3], ["Người bán dâm", 15], ["Người có quan hệ tình dục đồng giới", 27], ["Người chuyển đổi giới tính", 39],
  ["Vợ, chồng, bạn tình, bạn chích của người nhiễm HIV", 51], ["Phụ nữ mang thai", 63], ["Bệnh nhân lao", 99], ["Can phạm, phạm nhân", 111],
  ["Bệnh nhân mắc các nhiễm trùng LTQĐTD", 123], ["Thanh niên khám tuyển nghĩa vụ quân sự", 135], ["Các đối tượng khác", 147], ["Trẻ em dưới 15 tuổi", 159], ["Tổng", 171]];
const FOUR = [[2025, 4], [2026, 1], [2026, 2], [2026, 3]];
const FIVE = [[2025, 3], ...FOUR], SIX = [[2025, 2], ...FIVE], YEARS = [2024, 2025, 2026];
const yearName = (y) => (y === Y ? "9T/2026" : String(y));
const quarterNames = (list) => list.map(([y, n]) => `Q${n}/${y}`);

function report(want) {
  src = want;
  const tables = {}, charts = [], texts = [], absent = [];
  const place = "tỉnh", merged = src.merged !== false, areas = merged ? ["Bắc An", "Nam Hòa"] : [];
  const chart = (title, categories, ...series) => {
    const have = series.filter(([, v]) => v.some((x) => x !== null));
    const keep = categories.map((_, i) => i).filter((i) => have.some(([, v]) => v[i] !== null));
    if (keep.length) charts.push({ title, categories: keep.map((i) => categories[i]), series: have.map(([name, v]) => ({ name, values: keep.map((i) => v[i]) })) });
  };
  // Tỷ lệ chỉ vẽ ở kỳ có mẫu số từ 20 trở lên, và chỉ vẽ đường khi có từ hai điểm.
  const rate = (names, name, pairs, goal) => {
    const v = pairs.map(([a, b]) => (a === null || b === null || b < 20 ? null : a / b)), n = v.filter((x) => x !== null).length;
    const low = pairs.flatMap(([a, b], i) => (b > 0 && b < 20 ? [`${names[i]} là ${a}/${b}`] : []));
    if (low.length) texts.push(`Mẫu số dưới 20: ${low.join(", ")}.`);
    if (n === 1) { const i = v.findIndex((x) => x !== null); texts.push(`${name} ${names[i]} là ${P(...pairs[i])} (${N(pairs[i][0])}/${N(pairs[i][1])}).`); }
    return n < 2 ? [] : [[name, v], ...(goal ? [[goal[0], pairs.map(([a, b]) => (a === null || !b ? null : goal[1]))]] : [])];
  };
  const estimate = (g, y) => (src.estimates && inputs.typed.find((t) => t[0] === y && t[1] === g)?.[2]) || (y === PREV ? { NCMT: year(3, 4), MSM: year(3, 7) }[g] ?? null : null);
  const plhiv = src.estimates ? inputs.plhiv : null, target = (y, i) => (src.targets ? inputs.targets[y]?.[i] ?? null : null);
  const late = src.drop ? "*" : ""; // kỳ 9T/2026 cộng thiếu quý

  // Phần I
  const alive = src.hiv ? people.filter((p) => !p.death) : null, found = src.hiv ? people.filter((p) => p.dx >= "2026-01-01") : null;
  const same = (field, y, list = people) => list.filter((p) => p[field] && p[field] >= `${y}-01-01` && p[field] <= `${y}-09-30`).length;
  const hivRow = (name, value, source = "HIV INFO") => [name, value(), "30/09/2026", source];
  tables["Tổng quan tình hình dịch tại An Hòa"] = [...(src.hiv ? [hivRow("Lũy tích nhiễm HIV", () => N(people.length)), hivRow("Còn sống", () => N(alive.length)), hivRow("Tử vong", () => N(people.length - alive.length)),
    hivRow("Còn sống/100.000 dân", () => D1((1e5 * alive.length) / inputs.population), "HIV INFO, dân số")] : ["Lũy tích nhiễm HIV", "Còn sống", "Tử vong", "Còn sống/100.000 dân"].map((n) => [n, "", "", ""])),
    ["Số người nhiễm ước tính", N(plhiv), plhiv ? "2026" : "", plhiv ? "Khảo sát giả toàn tỉnh" : ""]];
  if (src.hiv) {
    const ages = (list, at) => {
      const g = [["0–14", 0, 14], ["15–29", 15, 29], ["30–39", 30, 39], ["40–49", 40, 49], ["50+", 50, 999]].map(([n, a, b]) => [n, list.filter((p) => p.born && at(p) - p.born >= a && at(p) - p.born <= b).length]);
      const unknown = list.filter((p) => !p.born).length;
      return unknown ? [...g, ["Không rõ", unknown]] : g;
    };
    const big = (list, key) => count(list, key).sort((a, b) => b[1] - a[1]);
    const five = [2022, 2023, 2024, 2025, 2026];
    for (const [who, list, at, order] of [["còn sống", alive, () => Y, [0, 1, 2, 3, 4]], ["mới phát hiện", found, (p) => Number(p.dx.slice(0, 4)), [1, 0, 2, 3, 4]]]) {
      if (list === found) {
        tables[`Phát hiện mới và tử vong${merged ? " theo khu vực" : ""}, 9 tháng đầu năm`] = [...areas.map((a) => [a, people.filter((p) => p.area === a)]), ["Toàn tỉnh", people]]
          .map(([name, l]) => [name, ...five.flatMap((y) => [N(same("dx", y, l)), N(same("death", y, l))])]);
        chart("Phát hiện mới và tử vong toàn tỉnh", five.map((y) => `9T/${y}`), ["Phát hiện mới", five.map((y) => same("dx", y))], ["Tử vong", five.map((y) => same("death", y))]);
      }
      const communes = count(list, (p) => p.commune).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      const by = [["khu vực (tỉnh cũ)", merged ? big(list, (p) => p.area) : communes], ["giới tính", big(list, (p) => p.sex)], ["đường lây truyền", big(list, (p) => p.route)], ["nhóm đối tượng", big(list, (p) => p.risk)], ["nhóm tuổi", ages(list, at)]];
      for (const i of order) {
        const [name, g] = by[i], top = g.reduce((a, b) => (b[1] > a[1] ? b : a));
        if (i !== 0 || merged) chart(`Số người ${who} theo ${name}`, g.map((x) => x[0]), ["Người", g.map((x) => x[1])]);
        texts.push(`Trong ${N(list.length)} người ${who}, ${i !== 0 ? "nhóm" : merged ? "khu vực" : "địa bàn"} ${top[0]} có ${N(top[1])} người, chiếm ${P(top[1], list.length)}.`);
        if (i === 0) tables[`10 xã/phường có số người ${who} cao nhất`] = communes.slice(0, 10).map(([c, n], k) => [N(k + 1), c, N(n)]);
        if (list === found && (i === 1 || i === 4)) tables[`Phát hiện mới theo ${name}`] = g.map(([x, n]) => [x, N(n), P(n, list.length)]);
      }
    }
    const before = people.filter((p) => p.dx >= "2025-01-01" && p.dx <= "2025-09-30");
    const topAge = ages(found, (p) => Number(p.dx.slice(0, 4))).reduce((a, b) => (b[1] > a[1] ? b : a));
    texts.push(`${topAge[0]} (${N(topAge[1])} so với ${N(ages(before, (p) => Number(p.dx.slice(0, 4))).find((x) => x[0] === topAge[0])[1])})`);
  } else absent.push("Chưa có số liệu: cần HIV INFO");
  // Năm báo cáo chưa có số ước tính thì bảng này lấy năm gần nhất trước đó.
  tables["Số lượng đối tượng nhóm nguy cơ cao"] = GROUPS.map(([g, name]) => {
    const y = [Y, PREV].find((x) => estimate(g, x) !== null), typed = src.estimates && inputs.typed.some((t) => t[0] === y && t[1] === g);
    return y ? [name, N(estimate(g, y)), typed ? "Khảo sát giả" : `Báo cáo năm TT05 ${y}, Bảng 3`, String(y)] : [name, "", "", ""];
  });

  // Phần II: giảm hại, từng dịch vụ một cột
  const harm = (y) => GROUPS.map(([g], i) => [estimate(g, y), ...[3, 4, 5].map((c) => last(1, c + 3 * i, y)), sum(2, 9 + 12 * i, y)]);
  for (const y of [PREV, Y]) if (src.tt05) chart(`Số người nhận từng dịch vụ · ${yearName(y)}`, GROUPS.map((g) => g[0]), ...["Ước tính", "Bơm kim tiêm", "Bao cao su", "Chất bôi trơn", "Xét nghiệm"].map((n, k) => [n, harm(y).map((r) => r[k])]));
  for (const y of [PREV, Y]) tables[`Số người nhận dịch vụ · ${yearName(y)}`] = harm(y).map((r, i) => [GROUPS[i][0], ...r.map(N)]);
  if (harm(PREV).some((r) => r[0] !== null)) tables["Độ bao phủ theo từng dịch vụ"] = harm(PREV).map((r, i) => [GROUPS[i][0], N(r[0]), ...[1, 2, 3].map((k) => R(r[k], r[0]))]);
  const at = (t, c, list) => list.map(([y, n]) => q(t, c, y, n));
  chart("Điều trị Methadone qua các quý", quarterNames(FIVE), ["Đang điều trị", at(3, 3, FIVE)], ["Bỏ điều trị", at(3, 24, FIVE)]);
  const tests = FIVE.map(([y, n]) => [q(2, 174, y, n), q(2, 171, y, n)]);
  chart("Lượt xét nghiệm và kết quả dương tính", quarterNames(FIVE), ["Lượt xét nghiệm", tests.map((x) => x[1])], ["Lượt dương tính", tests.map((x) => x[0])], ...rate(quarterNames(FIVE), "Tỷ lệ HIV (+)", tests));
  // 12 nhóm: cộng lượt của 4 quý rồi mới chia; dòng Tổng lấy cột 171 và 174. Thiếu một quý thì cả bảng để trống.
  const four = (c) => plus(at(2, c, FOUR));
  tables["Lượt xét nghiệm và kết quả dương tính theo nhóm, Q4/2025 đến Q3/2026"] = TESTED.map(([name, c]) => [name, N(four(c)), R(four(c), four(171)), N(four(c + 3)), R(four(c + 3), four(c))]);
  if (four(171) !== null) texts.push(`Từ Q4/2025 đến Q3/2026 có ${N(four(174))} lượt dương tính trong ${N(four(171))} lượt xét nghiệm, chiếm ${P(four(174), four(171))}.`);
  else texts.push(`Bảng 2 của ${src.drop ? quarterNames([src.drop.split("|")]) : quarterNames(FOUR).join(", ")}.`);

  // Điều trị
  const names = YEARS.map((y) => yearName(y) + (y === Y ? late : "")), bare = YEARS.map(yearName);
  if (late) texts.push(`* 9T/2026 thiếu ${quarterNames([src.drop.split("|")])}, số chỉ gồm các quý đã có.`);
  chart("Kết quả điều trị ARV toàn tỉnh", names, ["Đang điều trị", YEARS.map((y) => last(4, 65, y))], ["Mới điều trị", YEARS.map((y) => sum(4, 23, y))], ["Bỏ trị và tử vong", YEARS.map((y) => plus([sum(4, 51, y), sum(4, 58, y)]))]);
  const load = (u) => [plus([sum(4, 79, Y, u), sum(4, 93, Y, u)]), plus([sum(4, 72, Y, u), sum(4, 86, Y, u)])];
  const clinic = (u) => [N(last(4, 65, Y, u)), N(sum(4, 23, Y, u)), "", R(plus([sum(4, 51, Y, u), sum(4, 58, Y, u)]), q(4, 9, Y, 1, u)), R(...load(u))];
  tables["Điều trị ARV theo cơ sở"] = [...units.map((u) => [u.replace(KEY, SHOWN), ...clinic(u)]).filter((r) => r.slice(1).some(Boolean)), ["Tổng", ...clinic(KEY)]];
  const pcr = YEARS.map((y) => [sum(7, 5, y), sum(7, 3, y)]);
  chart("Xét nghiệm PCR lần 1 ở trẻ dưới 18 tháng", names, ["Trẻ được xét nghiệm", pcr.map((x) => x[1])], ["Dương tính", pcr.map((x) => x[0])], ...rate(bare, "Tỷ lệ dương tính", pcr));
  const lta = YEARS.map((y) => [sum(5, 9, y), sum(4, 23, y)]);
  chart("BN mới bắt đầu ARV được điều trị LTA", names, ["Mới điều trị ARV", lta.map((x) => x[1])], ["Được điều trị LTA", lta.map((x) => x[0])], ...rate(bare, "Tỷ lệ điều trị LTA", lta, ["Mục tiêu 90%", 0.9]));
  const tb = YEARS.map((y) => [src.tt05 ? plus(kept(y).map((n) => Math.min(q(5, 44, y, n), q(5, 37, y, n)))) : null, sum(5, 37, y)]);
  chart("Điều trị lao ở người mắc lao", names, ["Chẩn đoán mắc lao", tb.map((x) => x[1])], ["Được điều trị lao", tb.map((x) => x[0])], ...rate(bare, "Tỷ lệ điều trị lao", tb));
  const [hcv, treated] = [year(2, 3, 6), year(2, 9, 12)];
  tables["Đồng nhiễm và điều trị viêm gan C"] = [["Đồng nhiễm HIV và viêm gan C", N(hcv)], ["Bắt đầu điều trị viêm gan C", N(treated)]];
  if (hcv !== null) {
    assert.ok(treated < hcv);
    texts.push(`Năm 2025 có ${N(hcv)} người đồng nhiễm, trong đó ${N(treated)} người bắt đầu điều trị viêm gan C.`);
  } else absent.push("cần báo cáo năm TT05 2025, Bảng 2");

  // PrEP
  chart("Khách hàng dùng PrEP ít nhất một lần theo nhóm", ["NCMT", "MSM", "PNBD", "TG", "Khác"], ["Khách hàng", [10, 11, 12, 13, 14].map((c) => last(8, c, Y))]);
  chart("Khách hàng đang sử dụng PrEP cuối quý", quarterNames(SIX), ["Khách hàng", at(8, 15, SIX)]);
  if (src.targets) chart("Chỉ tiêu năm và số dùng PrEP ít nhất một lần", bare, ["Chỉ tiêu năm", YEARS.map((y) => target(y, 4))], ["Kết quả", YEARS.map((y) => last(8, 9, y))]);
  else absent.push("cần chỉ tiêu năm để so với kết quả PrEP");
  chart("Sử dụng PrEP theo kỳ báo cáo", names, ["Ít nhất một lần", YEARS.map((y) => last(8, 9, y))], ["Đang dùng", YEARS.map((y) => last(8, 15, y))], ["Mới", YEARS.map((y) => sum(8, 3, y))]);

  // Thiếu quý cuối kỳ: số cộng dồn và số cuối kỳ để trống, nói rõ vì sao và không nhắc lại số quý trước. Thiếu quý giữa thì không ghi câu này.
  if (src.drop === `${Y}|3`) {
    texts.push("Chưa có số nhận bơm kim tiêm, bao cao su vì thiếu số Q3/2026.", "Chưa có số điều trị Methadone vì thiếu số Q3/2026.", "Chưa có số đang điều trị ARV vì thiếu số Q3/2026.",
      "Chưa có số khách hàng dùng PrEP theo nhóm vì thiếu số Q3/2026.", "Chưa có số đang sử dụng PrEP vì thiếu số Q3/2026.", "Chưa có số dùng PrEP ít nhất một lần vì thiếu số Q3/2026.",
      "ba cột bơm kim tiêm, bao cao su, chất bôi trơn để trống vì thiếu số Q3/2026.", "Dòng 1, 2, 3, 4, 5, 8 để trống vì thiếu số Q3/2026.");
    absent.push(`!${N(cells[`${KEY}|8|${Y}|2`][9])} người dùng PrEP`, `!${N(cells[`${KEY}|1|${Y}|2`][3])} người sử dụng ma túy`);
  } else absent.push("!vì thiếu số Q3/2026");

  // Mạng lưới, 11 chỉ tiêu
  tables["Cơ sở cung cấp dịch vụ phòng, chống HIV/AIDS"] = [...areas.map((a) => [a, "", "", "", "", ""]), ["Tổng cộng", ...[3, 6, 4, 5, 7].map((c) => N(year(4, c)))]];
  const goals = [["NCMT nhận bơm kim tiêm", last(1, 3, Y)], ["PNBD nhận bao cao su", last(1, 7, Y)], ["MSM nhận bao cao su", last(1, 10, Y)], ["Đang điều trị Methadone", last(3, 3, Y)],
    ["Dùng PrEP ít nhất một lần", last(8, 9, Y)], ["Phát hiện mới HIV", found && found.length], ["Lượt xét nghiệm HIV", sum(2, 171, Y), late], ["Đang điều trị ARV", last(4, 65, Y)],
    ["Có kết quả tải lượng định kỳ", sum(4, 86, Y), late], ["Tải lượng dưới ngưỡng", sum(4, 93, Y), late]];
  // Dòng cộng thiếu quý có dấu * và để trống tiến độ.
  const goalRows = goals.map(([name, v, star = ""], i) => [N(i + 1), name, N(target(Y, i)), v === null ? "" : N(v) + star, star ? "" : P(v, target(Y, i))]);
  // Thẻ BHYT chỉ có số năm 2025: ghi kèm năm, không tính tiến độ cho chỉ tiêu 2026.
  const card = year(6, 3, 6, 10, 13, 17, 20);
  goalRows.push(["11", "Người điều trị ARV có thẻ BHYT", N(target(Y, 10)), card === null ? "" : `${N(card)} (2025)`, ""]);
  tables["Chỉ tiêu năm 2026 và kết quả 9 tháng/2026"] = goalRows;

  // 95-95-95
  const pair = (a, b) => (a === null || !(b > 0) ? null : [a, b]);
  const three = [pair(alive && alive.length, plhiv), pair(last(4, 65, Y), alive && alive.length), pair(...load(KEY))];
  const need = (b) => Math.ceil((b * 95) / 100);
  const line = (name, f) => [name, ...three.map((x) => (x ? f(...x) : ""))];
  tables["Kết quả thực hiện mục tiêu 95–95–95"] = [line("Tử số / mẫu số", (a, b) => `${N(a)} / ${N(b)}`), line("Kết quả", P),
    line("So với mục tiêu (điểm %)", (a, b) => show(tenths(BigInt(1000 * a - 950 * b), b), true)), line("Số tuyệt đối cần đạt", (a, b) => N(need(b)))];
  const gap = three.map((x) => x && N(Math.max(0, need(x[1]) - x[0])));
  if (gap.every(Boolean)) texts.push(`Số người còn thiếu ở ba mục tiêu lần lượt là ${gap[0]}, ${gap[1]} và ${gap[2]}.`);
  else gap.forEach((g, i) => { const t = `Mục tiêu ${["thứ nhất", "thứ hai", "thứ ba"][i]} còn thiếu`; if (g) texts.push(`${t} ${g} người.`); else absent.push(`!${t}`); });
  const covered = plus(at(4, 86, FOUR));
  if (covered !== null) texts.push(`Độ phủ xét nghiệm tải lượng trong 4 quý gần nhất là ${P(covered, last(4, 65, Y))} (${N(covered)}/${N(last(4, 65, Y))}).`);
  else if (src.tt05) texts.push(`đang thiếu ${quarterNames([src.drop.split("|")])}.`);
  const [local, aid] = [year(5, 3, 4, 5, 6, 7), year(5, 8, 9, 10, 11, 12)].map((v) => (v === null ? "" : money(v)));
  tables["Kinh phí hoạt động (triệu đồng)"] = [["Ngân sách địa phương", local, ""], ["Viện trợ", aid, ""], ["Dự án …", "", ""], ["Dự án …", "", ""]];
  if (local) texts.push(`ngân sách địa phương là ${local} triệu đồng và viện trợ là ${aid} triệu đồng.`);
  return { sources: src, tables, charts, texts, absent };
}

// Màn hình, Word và Excel làm tròn cùng một quy tắc. Lấy mẫu a/b với b đến 400, kể cả mọi tỷ lệ đúng nửa.
const rounding = [];
for (let b = 1; b <= 400; b++) for (let a = 0; a <= b; a++) if (a % 7 === b % 7 || (2000 * a) % b === 0) rounding.push([a, b, P(a, b)]);
rounding.push([28749, 100000, P(28749, 100000)]);
assert.deepEqual([P(23, 80), P(5, 80), P(28749, 100000)], ["28,8%", "6,3%", "28,7%"]);
// Chênh lệch hai tỷ lệ theo điểm phần trăm: [a, b, c, d, chữ], số âm đúng nửa cũng ra xa số 0.
const changes = [];
for (let b = 20; b <= 160; b += 20) for (let d = 40; d <= 160; d += 24) for (let a = 1; a < b; a += 6) for (let c = 2; c < d; c += 9) changes.push([a, b, c, d, show(tenths(1000n * BigInt(a * d - c * b), b * d))]);
assert.equal(show(tenths(1000n * BigInt(-1), 16)), "-6,3");

const ALL = { hiv: true, tt05: true, annual: true, targets: true, estimates: true };
const NONE = { hiv: false, tt05: false, annual: false, targets: false, estimates: false };
const cases = Object.fromEntries(Object.entries({
  full: ALL, tt05: { ...NONE, tt05: true }, hiv: { ...NONE, hiv: true }, noAnnual: { ...ALL, annual: false }, noTargets: { ...ALL, targets: false },
  noEstimates: { ...ALL, estimates: false }, gap: { ...ALL, drop: "2026|2" }, lastGap: { ...ALL, drop: "2026|3" }, unmerged: { ...ALL, merged: false },
}).map(([id, sources]) => [id, report(sources)]));
assert.ok(cases.full.tables["Lượt xét nghiệm và kết quả dương tính theo nhóm, Q4/2025 đến Q3/2026"].length === 13);
fs.writeFileSync(path.join(DIR, "word.json"), JSON.stringify({ inputs, cases, rounding, changes }));
console.log("tt05-word: " + Object.entries(cases).map(([id, c]) => `${id} ${Object.keys(c.tables).length} bảng, ${c.charts.length} biểu đồ`).join("; "));
